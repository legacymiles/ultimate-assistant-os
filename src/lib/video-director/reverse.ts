// ---------------------------------------------------------------------------
// Reverse Engineer — the pure half.
//
// Links or files in → the videos are watched in the browser (cuts found from
// real frame differences, a key frame per shot) → a vision model writes the
// teardown → the reverse-engineer agent talks it through with the owner in the
// one chat harness → a full specialist workflow is written, its requirements
// screen edited, its card made, and it is saved beside the 22 starters.
//
// Nothing here touches the network or the DOM, so all of it is tested.
// Honesty is a rule, not a style: what was watched, read and NOT heard is
// counted and said, and a teardown is never written from fewer than 4 frames.
// ---------------------------------------------------------------------------

import { parseLink, PLATFORM_LABEL, type Platform } from "@/lib/social-import/platform";
import type { CategoryId, DirectorWorkflow, IntakeSlot, SlotKind } from "./types";

export const MAX_SOURCES = 5;
/** Frames the reader is shown in all, across every video. */
export const MAX_READ_FRAMES = 12;
/** Fewer than this and there is no teardown — the same bar the lab's judge uses. */
export const MIN_READ_FRAMES = 4;
export const MAX_SHOTS_PER_SOURCE = 24;

export interface SourceLink {
  url: string;
  platform: Platform;
  label: string;
}

/** Every video link in a paste, deduped, in order, at most five. */
export function splitLinks(text: string): SourceLink[] {
  const out: SourceLink[] = [];
  const seen = new Set<string>();
  for (const raw of text.match(/(?:https?:\/\/|www\.)[^\s<>"']+|(?:^|\s)[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[^\s<>"']*/gi) ?? []) {
    const hit = parseLink(raw.trim());
    if (!hit) continue;
    const url = hit.url.toString();
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ url, platform: hit.platform, label: PLATFORM_LABEL[hit.platform] });
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}

// --- cuts ---------------------------------------------------------------------

export interface ShotCut {
  start: number;
  end: number;
}

/**
 * Shots from a frame-difference series. `diffs[i]` is how different sample i
 * is from sample i-1 (0..1, so diffs[0] is ignored), samples `step` seconds
 * apart. A cut is a spike well above this video's own norm — the threshold
 * adapts, so a shaky handheld video does not become a hundred shots and a calm
 * one still finds its cuts. Shots shorter than `minShot` merge into the next.
 */
export function findCuts(diffs: number[], step: number, duration: number, { minShot = 0.6, floor = 0.12, k = 2.2 } = {}): ShotCut[] {
  const end = Math.max(0, duration);
  if (!diffs.length || step <= 0 || end <= 0) return end > 0 ? [{ start: 0, end: round(end) }] : [];
  const body = diffs.slice(1).filter((d) => Number.isFinite(d));
  const mean = body.reduce((a, b) => a + b, 0) / Math.max(1, body.length);
  const sd = Math.sqrt(body.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, body.length));
  const bar = Math.max(floor, mean + k * sd);
  const cuts: number[] = [];
  for (let i = 1; i < diffs.length; i += 1) {
    const d = diffs[i];
    if (!(d >= bar)) continue;
    // Only the peak of a run counts — a dissolve is one cut, not four.
    if (d < (diffs[i - 1] ?? 0) || d < (diffs[i + 1] ?? 0)) continue;
    const t = i * step;
    if (t <= minShot || end - t <= minShot / 2) continue;
    if (cuts.length && t - cuts[cuts.length - 1] < minShot) continue;
    cuts.push(t);
  }
  const marks = [0, ...cuts, end];
  const shots: ShotCut[] = [];
  for (let i = 0; i < marks.length - 1; i += 1) shots.push({ start: round(marks[i]), end: round(marks[i + 1]) });
  return capShots(shots, MAX_SHOTS_PER_SOURCE);
}

/** Merge the shortest neighbours until there are at most `max` shots. */
export function capShots(shots: ShotCut[], max: number): ShotCut[] {
  const out = shots.map((s) => ({ ...s }));
  while (out.length > Math.max(1, max)) {
    let at = 0;
    for (let i = 1; i < out.length; i += 1) if (out[i].end - out[i].start < out[at].end - out[at].start) at = i;
    const into = at === out.length - 1 ? at - 1 : at + 1;
    const a = Math.min(at, into);
    out.splice(a, 2, { start: out[a].start, end: out[a + 1].end });
  }
  return out;
}

