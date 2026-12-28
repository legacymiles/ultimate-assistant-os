"use client";

// ---------------------------------------------------------------------------
// Soundprint's state, for the Classify › Soundprint tab.
//
// One record at a time is open. The browser owns it while it is being worked
// on and writes the WORKING copy back after every step (sources, chat, spec) —
// so a refresh, a closed tab or another device picks it up exactly where it
// was. Saved versions are only ever written by `save`, which the person
// presses; nothing a chat turn does can change one (the server enforces that
// too, in server/store.ts).
//
// Adding a song runs: decode + measure (free, in this tab) → store the audio
// (private bucket) → send it to the listener → Jarvis writes or updates the
// Soundprint. A step that fails leaves everything before it in place and says
// what is missing, with a way to try that step again.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { reportCaught } from "@/lib/site-errors/client";
import { titleFromFile } from "@/lib/music-classified/wav";
import { loadAudio, type LoadedAudio } from "./audio-analysis";
import * as api from "./client";
import { measureFile, refuseFile, stretchClip, wholeSongClip } from "./measure.client";
import { mergeHeard } from "./moments";
import { isDirty } from "./spec";
import { REPAIR_SAY, claimsChange, runTurn, type TurnResult } from "./turn";
import type { ChatTurn, PromptSectionId, SoundprintRecord, SoundprintSpec, SoundprintSummary, SoundSource } from "./types";

export type Stage = "measuring" | "uploading" | "listening" | "done" | "failed";
export interface SourceStage {
  stage: Stage;
  /** Plain words: what is happening or what is missing. */
  note?: string;
  uploaded?: boolean;
}

export interface Busy {
  mode: "discover" | "chat" | "finalize" | "listen" | "save";
  label: string;
}

const rid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const now = () => new Date().toISOString();
/** Which Soundprint was open on this device, so a refresh lands back in it. */
const OPEN_KEY = "soundprint:open";
const remember = (id: string | null) => {
  try {
    if (id) window.localStorage.setItem(OPEN_KEY, id);
    else window.localStorage.removeItem(OPEN_KEY);
  } catch {
    /* storage refused — a refresh opens the library instead, which is fine */
  }
};
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth"];

function turn(role: ChatTurn["role"], text: string, extra: Partial<ChatTurn> = {}): ChatTurn {
  return { id: rid("ct"), role, text, at: now(), ...extra };
}

