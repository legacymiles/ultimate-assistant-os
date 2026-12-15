"use client";

// Reverse Engineer — paste links (or drop files) → the videos are WATCHED
// (real cut detection, a key frame per shot, a vision read) → the reverse
// engineer agent talks it through in the one chat harness → a full workflow is
// written (system prompt, method, H3 strategy, scorecard), its requirements
// screen is edited live, its card is drawn free on the GPU with a hover loop cut
// from the source, and it is saved beside the starters with v1 in Skill Lab.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Cpu, FileVideo, FlaskConical, Link2, Loader2, MessageSquareText, Plus, Save, ScanSearch, Send, Sparkles, Trash2, Upload, Wand2, X } from "lucide-react";
import { AnimatedBeam } from "../magicui/animated-beam";
import { BorderBeam } from "../magicui/border-beam";
import { MultiStepLoader, type LoadingState } from "../aceternity/multi-step-loader";
import { askBrain, cloudBrain, FREE_BRAIN_MODEL, planBrain, type WireMessage } from "@/lib/jarvis-brain";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { CATEGORIES } from "@/lib/video-director/workflows";
import { api, mediaUrl, newId, storeFile } from "@/lib/video-director/client";
import {
  cardPrompt,
  conversationText,
  cleanTeardown,
  framesFor,
  jsonFrom,
  loopShot,
  MAX_READ_FRAMES,
  MIN_READ_FRAMES,
  readRequestText,
  readSystem,
  parseReReply,
  RE_DOCTRINE,
  RE_REPLY_FORMAT,
  seenLine,
  SLOT_KINDS,
  SLOT_LABEL,
  splitLinks,
  teardownText,
  type ReTurn,
  type Teardown,
  type WatchedSource,
} from "@/lib/video-director/reverse";
import { cardPicture, contactSheet, fetchLinkVideo, loopClip, measure, stills, toJpeg, type LoadedVideo, type Measured } from "@/lib/video-director/watch";
import type { CategoryId, DirectorWorkflow, IntakeSlot, RefItem, SlotKind } from "@/lib/video-director/types";
import { CAT_ICON, FeatureRail } from "./parts";

const KEY = "video-director:reverse:v1";
const MAX_FILE = 60_000_000;

interface Item {
  id: string;
  kind: "link" | "file";
  name: string;
  platform: string;
  link?: string;
  file?: File;
  video?: LoadedVideo;
  error?: string;
}

type Phase = "idle" | "watch" | "write" | "save";

const WATCH_STEPS: LoadingState[] = [{ text: "Getting the videos" }, { text: "Finding every cut" }, { text: "Taking a frame per shot" }, { text: "Reading the frames" }];
const WRITE_STEPS: LoadingState[] = [{ text: "Writing the director's skill" }, { text: "Building the requirements screen" }, { text: "Cutting the hover loop" }, { text: "Drawing the card on your GPU" }];
const SAVE_STEPS: LoadingState[] = [{ text: "Filing the original videos" }, { text: "Filing the card and loop" }, { text: "Saving the workflow + Skill Lab v1" }];

interface Saved {
  read: Teardown | null;
  readBy: string;
  watched: WatchedSource[];
  turns: ReTurn[];
  brief: string;
  ready: boolean;
  focus: string[];
  draft: DirectorWorkflow | null;
  edited: Partial<DirectorWorkflow> | null;
  filled: string[];
  links: string;
}

const blank: Saved = { read: null, readBy: "", watched: [], turns: [], brief: "", ready: false, focus: [], draft: null, edited: null, filled: [], links: "" };