/** How often to sample a video for cut detection: about 240 looks, never closer than 0.25 s. */
export function sampleStep(duration: number): number {
  return Math.max(0.25, Math.round((Math.max(1, duration) / 240) * 100) / 100);
}

/**
 * Which moments the reader sees, fairly shared across videos (total ≤
 * MAX_READ_FRAMES). A video with more shots than its share gets the middle of
 * its longest shots; a video with few shots — a one-take TikTok is ONE shot —
 * gets several frames spread through each, by length, so the reader still sees
 * the whole thing move. Returns, per video, {shot index, time} in time order.
 */
export function framesFor(shotsPerSource: ShotCut[][], total = MAX_READ_FRAMES): { shot: number; at: number }[][] {
  const n = shotsPerSource.length;
  if (!n) return [];
  const per = Math.max(1, Math.floor(total / n));
  return shotsPerSource.map((shots) => {
    if (!shots.length) return [];
    const mid = (s: ShotCut) => round(s.start + (s.end - s.start) / 2);
    if (shots.length >= per) {
      return shots
        .map((s, i) => ({ i, len: s.end - s.start }))
        .sort((a, b) => b.len - a.len)
        .slice(0, per)
        .sort((a, b) => a.i - b.i)
        .map((x) => ({ shot: x.i, at: mid(shots[x.i]) }));
    }
    // Every shot gets one; the rest go to whichever shot is longest per frame it has.
    const count = shots.map(() => 1);
    for (let left = per - shots.length; left > 0; left -= 1) {
      let best = 0;
      for (let i = 1; i < shots.length; i += 1) if ((shots[i].end - shots[i].start) / count[i] > (shots[best].end - shots[best].start) / count[best]) best = i;
      count[best] += 1;
    }
    return shots.flatMap((s, i) => Array.from({ length: count[i] }, (_, k) => ({ shot: i, at: round(s.start + ((k + 0.5) * (s.end - s.start)) / count[i]) })));
  });
}

const round = (n: number) => Math.round(n * 100) / 100;

// --- the teardown -------------------------------------------------------------

export interface WatchedSource {
  id: string;
  title: string;
  platform: string;
  url?: string;
  /** The post's own words, when the link gave them. */
  caption?: string;
  durationSec: number;
  width: number;
  height: number;
  shots: (ShotCut & { thumb?: string })[];
  /** How many frames of this video the reader was actually shown. */
  framesRead: number;
  /** True when a model watched the whole video file, not just frames from it. */
  watchedWhole?: boolean;
  /** True when that model could also hear it. */
  heard?: boolean;
  /** Where the original sits in storage once it has been uploaded (the server watches it from there). */
  key?: string;
}

export interface TeardownShot {
  /** "1.3" = video 1, shot 3. */
  ref: string;
  framing: string;
  move: string;
  action: string;
  /** Seconds, when the reader watched the video itself and said where the shot sits. */
  start?: number;
  end?: number;
}

export interface Teardown {
  /** What kind of video this is, in a few words. */
  format: string;
  hook: string;
  structure: string[];
  pacing: string;
  camera: string[];
  look: string;
  /** The sound: heard when `heard` is true, otherwise only what the frames suggest. */
  sound: string;
  /** The reader listened to the audio itself. */
  heard?: boolean;
  whatMakesItWork: string[];
  shots: TeardownShot[];
  /** Several videos: what they share. */
  pattern?: string;
  /**
   * The mechanism, when the video repeats one thing while one thing changes
   * ("0% vs 100% soft": the same run five times, softness rising). Missing this
   * is how a capsule threading a ramp, a ring and a hole was written down as
   * "an object dropped on a pedestal" and the owner's own idea was refused.
   */
  formula?: Formula;
  /** Words written on screen, exactly as shown. */
  onScreenText?: string[];
}