export function useSoundprint() {
  const wake = useWake();
  const [items, setItems] = useState<SoundprintSummary[]>([]);
  const [libState, setLibState] = useState<"loading" | "ready" | "error">("loading");
  const [libError, setLibError] = useState("");
  const [rec, setRec] = useState<SoundprintRecord | null>(null);
  const [stages, setStages] = useState<Record<string, SourceStage>>({});
  const [busy, setBusy] = useState<Busy | null>(null);
  const [error, setError] = useState<{ text: string; retry?: () => void } | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  const recRef = useRef<SoundprintRecord | null>(null);
  const media = useRef(new Map<string, { file?: File; audio?: LoadedAudio; url?: string }>());
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const abort = useRef<AbortController | null>(null);

  const set = useCallback((next: SoundprintRecord | null) => {
    if (next?.id !== recRef.current?.id) remember(next?.id ?? null);
    recRef.current = next;
    setRec(next);
  }, []);

  const setStage = (id: string, s: SourceStage) => setStages((m) => ({ ...m, [id]: { ...m[id], ...s } }));

  // ----- the library ---------------------------------------------------------------

  const refresh = useCallback(async () => {
    try {
      setItems(await api.listPrints());
      setLibState("ready");
      setLibError("");
    } catch (err) {
      setLibState("error");
      setLibError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Write the working copy, one write at a time, always the newest state. */
  const persist = useCallback(() => {
    const job = chain.current.then(async () => {
      const cur = recRef.current;
      if (!cur) return;
      setSaveState("saving");
      try {
        const saved = await api.putPrint(cur);
        // Keep this screen's sources/chat/spec (they may have moved on while the
        // write was in flight); take what only the server decides.
        if (recRef.current?.id === saved.id) set({ ...recRef.current, versions: saved.versions, status: saved.status, updatedAt: saved.updatedAt });
        setSaveState("saved");
        void refresh();
      } catch (err) {
        setSaveState("failed");
        setError({ text: `Your latest changes aren't saved yet: ${(err as Error).message}`, retry: () => void persist() });
      }
    });
    // Only keeps the save queue moving: this job's own failure is reported where it is awaited.
    chain.current = job.catch(() => undefined);
    return job;
  }, [refresh, set]);

  const update = useCallback(
    (fn: (r: SoundprintRecord) => SoundprintRecord) => {
      const cur = recRef.current;
      if (!cur) return null;
      const next = fn(cur);
      set(next);
      return next;
    },
    [set],
  );

  const patchSource = useCallback(
    (id: string, fn: (s: SoundSource) => SoundSource) => update((r) => ({ ...r, sources: r.sources.map((s) => (s.id === id ? fn(s) : s)) })),
    [update],
  );

  // ----- opening -----------------------------------------------------------------------

  const close = useCallback(() => {
    abort.current?.abort();
    for (const m of media.current.values()) if (m.url?.startsWith("blob:")) URL.revokeObjectURL(m.url);
    media.current.clear();
    setStages({});
    setBusy(null);
    setError(null);
    set(null);
  }, [set]);

  const open = useCallback(
    async (id: string) => {
      close();
      try {
        const r = await api.getPrint(id);
        set(r);
        setStages(Object.fromEntries(r.sources.map((s) => [s.id, { stage: "done" as Stage, uploaded: !!s.audioKey }])));
      } catch (err) {
        setError({ text: (err as Error).message, retry: () => void open(id) });
      }
    },
    [close, set],
  );

  // Back where you were after a refresh.
  useEffect(() => {
    let id: string | null = null;
    try {
      id = window.localStorage.getItem(OPEN_KEY);
    } catch {
      /* no storage — start on the library */
    }
    if (id) {
      api.getPrint(id).then(
        (r) => {
          if (recRef.current) return;
          set(r);
          setStages(Object.fromEntries(r.sources.map((s) => [s.id, { stage: "done" as Stage, uploaded: !!s.audioKey }])));
        },
        () => remember(null),
      );
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startNew = useCallback(async () => {
    close();
    try {
      const r = await api.createPrint();
      set(r);
      void refresh();
      return r;
    } catch (err) {
      setError({ text: (err as Error).message, retry: () => void startNew() });
      return null;
    }
  }, [close, refresh, set]);

  /** Where the player gets a song from: the file still in this tab, or the stored copy. */
  const srcFor = useCallback((s: SoundSource): string | null => {
    const m = media.current.get(s.id);
    if (m?.url) return m.url;
    return s.audioKey ? api.audioUrl(s.audioKey) : null;
  }, []);

  /** The decoded samples — needed to cut a stretch for a follow-up listen. Fetched from storage when this tab never had the file. */
  const decoded = useCallback(async (s: SoundSource): Promise<LoadedAudio | null> => {
    const m = media.current.get(s.id) ?? {};
    if (m.audio) return m.audio;
    let file = m.file;
    if (!file && s.audioKey) {
      const res = await fetch(api.audioUrl(s.audioKey));
      if (!res.ok) return null;
      file = new File([await res.blob()], s.fileName || "song", { type: s.mime });
    }
    if (!file) return null;
    const audio = await loadAudio(file);
    media.current.set(s.id, { ...m, file, audio });
    return audio;
  }, []);

  // ----- Jarvis --------------------------------------------------------------------------

  const applyResult = useCallback(
    (r: TurnResult) => {
      update((cur) => ({
        ...cur,
        spec: r.spec ?? cur.spec,
        updatedAt: now(),
        chat: [
          ...cur.chat,
          turn("jarvis", r.reply, {
            brain: r.brain,
            ...(r.note ? { note: r.note } : {}),
            ...(r.changed.length ? { changed: r.changed } : {}),
            ...(r.suggestions.length ? { suggestions: r.suggestions } : {}),
            ...(r.moment ? { moment: r.moment } : {}),
          }),
        ],
      }));
    },
    [update],
  );

  /** A follow-up listen the producer asked for, folded into that song's notes. */
  const relisten = useCallback(
    async (ask: NonNullable<TurnResult["listen"]>, signal?: AbortSignal) => {
      const cur = recRef.current;
      const s = cur?.sources.find((x) => x.id === ask.sourceId);
      if (!cur || !s) return false;
      const audio = await decoded(s).catch((err) => {
        // The caller tells the person the closer listen didn't come back; this keeps the trace.
        reportCaught(err, "soundprint/relisten decode");
        return null;
      });
      if (!audio) return false;
      const clip = stretchClip(audio, ask.startSec, ask.endSec);
      const { hearing } = await api.listen(
        { ...clip, durationSec: s.durationSec, sections: s.measured?.sections ?? [], bpm: s.measured?.bpm, key: s.measured?.key, question: ask.question, fileName: s.fileName },
        signal,
      );
      if (!hearing) return false;
      patchSource(s.id, (x) => {
        const { moments } = mergeHeard(x.moments, hearing.observations, { from: clip.clipFrom, to: clip.clipTo }, x.durationSec);
        return { ...x, relistens: [...x.relistens, hearing].slice(-12), moments: moments.slice(0, 60) };
      });
      return true;
    },
    [decoded, patchSource],
  );

  const think = useCallback(
    async (mode: "discover" | "chat" | "finalize", say: string, userText?: string) => {
      const base = recRef.current;
      if (!base) return null;
      abort.current?.abort();
      const ctl = new AbortController();
      abort.current = ctl;
      setError(null);
      // The person's words are on screen (and saved) before the turn runs, so a
      // failed turn still leaves what they said there to retry. The brain sees
      // the history WITHOUT them and the words as `say` — one copy, not two.
      if (userText) update((r) => ({ ...r, chat: [...r.chat, turn("user", userText)] }));
      setBusy({ mode, label: mode === "discover" ? "Jarvis is writing the Soundprint" : mode === "finalize" ? "Jarvis is writing the final Soundprint" : "Jarvis is thinking" });
      try {
        let result = await runTurn({ mode, rec: base, say, planReachable: wake.plan, signal: ctl.signal });
        if (result.listen) {
          const l = result.listen;
          const src = base.sources.find((s) => s.id === l.sourceId);
          const range = `${fmt(l.startSec)}–${fmt(l.endSec)}`;
          const first = result;
          // Changes made in the same breath as asking for a closer listen are kept.
          update((r) => ({
            ...r,
            ...(first.changed.length && first.spec ? { spec: first.spec } : {}),
            chat: [
              ...r.chat,
              turn("jarvis", first.reply || `Let me listen to ${range} again.`, {
                brain: first.brain,
                listened: { sourceId: l.sourceId, startSec: l.startSec, endSec: l.endSec },
                ...(first.changed.length ? { changed: first.changed } : {}),
              }),
            ],
          }));
          setBusy({ mode: "listen", label: `Listening again to ${range} of ${src?.name ?? "the song"}` });
          const heard = await relisten(l, ctl.signal).catch((e) => {
            if ((e as Error).name === "AbortError") throw e;
            return false;
          });
          setBusy({ mode, label: "Jarvis is thinking" });
          result = await runTurn({
            mode: "chat",
            rec: recRef.current!,
            say: heard
              ? `The listener re-heard ${range} — its answer is under RELISTEN in the context. Now answer my last message using it, and put every change you make into the patch.`
              : `The closer listen to ${range} didn't come back. Answer my last message from what you already have, say what you couldn't confirm, and put every change you make into the patch.`,
            planReachable: wake.plan,
            signal: ctl.signal,
          });
          delete result.listen;
        }
        // Said it changed the Soundprint but sent no change: ask once for the patch.
        if (mode === "chat" && !result.changed.length && claimsChange(result.reply)) {
          setBusy({ mode, label: "Jarvis is writing the change in" });
          const fix = await runTurn({
            mode: "chat",
            rec: { ...recRef.current!, chat: [...recRef.current!.chat, turn("jarvis", result.reply)] },
            say: REPAIR_SAY,
            planReachable: wake.plan,
            signal: ctl.signal,
          }).catch((e) => {
            if ((e as Error).name === "AbortError") throw e;
            reportCaught(e, "soundprint/repair-patch");
            return null;
          });
          if (fix?.changed.length) result = { ...result, spec: fix.spec, changed: fix.changed };
          else result = { ...result, note: [result.note, "Jarvis described a change but didn't write it into the Soundprint — ask again, or edit the section yourself."].filter(Boolean).join(" ") };
        }
        applyResult(result);
        await persist();
        return result;
      } catch (err) {
        if ((err as Error).name === "AbortError") return null;
        reportCaught(err, `soundprint/think ${mode}`);
        setError({ text: (err as Error).message, retry: () => void think(mode, say) });
        if (userText) void persist();
        return null;
      } finally {
        if (abort.current === ctl) setBusy(null);
      }
    },
    [applyResult, persist, relisten, update, wake.plan],
  );

  const send = useCallback(
    async (text: string) => {
      const say = text.trim();
      const cur = recRef.current;
      if (!say || !cur || busy) return;
      await think(cur.spec ? "chat" : "discover", say, say);
    },
    [busy, think],
  );

  // ----- songs -------------------------------------------------------------------------

  const analyseOne = useCallback(
    async (recordId: string, file: File, index: number): Promise<SoundSource | null> => {
      const id = rid("so");
      const title = titleFromFile(file.name) || file.name;
      const source: SoundSource = {
        id,
        name: title,
        fileName: file.name,
        mime: file.type,
        bytes: file.size,
        durationSec: 0,
        peaks: [],
        measured: null,
        hearing: null,
        relistens: [],
        moments: [],
        notes: [],
        addedAt: now(),
      };
      media.current.set(id, { file, url: URL.createObjectURL(file) });
      update((r) => ({ ...r, sources: [...r.sources, source] }));
      setStage(id, { stage: "measuring", note: `Measuring the ${ORDINAL[index] ?? "next"} song — tempo, sections, drops` });

      let measured;
      try {
        measured = await measureFile(file);
      } catch (err) {
        patchSource(id, (s) => ({ ...s, notes: [(err as Error).message] }));
        setStage(id, { stage: "failed", note: (err as Error).message });
        return null;
      }
      media.current.set(id, { ...media.current.get(id), audio: measured.audio });
      patchSource(id, (s) => ({ ...s, durationSec: measured.audio.durationSec, peaks: measured.peaks, measured: measured.summary, moments: measured.moments }));

      // The upload runs beside the listen: neither waits on the other.
      setStage(id, { stage: "listening", note: "Sending the song to the listener" });
      const upload = api
        .uploadSong(recordId, id, file)
        .then((key) => {
          patchSource(id, (s) => ({ ...s, audioKey: key }));
          setStage(id, { stage: stagesRef.current[id]?.stage ?? "listening", uploaded: true });
        })
        .catch((err) => {
          patchSource(id, (s) => ({ ...s, notes: [...s.notes, `Not stored: ${(err as Error).message} It plays on this screen; reopening it later won't have the audio.`] }));
        });

      try {
        const clip = await wholeSongClip(file, measured.audio);
        const m = measured.summary;
        const { hearing, reason } = await api.listen({
          ...clip,
          durationSec: measured.audio.durationSec,
          sections: m.sections.map((s) => ({ label: s.label, startSec: s.startSec, endSec: s.endSec })),
          bpm: m.bpm,
          key: m.key,
          fileName: file.name,
        });
        if (hearing) {
          patchSource(id, (s) => {
            const merged = mergeHeard(s.moments, hearing.observations, { from: hearing.heardFrom, to: hearing.heardTo }, s.durationSec);
            return {
              ...s,
              hearing,
              moments: merged.moments.slice(0, 60),
              notes: merged.dropped ? [...s.notes, `${merged.dropped} heard moment${merged.dropped > 1 ? "s" : ""} had times outside what was heard and were left out.`] : s.notes,
            };
          });
        } else {
          patchSource(id, (s) => ({ ...s, notes: [...s.notes, reason ?? "Nothing heard this song."] }));
        }
      } catch (err) {
        patchSource(id, (s) => ({ ...s, notes: [...s.notes, `The listener couldn't be reached: ${(err as Error).message}`] }));
      }
      await upload;
      setStage(id, { stage: "done" });
      return recRef.current?.sources.find((s) => s.id === id) ?? null;
    },
    [patchSource, update],
  );

  const stagesRef = useRef(stages);
  stagesRef.current = stages;

  const addFiles = useCallback(
    async (files: File[]) => {
      setError(null);
      const refused = files.map(refuseFile).filter((x): x is string => !!x);
      const ok = files.filter((f) => !refuseFile(f));
      if (refused.length) setError({ text: refused.join(" ") });
      if (!ok.length) return;
      let cur = recRef.current ?? (await startNew());
      if (!cur) return;
      const room = 6 - cur.sources.length;
      if (room <= 0) {
        setError({ text: "A Soundprint can hold six songs. Start a new one, or combine saved Soundprints from the library." });
        return;
      }
      const hadSpec = !!cur.spec;
      const added: SoundSource[] = [];
      for (const [i, f] of ok.slice(0, room).entries()) {
        const s = await analyseOne(cur.id, f, cur.sources.length + i);
        if (s) added.push(s);
        await persist();
        cur = recRef.current!;
      }
      if (!added.length) return;
      if (!hadSpec) await think("discover", "");
      else
        await think(
          "chat",
          `I've added ${added.map((s) => `"${s.name}" (id ${s.id})`).join(" and ")}. Tell me what's most interesting in it and how it could combine with what we have — don't change the Soundprint until I say which parts to take.`,
        );
    },
    [analyseOne, persist, startNew, think],
  );

  /** Try the listener again on a song whose first listen failed. */
  const listenAgain = useCallback(
    async (sourceId: string) => {
      const s = recRef.current?.sources.find((x) => x.id === sourceId);
      if (!s) return;
      setStage(sourceId, { stage: "listening", note: "Listening again" });
      try {
        const audio = await decoded(s);
        if (!audio) throw new Error("The song's audio isn't available to send.");
        const m = media.current.get(sourceId);
        const clip = m?.file ? await wholeSongClip(m.file, audio) : stretchClip(audio, 0, audio.durationSec);
        const { hearing, reason } = await api.listen({ ...clip, durationSec: s.durationSec, sections: s.measured?.sections ?? [], bpm: s.measured?.bpm, key: s.measured?.key, fileName: s.fileName });
        if (!hearing) throw new Error(reason ?? "Nothing heard it.");
        patchSource(sourceId, (x) => {
          const measuredOnly = x.moments.filter((mo) => mo.evidence === "measured");
          return { ...x, hearing, notes: [], moments: mergeHeard(measuredOnly, hearing.observations, { from: hearing.heardFrom, to: hearing.heardTo }, x.durationSec).moments.slice(0, 60) };
        });
        setStage(sourceId, { stage: "done" });
        await persist();
      } catch (err) {
        setStage(sourceId, { stage: "done" });
        setError({ text: (err as Error).message, retry: () => void listenAgain(sourceId) });
      }
    },
    [decoded, patchSource, persist],
  );

  const removeSource = useCallback(
    async (sourceId: string) => {
      update((r) => ({ ...r, sources: r.sources.filter((s) => s.id !== sourceId) }));
      await persist();
    },
    [persist, update],
  );

  // ----- making it real -------------------------------------------------------------------

  const save = useCallback(
    async (note: string) => {
      const cur = recRef.current;
      if (!cur?.spec) return;
      setBusy({ mode: "save", label: "Saving" });
      try {
        await persist();
        const saved = await api.saveVersion(cur.id, note);
        set({ ...recRef.current!, versions: saved.versions, status: saved.status, updatedAt: saved.updatedAt });
        void refresh();
      } catch (err) {
        setError({ text: (err as Error).message, retry: () => void save(note) });
      } finally {
        setBusy(null);
      }
    },
    [persist, refresh, set],
  );

  /** Create Soundprint: one final, coherent write of everything agreed, saved as version 1. */
  const create = useCallback(async () => {
    const cur = recRef.current;
    if (!cur?.spec) return;
    const result = await think("finalize", "");
    if (!result) return;
    await save(cur.versions.length ? "Rewritten as one final version" : "Created");
  }, [save, think]);

  const editSection = useCallback(
    async (id: PromptSectionId | "overview" | "name", text: string) => {
      update((r) => {
        if (!r.spec) return r;
        const spec: SoundprintSpec = id === "overview" ? { ...r.spec, overview: text } : id === "name" ? { ...r.spec, name: text.slice(0, 60) } : { ...r.spec, prompt: { ...r.spec.prompt, [id]: text } };
        return { ...r, spec, updatedAt: now() };
      });
      await persist();
    },
    [persist, update],
  );

  const restore = useCallback(
    async (version: number) => {
      const cur = recRef.current;
      if (!cur) return;
      try {
        const r = await api.restoreVersion(cur.id, version);
        set({ ...recRef.current!, spec: r.spec, versions: r.versions, updatedAt: r.updatedAt });
        update((x) => ({ ...x, chat: [...x.chat, turn("jarvis", `Version ${version} is back as the working copy. Nothing is saved until you save it.`)] }));
        await persist();
      } catch (err) {
        setError({ text: (err as Error).message, retry: () => void restore(version) });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retry calls the latest restore
    [persist, set, update],
  );

  const libraryAction = useCallback(
    async (what: "duplicate" | "delete" | "rename", id: string, name?: string) => {
      try {
        if (what === "delete") {
          await api.deletePrint(id);
          if (recRef.current?.id === id) close();
        } else if (what === "duplicate") {
          const r = await api.duplicatePrint(id);
          await open(r.id);
        } else if (name) {
          const r = await api.renamePrint(id, name);
          if (recRef.current?.id === id) set({ ...recRef.current, spec: r.spec, updatedAt: r.updatedAt });
        }
        await refresh();
      } catch (err) {
        setError({ text: (err as Error).message, retry: () => void libraryAction(what, id, name) });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retry calls the latest action
    [close, open, refresh, set],
  );

  const combine = useCallback(
    async (ids: string[]) => {
      close();
      try {
        const r = await api.combinePrints(ids);
        set(r);
        void refresh();
        await think(
          "discover",
          `Combine these saved Soundprints: ${r.parents.map((p) => `"${p.name}"`).join(", ")}. Build one new, original identity from their strongest ideas, explain how they work together, and ask me which ingredients from each I want to keep.`,
        );
      } catch (err) {
        // client.ts already logged it.
        setError({ text: (err as Error).message, retry: () => void combine(ids) });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retry calls the latest combine
    [close, refresh, set, think],
  );

  const stop = useCallback(() => {
    abort.current?.abort();
    setBusy(null);
  }, []);

  return {
    wake,
    items,
    libState,
    libError,
    refresh,
    rec,
    dirty: rec ? isDirty(rec) && rec.versions.length > 0 : false,
    stages,
    busy,
    error,
    clearError: () => setError(null),
    saveState,
    srcFor,
    open,
    close,
    startNew,
    addFiles,
    listenAgain,
    removeSource,
    send,
    create,
    save,
    editSection,
    restore,
    libraryAction,
    combine,
    stop,
  };
}

function fmt(s: number): string {
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

export type SoundprintStudioState = ReturnType<typeof useSoundprint>;