export function ReverseEngineer({ onSaved, onOpenBrief, onTest }: { onSaved: () => Promise<unknown>; onOpenBrief: (w: DirectorWorkflow) => void; onTest: (wf: string) => void }) {
  const [st, setSt] = useState<Saved>(blank);
  const [items, setItems] = useState<Item[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState(0);
  // Read by the error handlers, which would otherwise see the step from when they were made.
  const stepRef = useRef(0);
  const toStep = (n: number) => {
    stepRef.current = n;
    setStep(n);
  };
  const [detail, setDetail] = useState("");
  const [failedAt, setFailedAt] = useState<number | undefined>();
  const [err, setErr] = useState("");
  const [unseen, setUnseen] = useState("");
  const [card, setCard] = useState<{ blob?: Blob; url?: string; from?: "flux" | "frame"; note?: string; busy?: boolean }>({});
  const [loop, setLoop] = useState<{ blob?: Blob; url?: string; busy?: boolean; note?: string }>({});
  const [saved, setSaved] = useState<DirectorWorkflow | null>(null);
  const [restored, setRestored] = useState(false);
  const fileIn = useRef<HTMLInputElement>(null);

  // A long session survives a reload (not the video files — those are said to be gone).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const back = { ...blank, ...(JSON.parse(raw) as Saved) };
        setSt(back);
        setRestored(Boolean(back.watched.length));
      }
    } catch {
      /* a damaged draft is simply not restored */
    }
  }, []);
  useEffect(() => {
    try {
      const slim = { ...st, watched: st.watched.map((w) => ({ ...w, shots: w.shots.map(({ start, end }) => ({ start, end })) })) };
      localStorage.setItem(KEY, JSON.stringify(slim));
    } catch {
      /* storage full: the session still works, it just won't survive a reload */
    }
  }, [st]);

  const patch = useCallback((p: Partial<Saved> | ((s: Saved) => Partial<Saved>)) => setSt((s) => ({ ...s, ...(typeof p === "function" ? p(s) : p) })), []);

  const addLinks = () => {
    const links = splitLinks(st.links);
    if (!links.length) {
      setErr("No video link found in that. Paste a YouTube, TikTok, Instagram, Facebook or X link.");
      return;
    }
    setErr("");
    setItems((have) => {
      const known = new Set(have.map((i) => i.link));
      const add = links.filter((l) => !known.has(l.url)).map((l): Item => ({ id: newId("src"), kind: "link", name: l.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60), platform: l.label, link: l.url }));
      return [...have, ...add].slice(0, 5);
    });
    patch({ links: "" });
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const add: Item[] = [...files]
      .filter((f) => f.type.startsWith("video/"))
      .slice(0, 5)
      .map((f) => ({ id: newId("src"), kind: "file", name: f.name, platform: "Upload", file: f, ...(f.size > MAX_FILE ? { error: "Over 60 MB — it will be watched but not filed as an original." } : {}) }));
    if (!add.length) setErr("Those weren't video files.");
    setItems((have) => [...have, ...add].slice(0, 5));
  };

  // --- watch ----------------------------------------------------------------------
  const watch = async () => {
    if (!items.length) return;
    setErr("");
    setUnseen("");
    setFailedAt(undefined);
    setSaved(null);
    setPhase("watch");
    toStep(0);
    try {
      const loaded: Item[] = [];
      for (const [i, it] of items.entries()) {
        setDetail(`${i + 1} of ${items.length}: ${it.name}`);
        if (it.video) {
          loaded.push(it);
          continue;
        }
        try {
          const video = it.kind === "link" ? await fetchLinkVideo(it.link!) : { blob: it.file!, url: URL.createObjectURL(it.file!), title: it.file!.name.replace(/\.[a-z0-9]+$/i, ""), platform: "Upload" };
          loaded.push({ ...it, video, error: it.error });
        } catch (e) {
          loaded.push({ ...it, error: e instanceof Error ? e.message : "It couldn't be fetched." });
        }
      }
      setItems(loaded);
      const ok = loaded.filter((x) => x.video);
      if (!ok.length) throw Object.assign(new Error("None of the videos could be fetched. Download one on your phone and drop the file in instead."), { at: 0 });

      toStep(1);
      const measured: Measured[] = [];
      for (const [i, it] of ok.entries()) {
        setDetail(`Video ${i + 1} of ${ok.length}`);
        measured.push(await measure(it.video!.url, (p) => setDetail(`Video ${i + 1} of ${ok.length} — ${Math.round(p * 100)}%`)));
      }

      toStep(2);
      const thumbs: string[][] = [];
      for (const [i, it] of ok.entries()) {
        setDetail(`Video ${i + 1}: ${measured[i].shots.length} shots`);
        thumbs.push(await stills(it.video!.url, measured[i].shots.map((s) => s.start + (s.end - s.start) / 2), 320));
      }
      const pick = framesFor(measured.map((m) => m.shots));
      const frames: { ref: string; at: number; url: string }[] = [];
      for (const [v, plan] of pick.entries()) {
        setDetail(`Video ${v + 1}: ${plan.length} frames for the reader`);
        // The shot's own middle frame is already taken; only the extra moments are new looks.
        const mids = measured[v].shots.map((s) => Math.round((s.start + (s.end - s.start) / 2) * 100) / 100);
        const extra = plan.filter((p) => p.at !== mids[p.shot]);
        const extraPics = extra.length ? await stills(ok[v].video!.url, extra.map((p) => p.at), 320) : [];
        for (const p of plan) {
          const k = extra.indexOf(p);
          frames.push({ ref: `${v + 1}.${p.shot + 1}`, at: p.at, url: k >= 0 ? extraPics[k] : thumbs[v][p.shot] });
        }
      }
      const watched: WatchedSource[] = ok.map((it, i) => ({
        id: it.id,
        title: it.video!.title,
        platform: it.video!.platform,
        url: it.link,
        caption: it.video!.caption,
        durationSec: measured[i].durationSec,
        width: measured[i].width,
        height: measured[i].height,
        shots: measured[i].shots.map((s, j) => ({ ...s, thumb: thumbs[i][j] })),
        framesRead: pick[i].length,
      }));

      toStep(3);
      setDetail(`${frames.length} frames to the reader — ${wake.plan ? "your Claude plan first" : "a free vision model"}`);
      const r = await readFrames(watched, frames, wake.plan, setDetail);
      if (!r.teardown) {
        setUnseen(r.unseen ?? "The frames couldn't be read.");
        // Nothing was read, so nothing is claimed as watched.
        patch({ watched: watched.map((w) => ({ ...w, framesRead: 0 })), read: null, readBy: r.by, turns: [], draft: null, edited: null, focus: [] });
        throw Object.assign(new Error(r.unseen ?? "Nothing was written."), { at: 3 });
      }
      patch({ watched, read: r.teardown, readBy: r.by, turns: [], brief: "", ready: false, draft: null, edited: null, focus: [] });
      setRestored(false);
      setPhase("idle");
      void say("I've added the videos. Tell me what makes this work, then ask me what you need to know.", { watched, read: r.teardown, turns: [] });
    } catch (e) {
      setFailedAt((e as { at?: number }).at ?? stepRef.current);
      setErr(e instanceof Error ? e.message : "The videos couldn't be watched.");
      setTimeout(() => setPhase("idle"), 2400);
    }
  };

  // --- chat (the one harness) --------------------------------------------------------
  const wake = useWake();
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const [note, setNote] = useState("");
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [st.turns.length, thinking]);

  const say = async (words: string, base?: Pick<Saved, "watched" | "read" | "turns">) => {
    const s0 = base ?? st;
    if (!words.trim() || thinking || !s0.read) return;
    const mine: ReTurn = { role: "you", text: words.trim(), at: new Date().toISOString() };
    const turns = [...s0.turns, mine];
    patch({ turns });
    setText("");
    setThinking(true);
    setNote("");
    const system = [RE_DOCTRINE, teardownText(s0.read, s0.watched), `WHAT WAS ACTUALLY SEEN: ${seenLine(s0.watched)}`, st.focus.length ? `The owner marked shots ${st.focus.join(", ")} as the ones to build around.` : "", RE_REPLY_FORMAT].filter(Boolean).join("\n\n");
    const history: WireMessage[] = turns.slice(-20).map((t) => ({ role: t.role === "you" ? "user" : "assistant", content: t.text }));
    try {
      const answer = await askBrain({
        model: FREE_BRAIN_MODEL,
        prefer: "plan",
        planReachable: wake.plan,
        onNote: setNote,
        plan: planBrain({ system, messages: history, raw: true, timeoutMs: 240_000 }),
        cloud: cloudBrain({ body: { system, raw: true }, messages: history, timeoutMs: 180_000 }),
      });
      const reply = parseReReply(String(answer.text ?? ""));
      const body = [reply.say, ...reply.questions.map((q) => `• ${q}`)].filter(Boolean).join("\n\n") || "(The agent answered with nothing to say.)";
      patch((s) => ({ turns: [...s.turns, { role: "agent", text: body, at: new Date().toISOString() }], ready: s.ready || reply.ready, brief: reply.brief || s.brief }));
      if (answer.note) setNote(answer.note);
    } catch (e) {
      patch((s) => ({ turns: [...s.turns, { role: "agent", text: `I couldn't answer: ${e instanceof Error ? e.message : "no brain answered."}`, at: new Date().toISOString() }] }));
    } finally {
      setThinking(false);
    }
  };

  // --- write --------------------------------------------------------------------------
  const write = async () => {
    if (!st.read) return;
    setErr("");
    setSaved(null);
    setFailedAt(undefined);
    setPhase("write");
    toStep(0);
    setDetail("The agent is writing from the teardown and your conversation");
    try {
      const slim = st.watched.map((w) => ({ ...w, shots: w.shots.map(({ start, end }) => ({ start, end })) }));
      const r = await api.reverse<{ workflow: DirectorWorkflow; filled: string[]; by: string }>({ action: "write", sources: slim, teardown: st.read, conversation: conversationText(st.turns), brief: st.brief, focus: st.focus });
      toStep(1);
      patch({ draft: r.workflow, edited: { name: r.workflow.name, tagline: r.workflow.tagline, cta: r.workflow.cta, category: r.workflow.category, intake: r.workflow.intake, skill: r.workflow.skill }, filled: r.by === "ai" ? r.filled : r.filled.length ? r.filled : ["everything"] });
      await new Promise((res) => setTimeout(res, 300));
      toStep(2);
      await makeLoop();
      toStep(3);
      await makeCard(r.workflow.name);
      setPhase("idle");
    } catch (e) {
      setFailedAt(stepRef.current);
      setErr(e instanceof Error ? e.message : "The workflow couldn't be written.");
      setTimeout(() => setPhase("idle"), 2400);
    }
  };

  const videoFor = (sourceIndex: number) => items.find((i) => i.id === st.watched[sourceIndex]?.id)?.video;

  const makeLoop = async () => {
    const shot = loopShot(st.watched, st.focus);
    const v = shot ? videoFor(shot.source) : undefined;
    if (!shot || !v) {
      setLoop({ note: "No video file in this session to cut a loop from (re-add the video to get one)." });
      return;
    }
    setLoop({ busy: true });
    setDetail(`Recording ${(shot.end - shot.start).toFixed(1)}s from shot ${shot.source + 1}`);
    try {
      const blob = await loopClip(v.url, shot.start, shot.end);
      setLoop(blob ? { blob, url: URL.createObjectURL(blob) } : { note: "This browser can't record a loop — the card stays still." });
    } catch (e) {
      setLoop({ note: e instanceof Error ? e.message : "The loop couldn't be cut." });
    }
  };

  const bestFrame = () => {
    for (const ref of st.focus) {
      const [a, b] = ref.split(".").map(Number);
      const t = st.watched[a - 1]?.shots[b - 1]?.thumb;
      if (t) return t;
    }
    const first = st.watched[0];
    if (!first) return undefined;
    const long = [...first.shots].sort((x, y) => y.end - y.start - (x.end - x.start))[0];
    return long?.thumb ?? first.shots.find((s) => s.thumb)?.thumb;
  };

  const makeCard = async (name: string) => {
    setCard({ busy: true, note: "Asking your GPU for the card picture…" });
    const frame = bestFrame();
    try {
      const blob = await cardPicture(cardPrompt(name, st.read), frame, (n) => {
        setDetail(n);
        setCard((c) => ({ ...c, note: n }));
      });
      setCard({ blob, url: URL.createObjectURL(blob), from: "flux", note: "Drawn free on your GPU with Flux 2 Klein." });
    } catch (e) {
      if (frame) {
        const blob = await toJpeg(frame);
        setCard({ blob, url: URL.createObjectURL(blob), from: "frame", note: `${e instanceof Error ? e.message : "The GPU picture failed"} Using a frame from the video for now — press Redraw when the renderer is running.` });
      } else setCard({ note: e instanceof Error ? e.message : "No card picture yet." });
    }
  };

  // --- save ----------------------------------------------------------------------------
  const save = async () => {
    const d = st.draft;
    if (!d || !st.edited) return;
    setErr("");
    setFailedAt(undefined);
    setPhase("save");
    toStep(0);
    try {
      const refs: RefItem[] = [];
      for (const [i, w] of st.watched.entries()) {
        const v = videoFor(i);
        const thumb = w.shots.find((s) => s.thumb)?.thumb;
        const base: RefItem = { id: newId("ref"), name: (w.title || `Original ${i + 1}`).slice(0, 80), kind: "video", role: "inspiration", ...(thumb && thumb.length < 80_000 ? { thumb } : {}), ...(w.url ? { note: w.url } : {}) };
        if (v && v.blob.size <= MAX_FILE) {
          setDetail(`Original ${i + 1} of ${st.watched.length}`);
          const ext = v.blob.type.includes("webm") ? "webm" : "mp4";
          base.key = await storeFile("lab", `${d.id}/originals`, `source-${i + 1}.${ext}`, v.blob);
        }
        refs.push(base);
      }
      toStep(1);
      const image = card.blob ? mediaUrl(await storeFile("lab", d.id, "card.jpg", card.blob)) : undefined;
      const preview = loop.blob ? mediaUrl(await storeFile("lab", d.id, "loop.webm", loop.blob)) : undefined;
      const gallery: string[] = [];
      const frames = st.watched.flatMap((w) => w.shots.map((s) => s.thumb).filter((t): t is string => Boolean(t))).slice(0, 4);
      for (const [i, f] of frames.entries()) gallery.push(mediaUrl(await storeFile("lab", d.id, `still-${i + 1}.jpg`, await toJpeg(f))));
      toStep(2);
      const r = await api.reverse<{ workflow: DirectorWorkflow }>({ action: "save", draft: d, edited: st.edited, image, preview, gallery, refs });
      await onSaved();
      setSaved(r.workflow);
      setPhase("idle");
    } catch (e) {
      setFailedAt(stepRef.current);
      setErr(e instanceof Error ? e.message : "It couldn't be saved.");
      setTimeout(() => setPhase("idle"), 2400);
    }
  };

  const startOver = () => {
    setSt(blank);
    setItems([]);
    setCard({});
    setLoop({});
    setSaved(null);
    setErr("");
    setUnseen("");
    setRestored(false);
  };

  const edited = st.edited;
  const setEdited = (p: Partial<DirectorWorkflow>) => patch((s) => ({ edited: { ...(s.edited ?? {}), ...p } }));
  const steps = phase === "watch" ? WATCH_STEPS : phase === "write" ? WRITE_STEPS : SAVE_STEPS;
  const busy = phase !== "idle";
  const toggleFocus = (ref: string) => patch((s) => ({ focus: s.focus.includes(ref) ? s.focus.filter((x) => x !== ref) : [...s.focus, ref].slice(-6) }));
  const shotNote = (ref: string) => st.read?.shots.find((x) => x.ref === ref);
  const stage = saved ? 4 : st.draft ? 3 : st.read ? 2 : items.length ? 1 : 0;

  return (
    <div className="vd-re">
      <h1 className="vd-h2">
        <span className="vd-grad-text">Reverse </span>
        <span className="vd-pink-text">Engineer</span>
      </h1>
      <p className="vd-sub">Paste a video you love. The agent watches it, talks it through with you, and builds a new workflow for this app — its director, its requirements screen and its card.</p>

      <FeatureRail
        page="reverse"
        items={[
          { icon: Link2, label: "Paste any video link", line: "YouTube, TikTok, Instagram, Facebook, X — or a file", onClick: () => document.getElementById("vd-re-links")?.focus() },
          { icon: ScanSearch, label: "Watched for real", line: "Every cut found, a frame per shot read" },
          { icon: MessageSquareText, label: "Talk it through", line: "The agent asks what you want before writing" },
          { icon: Wand2, label: "A whole workflow", line: "Skill, requirements screen and card, then tested" },
        ]}
      />

      <Flow items={items} watched={st.watched} agentState={phase === "watch" || thinking ? "working" : st.read ? "ready" : "idle"} card={saved ?? (st.draft && edited ? { ...st.draft, ...edited } : null)} cardImage={card.url ?? (saved ? saved.image : undefined)} stage={stage} />

      {restored && <p className="vd-warnbox" style={{ marginTop: 18 }}>Picked up where you left off. The video files aren&apos;t kept after a reload — add them again to cut a hover loop or file them as originals.</p>}

      <section className="vd-block" aria-labelledby="vd-re-src">
        <h3 id="vd-re-src">
          <span>1 · The videos</span>
          {(st.read || items.length > 0) && (
            <button type="button" className="vd-btn" onClick={startOver} disabled={busy}>
              Start over
            </button>
          )}
        </h3>
        <div className="vd-re-add">
          <div className="vd-box">
            <label htmlFor="vd-re-links" className="sr-only">Video links</label>
            <textarea id="vd-re-links" rows={2} value={st.links} onChange={(e) => patch({ links: e.target.value.slice(0, 3000) })} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), addLinks())} placeholder="Paste up to 5 links — several videos of one style teach the pattern they share" />
          </div>
          <div className="vd-act-row">
            <button type="button" className="vd-btn solid" onClick={addLinks} disabled={!st.links.trim() || items.length >= 5}>
              <Link2 size={16} aria-hidden /> Add links
            </button>
            <button type="button" className="vd-btn" onClick={() => fileIn.current?.click()} disabled={items.length >= 5}>
              <Upload size={16} aria-hidden /> Add video files
            </button>
            <input ref={fileIn} type="file" accept="video/*" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
          </div>
        </div>
        {items.length > 0 && (
          <div className="vd-list" style={{ marginTop: 14 }}>
            {items.map((it, i) => (
              <div key={it.id} className="vd-row">
                <span className="vd-ph">{it.kind === "link" ? <Link2 size={22} aria-hidden /> : <FileVideo size={22} aria-hidden />}</span>
                <div className="vd-row-main">
                  <b>
                    {i + 1}. {it.video?.title || it.name}
                  </b>
                  <span>{it.error ? <em className="vd-note" style={{ fontStyle: "normal" }}>{it.error}</em> : it.video ? `${it.video.platform} · fetched` : `${it.platform} · waiting to be watched`}</span>
                </div>
                <button type="button" className="vd-btn" aria-label={`Remove ${it.name}`} disabled={busy} onClick={() => setItems((have) => have.filter((x) => x.id !== it.id))}>
                  <X size={16} aria-hidden /> Remove
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="vd-act-row" style={{ marginTop: 16 }}>
          <button type="button" className="vd-cta" data-primary disabled={!items.length || busy} onClick={() => void watch()}>
            {phase === "watch" ? <Loader2 size={18} className="vd-spin" aria-hidden /> : <ScanSearch size={18} aria-hidden />} {st.read ? "Watch again" : `Watch ${items.length > 1 ? "them" : "it"}`}
          </button>
          <span className="vd-status">Fetched by the shared link downloader, cut and read in this browser. Nothing is posted anywhere.</span>
        </div>
        {busy && (
          <MultiStepLoader loading loadingStates={steps.map((s, i) => (i === step ? { ...s, detail } : s))} value={step} failed={failedAt} />
        )}
        {err && <p className="vd-note" role="alert" style={{ marginTop: 12 }}>{err}</p>}
        {unseen && !err && <p className="vd-warnbox" style={{ marginTop: 12 }}>{unseen}</p>}
      </section>

      {st.read && st.watched.length > 0 && (
        <p className="vd-re-seen" data-honest>
          <Check size={16} aria-hidden /> {seenLine(st.watched)}
          {st.readBy ? ` · read by ${st.readBy}` : ""}
        </p>
      )}

      {st.read && (
        <div className="vd-re-split">
          <section className="vd-chat vd-re-chat" aria-label="Talk it through with the reverse engineer">
            <header className="vd-re-chat-head">
              <ScanSearch size={18} aria-hidden /> 2 · Talk it through
              {st.ready && <span className="vd-badge validated">Ready to write</span>}
            </header>
            <div className="vd-chat-log" ref={log}>
              {st.turns.map((t, i) => (
                <div key={`${t.at}-${i}`} className={`vd-turn ${t.role === "you" ? "you" : "director"}`}>
                  {t.role === "agent" && (
                    <header>
                      <ScanSearch size={16} aria-hidden /> Reverse engineer
                    </header>
                  )}
                  {t.role === "agent" && t.text.trimStart().startsWith("{") ? parseReReply(t.text).say || t.text : t.text}
                </div>
              ))}
              {thinking && (
                <div className="vd-turn director">
                  <span className="vd-thinking">
                    <i />
                    <i />
                    <i /> Thinking…
                  </span>
                </div>
              )}
              {note && <p className="vd-note">{note}</p>}
            </div>
            <div className="vd-pills" style={{ justifyContent: "flex-start", margin: "0 16px 10px" }}>
              {["Keep the structure, swap in my face", "It's for my product ads", "Make it 9:16, about 30 seconds", "Just copy the look, not the story"].map((p) => (
                <button key={p} type="button" className="vd-pill" onClick={() => setText(p)}>
                  {p}
                </button>
              ))}
            </div>
            <form
              className="vd-chat-box"
              onSubmit={(e) => {
                e.preventDefault();
                void say(text);
              }}
            >
              <label htmlFor="vd-re-chat" className="sr-only">Message the reverse engineer</label>
              <textarea id="vd-re-chat" rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), void say(text))} placeholder="What do you want to make with this?" />
              <button type="submit" className="vd-cta" data-primary disabled={thinking || !text.trim()}>
                {thinking ? <Loader2 size={18} className="vd-spin" aria-hidden /> : <Send size={18} aria-hidden />} Send
              </button>
            </form>
            <p className="vd-status" style={{ margin: "0 18px 14px" }}>
              <Cpu size={15} aria-hidden /> Jarvis chat harness · {wake.plan ? "your Claude plan (PC), free model as backup" : "a free model (your PC's Claude isn't reachable)"}
            </p>
          </section>

          <section className="vd-re-tear" aria-label="What the agent saw">
            <div className="vd-block" style={{ marginTop: 0 }}>
              <h3>What it saw</h3>
              <dl className="vd-re-dl">
                <dt>Format</dt>
                <dd>{st.read.format}</dd>
                {st.read.hook && (<><dt>Hook</dt><dd>{st.read.hook}</dd></>)}
                {st.read.pacing && (<><dt>Pacing</dt><dd>{st.read.pacing}</dd></>)}
                {st.read.look && (<><dt>Look</dt><dd>{st.read.look}</dd></>)}
                {st.read.sound && (<><dt>Sound</dt><dd>{st.read.sound} <em className="vd-re-inferred">inferred from frames — not heard</em></dd></>)}
                {st.read.pattern && (<><dt>Shared pattern</dt><dd>{st.read.pattern}</dd></>)}
              </dl>
              {st.read.whatMakesItWork.length > 0 && (
                <>
                  <h4 className="vd-re-h4">What makes it work</h4>
                  <ul className="vd-re-ul">{st.read.whatMakesItWork.map((x) => <li key={x}>{x}</li>)}</ul>
                </>
              )}
              {st.read.camera.length > 0 && (
                <>
                  <h4 className="vd-re-h4">Camera rules</h4>
                  <ul className="vd-re-ul">{st.read.camera.map((x) => <li key={x}>{x}</li>)}</ul>
                </>
              )}
            </div>
            <div className="vd-block">
              <h3>
                Shot by shot
                <span className="vd-status">{st.focus.length ? `${st.focus.length} marked to build around` : "Tap shots to build the workflow around them"}</span>
              </h3>
              {st.watched.map((w, v) => (
                <div key={w.id} className="vd-re-src">
                  <div className="vd-re-src-head">
                    <b>{v + 1}. {w.title || "Untitled"}</b>
                    <span>{w.platform} · {Math.round(w.durationSec)}s · {w.width > w.height ? "horizontal" : w.width === w.height ? "square" : "vertical"} · {w.shots.length} shots, {(w.durationSec / Math.max(1, w.shots.length)).toFixed(1)}s average</span>
                  </div>
                  <div className="vd-re-strip" role="list">
                    {w.shots.map((s, j) => {
                      const ref = `${v + 1}.${j + 1}`;
                      const n = shotNote(ref);
                      const on = st.focus.includes(ref);
                      return (
                        <button key={ref} type="button" role="listitem" className="vd-re-shot" aria-pressed={on} style={{ flexBasis: `${Math.max(132, Math.min(260, (s.end - s.start) * 46))}px` }} onClick={() => toggleFocus(ref)} title={n ? [n.framing, n.move, n.action].filter(Boolean).join(" · ") : `Shot ${ref}`}>
                          <span className="vd-re-shot-img">{s.thumb ? <img src={s.thumb} alt={`Shot ${ref}`} loading="lazy" /> : <i>no frame after reload</i>}</span>
                          <span className="vd-re-shot-meta">
                            <b>{ref}</b> {(s.end - s.start).toFixed(1)}s{on ? " · marked" : ""}
                          </span>
                          {n && <span className="vd-re-shot-note">{[n.framing, n.move].filter(Boolean).join(" · ") || n.action}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="vd-act-row" style={{ marginTop: 18 }}>
              <button type="button" className="vd-cta" data-primary disabled={busy || thinking} onClick={() => void write()}>
                {phase === "write" ? <Loader2 size={18} className="vd-spin" aria-hidden /> : <Wand2 size={18} aria-hidden />} {st.draft ? "Write it again" : "Write the workflow"}
              </button>
              <span className="vd-status">{st.ready ? "The agent has what it needs." : "You can write it now, or answer the agent first."}</span>
            </div>
          </section>
        </div>
      )}

      {st.draft && edited && (
        <section className="vd-block vd-re-draft" aria-labelledby="vd-re-draft-h">
          <h3 id="vd-re-draft-h">
            <span>3 · Your new workflow</span>
            {st.filled.length > 0 && <span className="vd-badge below-bar">Filled from the nearest starter: {st.filled.join(", ")}</span>}
          </h3>

          <div className="vd-re-draft-grid">
            <div>
              <CardPreview name={edited.name ?? st.draft.name} category={(edited.category ?? st.draft.category) as CategoryId} image={card.url ?? st.draft.image} loop={loop.url} building={!saved} />
              <p className="vd-status" style={{ marginTop: 10 }}>{card.busy ? <Loader2 size={15} className="vd-spin" aria-hidden /> : <Sparkles size={15} aria-hidden />} {card.note ?? "No card picture yet."}</p>
              <p className="vd-status">{loop.busy ? "Cutting the hover loop…" : loop.url ? "Hover the card: a loop cut from the original plays." : loop.note ?? ""}</p>
              <div className="vd-act-row" style={{ marginTop: 10 }}>
                <button type="button" className="vd-btn" disabled={card.busy || busy} onClick={() => void makeCard(edited.name ?? st.draft!.name)}>
                  <Sparkles size={15} aria-hidden /> Redraw the card
                </button>
                <button type="button" className="vd-btn" disabled={loop.busy || busy} onClick={() => void makeLoop()}>
                  <FileVideo size={15} aria-hidden /> Recut the loop
                </button>
              </div>
            </div>

            <div className="vd-form" style={{ padding: 0, overflow: "visible" }}>
              <Field label="Name" id="vd-re-name">
                <input id="vd-re-name" value={edited.name ?? ""} onChange={(e) => setEdited({ name: e.target.value.slice(0, 48) })} />
              </Field>
              <Field label="One line on the card's sheet" id="vd-re-tag">
                <input id="vd-re-tag" value={edited.tagline ?? ""} onChange={(e) => setEdited({ tagline: e.target.value.slice(0, 90) })} />
              </Field>
              <div className="vd-re-two">
                <Field label="Button" id="vd-re-cta">
                  <input id="vd-re-cta" value={edited.cta ?? ""} onChange={(e) => setEdited({ cta: e.target.value.slice(0, 40) })} />
                </Field>
                <div>
                  <label className="vd-field-label" htmlFor="vd-re-cat">Quick Starts group</label>
                  <select id="vd-re-cat" className="vd-select" style={{ width: "100%", minHeight: 52 }} value={edited.category} onChange={(e) => setEdited({ category: e.target.value as CategoryId })}>
                    {CATEGORIES.filter((c) => c.id !== "custom").map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          <h4 className="vd-re-h4" style={{ marginTop: 26 }}>The requirements screen</h4>
          <p className="vd-sub" style={{ marginTop: 0 }}>What people fill in before the director starts. Edit on the left, see it on the right.</p>
          <div className="vd-re-req">
            <IntakeEditor slots={edited.intake ?? []} onChange={(intake) => setEdited({ intake })} />
            <IntakePreview name={edited.name ?? ""} cta={edited.cta ?? ""} slots={edited.intake ?? []} />
          </div>

          <h4 className="vd-re-h4" style={{ marginTop: 26 }}>The director&apos;s system prompt</h4>
          <div className="vd-box">
            <label htmlFor="vd-re-sys" className="sr-only">System prompt</label>
            <textarea id="vd-re-sys" style={{ minHeight: 220 }} value={edited.skill?.systemPrompt ?? ""} onChange={(e) => setEdited({ skill: { ...(edited.skill ?? st.draft!.skill), systemPrompt: e.target.value.slice(0, 4000) } })} />
          </div>
          <div className="vd-re-skill">
            <div>
              <b>Method</b>
              <ol>{st.draft.skill.method.map((m) => <li key={m}>{m}</li>)}</ol>
            </div>
            <div>
              <b>H3 strategy</b>
              <p>{st.draft.skill.h3.form === "ref2va" ? "Reference pictures" : "First/last frames"} · {st.draft.skill.h3.shotSec[0]}–{st.draft.skill.h3.shotSec[1]}s clips · {st.draft.skill.h3.aspect}</p>
              <p className="vd-re-mono">{st.draft.skill.h3.template}</p>
              <b>Breaks it on H3</b>
              <ul>{st.draft.skill.h3.avoid.map((a) => <li key={a}>{a}</li>)}</ul>
            </div>
            <div>
              <b>Scorecard (what a 10 looks like)</b>
              <ul>{st.draft.skill.rubric.slice(0, 8).map((r) => <li key={r.id}><em>{r.id}</em> — {r.look}</li>)}</ul>
              <b>Test concept</b>
              <p>{st.draft.skill.testConcept}</p>
            </div>
          </div>

          <div className="vd-act-row" style={{ marginTop: 22, alignItems: "center" }}>
            <button type="button" className="vd-cta" data-primary disabled={busy || card.busy || loop.busy} onClick={() => void save()}>
              {phase === "save" ? <Loader2 size={18} className="vd-spin" aria-hidden /> : <Save size={18} aria-hidden />} {saved ? "Save changes" : "Save to Quick Starts"}
            </button>
            <span className="vd-status">Saved beside the 22 starters, with the originals in its Skill Lab folder as v1.</span>
          </div>
          {saved && (
            <div className="vd-act" role="status">
              <b>
                <Check size={16} aria-hidden /> {saved.name} is on your Quick Starts and in Skill Lab.
              </b>
              <p>Prove it on H3 before you rely on it — one test is a real render on your GPU, scored frame by frame.</p>
              <div className="vd-act-row">
                <button type="button" className="vd-btn solid" onClick={() => onTest(saved.id)}>
                  <FlaskConical size={16} aria-hidden /> Run a test attempt
                </button>
                <button type="button" className="vd-btn" onClick={() => onOpenBrief(saved)}>
                  <Wand2 size={16} aria-hidden /> Open its brief
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * The frames → the teardown, through the one Jarvis harness: the owner's Claude
 * plan on the PC first (free, sees pictures), a free vision model when it can't.
 * Fewer than MIN_READ_FRAMES frames, or an answer that says too little, gives NO
 * teardown — and says so — rather than a guess.
 */
async function readFrames(sources: WatchedSource[], frames: { ref: string; at: number; url: string }[], planReachable: boolean, onNote: (s: string) => void): Promise<{ teardown: Teardown | null; read: number; by: string; unseen?: string }> {
  const pics = frames.slice(0, MAX_READ_FRAMES);
  if (pics.length < MIN_READ_FRAMES) return { teardown: null, read: 0, by: "", unseen: `Only ${pics.length} frame${pics.length === 1 ? "" : "s"} could be taken — at least ${MIN_READ_FRAMES} are needed to say anything true about the video.` };
  const system = readSystem(sources.length);
  const sheet = await contactSheet(pics);
  const order = pics.map((f, k) => `tile ${k + 1} = shot ${f.ref} at ${f.at.toFixed(1)}s`).join("; ");
  const text = `${readRequestText(sources)}\n\nThe picture is a contact sheet of ${pics.length} key frames, left to right, top to bottom, each labelled: ${order}.`;
  const messages = [{ role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: sheet } }] }] as WireMessage[];
  let reader = "";
  try {
    const answer = await askBrain({
      model: FREE_BRAIN_MODEL,
      prefer: "plan",
      planReachable,
      onNote,
      plan: planBrain({ system, messages, raw: true, timeoutMs: 240_000 }),
      // This app's own route: the shared cloud route gives a whole ladder 50 s, too short to look at a picture.
      cloud: cloudBrain({ url: "/api/video-director/reverse", body: { action: "read", videos: sources.length, text, sheet }, timeoutMs: 250_000, read: (d) => ((reader = String(d.model ?? "")), { text: String(d.text ?? "") }) }),
    });
    const by = answer.brain === "plan" ? "your Claude plan (PC)" : `a free vision model (${reader || FREE_BRAIN_MODEL})`;
    const teardown = cleanTeardown(jsonFrom(String(answer.text ?? "")));
    if (!teardown) return { teardown: null, read: pics.length, by, unseen: `${by} looked but didn't say enough to trust. Nothing was written — watch again, or add another video.` };
    return { teardown, read: pics.length, by };
  } catch (e) {
    return { teardown: null, read: 0, by: "", unseen: `No brain could read the frames: ${e instanceof Error ? e.message : "it didn't answer."} Nothing was written.` };
  }
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="vd-field-label" htmlFor={id}>{label}</label>
      <div className="vd-box">{children}</div>
    </div>
  );
}

/** Sources → the agent → the card, with Magic UI beams between them. The page's standout. */
function Flow({ items, watched, agentState, card, cardImage, stage }: { items: Item[]; watched: WatchedSource[]; agentState: "idle" | "working" | "ready"; card: DirectorWorkflow | null; cardImage?: string; stage: number }) {
  const box = useRef<HTMLDivElement>(null);
  const agent = useRef<HTMLDivElement>(null);
  const out = useRef<HTMLDivElement>(null);
  const r0 = useRef<HTMLDivElement>(null);
  const r1 = useRef<HTMLDivElement>(null);
  const r2 = useRef<HTMLDivElement>(null);
  const r3 = useRef<HTMLDivElement>(null);
  const r4 = useRef<HTMLDivElement>(null);
  const refs = [r0, r1, r2, r3, r4];
  const n = Math.max(1, Math.min(5, Math.max(items.length, watched.length)));
  const label = (i: number) => watched[i]?.title || items[i]?.video?.title || items[i]?.name || (i === 0 ? "Your video" : `Video ${i + 1}`);
  const thumb = (i: number) => watched[i]?.shots.find((s) => s.thumb)?.thumb;
  const STAGES = ["Add videos", "Watch", "Talk it through", "Edit the workflow", "Saved"];
  return (
    <section className="vd-re-flow" ref={box} data-standout data-component="@magicui/animated-beam" aria-label="How a video becomes a workflow">
      <div className="vd-re-col">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} ref={refs[i]} className={`vd-re-node src${items[i] || watched[i] ? " on" : ""}`}>
            {thumb(i) ? <img src={thumb(i)} alt="" /> : <Link2 size={20} aria-hidden />}
            <span>{label(i)}</span>
          </div>
        ))}
      </div>
      <div ref={agent} className={`vd-re-node agent ${agentState}`}>
        <ScanSearch size={30} aria-hidden />
        <b>Reverse engineer</b>
        <span>{agentState === "working" ? "Working…" : agentState === "ready" ? "Watched — talk to it" : "Waiting for a video"}</span>
      </div>
      <div ref={out} className={`vd-re-node out${card ? " on" : ""}`}>
        {card ? (
          <>
            <img src={cardImage ?? card.image} alt="" />
            <span>{card.name}</span>
          </>
        ) : (
          <>
            <Wand2 size={22} aria-hidden />
            <span>New workflow card</span>
          </>
        )}
      </div>
      {Array.from({ length: n }, (_, i) => (
        <AnimatedBeam key={i} containerRef={box} fromRef={refs[i]} toRef={agent} curvature={(i - (n - 1) / 2) * -28} pathColor="#ffffff" pathOpacity={0.12} gradientStartColor="#ffcbef" gradientStopColor="#fb23c2" duration={5 + i * 0.4} />
      ))}
      <AnimatedBeam containerRef={box} fromRef={agent} toRef={out} pathColor="#ffffff" pathOpacity={0.12} gradientStartColor="#fb23c2" gradientStopColor="#7b5cff" duration={4.5} />
      <ol className="vd-re-stages" aria-label="Progress">
        {STAGES.map((s, i) => (
          <li key={s} data-state={i < stage ? "done" : i === stage ? "now" : "next"}>
            {i < stage ? <Check size={14} aria-hidden /> : <i>{i + 1}</i>} {s}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The Quick Starts card as it will look — loop on hover, a Border Beam while it is still being built. */
export function CardPreview({ name, category, image, loop, building }: { name: string; category: CategoryId; image: string; loop?: string; building?: boolean }) {
  const Icon = CAT_ICON[category] ?? CAT_ICON.custom;
  return (
    <div className="vd-re-cardwrap" data-component={building ? "@magicui/border-beam" : undefined}>
      <div className="vd-card vd-re-card" tabIndex={0} aria-label={`${name} card preview`}>
        <img className="vd-card-bg" src={image} alt="" aria-hidden />
        <div className="vd-card-glass">
          <div className="vd-card-media">
            <HoverMedia image={image} loop={loop} />
            <span className="vd-card-badge">Yours</span>
          </div>
          <div className="vd-card-label">
            <Icon size={18} aria-hidden />
            <em>{name || "Untitled workflow"}</em>
          </div>
        </div>
      </div>
      {building && <BorderBeam size={120} duration={7} colorFrom="#FFCBEF" colorTo="#FB23C2" />}
    </div>
  );
}

/** A still that plays its muted loop while hovered or focused (never under reduced motion). */
export function HoverMedia({ image, loop }: { image: string; loop?: string }) {
  const v = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = v.current?.closest(".vd-card");
    if (!el || !loop) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) return;
    const go = () => {
      setOn(true);
      void v.current?.play().catch(() => undefined);
    };
    const stop = () => {
      setOn(false);
      v.current?.pause();
    };
    el.addEventListener("mouseenter", go);
    el.addEventListener("focusin", go);
    el.addEventListener("mouseleave", stop);
    el.addEventListener("focusout", stop);
    return () => {
      el.removeEventListener("mouseenter", go);
      el.removeEventListener("focusin", go);
      el.removeEventListener("mouseleave", stop);
      el.removeEventListener("focusout", stop);
    };
  }, [loop]);
  return (
    <>
      <img src={image} alt="" loading="lazy" />
      {loop && <video ref={v} className="vd-card-loop" data-on={on} src={loop} muted loop playsInline preload="none" aria-hidden />}
    </>
  );
}

function IntakeEditor({ slots, onChange }: { slots: IntakeSlot[]; onChange: (s: IntakeSlot[]) => void }) {
  const set = (i: number, p: Partial<IntakeSlot>) => onChange(slots.map((s, k) => (k === i ? { ...s, ...p } : s)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= slots.length) return;
    const next = [...slots];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const [adding, setAdding] = useState<SlotKind>("story");
  return (
    <div className="vd-list">
      {slots.map((s, i) => (
        <div key={`${s.kind}-${i}`} className="vd-re-slot">
          <div className="vd-re-slot-top">
            <select className="vd-select" aria-label={`Field ${i + 1} kind`} value={s.kind} onChange={(e) => set(i, { kind: e.target.value as SlotKind, ...(e.target.value === "vibe" ? { choices: s.choices?.length ? s.choices : ["Bold", "Calm", "Dark", "Bright"] } : { choices: undefined }) })}>
              {SLOT_KINDS.map((k) => (
                <option key={k} value={k}>{SLOT_LABEL[k]}</option>
              ))}
            </select>
            <label className="vd-re-check">
              <input type="checkbox" checked={Boolean(s.optional)} onChange={(e) => set(i, { optional: e.target.checked || undefined })} /> Optional
            </label>
            <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              <button type="button" className="vd-btn" aria-label={`Move field ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} aria-hidden /></button>
              <button type="button" className="vd-btn" aria-label={`Move field ${i + 1} down`} disabled={i === slots.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} aria-hidden /></button>
              <button type="button" className="vd-btn danger" aria-label={`Remove field ${i + 1}`} disabled={slots.length <= 2} onClick={() => onChange(slots.filter((_, k) => k !== i))}><Trash2 size={16} aria-hidden /></button>
            </span>
          </div>
          <div className="vd-box"><input aria-label={`Field ${i + 1} label`} value={s.label} onChange={(e) => set(i, { label: e.target.value.slice(0, 60) })} placeholder="Label" /></div>
          <div className="vd-box"><input aria-label={`Field ${i + 1} hint`} value={s.hint ?? ""} onChange={(e) => set(i, { hint: e.target.value.slice(0, 140) || undefined })} placeholder="One-line hint people see" /></div>
          {s.kind === "vibe" && (
            <div className="vd-box"><input aria-label={`Field ${i + 1} choices`} value={(s.choices ?? []).join(", ")} onChange={(e) => set(i, { choices: e.target.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8) })} placeholder="Chips, comma separated" /></div>
          )}
        </div>
      ))}
      {slots.length < 6 && (
        <div className="vd-act-row">
          <select className="vd-select" aria-label="Kind of field to add" value={adding} onChange={(e) => setAdding(e.target.value as SlotKind)}>
            {SLOT_KINDS.map((k) => (
              <option key={k} value={k}>{SLOT_LABEL[k]}</option>
            ))}
          </select>
          <button type="button" className="vd-btn" onClick={() => onChange([...slots, { kind: adding, label: SLOT_LABEL[adding], ...(adding === "vibe" ? { choices: ["Bold", "Calm", "Dark", "Bright"] } : {}) }])}>
            <Plus size={16} aria-hidden /> Add a field
          </button>
        </div>
      )}
    </div>
  );
}

/** The brief sheet's form side, drawn from the slots — exactly what people will see. */
function IntakePreview({ name, cta, slots }: { name: string; cta: string; slots: IntakeSlot[] }) {
  const pic = (k: SlotKind) => ["cast", "product", "style", "location", "footage", "song"].includes(k);
  return (
    <div className="vd-modal-right vd-re-sheet" aria-label="Requirements screen preview">
      <div className="vd-form">
        <p className="vd-re-sheet-title">{name || "Your workflow"}</p>
        {slots.map((s, i) => (
          <div key={`${s.kind}-${i}`}>
            <div className="vd-field-label">
              {s.label || SLOT_LABEL[s.kind]} {s.optional && <small>optional</small>}
            </div>
            {s.kind === "vibe" ? (
              <div className="vd-slot-row">{(s.choices ?? []).map((c) => <span key={c} className="vd-chip">{c}</span>)}</div>
            ) : pic(s.kind) ? (
              <div className="vd-slot-row">
                <span className="vd-slot-add"><Plus size={20} aria-hidden /> {s.kind === "cast" ? "Add a character" : s.kind === "song" ? "Add the song" : "Add"}</span>
                {s.hint && <span className="vd-status" style={{ alignSelf: "center", maxWidth: 220 }}>{s.hint}</span>}
              </div>
            ) : (
              <div className="vd-box"><div className="vd-re-ph">{s.hint || `Describe the ${SLOT_LABEL[s.kind].toLowerCase()}…`}</div></div>
            )}
          </div>
        ))}
      </div>
      <div className="vd-modal-foot">
        <span className="vd-cta" style={{ width: "100%" }}>{cta || "Direct my video"}</span>
      </div>
    </div>
  );
}