export interface Formula {
  /** One repeat, start to finish, with every prop or obstacle it passes in order. */
  unit: string;
  /** What is identical in every repeat. */
  constant: string[];
  /** The one thing that changes, and its values in order ("softness 0%, 25%, 50%, 75%, 100%"). */
  variable: string;
  /** What happens in each repeat, in order. */
  outcomes: string[];
}

const s = (v: unknown, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const l = (v: unknown, max = 10, each = 240) => (Array.isArray(v) ? v.map((x) => s(x, each)).filter(Boolean).slice(0, max) : []);

/** A model's teardown, kept only where it actually said something. */
export function cleanTeardown(raw: unknown, { heard = false } = {}): Teardown | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const secs = (v: unknown) => {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return round(v);
    // "0:12", "00:01:05" and "12.5s" are all how models write time.
    const m = String(v ?? "").trim().match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$|^(\d+(?:\.\d+)?)\s*s?$/i);
    if (!m) return undefined;
    return m[4] !== undefined ? round(Number(m[4])) : round(Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]));
  };
  const t: Teardown = {
    format: s(o.format, 120),
    hook: s(o.hook, 300),
    structure: l(o.structure, 10),
    pacing: s(o.pacing, 300),
    camera: l(o.camera, 8),
    look: s(o.look, 400),
    sound: s(o.sound, 300),
    whatMakesItWork: l(o.whatMakesItWork, 8),
    shots: (Array.isArray(o.shots) ? o.shots : [])
      .map((x, i) => {
        const r = (x ?? {}) as Record<string, unknown>;
        // A model that watched one video often numbers shots 1, 2, 3 — or not at all.
        const given = s(r.ref, 8);
        const ref = /^\d+\.\d+$/.test(given) ? given : /^\d+$/.test(given) ? `1.${given}` : given ? "" : `1.${i + 1}`;
        const start = secs(r.start ?? r.at ?? r.from);
        const end = secs(r.end ?? r.to);
        return {
          ref,
          framing: s(r.framing, 80),
          move: s(r.move ?? r.camera, 80),
          action: s(r.action ?? r.subject, 200),
          ...(start !== undefined ? { start } : {}),
          ...(end !== undefined && (start === undefined || end > start) ? { end } : {}),
        };
      })
      .filter((x) => x.ref && (x.framing || x.move || x.action))
      .slice(0, 40),
    pattern: s(o.pattern, 500) || undefined,
    ...(heard ? { heard: true } : {}),
  };
  const f = (o.formula ?? {}) as Record<string, unknown>;
  // A small model sometimes echoes the JSON shape's own hint instead of filling it in
  // ("one repeat start to finish, every prop/obstacle in order" — seen live 2026-12-17).
  // That is not a reading, so it is dropped and the variable/outcomes stand on their own.
  const echoed = (v: string) => /every (prop|obstacle)|start to finish, every|what changes, with its values|what never changes/i.test(v);
  const unit = s(f.unit, 600);
  const formula: Formula = { unit: echoed(unit) ? "" : unit, constant: l(f.constant, 8).filter((x) => !echoed(x)), variable: s(f.variable, 300), outcomes: l(f.outcomes, 12, 240) };
  if (formula.variable && (formula.unit || formula.outcomes.length)) t.formula = formula;
  const text = l(o.onScreenText, 12, 120);
  if (text.length) t.onScreenText = text;
  return t.format && (t.structure.length || t.camera.length || t.shots.length) ? t : null;
}

/** "Watched 14 frames from 2 videos · 19 shots found · …" — said, never implied. */
export function seenLine(sources: WatchedSource[]): string {
  const n = sources.length;
  const whole = sources.filter((x) => x.watchedWhole).length;
  const heard = sources.filter((x) => x.heard).length;
  const frames = sources.reduce((a, x) => a + (x.watchedWhole ? 0 : x.framesRead), 0);
  const shots = sources.reduce((a, x) => a + x.shots.length, 0);
  const captions = sources.filter((x) => x.caption).length;
  const parts = [
    whole === n
      ? `Watched ${n === 1 ? "the whole video" : `all ${n} videos`} start to finish`
      : whole
        ? `Watched ${whole} of ${n} videos whole, and ${frames} frames from the rest`
        : `Watched ${frames} frame${frames === 1 ? "" : "s"} from ${n} video${n === 1 ? "" : "s"}`,
    shots ? `${shots} shot${shots === 1 ? "" : "s"} found` : "",
    captions ? `read ${captions === n ? "the post text" : `the post text of ${captions}`}` : "no post text to read",
    heard === n ? "heard the sound" : heard ? `heard the sound of ${heard}` : "audio not heard — say what the sound does if it matters",
  ];
  return parts.filter(Boolean).join(" · ");
}

