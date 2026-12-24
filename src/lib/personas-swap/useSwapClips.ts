"use client";

// ---------------------------------------------------------------------------
// The Personas Swap clips on THIS device, kept in step with every other one.
//
// One synced blob (`personas-swap:v1`), like every other list in Jarvis: the
// owner pastes on their phone and expects the clip to be on the laptop, and a
// per-device list would quietly break the only workflow they described.
//
// The fetching half leans entirely on the download queue shipped earlier today
// (src/lib/social-import/downloadQueue.ts): a pasted link is parked, the PC
// drains it whenever it is awake, and this hook just watches for the video to
// turn up. That is why a clip can be pasted with the laptop shut.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { useRemotePull } from "@/lib/sync/useSync";
import { BOARD_KEY } from "@/lib/social-personas/key";

import { personaChoices, type PersonaBoardLike, type PersonaChoice } from "./personas";

import {
  addClips,
  removeClip,
  restoreClip,
  tally,
  updateClip,
  type RemoveResult,
  type SwapClip,
} from "./clips";

export const SWAP_KEY = "personas-swap:v1";

interface Saved {
  clips: SwapClip[];
}

/** While a clip is fetching, ask this often; the PC answers in seconds. */
const POLL_MS = 15_000;

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function useSwapClips() {
  const [clips, setClips] = useState<SwapClip[]>(() => loadLocal<Saved>(SWAP_KEY, { clips: [] }).clips ?? []);
  const [undo, setUndo] = useState<RemoveResult["undo"]>(null);
  const [note, setNote] = useState("");
  const [pcOnline, setPcOnline] = useState(false);
  // The newest list, for the poll below: it must not restart on every change.
  const latest = useRef(clips);
  latest.current = clips;

  // Once the other devices' copy has been reconciled, re-read it: a clip
  // pasted on the phone has to be here without a refresh.
  useRemotePull(SWAP_KEY, () => {
    const saved = loadLocal<Saved>(SWAP_KEY, { clips: [] }).clips;
    if (Array.isArray(saved)) {
      setClips(saved);
      latest.current = saved;
    }
  });

  const write = useCallback((next: SwapClip[]) => {
    setClips(next);
    latest.current = next;
    void saveSynced(SWAP_KEY, { clips: next });
  }, []);

  /**
   * Hand each new clip to the download queue, one at a time.
   *
   * Defined before `add` because `add` fires it and walks away.
   */
  const park = useCallback(
    async (added: SwapClip[]) => {
      for (const clip of added) {
        try {
          const res = await fetch("/api/social-import/queue", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ op: "add", url: clip.url, app: "personas-swap" }),
          });
          const body = (await res.json().catch(() => ({}))) as { job?: { id: string }; error?: string };
          write(
            res.ok && body.job?.id
              ? updateClip(latest.current, clip.id, { state: "fetching", queueId: body.job.id })
              : updateClip(latest.current, clip.id, { state: "failed", error: body.error || "Couldn't ask your PC for it." }),
          );
        } catch {
          write(updateClip(latest.current, clip.id, { state: "failed", error: "Couldn't reach the queue." }));
        }
      }
    },
    [write],
  );

  /** Paste one link or twenty. Returns what it did, for the line on screen. */
  const add = useCallback(
    async (text: string, persona?: { id: string; name: string }) => {
      const out = addClips(latest.current, text, {
        now: new Date(),
        id: newId,
        personaId: persona?.id,
        personaName: persona?.name,
      });
      if (!out.added.length) {
        setNote(out.duplicates ? "You already saved that one." : "That didn't look like a video link.");
        return out;
      }
      write(out.clips);
      setNote(
        `${out.added.length} saved${out.duplicates ? `, ${out.duplicates} already here` : ""} — fetching the video${out.added.length === 1 ? "" : "s"}.`,
      );

      // Parking is NOT awaited: the clip is saved the moment it is in the list,
      // and making the owner watch "Saving…" until a network call comes back —
      // unable to paste the next link — is the opposite of what they asked for.
      // A failure here is not a lost clip either: the link is already saved and
      // the row says so rather than pretending.
      void park(out.added);
      return out;
    },
    [park, write],
  );

  const drop = useCallback(
    (id: string) => {
      const out = removeClip(latest.current, id);
      setUndo(out.undo);
      setNote(out.undo ? "Deleted." : "");
      write(out.clips);
    },
    [write],
  );

  const undoDrop = useCallback(() => {
    if (!undo) return;
    write(restoreClip(latest.current, undo));
    setUndo(null);
    setNote("Back.");
  }, [undo, write]);

  const setPersona = useCallback(
    (id: string, persona: { id: string; name: string } | null) => {
      write(updateClip(latest.current, id, { personaId: persona?.id, personaName: persona?.name }));
    },
    [write],
  );

  // --- watch the queue for videos that have landed -------------------------
  const waiting = clips.some((c) => c.state === "fetching");
  useEffect(() => {
    let live = true;
    const look = async () => {
      try {
        const res = await fetch("/api/social-import/queue", { cache: "no-store" });
        if (!res.ok || !live) return;
        const body = (await res.json()) as {
          jobs?: { id: string; state: string; video?: string | null; error?: string; title?: string }[];
          pcOnline?: boolean;
        };
        if (!live) return;
        setPcOnline(Boolean(body.pcOnline));
        let next = latest.current;
        for (const job of body.jobs ?? []) {
          const clip = next.find((c) => c.queueId === job.id);
          if (!clip) continue;
          if (job.state === "done" && job.video && clip.state !== "ready") {
            next = updateClip(next, clip.id, { state: "ready", videoUrl: job.video, title: job.title ?? clip.title });
          } else if (job.state === "failed" && clip.state !== "failed") {
            next = updateClip(next, clip.id, { state: "failed", error: job.error });
          }
        }
        if (next !== latest.current) write(next);
      } catch {
        /* the list still shows every link; a failed poll changes nothing */
      }
    };
    void look();
    if (!waiting) return () => { live = false; };
    const t = setInterval(() => void look(), POLL_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [waiting, write]);

  return {
    clips,
    counts: useMemo(() => tally(clips), [clips]),
    pcOnline,
    note,
    setNote,
    canUndo: Boolean(undo),
    add,
    drop,
    undoDrop,
    setPersona,
  };
}

export type UseSwapClips = ReturnType<typeof useSwapClips>;

// ---------------------------------------------------------------------------

/**
 * The personas a clip can be filed under, from the Personas Studio board.
 *
 * Read-only here: Personas Swap never writes to that board. It pulls the
 * synced copy on mount so the picker is right even on a device that has not
 * opened the studio yet.
 */
export function usePersonaChoices(): PersonaChoice[] {
  const [choices, setChoices] = useState<PersonaChoice[]>(() =>
    personaChoices(loadLocal<PersonaBoardLike>(BOARD_KEY, {})),
  );
  useRemotePull(BOARD_KEY, () => setChoices(personaChoices(loadLocal<PersonaBoardLike>(BOARD_KEY, {}))));
  return choices;
}
