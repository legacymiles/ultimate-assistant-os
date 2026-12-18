"use client";

// Reverse Engineer — paste links (or drop files) → the videos are WATCHED
// (real cut detection, a key frame per shot, a vision read) → the reverse
// engineer agent talks it through in the one chat harness → a full workflow is
// written (system prompt, method, H3 strategy, scorecard), its requirements
// screen is edited live, its card is drawn free on the GPU with a hover loop cut
// from the source, and it is saved beside the starters with v1 in Skill Lab.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, Cpu, FileVideo, FlaskConical, Link2, Loader2, MessageSquareText, Plus, Save, ScanSearch, Send, Sparkles, Trash2, Upload, Wand2, X } from "lucide-react";
import { AnimatedBeam } from "../magicui/animated-beam";
import { BorderBeam } from "../magicui/border-beam";
import { MultiStepLoader, type LoadingState } from "../aceternity/multi-step-loader";
import { askBrain, cloudBrain, FREE_BRAIN_MODEL, planBrain, type WireMessage } from "@/lib/jarvis-brain";
import { useWake } from "@/lib/jarvis-chat/useWake";
import { useChatModel } from "@/lib/new-jarvis/useChatModel";
import { ModelPicker } from "../new-jarvis/ModelPicker";
import { CATEGORIES } from "@/lib/video-director/workflows";
import { api, mediaUrl, newId, storeFile } from "@/lib/video-director/client";
import {
  cardPrompt,
  conversationText,
  cleanTeardown,
  DEFAULT_BRIEF,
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
  shotsFromTeardown,
  SLOT_KINDS,
  SLOT_LABEL,
  splitLinks,
  teardownText,
  type ReTurn,
  type Teardown,
  type WatchedSource,
} from "@/lib/video-director/reverse";
import { reportCaught } from "@/lib/site-errors/client";
import { cardPicture, contactSheet, fetchLinkVideo, isBlankFrame, loopClip, measure, stills, toJpeg, type LoadedVideo, type Measured } from "@/lib/video-director/watch";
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
  /** Where the original was uploaded for the watcher. */
  key?: string;
  uploadNote?: string;
}

type Phase = "idle" | "watch" | "write" | "save";