/** The reader's instructions. Same words whichever brain reads (the owner's Claude plan, else a free vision model). */
export function readSystem(videos: number): string {
  return `You are a world-class video reverse engineer. You see a contact sheet of key frames from ${videos === 1 ? "a video" : `${videos} videos`}, in time order, each tile labelled with its shot reference and time. Work in this order. FIRST find the formula: many formats repeat ONE unit (a run, a drop, a trial, a transformation) several times while ONE thing changes between repeats (softness 0→100%, speed, price, size, the person). Say exactly what happens in one repeat from start to finish, naming EVERY prop, obstacle, path and target the subject passes in order (a chute, a ring, a hole, a ramp…), what stays identical between repeats, what changes and its values in order, and the outcome of each repeat (missed, bounced off, squeezed through…). If nothing repeats, describe the single story in "unit" and leave "variable" empty. Copy every word written on screen exactly. THEN the shots, camera, look and sound. Describe ONLY what the frames and the cut timings show — framing, camera position and move (inferred from framing changes and the cut list), subject, action, setting, light, grade, on-screen graphics, edit rhythm — and what makes this format work. You cannot hear the audio: for "sound", say only what the frames suggest (captions on screen, a singer, dialogue framing) and say it is inferred. Never name or identify a real person.${videos > 1 ? " Several videos were given: write the pattern they share." : ""} Respond ONLY with minified JSON, no prose around it.`;
}

/**
 * The reader's instructions when it gets the VIDEO FILES themselves (the path
 * that works the same from a phone, because nothing is taken from the phone's
 * own video player). A model that takes audio is told it can listen.
 */
export function watchSystem(videos: number, hears: boolean): string {
  return `You are a world-class video reverse engineer. You are given ${videos === 1 ? "a video" : `${videos} videos`} to watch from start to finish. Work in this order. FIRST find the formula: many formats repeat ONE unit (a run, a drop, a trial, a transformation) several times while ONE thing changes between repeats (softness 0→100%, speed, price, size, the person). Say exactly what happens in one repeat from start to finish, naming EVERY prop, obstacle, path and target the subject passes in order (a chute, a ring, a hole, a ramp…), what stays identical between repeats, what changes and its values in order, and the outcome of each repeat (missed, bounced off, squeezed through…). If nothing repeats, describe the single story in "unit" and leave "variable" empty. Copy every word written on screen exactly. THEN the shots, camera, look and sound. Describe ONLY what you actually see${hears ? " and hear" : ""} — every shot in order with where it starts and ends in seconds, framing, camera position and move, subject, action, setting, light, grade, on-screen text and graphics, edit rhythm — and what makes this format work.${hears ? " Listen to the audio: say what the sound does (music, voice-over, dialogue, effects, how the edit follows the beat)." : " You cannot hear the audio: for \"sound\", say only what the picture suggests and say it is inferred."} Never name or identify a real person.${videos > 1 ? " Several videos were given: number shots per video (1.1, 1.2, 2.1…) and write the pattern they share." : ""} Respond ONLY with minified JSON, no prose around it.`;
}

/** What goes with the video files: what is known about each, and the shape to answer in. */
export function watchRequestText(sources: Pick<WatchedSource, "title" | "platform" | "durationSec" | "caption">[], hears: boolean): string {
  const meta = sources
    .map((x, i) => `${i + 1}. "${x.title || "Untitled"}" — ${x.platform}${x.durationSec ? `, ${Math.round(x.durationSec)}s` : ""}${x.caption ? `\n   Post text: "${x.caption.slice(0, 300)}"` : ""}`)
    .join("\n");
  return `VIDEOS (attached, in this order):\n${meta}\n\nJSON: {"formula":{"unit":"one repeat start to finish, every prop/obstacle in order","constant":["what never changes"],"variable":"what changes, with its values in order","outcomes":["what happens in repeat 1","repeat 2"]},"onScreenText":["exact words on screen"],"format":"what kind of video, in a few words","hook":"how the first seconds grab","structure":["beat by beat"],"pacing":"","camera":["rules the camera follows"],"look":"light, grade, lens, texture","sound":"${hears ? "what the audio does" : "inferred from the picture only"}","whatMakesItWork":["the non-obvious things"],"shots":[{"ref":"1.1","start":0,"end":2.5,"framing":"","move":"","action":""}],"pattern":"only if several videos"}`;
}

/** Shots as cut times, from a teardown that said where each shot sits — for a video the browser could not measure. */
export function shotsFromTeardown(t: Teardown, video: number, durationSec: number): ShotCut[] {
  const mine = t.shots.filter((x) => x.ref.startsWith(`${video}.`) && x.start !== undefined).sort((a, b) => a.start! - b.start!);
  const out: ShotCut[] = [];
  for (const [i, x] of mine.entries()) {
    const start = Math.max(0, x.start!);
    const next = mine[i + 1]?.start;
    const end = Math.min(durationSec || Infinity, x.end ?? next ?? durationSec);
    if (Number.isFinite(end) && end > start) out.push({ start: round(start), end: round(end) });
  }
  return out;
}

export interface FreeModel {
  id: string;
  input: string[];
  promptPrice: number;
  completionPrice: number;
  created?: number;
}

/**
 * Today's free models that can take `need` ("video", "image" or "text"),
 * best first: the preferred ids that are still free (in that order), then any
 * other free model that can, newest first. Read live, because the free list
 * changes under us — Muse Ember 1.1 left it on 2026-12-16 and took the whole
 * read with it, since it was the only model asked.
 */
export function rankFreeModels(models: FreeModel[], need: "video" | "image" | "text", prefer: string[] = []): string[] {
  const free = models.filter((m) => m.promptPrice === 0 && m.completionPrice === 0 && m.id.endsWith(":free") && (need === "text" || m.input.includes(need)));
  const ids = new Set(free.map((m) => m.id));
  const first = prefer.filter((id) => ids.has(id));
  const rest = free
    .filter((m) => !first.includes(m.id))
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .map((m) => m.id);
  return [...first, ...rest];
}