const WATCH_STEPS: LoadingState[] = [{ text: "Getting and uploading the videos" }, { text: "Finding every cut" }, { text: "Taking a frame per shot" }, { text: "Watching the whole video" }];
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

  // The newest state, for work that outlives the render it started in (the chat right after a write).
  const latest = useRef(st);
  latest.current = st;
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
      // Some phones and browsers give a .MOV no type at all — the name is enough.
      .filter((f) => f.type.startsWith("video/") || /\.(mov|mp4|m4v|webm|3gp|mkv|avi|hevc)$/i.test(f.name))
      .slice(0, 5)
      .map((f) => ({ id: newId("src"), kind: "file", name: f.name, platform: "Upload", file: typed(f), ...(f.size > MAX_FILE ? { error: "Over 60 MB — it will be watched but not filed as an original." } : {}) }));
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
      const ok = loaded.filter((x) => x.video);
      if (!ok.length) {
        setItems(loaded);
        throw Object.assign(new Error("None of the videos could be fetched. Download one on your phone and drop the file in instead."), { at: 0 });
      }

      // The original goes to the owner's private storage first. The watcher
      // reads it from there, so a phone, a laptop or a link all get the same
      // read — nothing depends on this browser's video player.
      for (const [i, it] of ok.entries()) {
        if (it.key) continue;
        setDetail(`Uploading video ${i + 1} of ${ok.length} so it can be watched whole`);
        try {
          it.key = await storeFile("lab", `re-inbox/${it.id}`, `original.${extOf(it.video!.blob, it.name)}`, it.video!.blob);
        } catch {
          it.uploadNote = "Couldn't be uploaded — it will be read from frames instead.";
        }
      }
      setItems(loaded);

      toStep(1);
      const measured: Measured[] = [];
      for (const [i, it] of ok.entries()) {
        setDetail(`Video ${i + 1} of ${ok.length}`);
        // A phone's player can stall or hand back black frames. Measuring is a
        // bonus, never the gate: the uploaded video is still watched whole.
        measured.push(
          await within(measure(it.video!.url, (p) => setDetail(`Video ${i + 1} of ${ok.length} — ${Math.round(p * 100)}%`)), 120_000).catch(() => ({ durationSec: 0, width: 0, height: 0, shots: [] })),
        );
      }

      toStep(2);
      const thumbs: (string | undefined)[][] = [];
      for (const [i, it] of ok.entries()) {
        setDetail(`Video ${i + 1}: ${measured[i].shots.length} shots`);
        const got = measured[i].shots.length ? await within(stills(it.video!.url, measured[i].shots.map((s) => s.start + (s.end - s.start) / 2), 320), 90_000).catch(() => [] as string[]) : [];
        const keep: (string | undefined)[] = [];
        for (const f of got) keep.push((await isBlankFrame(f)) ? undefined : f);
        thumbs.push(measured[i].shots.map((_, j) => keep[j]));
      }
      const pick = framesFor(measured.map((m) => m.shots));
      const frames: { ref: string; at: number; url: string }[] = [];
      for (const [v, plan] of pick.entries()) {
        setDetail(`Video ${v + 1}: ${plan.length} frames for the reader`);
        // The shot's own middle frame is already taken; only the extra moments are new looks.
        const mids = measured[v].shots.map((s) => Math.round((s.start + (s.end - s.start) / 2) * 100) / 100);
        const extra = plan.filter((p) => p.at !== mids[p.shot]);
        const extraPics = extra.length ? await within(stills(ok[v].video!.url, extra.map((p) => p.at), 320), 90_000).catch(() => [] as string[]) : [];
        for (const p of plan) {
          const k = extra.indexOf(p);
          const url = k >= 0 ? extraPics[k] : thumbs[v][p.shot];
          if (url && !(k >= 0 && (await isBlankFrame(url)))) frames.push({ ref: `${v + 1}.${p.shot + 1}`, at: p.at, url });
        }
      }
      const first: WatchedSource[] = ok.map((it, i) => ({
        id: it.id,
        title: it.video!.title,
        platform: it.video!.platform,
        url: it.link,
        caption: it.video!.caption,
        durationSec: measured[i].durationSec,
        width: measured[i].width,
        height: measured[i].height,
        shots: measured[i].shots.map((s, j) => ({ ...s, ...(thumbs[i][j] ? { thumb: thumbs[i][j] } : {}) })),
        framesRead: frames.filter((f) => f.ref.startsWith(`${i + 1}.`)).length,
        ...(it.key ? { key: it.key } : {}),
      }));

      toStep(3);
      const keys = ok.map((it) => it.key).filter((k): k is string => Boolean(k));
      setDetail(keys.length === ok.length ? "A free model is watching the whole video — sound and all" : `${frames.length} frames to the reader`);
      let r = await readVideos(first, keys.length === ok.length ? keys : [], frames, wake.plan, model, setDetail);
      if (!r.teardown) {
        // One more full try before saying no: free models are busy one minute and free the next.
        setDetail("First try didn't get through — trying again in a few seconds…");
        await new Promise((res) => setTimeout(res, 8_000));
        r = await readVideos(first, keys.length === ok.length ? keys : [], frames, wake.plan, model, setDetail);
      }
      if (!r.teardown) {
        setUnseen(r.unseen ?? "The video couldn't be read.");
        patch({ watched: first.map((w) => ({ ...w, framesRead: 0 })), read: null, readBy: r.by, turns: [], draft: null, edited: null, focus: [] });
        throw Object.assign(new Error(r.unseen ?? "Nothing was written."), { at: 3 });
      }
      // A video the browser couldn't cut gets its shots from the model that watched it.
      const watched = first.map((w, i) => {
        const whole = r.whole ? { watchedWhole: true, ...(r.teardown!.heard ? { heard: true } : {}) } : {};
        if (w.shots.length > 1) return { ...w, ...whole };
        const dur = w.durationSec || Math.max(0, ...r.teardown!.shots.map((x) => x.end ?? x.start ?? 0));
        const shots = shotsFromTeardown(r.teardown!, i + 1, dur);
        return { ...w, ...whole, durationSec: w.durationSec || dur, ...(shots.length ? { shots } : {}) };
      });
      const base = { watched, read: r.teardown, turns: [] as ReTurn[], brief: "", focus: [] as string[] };
      patch({ ...base, readBy: r.by, ready: false, draft: null, edited: null });
      setRestored(false);
      // One press: video in, system prompt out. The chat is there to change it.
      await write(base, ok);
      void say("You watched it and wrote the workflow on my screen. In two or three lines: what makes this video work, and what would you change in the system prompt to recreate it better?", base);
    } catch (e) {
      setFailedAt((e as { at?: number }).at ?? stepRef.current);
      reportCaught(e, "video-director/reverse: watch");
      setErr(e instanceof Error ? e.message : "The videos couldn't be watched.");
      setTimeout(() => setPhase("idle"), 2400);
    }
  };

  // --- chat (the one harness) --------------------------------------------------------
  const wake = useWake();
  // The one model pick every Jarvis chat shares. Empty = free by default.
  const { model, setModel } = useChatModel();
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
    // The workflow already written (it is written straight after the watch), so the agent talks about IT.
    const d = latest.current.draft;
    const e = latest.current.edited;
    const drafted = d ? `THE WORKFLOW YOU ALREADY WROTE FROM THIS VIDEO (the owner sees it on screen; suggest changes to it, never ask them to paste it): "${e?.name ?? d.name}" — ${e?.tagline ?? d.tagline}\nSYSTEM PROMPT: ${(e?.skill?.systemPrompt ?? d.skill.systemPrompt).slice(0, 1800)}` : "";
    const system = [RE_DOCTRINE, teardownText(s0.read, s0.watched), `WHAT WAS ACTUALLY SEEN: ${seenLine(s0.watched)}`, drafted, st.focus.length ? `The owner marked shots ${st.focus.join(", ")} as the ones to build around.` : "", RE_REPLY_FORMAT].filter(Boolean).join("\n\n");
    const history: WireMessage[] = turns.slice(-20).map((t) => ({ role: t.role === "you" ? "user" : "assistant", content: t.text }));
    try {
      const answer = await askBrain({
        model: model || FREE_BRAIN_MODEL,
        prefer: model ? undefined : "plan",
        planReachable: wake.plan,
        onNote: setNote,
        plan: planBrain({ system, messages: history, raw: true, timeoutMs: 240_000, maxTokens: 9000 }),
        cloud: cloudBrain({ body: { system, raw: true, maxTokens: 9000 }, messages: history, timeoutMs: 180_000 }),
      });
      const reply = parseReReply(String(answer.text ?? ""));
      const body = [reply.say, ...reply.questions.map((q) => `• ${q}`)].filter(Boolean).join("\n\n") || "(The agent answered with nothing to say.)";
      patch((s) => ({ turns: [...s.turns, { role: "agent", text: body, at: new Date().toISOString() }], ready: s.ready || reply.ready, brief: reply.brief || s.brief }));
      if (answer.note) setNote(answer.note);
    } catch (e) {
      reportCaught(e, "video-director/reverse: chat");
      patch((s) => ({ turns: [...s.turns, { role: "agent", text: `I couldn't answer: ${e instanceof Error ? e.message : "no brain answered."}`, at: new Date().toISOString() }] }));
    } finally {
      setThinking(false);
    }
  };

  // --- write --------------------------------------------------------------------------
  type Base = Pick<Saved, "watched" | "read" | "turns" | "brief" | "focus">;
  const write = async (b: Base = st, have: Item[] = items) => {
    if (!b.read) return;
    setErr("");
    setSaved(null);
    setFailedAt(undefined);
    setPhase("write");
    toStep(0);
    setDetail(b.turns.length ? "The agent is writing from what it watched and your conversation" : "The agent is writing the system prompt from what it watched");
    try {
      const slim = b.watched.map((w) => ({ ...w, shots: w.shots.map(({ start, end }) => ({ start, end })) }));
      const r = await api.reverse<{ workflow: DirectorWorkflow; filled: string[]; by: string }>({ action: "write", sources: slim, teardown: b.read, conversation: conversationText(b.turns), brief: b.brief || (b.turns.length ? "" : DEFAULT_BRIEF), focus: b.focus, model });
      toStep(1);
      patch({ draft: r.workflow, edited: { name: r.workflow.name, tagline: r.workflow.tagline, cta: r.workflow.cta, category: r.workflow.category, intake: r.workflow.intake, skill: r.workflow.skill }, filled: r.by === "ai" ? r.filled : r.filled.length ? r.filled : ["everything"] });
      await new Promise((res) => setTimeout(res, 300));
      toStep(2);
      await makeLoop(b, have);
      toStep(3);
      await makeCard(r.workflow.name, b);
      setPhase("idle");
      setTimeout(() => document.getElementById("vd-re-draft-h")?.scrollIntoView({ behavior: "smooth", block: "start" }), 200);
    } catch (e) {
      setFailedAt(stepRef.current);
      reportCaught(e, "video-director/reverse: write");
      setErr(e instanceof Error ? e.message : "The workflow couldn't be written.");
      setTimeout(() => setPhase("idle"), 2400);
    }
  };

  const videoFor = (b: Base, have: Item[], sourceIndex: number) => have.find((i) => i.id === b.watched[sourceIndex]?.id)?.video;

  const makeLoop = async (b: Base = st, have: Item[] = items) => {
    const shot = loopShot(b.watched, b.focus);
    const v = shot ? videoFor(b, have, shot.source) : undefined;
    if (!shot || !v) {
      setLoop({ note: "No video file in this session to cut a loop from (re-add the video to get one)." });
      return;
    }
    setLoop({ busy: true });
    setDetail(`Recording ${(shot.end - shot.start).toFixed(1)}s from shot ${shot.source + 1}`);
    try {
      const blob = await within(loopClip(v.url, shot.start, shot.end), 60_000);
      setLoop(blob ? { blob, url: URL.createObjectURL(blob) } : { note: "This browser can't record a loop — the card stays still." });
    } catch (e) {
      setLoop({ note: e instanceof Error ? e.message : "The loop couldn't be cut." });
    }
  };

  const bestFrame = (b: Base) => {
    for (const ref of b.focus) {
      const [x, y] = ref.split(".").map(Number);
      const t = b.watched[x - 1]?.shots[y - 1]?.thumb;
      if (t) return t;
    }
    const first = b.watched[0];
    if (!first) return undefined;
    const long = [...first.shots].filter((s) => s.thumb).sort((p, q) => q.end - q.start - (p.end - p.start))[0];
    return long?.thumb;
  };

  const makeCard = async (name: string, b: Base = st) => {
    setCard({ busy: true, note: "Asking your GPU for the card picture…" });
    const frame = bestFrame(b);
    try {
      const blob = await cardPicture(cardPrompt(name, b.read), frame, (n) => {
        setDetail(n);
        setCard((c) => ({ ...c, note: n }));
      });
      setCard({ blob, url: URL.createObjectURL(blob), from: "flux", note: "Drawn free on your GPU with Flux 2 Klein." });
    } catch (e) {
      if (frame) {
        const blob = await toJpeg(frame);
        setCard({ blob, url: URL.createObjectURL(blob), from: "frame", note: `${e instanceof Error ? e.message : "The GPU picture failed"} Using a frame from the video for now — press Redraw when your laptop's renderer is running.` });
      } else setCard({ note: `${e instanceof Error ? e.message : "No card picture yet."} Press Redraw when your laptop's renderer is running.` });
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
        const v = videoFor(st, items, i);
        const thumb = w.shots.find((s) => s.thumb)?.thumb;
        const base: RefItem = { id: newId("ref"), name: (w.title || `Original ${i + 1}`).slice(0, 80), kind: "video", role: "inspiration", ...(thumb && thumb.length < 80_000 ? { thumb } : {}), ...(w.url ? { note: w.url } : {}) };
        // Already uploaded for the watch: filed as it is, not sent twice.
        if (w.key) base.key = w.key;
        else if (v && v.blob.size <= MAX_FILE) {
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
      reportCaught(e, "video-director/reverse: save");
      setErr(e instanceof Error ? e.message : "It couldn't be saved.");
      setTimeout(() => setPhase("idle"), 2400);
    }
  };

  const [copied, setCopied] = useState(false);
  const copySystem = async () => {
    const text = st.edited?.skill?.systemPrompt ?? st.draft?.skill.systemPrompt ?? "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Older phones: select the box so the owner can copy by hand.
      const box = document.getElementById("vd-re-sys") as HTMLTextAreaElement | null;
      box?.focus();
      box?.select();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
          { icon: ScanSearch, label: "Watched for real", line: "The whole video, sound too — from your phone or laptop" },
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
            <input ref={fileIn} type="file" accept="video/*,.mov,.mp4,.m4v,.webm" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} />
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
                  <span>{it.error ? <em className="vd-note" style={{ fontStyle: "normal" }}>{it.error}</em> : it.uploadNote ? <em className="vd-note" style={{ fontStyle: "normal" }}>{it.uploadNote}</em> : it.video ? `${it.video.platform} · ${it.key ? "uploaded" : "fetched"}` : `${it.platform} · waiting to be watched`}</span>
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
          <span className="vd-status">Uploaded to your private storage and watched whole by a free model — then the system prompt is written for you. Nothing is posted anywhere.</span>
        </div>
        <details className="vd-more">
          <summary>More options · {model ? "your model pick" : "free models"}</summary>
          <div className="vd-re-brain">
            <span className="vd-field-label" style={{ margin: 0 }}>Model that watches and writes</span>
            <ModelPicker value={model} onChange={setModel} />
            <span className="vd-status">{model ? "Your pick goes first; free models step in if it can't do the job." : "Free models by default — pick any model, or your Claude plan, from the menu."}</span>
          </div>
        </details>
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
              <Cpu size={15} aria-hidden /> Jarvis chat harness · {model ? "your pick, with free models as backup" : wake.plan ? "your Claude plan (PC), free model as backup" : "a free model (your PC's Claude isn't reachable)"}
            </p>
            <div className="vd-re-brain" style={{ margin: "0 18px 16px" }}>
              <span className="vd-field-label" style={{ margin: 0 }}>Model</span>
              <ModelPicker value={model} onChange={setModel} up />
            </div>
          </section>

          <section className="vd-re-tear" aria-label="What the agent saw">
            <div className="vd-block" style={{ marginTop: 0 }}>
              <h3>What it saw</h3>
              {st.read.formula && (
                <div className="vd-re-formula" data-standout-secondary>
                  <span className="vd-re-formula-k">The formula</span>
                  {st.read.formula.unit && <p className="vd-re-formula-unit">{st.read.formula.unit}</p>}
                  <p><b>Changes each time:</b> {st.read.formula.variable}</p>
                  {st.read.formula.outcomes.length > 0 && <ol className="vd-re-ul">{st.read.formula.outcomes.map((x) => <li key={x}>{x}</li>)}</ol>}
                  {st.read.onScreenText?.length ? <p className="vd-status">On screen: {st.read.onScreenText.map((x) => `“${x}”`).join(" · ")}</p> : null}
                </div>
              )}
              <dl className="vd-re-dl">
                <dt>Format</dt>
                <dd>{st.read.format}</dd>
                {st.read.hook && (<><dt>Hook</dt><dd>{st.read.hook}</dd></>)}
                {st.read.pacing && (<><dt>Pacing</dt><dd>{st.read.pacing}</dd></>)}
                {st.read.look && (<><dt>Look</dt><dd>{st.read.look}</dd></>)}
                {st.read.sound && (<><dt>Sound</dt><dd>{st.read.sound} <em className="vd-re-inferred">{st.read.heard ? "heard" : "inferred from the picture — not heard"}</em></dd></>)}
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
            <details className="vd-more vd-block">
              <summary>Shot by shot · {st.watched.reduce((a, w) => a + w.shots.length, 0)} shots (optional)</summary>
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
            </details>
            <div className="vd-act-row" style={{ marginTop: 18 }}>
              <button type="button" className="vd-cta" data-primary disabled={busy || thinking} onClick={() => void write(st, items)}>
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

          <div className="vd-re-sysbox" data-standout-secondary>
            <div className="vd-re-sys-head">
              <label htmlFor="vd-re-sys" className="vd-re-h4" style={{ margin: 0 }}>
                The system prompt — recreates videos like this one
              </label>
              <button type="button" className="vd-btn solid" onClick={() => void copySystem()}>
                {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? "Copied" : "Copy the system prompt"}
              </button>
            </div>
            <div className="vd-box">
              <textarea id="vd-re-sys" style={{ minHeight: 240 }} value={edited.skill?.systemPrompt ?? ""} onChange={(e) => setEdited({ skill: { ...(edited.skill ?? st.draft!.skill), systemPrompt: e.target.value.slice(0, 4000) } })} />
            </div>
            <p className="vd-status">Edit it here, or tell the agent what to change and press Write it again. Save to Quick Starts to direct new videos with it.</p>
          </div>

          {st.draft.skill.series && (
            <div className="vd-re-series">
              <h4 className="vd-re-h4">A channel's worth of episodes</h4>
              <p className="vd-status">{st.draft.skill.series.premise}</p>
              <ol>{st.draft.skill.series.ideas.slice(0, 12).map((x) => <li key={x}>{x}</li>)}</ol>
            </div>
          )}

          <details className="vd-more">
          <summary>Card, requirements screen and the technical skill</summary>
          <div className="vd-re-draft-grid">
            <div>
              <CardPreview name={edited.name ?? st.draft.name} category={(edited.category ?? st.draft.category) as CategoryId} image={card.url ?? st.draft.image} loop={loop.url} building={!saved} />
              <p className="vd-status" style={{ marginTop: 10 }}>{card.busy ? <Loader2 size={15} className="vd-spin" aria-hidden /> : <Sparkles size={15} aria-hidden />} {card.note ?? "No card picture yet."}</p>
              <p className="vd-status">{loop.busy ? "Cutting the hover loop…" : loop.url ? "Hover the card: a loop cut from the original plays." : loop.note ?? ""}</p>
              <div className="vd-act-row" style={{ marginTop: 10 }}>
                <button type="button" className="vd-btn" disabled={card.busy || busy} onClick={() => void makeCard(edited.name ?? st.draft!.name, st)}>
                  <Sparkles size={15} aria-hidden /> Redraw the card
                </button>
                <button type="button" className="vd-btn" disabled={loop.busy || busy} onClick={() => void makeLoop(st, items)}>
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
          </details>

          <div className="vd-act-row" style={{ marginTop: 22, alignItems: "center" }}>
            <button type="button" className="vd-cta" data-primary disabled={busy} onClick={() => void save()}>
              {phase === "save" ? <Loader2 size={18} className="vd-spin" aria-hidden /> : <Save size={18} aria-hidden />} {saved ? "Save changes" : "Save to Quick Starts"}
            </button>
            <span className="vd-status">{card.busy || loop.busy ? "The card picture is still drawing — saving now is fine, press Redraw and Save changes when it lands." : "Saved beside the 22 starters, with the originals in its Skill Lab folder as v1."}</span>
          </div>
          {saved && (
            <div className="vd-act" role="status">
              <b>
                <Check size={16} aria-hidden /> {saved.name} is on your Quick Starts and in Skill Lab.
              </b>
              <p>Next: make a video with it. Every clip is checked against the prompt as it comes back, and a weak one is re-rendered by itself.</p>
              <div className="vd-act-row">
                <button type="button" className="vd-cta" data-primary onClick={() => onOpenBrief(saved)}>
                  <Wand2 size={18} aria-hidden /> Make a video with it
                </button>
                <button type="button" className="vd-btn" onClick={() => onTest(saved.id)}>
                  <FlaskConical size={16} aria-hidden /> Run a scored test first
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
 * The videos → the teardown, through the one Jarvis harness (askBrain).
 *
 * With the originals uploaded, the cloud rung is a free model that WATCHES the
 * whole file — and Nano Omni hears it — so a phone gets the same read as the
 * laptop. It goes first, because it sees every frame and the sound; the owner's
 * Claude plan reads the key frames when the video couldn't be handed over.
 * Inside the cloud rung, a failed watch falls back to the frames, and the
 * server moves past any model that answers thinly, so the read only fails
 * when every free model failed — and then it says what each did.
 */
async function readVideos(sources: WatchedSource[], keys: string[], frames: { ref: string; at: number; url: string }[], planReachable: boolean, pick: string, onNote: (s: string) => void): Promise<{ teardown: Teardown | null; by: string; whole: boolean; unseen?: string }> {
  const pics = frames.slice(0, MAX_READ_FRAMES);
  const framesOk = pics.length >= MIN_READ_FRAMES;
  if (!keys.length && !framesOk) return { teardown: null, by: "", whole: false, unseen: `The video couldn't be uploaded, and only ${pics.length} clear frame${pics.length === 1 ? "" : "s"} could be taken from it here — at least ${MIN_READ_FRAMES} are needed to say anything true. Try again on Wi-Fi, or a shorter clip.` };
  const system = readSystem(sources.length);
  const sheet = framesOk ? await contactSheet(pics) : "";
  const order = pics.map((f, k) => `tile ${k + 1} = shot ${f.ref} at ${f.at.toFixed(1)}s`).join("; ");
  const text = `${readRequestText(sources)}\n\nThe picture is a contact sheet of ${pics.length} key frames, left to right, top to bottom, each labelled: ${order}.`;
  const messages = [{ role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: sheet } }] }] as WireMessage[];
  let reader = "";
  let whole = false;
  const slim = sources.map((w) => ({ title: w.title, platform: w.platform, durationSec: w.durationSec, caption: w.caption }));
  const watchIt = cloudBrain({
    url: "/api/video-director/reverse",
    body: { action: "watch", keys, sources: slim, model: pick },
    // The route streams its answer, so a slow free model is waited for, not cut off.
    timeoutMs: 600_000,
    read: (d) => {
      if (d.failed) throw new Error(String(d.error ?? "The watcher didn't answer."));
      reader = String(d.model ?? "");
      whole = true;
      return { text: JSON.stringify(d.teardown ?? {}) };
    },
  });
  const readIt = cloudBrain({
    url: "/api/video-director/reverse",
    body: { action: "read", videos: sources.length, text, sheet, model: pick },
    timeoutMs: 480_000,
    read: (d) => {
      if (d.failed) throw new Error(String(d.error ?? "The frame reader didn't answer."));
      reader = String(d.model ?? "");
      return { text: String(d.text ?? "") };
    },
  });
  const cloud = async (rung: Parameters<typeof watchIt>[0]) => {
    if (keys.length) {
      try {
        return await watchIt(rung);
      } catch (e) {
        if (!framesOk) throw e;
        onNote(`${e instanceof Error ? e.message : "The watcher didn't answer."} Reading the key frames instead…`);
      }
    }
    return readIt(rung);
  };
  try {
    const answer = await askBrain({
      model: pick && !/^claude-subscription/.test(pick) ? pick : FREE_BRAIN_MODEL,
      // The whole video beats 12 frames of it; the plan reads frames when there is no upload,
      // or first when the owner picked their Claude plan in the model menu.
      prefer: /^claude-subscription/.test(pick) && framesOk ? "plan" : keys.length ? "cloud" : "plan",
      planReachable: planReachable && framesOk,
      freeBackstop: false,
      onNote,
      plan: planBrain({ system, messages, raw: true, timeoutMs: 240_000 }),
      cloud,
    });
    const by = answer.brain === "plan" ? "your Claude plan (PC)" : whole ? `a free model that watched${/omni/i.test(reader) ? " and heard" : ""} the whole video (${reader})` : `a free vision model (${reader || "free"})`;
    const teardown = whole ? cleanTeardown(JSON.parse(String(answer.text ?? "{}")), { heard: /omni/i.test(reader) }) : cleanTeardown(jsonFrom(String(answer.text ?? "")));
    if (!teardown) return { teardown: null, by, whole: false, unseen: `${by} answered, but too thinly to build on. Nothing was written — press Watch again.` };
    // A second look: a different model checks the reading against the frames,
    // above all the formula (every obstacle, what changes, each outcome).
    if (framesOk) {
      onNote("Double-checking what was seen against the frames…");
      try {
        const res = await fetch("/api/video-director/reverse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "check", teardown, sheet, model: pick }), signal: AbortSignal.timeout(330_000) });
        const d = JSON.parse((await res.text()).trim() || "{}") as { teardown?: unknown; model?: string; corrections?: string[]; unchecked?: boolean; failed?: boolean };
        const fixed = d.teardown ? cleanTeardown(d.teardown, { heard: Boolean(teardown.heard) }) : null;
        if (fixed) {
          const n = d.corrections?.length ?? 0;
          onNote(n ? `Checked by ${d.model}: fixed ${n} thing${n === 1 ? "" : "s"} — ${d.corrections!.slice(0, 2).join("; ")}` : `Checked by ${d.model}: the reading holds.`);
          return { teardown: fixed, by: `${by}, checked by ${d.model}`, whole: answer.brain !== "plan" && whole };
        }
      } catch {
        // The first reading stands; the page says it was not double-checked.
      }
      onNote("The double-check didn't answer, so the first reading stands.");
    }
    return { teardown, by, whole: answer.brain !== "plan" && whole };
  } catch (e) {
    return { teardown: null, by: "", whole: false, unseen: `It couldn't be read this time. ${e instanceof Error ? e.message : "Nothing answered."} Nothing was written — press Watch again.` };
  }
}

/** A video file with its type filled in from its name, so storage and the watcher know what it is. */
function typed(f: File): File {
  if (f.type) return f;
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  const type = ext === "mov" || ext === "hevc" ? "video/quicktime" : ext === "webm" ? "video/webm" : ext === "m4v" ? "video/x-m4v" : "video/mp4";
  return new File([f], f.name, { type, lastModified: f.lastModified });
}

/** The file type storage files an original under. */
function extOf(blob: Blob, name: string): string {
  const fromName = name.split(".").pop()?.toLowerCase() ?? "";
  if (["mp4", "webm", "mov", "m4v"].includes(fromName)) return fromName;
  return blob.type.includes("quicktime") ? "mov" : blob.type.includes("webm") ? "webm" : blob.type.includes("m4v") ? "m4v" : "mp4";
}

/** A step that may hang on a phone's video player gets a limit instead of a spinner forever. */
function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("That took too long on this device.")), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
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