/** Models known to watch a video by link, best first (measured 2026-12-16): Nano Omni also hears it. */
export const VIDEO_READERS = ["nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", "google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free"];
/** Models that read a contact sheet of frames, best first. */
export const FRAME_READERS = ["google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", "nvidia/nemotron-3.5-super-vl:free"];
/** Free models that write the workflow (JSON answers), best first. */
export const WRITERS = ["z-ai/glm-5.3:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "google/gemma-4-31b-it:free", "nvidia/nemotron-3.5-super-vl:free", "recursive/flint-v1.1:free"];
/** Whether a model listens to a video's sound as well as watching it. */
export const hearsAudio = (model: string) => /omni/i.test(model);

/**
 * What the writer is asked for when the owner has not said anything yet: the
 * one-press path, "video in, system prompt out". The chat can still change it.
 */
export const DEFAULT_BRIEF =
  "Make a workflow that a whole channel could run on: keep this video's formula (what repeats, what changes, what the payoff is), its pacing, camera rules, look and sound; swap in whatever the user brings. The director must be able to invent a fresh, different episode every time (a new course, object, setting or twist on the same formula) and must fit ANY idea the user gives into the formula instead of refusing it.";

/** Instructions for the second look: frames that check what the first reader said. */
export const CHECK_SYSTEM = `You check another model's reading of a video against frames from it. You see a contact sheet of frames in time order (each tile labelled with its shot and time) and the reading as JSON. Fix anything the frames contradict — above all the formula: what happens in one repeat and EVERY prop, obstacle, path and target the subject passes, what stays the same, what changes, and each repeat's outcome. Add what the reading missed; keep what the frames can't contradict (sound, exact timings). Return the COMPLETE corrected reading in the same JSON shape, plus "corrections": ["what you changed, in plain words"] (empty when nothing was wrong). Never name or identify a real person. Respond ONLY with minified JSON.`;

/** The words that go with the frames: what was measured about each video, and the shape to answer in. */
export function readRequestText(sources: WatchedSource[]): string {
  const meta = sources
    .map((x, i) => `${i + 1}. "${x.title || "Untitled"}" — ${x.platform}, ${Math.round(x.durationSec)}s, ${x.width}×${x.height}, ${x.shots.length} shots found by cut detection (avg ${avgShot(x).toFixed(1)}s): ${x.shots.map((s, j) => `${i + 1}.${j + 1} ${s.start}-${s.end}s`).join(", ").slice(0, 900)}${x.caption ? `\n   Post text: "${x.caption.slice(0, 300)}"` : ""}`)
    .join("\n");
  return `VIDEOS:\n${meta}\n\nJSON: {"formula":{"unit":"one repeat start to finish, every prop/obstacle in order","constant":["what never changes"],"variable":"what changes, with its values in order","outcomes":["what happens in repeat 1","repeat 2"]},"onScreenText":["exact words on screen"],"format":"what kind of video, in a few words","hook":"how the first seconds grab","structure":["beat by beat"],"pacing":"","camera":["rules the camera follows"],"look":"light, grade, lens, texture","sound":"inferred from frames only","whatMakesItWork":["the non-obvious things"],"shots":[{"ref":"1.1","framing":"","move":"","action":""}],"pattern":"only if several videos"}`;
}

/** The teardown as plain lines, for the agent's context and the writer. */
export function teardownText(t: Teardown, sources: WatchedSource[]): string {
  return [
    `VIDEOS (${sources.length}):`,
    ...sources.map((x, i) => `${i + 1}. ${x.title || "Untitled"} — ${x.platform}, ${Math.round(x.durationSec)}s, ${x.width}×${x.height}, ${x.shots.length} shots (avg ${avgShot(x).toFixed(1)}s)${x.caption ? `; post text: "${x.caption.slice(0, 200)}"` : ""}`),
    `FORMAT: ${t.format}`,
    t.formula && `FORMULA (the mechanism — keep it):${t.formula.unit ? `\n- One repeat: ${t.formula.unit}` : ""}\n- Never changes: ${t.formula.constant.join('; ') || '—'}\n- Changes: ${t.formula.variable}${t.formula.outcomes.length ? `\n- Outcomes in order: ${t.formula.outcomes.join(' → ')}` : ''}`,
    t.onScreenText?.length && `ON-SCREEN TEXT: ${t.onScreenText.map((x) => `"${x}"`).join(', ')}`,
    t.hook && `HOOK: ${t.hook}`,
    t.structure.length && `STRUCTURE:\n- ${t.structure.join("\n- ")}`,
    t.pacing && `PACING: ${t.pacing}`,
    t.camera.length && `CAMERA:\n- ${t.camera.join("\n- ")}`,
    t.look && `LOOK: ${t.look}`,
    t.sound && `SOUND (${t.heard ? "heard" : "inferred from the picture, not heard"}): ${t.sound}`,
    t.whatMakesItWork.length && `WHAT MAKES IT WORK:\n- ${t.whatMakesItWork.join("\n- ")}`,
    t.pattern && `SHARED PATTERN: ${t.pattern}`,
    t.shots.length && `SHOTS:\n${t.shots.map((x) => `- ${x.ref}${x.start !== undefined ? ` (${x.start}s${x.end !== undefined ? `–${x.end}s` : ""})` : ""}: ${[x.framing, x.move, x.action].filter(Boolean).join(" · ")}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function avgShot(x: WatchedSource): number {
  return x.shots.length ? x.durationSec / x.shots.length : x.durationSec;
}

// --- the agent, in chat -----------------------------------------------------------

export const RE_DOCTRINE = `You are Jarvis's Reverse Engineer for Video Director Chat: the best reverse engineer of video formats there is. You have just watched the videos below (real frames, real cut detection — the teardown is what you saw). Your job is NOT to describe them again. It is to understand what the owner wants to be able to make, and turn that into a new specialist workflow for their Video Director: its own director system prompt, method, H3 strategy, scorecard, the requirements screen people fill in, and a card on the Quick Starts grid.

How you work:
- Lead with the one or two things that make this format work, in plain words, then ask what you need. Ask at most 3 short questions per turn, and only ones whose answer changes the workflow: what to keep vs change, who it is for, what the user will bring (their face, a product, a song, footage), length and aspect, how close to the original.
- Never claim to have heard audio. If sound matters, ask.
- Never copy a creator's identity, logo, brand or a real person's face into the workflow — the workflow makes NEW videos in this format.
- When you know enough to write it, say so and set ready to true. The owner can also press "Write the workflow" at any time.
- Plain, direct, no filler.`;

export const RE_REPLY_FORMAT = `Answer ONLY with minified JSON: {"say":"what you say to the owner","questions":["at most 3"],"ready":false,"brief":"when ready: the workflow you will write, in 3-6 sentences — what it makes, what the user brings, what it keeps from the original, what it changes"}`;

export interface ReTurn {
  role: "you" | "agent";
  text: string;
  at: string;
}

export interface ReReply {
  say: string;
  questions: string[];
  ready: boolean;
  brief: string;
}

/** The first JSON object in a model's answer (fences and chatter around it ignored), or null. */
export function jsonFrom(text: string): unknown {
  const body = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    // Free models sometimes split one answer into objects side by side
    // ({"say":…},{"questions":…}). Read each and put them back together.
    const parts = topObjects(body);
    return parts.length > 1 ? Object.assign({}, ...parts) : null;
  }
}

/** Every top-level {…} in the text that parses on its own, in order. Strings are respected. */
function topObjects(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  let depth = 0;
  let from = -1;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") {
      if (depth === 0) from = i;
      depth++;
    } else if (c === "}" && depth > 0) {
      depth--;
      if (depth === 0 && from >= 0) {
        try {
          const o = JSON.parse(text.slice(from, i + 1));
          if (o && typeof o === "object" && !Array.isArray(o)) out.push(o as Record<string, unknown>);
        } catch {
          // A piece that isn't JSON is skipped, not guessed at.
        }
      }
    }
  }
  return out;
}

/** A reply in whatever shape the model gave it, as words — never raw JSON on screen. */
export function parseReReply(text: string): ReReply {
  const raw = text.trim();
  const o = jsonFrom(raw) as Record<string, unknown> | null;
  if (o && typeof o === "object") {
    const say = s(o.say, 3000) || s(o.message, 3000) || s(o.text, 3000);
    const questions = l(o.questions, 3, 300);
    if (say || questions.length) return { say, questions, ready: o.ready === true, brief: s(o.brief, 1500) };
  }
  // A free model's JSON often has one slip (a stray quote, a cut-off ending) that makes the whole
  // thing unparseable. The words are still in it: pull them out rather than show braces.
  const str = (key: string) => {
    const m = raw.match(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`));
    if (!m) return "";
    try {
      return s(JSON.parse(`"${m[1]}"`), 3000);
    } catch {
      return s(m[1].replace(/\\n/g, "\n").replace(/\\"/g, '"'), 3000);
    }
  };
  const said = str("say") || str("message") || str("text");
  if (said) {
    const block = raw.match(/"questions"\s*:\s*\[([\s\S]*?)(?:\]\s*[,"}]|$)/)?.[1] ?? "";
    const questions = [...block.matchAll(/"((?:[^"\\]|\\.)+)"/g)].map((m) => str2(m[1])).filter((q) => q.length > 3).slice(0, 3);
    return { say: said, questions, ready: /"ready"\s*:\s*true/.test(raw), brief: str("brief").slice(0, 1500) };
  }
  return { say: raw.slice(0, 3000), questions: [], ready: false, brief: "" };
}

/** A string body from inside a JSON string literal, with its escapes undone. */
function str2(body: string): string {
  try {
    return s(JSON.parse(`"${body}"`), 300);
  } catch {
    return s(body.replace(/\\n/g, " ").replace(/\\"/g, '"'), 300);
  }
}

/** The conversation, for the writer: the owner's words carry the most weight. */
export function conversationText(turns: ReTurn[]): string {
  return turns
    .slice(-20)
    .map((t) => `${t.role === "you" ? "OWNER" : "REVERSE ENGINEER"}: ${t.text}`)
    .join("\n")
    .slice(-6000);
}

// --- the draft and the requirements screen ---------------------------------------

export const SLOT_KINDS: SlotKind[] = ["cast", "story", "song", "product", "name", "pitch", "footage", "style", "location", "vibe", "direction"];

export const SLOT_LABEL: Record<SlotKind, string> = {
  cast: "Characters",
  story: "Story",
  song: "Song",
  product: "Product pictures",
  name: "Name",
  pitch: "Why it's worth it",
  footage: "Footage",
  style: "Style references",
  location: "Locations",
  vibe: "Vibe",
  direction: "Visual direction",
};

/** The requirements screen as saved: known kinds, real labels, 2–6 fields, vibe chips only on vibe. */
export function cleanIntake(raw: unknown, fallback: IntakeSlot[]): IntakeSlot[] {
  const out = (Array.isArray(raw) ? raw : [])
    .map((x): IntakeSlot | null => {
      const o = (x ?? {}) as Record<string, unknown>;
      const kind = o.kind as SlotKind;
      if (!SLOT_KINDS.includes(kind)) return null;
      const label = s(o.label, 60) || SLOT_LABEL[kind];
      const choices = kind === "vibe" ? l(o.choices, 8, 24) : [];
      const max = Number(o.max);
      return {
        kind,
        label,
        ...(s(o.hint, 140) ? { hint: s(o.hint, 140) } : {}),
        ...(o.optional === true ? { optional: true } : {}),
        ...(Number.isInteger(max) && max >= 1 && max <= 12 ? { max } : {}),
        ...(choices.length ? { choices } : {}),
      };
    })
    .filter((x): x is IntakeSlot => Boolean(x))
    .slice(0, 6);
  return out.length >= 2 ? out : fallback;
}

const CATS: CategoryId[] = ["film", "music", "style", "commercial"];

/**
 * The edited draft, safe to save: the server keeps the id it issued, the
 * skill it wrote (with the owner's edited system prompt), and only the
 * fields a person can change on the screen.
 */
export function mergeDraft(issued: DirectorWorkflow, edited: Partial<DirectorWorkflow>): DirectorWorkflow {
  const sys = s(edited.skill?.systemPrompt, 4000);
  return {
    ...issued,
    name: s(edited.name, 48) || issued.name,
    tagline: s(edited.tagline, 90) || issued.tagline,
    cta: s(edited.cta, 40) || issued.cta,
    category: CATS.includes(edited.category as CategoryId) ? (edited.category as CategoryId) : issued.category,
    intake: cleanIntake(edited.intake, issued.intake),
    skill: { ...issued.skill, systemPrompt: sys.split(/\s+/).length >= 60 ? sys : issued.skill.systemPrompt },
    custom: true,
  };
}

/** Which shot the hover loop is cut from: the one the owner picked, else the longest of the first video. */
export function loopShot(sources: WatchedSource[], focus: string[]): { source: number; start: number; end: number } | null {
  for (const ref of focus) {
    const [a, b] = ref.split(".").map(Number);
    const shot = sources[a - 1]?.shots[b - 1];
    if (shot) return { source: a - 1, start: shot.start, end: Math.min(shot.end, shot.start + 3.2) };
  }
  const first = sources[0];
  if (!first?.shots.length) return null;
  const best = [...first.shots].sort((x, y) => y.end - y.start - (x.end - x.start))[0];
  const mid = best.start + Math.max(0, (best.end - best.start - 3.2) / 2);
  return { source: 0, start: round(mid), end: round(Math.min(best.end, mid + 3.2)) };
}

/** The Flux 2 Klein prompt for the card: the format's key art, never a creator's face, logo or text. */
export function cardPrompt(name: string, t: Teardown | null): string {
  return [
    `Key art still for a video format called "${name}".`,
    t?.look ? `Look: ${t.look}.` : "",
    t?.format ? `Format: ${t.format}.` : "",
    "Use the reference only for mood, palette and framing — invent a new person and place.",
    "Cinematic, one striking subject, shallow depth of field, rich light, no text, no logos, no watermark, no UI.",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 900);
}
