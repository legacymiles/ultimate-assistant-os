// ---------------------------------------------------------------------------
// VFX Direction Blocks and Lip Sync Blocks — the owner directing a stretch of
// the song by hand, on the cutting room's timeline.
//
// A Direction Block says, for [startSec, endSec): HOW the picture moves there
// (one of ten pacing presets, Slow Burn → Chaos Mode), WHAT should happen (the
// owner's own words), how hard (intensity + a curve over the block), and what
// in the music drives it (beats, bass, snares, vocals, melody, drops, the
// director's choice, or nothing). A Lip Sync Block says who performs there.
//
// Everything a block asks for is real in two places, and only two:
//
//   1. The CUT. `applyDirections` rewrites the director's EDL inside each
//      block: shot lengths, cut points on the chosen musical triggers, the
//      preset's transitions, camera, motion and VFX, an intensity curve, enter
//      and exit transitions. The bridge renders exactly that (edit.mjs).
//   2. The GENERATION. `planSegments` splits the song at every block edge and
//      writes each piece its OWN brief — that piece's timestamps, preset,
//      prompt, intensity, response, performer and the pieces either side — so
//      no segment is handed the whole timeline. The PC renders each brief with
//      H3; a performer image is lip-synced to that slice of the song (H3's
//      audio guide), a performance video is cut in sync, untouched.
//
// Lip sync wins every conflict. Inside a lip block the picture must play 1:1
// with the song, so motion that breaks timing (speed changes, reverse,
// stutter, freeze) is removed, and effects that would distort or cover the
// mouth are swapped for ones that work AROUND the artist — light, grade,
// camera — at capped strength. Every swap is written down (`adapted`) so the
// owner sees what changed and why, instead of an effect silently vanishing.
//
// Pure and deterministic: same blocks, same song → same cut, same briefs.
// ---------------------------------------------------------------------------

import type { MusicMap, StructureLabel } from "../audio/music-map";
import { technique } from "../fx/catalog";
import { beatOf, momentsOf } from "./energy";
import type { CoverageSlot, Edl, EdlEvent, FxUse, GradeUse, OverlayUse, Transition } from "./edl";

// ----- the ten pacing presets ------------------------------------------------

export type PacingId =
  | "slow-burn"
  | "weightless"
  | "flow-state"
  | "hypnotic-loop"
  | "pulse"
  | "speed-ramp"
  | "impact-cuts"
  | "rapid-fire"
  | "explosive"
  | "chaos";

/** How a preset moves the picture. Each is a different algorithm, not a rate. */
export type PacingBehaviour = "burn" | "float" | "flow" | "loop" | "pulse" | "ramp" | "impact" | "rapid" | "burst" | "chaos";

export interface PacingPreset {
  id: PacingId;
  /** 1 = slowest and calmest, 10 = fastest and most intense. */
  n: number;
  name: string;
  /** One line, plain words: what you will see. */
  short: string;
  /** The block's colour on the timeline (OKLCH hue). */
  hue: number;
  /** Three or four things it does, for the side panel. */
  does: string[];
  behaviour: PacingBehaviour;
  /** Shot length, in beats: never shorter than [0], never longer than [1]. */
  shotBeats: [number, number];
  /** Joins between its own shots, in order of preference. Empty = hard cuts. */
  joins: string[];
  /** Join length in beats. */
  joinBeats: number;
  /** Always on across the block, at the block's intensity. */
  base: string[];
  /** Fired on the music's triggers. */
  hits: string[];
  grade: string[];
  overlays: string[];
  /** What the generator is told about movement for a shot under this preset. */
  shoot: string;
  defaultCurve: CurveId;
  defaultResponse: ResponseId;
  defaultIntensity: number;
}

export const PACING: PacingPreset[] = [
  {
    id: "slow-burn", n: 1, name: "Slow Burn", hue: 28,
    short: "Long, patient shots that develop slowly; light and atmosphere build almost unnoticed.",
    does: ["Shots held for two bars or more", "Slow push-ins, never a jolt", "Long dissolves", "The grade warms up across the block"],
    behaviour: "burn", shotBeats: [8, 16], joins: ["dissolve", "dip-black"], joinBeats: 2,
    base: ["slow-push", "vignette"], hits: ["light-leak"], grade: ["film-emulation", "warm"], overlays: ["letterbox", "film-grain"],
    shoot: "very slow, elegant camera movement; a gradual dolly in; atmosphere and light build slowly; nothing sudden",
    defaultCurve: "build", defaultResponse: "melody", defaultIntensity: 0.45,
  },
  {
    id: "weightless", n: 2, name: "Weightless", hue: 210,
    short: "Everything floats: slow motion, drifting particles, soft bloom and dreamy blends.",
    does: ["Slow motion on every shot", "Frame-blended, floaty movement", "Bloom and light leaks", "Soft blur transitions"],
    behaviour: "float", shotBeats: [4, 8], joins: ["blur-through", "light-leak-in", "dissolve"], joinBeats: 1.5,
    base: ["frame-blend", "handheld-drift"], hits: ["light-leak"], grade: ["bloom", "halation"], overlays: ["light-leak"],
    shoot: "suspended, floating motion as if underwater or in zero gravity; slow drifting particles; a smooth gliding camera",
    defaultCurve: "waves", defaultResponse: "melody", defaultIntensity: 0.55,
  },
  {
    id: "flow-state", n: 3, name: "Flow State", hue: 175,
    short: "One continuous movement: shots melt into each other with no hard cuts at all.",
    does: ["No hard cuts — every join is a morph", "Motion trails carry movement across shots", "A steady gliding camera", "Organic, unbroken rhythm"],
    behaviour: "flow", shotBeats: [3, 6], joins: ["morph-dissolve", "blur-through"], joinBeats: 1,
    base: ["handheld-drift", "motion-trail"], hits: [], grade: ["cinematic-contrast"], overlays: [],
    shoot: "continuous fluid movement; the camera never stops gliding; shapes and colours flow into the next scene",
    defaultCurve: "flat", defaultResponse: "melody", defaultIntensity: 0.5,
  },
  {
    id: "hypnotic-loop", n: 4, name: "Hypnotic Loop", hue: 285,
    short: "The same short movements repeat in rhythm until the pattern itself becomes the image.",
    does: ["A 2–3 shot pattern repeated on the beat", "Stutter repeats", "Mirror and kaleidoscope patterns", "Repeated push-ins"],
    behaviour: "loop", shotBeats: [1, 2], joins: [], joinBeats: 0,
    base: ["mirror"], hits: ["kaleidoscope", "punch-in"], grade: ["neon"], overlays: ["vignette"],
    shoot: "a repeating, cyclical movement; the camera circles and returns to the same framing; looping motion",
    defaultCurve: "waves", defaultResponse: "beat", defaultIntensity: 0.6,
  },
  {
    id: "pulse", n: 5, name: "Pulse", hue: 330,
    short: "The picture breathes with the music: zooms, glow and flashes swell and recede in waves.",
    does: ["Effects swell and fall away every bar", "Zoom pulses on the downbeat", "Glow that breathes", "A cut on every bar"],
    behaviour: "pulse", shotBeats: [4, 4], joins: ["zoom-in"], joinBeats: 0.5,
    base: ["punch-in"], hits: ["light-burst", "punch-in"], grade: ["bloom", "high-saturation"], overlays: [],
    shoot: "rhythmic movement that expands and contracts; lights pulse; the camera breathes in and out",
    defaultCurve: "waves", defaultResponse: "bass", defaultIntensity: 0.6,
  },
  {
    id: "speed-ramp", n: 6, name: "Speed Ramp", hue: 48,
    short: "Slow motion that snaps to full speed and back — the drama is in the change of speed.",
    does: ["Every shot ramps slow → fast or fast → slow", "Whip pans between shots", "Builds up speed across the block", "A freeze on the strongest hit"],
    behaviour: "ramp", shotBeats: [2, 4], joins: ["whip-pan", "swish-pan"], joinBeats: 0.5,
    base: ["speed-ramp"], hits: ["punch-in"], grade: ["teal-orange"], overlays: [],
    shoot: "dynamic action that accelerates suddenly then slows dramatically; motion with strong speed changes",
    defaultCurve: "escalate", defaultResponse: "beat", defaultIntensity: 0.65,
  },
  {
    id: "impact-cuts", n: 7, name: "Impact Cuts", hue: 12,
    short: "Held shots punctuated by hard hits: punch-ins, shakes and flashes on the moments that matter.",
    does: ["Punch-in zoom on every hit", "Camera shake on the strongest", "Flash transitions", "A freeze-frame on the biggest hit"],
    behaviour: "impact", shotBeats: [2, 4], joins: ["flash-white", "zoom-in"], joinBeats: 0.25,
    base: [], hits: ["punch-in", "camera-shake", "flash-frame"], grade: ["cinematic-contrast"], overlays: [],
    shoot: "powerful, deliberate action with sudden impacts; the camera holds, then jolts",
    defaultCurve: "flat", defaultResponse: "snare", defaultIntensity: 0.75,
  },
  {
    id: "rapid-fire", n: 8, name: "Rapid Fire", hue: 95,
    short: "Fast, energetic editing: a cut on every beat or faster, whip pans, glitches and quick zooms.",
    does: ["A cut every half-beat to one beat", "Whip pans and glitch transitions", "RGB split and quick zooms", "Many changes in quick succession"],
    behaviour: "rapid", shotBeats: [0.5, 1], joins: ["whip-pan", "glitch-cut", "swish-pan"], joinBeats: 0.25,
    base: ["handheld-drift"], hits: ["punch-in", "rgb-split", "camera-shake"], grade: ["high-saturation"], overlays: [],
    shoot: "fast, energetic camera movement; quick whip pans and rapid zooms; high energy action",
    defaultCurve: "flat", defaultResponse: "beat", defaultIntensity: 0.8,
  },
  {
    id: "explosive", n: 9, name: "Explosive", hue: 18,
    short: "Huge build-ups and releases: bursts of light, shockwave shakes and slow-motion aftermath.",
    does: ["Light bursts and invert flashes on the hits", "Shockwave camera shake", "Slow-motion aftermath after each burst", "Burn and radial-wipe transitions"],
    behaviour: "burst", shotBeats: [1, 4], joins: ["film-burn", "radial-wipe", "flash-white"], joinBeats: 0.5,
    base: [], hits: ["light-burst", "camera-shake", "invert-flash", "fisheye"], grade: ["high-saturation", "cinematic-contrast"], overlays: ["light-leak"],
    shoot: "massive visual transformation; bursts of light and energy; shockwaves ripple through the environment",
    defaultCurve: "burst", defaultResponse: "drop", defaultIntensity: 0.9,
  },
  {
    id: "chaos", n: 10, name: "Chaos Mode", hue: 300,
    short: "Unpredictable on purpose: every shot gets a different mix of effects, angles and timing.",
    does: ["A new effect combination every shot", "Random speed, reverse and stutter", "Lens warp, Dutch tilt, glitch", "Same subject throughout, so it stays one film"],
    behaviour: "chaos", shotBeats: [0.5, 2], joins: ["glitch-cut", "slice", "whip-pan", "squeeze", "radial-wipe"], joinBeats: 0.25,
    base: [], hits: ["glitch", "rgb-split", "pixelate", "kaleidoscope", "lens-distortion", "dutch-tilt", "camera-shake", "invert-flash"], grade: ["neon", "analog-video"], overlays: ["scanlines"],
    shoot: "unpredictable, experimental visual transformations; aggressive camera movement and distortion; the same subject and setting throughout",
    defaultCurve: "alternate", defaultResponse: "freestyle", defaultIntensity: 0.85,
  },
];

const BY_PACING = new Map(PACING.map((p) => [p.id, p]));
export const pacing = (id: PacingId | string): PacingPreset => BY_PACING.get(id as PacingId) ?? PACING[0];

// ----- music response ---------------------------------------------------------

export type ResponseId = "beat" | "bass" | "snare" | "vocal" | "melody" | "drop" | "freestyle" | "none";

export const RESPONSES: { id: ResponseId; name: string; short: string }[] = [
  { id: "beat", name: "Beat Sync", short: "Effects and cuts on the beats." },
  { id: "bass", name: "Bass Reactive", short: "Hits on the kicks and bass." },
  { id: "snare", name: "Snare Hits", short: "Impacts on the snares and claps." },
  { id: "vocal", name: "Vocal Reactive", short: "Follows the voice coming in and its delivery." },
  { id: "melody", name: "Melody Flow", short: "Moves with the phrases and melodic changes." },
  { id: "drop", name: "Drop Detection", short: "Builds into the drops and hits them." },
  { id: "freestyle", name: "Freestyle", short: "The director picks the strongest moments." },
  { id: "none", name: "No Sync", short: "Follows the preset's own clock, not the audio." },
];

// ----- intensity curves -------------------------------------------------------

export type CurveId = "flat" | "build" | "burst" | "waves" | "slowdown" | "stop" | "escalate" | "alternate";

export const CURVES: { id: CurveId; name: string; short: string }[] = [
  { id: "flat", name: "Steady", short: "The same strength all the way through." },
  { id: "build", name: "Gradual build", short: "Starts subtle and grows to full strength." },
  { id: "burst", name: "Sudden burst", short: "Full strength at once, then settles." },
  { id: "waves", name: "Repeating waves", short: "Swells and recedes every two bars." },
  { id: "slowdown", name: "Slowdown", short: "Starts strong and winds down." },
  { id: "stop", name: "Abrupt stop", short: "Full strength, then everything stops dead at the end." },
  { id: "escalate", name: "Escalating", short: "Steps up a level every bar." },
  { id: "alternate", name: "Calm / chaos", short: "Alternates calm and wild every two bars." },
];

export type EdgeId = "auto" | "cut" | "blend" | "flash" | "dip";

export const EDGES: { id: EdgeId; name: string }[] = [
  { id: "auto", name: "Director's choice" },
  { id: "cut", name: "Hard cut" },
  { id: "blend", name: "Blend" },
  { id: "flash", name: "Flash" },
  { id: "dip", name: "Dip to black" },
];

// ----- the blocks themselves ------------------------------------------------

export interface DirectionBlock {
  id: string;
  startSec: number;
  durationSec: number;
  pacing: PacingId;
  /** The owner's own words. The preset sets the pace; this sets what happens. */
  prompt: string;
  /** 0 = subtle, 1 = extreme. */
  intensity: number;
  response: ResponseId;
  curve: CurveId;
  buildUp: boolean;
  fadeOut: boolean;
  enter: EdgeId;
  exit: EdgeId;
  enabled: boolean;
  /** When it was made — the later block wins a conflicting overlap. */
  createdAt: number;
  /** Set when the AI Director suggested it and the owner approved it. */
  suggested?: boolean;
  /** Timing only: the pacing sets the cuts, speed and joins, and the VFX editing style keeps the effects. */
  light?: boolean;
  /**
   * The video prompt this pacing belongs to, when it was set from that prompt's
   * sheet. Its time then follows the prompt (see followPrompts) — a shot that is
   * moved or stretched keeps its pacing.
   */
  promptId?: string;
}

/** Who sings a stretch of the song. Extends the cutting room's LipRange. */
export interface Performer {
  id: string;
  name: string;
  kind: "video" | "image";
  /** The video's clip id on the PC (bridge /clip) — survives a refresh there. */
  clipId?: string;
  /** A small copy of the picture (≤ 512 px JPEG data URL) — persisted, and sent to H3 as the face to keep. */
  image?: string;
  /** For a video: where song 0:00 falls in it (a performance filmed to the track starts at its own 0). */
  offsetSec: number;
  durationSec: number;
}

export interface LipBlock {
  id: string;
  startSec: number;
  durationSec: number;
  performerId?: string | null;
  enabled?: boolean;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const endOfB = (b: { startSec: number; durationSec: number }) => b.startSec + b.durationSec;

export const MIN_DIRECTION_SEC = 0.5;

let counter = 0;
const newId = (p: string) => `${p}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function blankDirection(startSec: number, durationSec: number, id: PacingId = "slow-burn", now = Date.now()): DirectionBlock {
  const p = pacing(id);
  return {
    id: newId("vfx"),
    startSec: r3(Math.max(0, startSec)),
    durationSec: r3(Math.max(MIN_DIRECTION_SEC, durationSec)),
    pacing: p.id,
    prompt: "",
    intensity: p.defaultIntensity,
    response: p.defaultResponse,
    curve: p.defaultCurve,
    buildUp: false,
    fadeOut: false,
    enter: "auto",
    exit: "auto",
    enabled: true,
    createdAt: now,
  };
}

/** Change the preset; settings the owner never touched follow the new preset's defaults. */
export function withPacing(b: DirectionBlock, id: PacingId): DirectionBlock {
  const was = pacing(b.pacing);
  const next = pacing(id);
  return {
    ...b,
    pacing: next.id,
    intensity: b.intensity === was.defaultIntensity ? next.defaultIntensity : b.intensity,
    response: b.response === was.defaultResponse ? next.defaultResponse : b.response,
    curve: b.curve === was.defaultCurve ? next.defaultCurve : b.curve,
  };
}

/** Put a block on the song: inside it, at least the minimum length. */
export function clampDirection(b: DirectionBlock, songSec: number): DirectionBlock {
  const dur = clamp(b.durationSec, MIN_DIRECTION_SEC, Math.max(MIN_DIRECTION_SEC, songSec));
  return { ...b, startSec: r3(clamp(b.startSec, 0, Math.max(0, songSec - dur))), durationSec: r3(dur) };
}

export function duplicateDirection(list: DirectionBlock[], id: string, songSec: number, now = Date.now()): DirectionBlock[] {
  const b = list.find((x) => x.id === id);
  if (!b) return list;
  // Right after the original, so the copy is visible and the pattern carries on.
  const copy = clampDirection({ ...b, id: newId("vfx"), startSec: endOfB(b), createdAt: now, suggested: undefined }, songSec);
  return sortDirections([...list, copy]);
}

export const sortDirections = (list: DirectionBlock[]) => [...list].sort((a, b) => a.startSec - b.startSec || a.createdAt - b.createdAt);

/**
 * The nearest beat, or bar, to a time — so a block dragged by hand lands on the
 * music. Nothing within `tolSec` → the time unchanged.
 */
export function snapSec(t: number, map: Pick<MusicMap, "bars" | "bpm" | "durationSec"> | null, tolSec = 0.25): number {
  if (!map || !map.bars.length) return r3(t);
  const beat = 60 / Math.max(40, Math.min(220, map.bpm || 120));
  let best = t;
  let bestD = tolSec;
  for (const bar of map.bars) {
    if (bar > t + 4 * beat) break;
    for (let k = 0; k < 4; k++) {
      const g = bar + k * beat;
      // Bars pull harder than beats: a bar wins a tie at twice the distance.
      const d = Math.abs(g - t) / (k === 0 ? 2 : 1);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
  }
  if (Math.abs(t) < tolSec) best = 0;
  if (Math.abs(map.durationSec - t) < tolSec) best = map.durationSec;
  return r3(best);
}

// ----- overlaps and conflicts -------------------------------------------------

export interface BlockIssue {
  kind: "overlap" | "conflict" | "lip-adapted" | "lip-overlap";
  ids: string[];
  fromSec: number;
  toSec: number;
  text: string;
}

/** Two presets can share a stretch when they are within four steps of each other. */
export const compatible = (a: PacingId, b: PacingId) => Math.abs(pacing(a).n - pacing(b).n) <= 4;

/** Every place blocks overlap, and whether the overlap works. */
export function blockIssues(directions: DirectionBlock[], lips: LipBlock[] = []): BlockIssue[] {
  const out: BlockIssue[] = [];
  const on = directions.filter((d) => d.enabled);
  for (let i = 0; i < on.length; i++) {
    for (let j = i + 1; j < on.length; j++) {
      const a = on[i];
      const b = on[j];
      const from = Math.max(a.startSec, b.startSec);
      const to = Math.min(endOfB(a), endOfB(b));
      if (to - from <= 0.05) continue;
      const pa = pacing(a.pacing);
      const pb = pacing(b.pacing);
      const later = a.createdAt >= b.createdAt ? a : b;
      if (compatible(a.pacing, b.pacing)) {
        const lead = pa.n >= pb.n ? pa : pb;
        out.push({ kind: "overlap", ids: [a.id, b.id], fromSec: r3(from), toSec: r3(to), text: `${pa.name} and ${pb.name} share ${fmt(from)}–${fmt(to)}: ${lead.name} sets the cut, both prompts and effects are used.` });
      } else {
        out.push({ kind: "conflict", ids: [a.id, b.id], fromSec: r3(from), toSec: r3(to), text: `${pa.name} and ${pb.name} can't both run at ${fmt(from)}–${fmt(to)} — one holds long shots, the other cuts every beat. ${pacing(later.pacing).name} (the newer block) wins there.` });
      }
    }
  }
  const lipOn = lips.filter((l) => l.enabled !== false);
  for (let i = 0; i < lipOn.length; i++) {
    for (let j = i + 1; j < lipOn.length; j++) {
      const from = Math.max(lipOn[i].startSec, lipOn[j].startSec);
      const to = Math.min(endOfB(lipOn[i]), endOfB(lipOn[j]));
      if (to - from > 0.05) out.push({ kind: "lip-overlap", ids: [lipOn[i].id, lipOn[j].id], fromSec: r3(from), toSec: r3(to), text: `Two lip-sync blocks overlap at ${fmt(from)}–${fmt(to)}; one mouth can only sing once.` });
    }
  }
  for (const d of on) {
    const p = pacing(d.pacing);
    const risky = [...p.base, ...p.hits].filter((id) => FACE_BREAKING.has(id));
    if (!risky.length) continue;
    for (const l of lipOn) {
      const from = Math.max(d.startSec, l.startSec);
      const to = Math.min(endOfB(d), endOfB(l));
      if (to - from <= 0.05) continue;
      out.push({ kind: "lip-adapted", ids: [d.id, l.id], fromSec: r3(from), toSec: r3(to), text: `During the lip sync at ${fmt(from)}–${fmt(to)}, ${p.name}'s ${risky.map(nameOf).join(", ")} would cover or bend the face — they become light and camera effects around the artist instead.` });
    }
  }
  return out;
}

// ----- lip-sync protection ----------------------------------------------------

/** Effects that distort, split, cover or replace the face. */
const FACE_BREAKING = new Set(["kaleidoscope", "mirror", "pixelate", "glitch", "feedback", "fisheye", "lens-distortion", "invert-flash", "strobe", "double-exposure", "split-screen", "triptych", "motion-trail", "frame-blend", "frame-skip"]);
/** What each becomes during lip sync: something that works around the artist. */
const AROUND: Record<string, string | null> = {
  kaleidoscope: "light-burst",
  mirror: "vignette",
  pixelate: "light-burst",
  glitch: "rgb-split",
  feedback: "light-leak",
  fisheye: "punch-in",
  "lens-distortion": "punch-in",
  "invert-flash": "flash-frame",
  strobe: "flash-frame",
  "motion-trail": null,
  "frame-blend": null,
  "frame-skip": null,
  "double-exposure": null,
  "split-screen": null,
  triptych: null,
};
/** Caps during lip sync: enough to feel, never enough to lose the mouth. */
const LIP_CAP: Record<string, number> = { "rgb-split": 0.2, "camera-shake": 0.35, "punch-in": 0.6, "flash-frame": 0.5, "light-burst": 0.7, "handheld-drift": 0.5 };

export interface Adaptation {
  atSec: number;
  from: string;
  to: string | null;
  why: string;
}

/** An event made safe for lip sync. Returns the event and what had to change. */
export function protectLip(e: EdlEvent): { event: EdlEvent; adapted: Adaptation[] } {
  const adapted: Adaptation[] = [];
  const fx: FxUse[] = [];
  for (const f of e.fx) {
    if (FACE_BREAKING.has(f.id)) {
      const to = AROUND[f.id] ?? null;
      adapted.push({ atSec: e.atSec, from: f.id, to, why: to ? `${nameOf(f.id)} would bend or cover the face; ${nameOf(to)} keeps the energy around the artist.` : `${nameOf(f.id)} would smear the mouth; dropped while the artist sings.` });
      if (to && !fx.some((x) => x.id === to)) fx.push({ ...f, id: to, intensity: Math.min(f.intensity, LIP_CAP[to] ?? 0.6) });
      continue;
    }
    fx.push(LIP_CAP[f.id] !== undefined ? { ...f, intensity: Math.min(f.intensity, LIP_CAP[f.id]) } : f);
  }
  const out: EdlEvent = { ...e, fx };
  // The picture must play 1:1 with the song while a mouth is moving to it.
  for (const [field, label] of [["speed", "speed change"], ["reverse", "reverse"], ["stutter", "stutter"], ["freezeSec", "freeze"]] as const) {
    if (out[field] !== undefined && out[field] !== false) {
      adapted.push({ atSec: e.atSec, from: label, to: null, why: `A ${label} would pull the mouth off the words; the performance plays at real speed.` });
      delete out[field];
    }
  }
  if (out.layer) {
    adapted.push({ atSec: e.atSec, from: out.layer.mode, to: null, why: "A second picture over the face would hide the performance." });
    delete out.layer;
  }
  if (out.transitionIn && ["glitch-cut", "slice", "squeeze", "radial-wipe", "iris"].includes(out.transitionIn.id)) {
    adapted.push({ atSec: e.atSec, from: out.transitionIn.id, to: "flash-white", why: `${nameOf(out.transitionIn.id)} cuts through the face; a flash lands the cut without it.` });
    out.transitionIn = { id: "flash-white", durSec: Math.min(out.transitionIn.durSec, 0.15) };
  }
  return { event: out, adapted };
}

// ----- triggers: what in the music drives a block -----------------------------

/** The moments in [from, to) that a response mode reacts to, time-sorted, with strength. */
export function triggersFor(map: MusicMap, response: ResponseId, from: number, to: number): { atSec: number; strength: number }[] {
  const beat = beatOf(map);
  const inside = (t: number) => t >= from - 1e-6 && t < to - 1e-6;
  const ev = (kinds: string[], min = 0) => map.events.filter((e) => kinds.includes(e.kind) && e.strength >= min && inside(e.atSec)).map((e) => ({ atSec: e.atSec, strength: e.strength }));
  const beats = () => {
    const out: { atSec: number; strength: number }[] = [];
    for (const bar of map.bars) for (let k = 0; k < (map.meter?.beatsPerBar ?? 4); k++) {
      const t = bar + k * beat;
      if (inside(t)) out.push({ atSec: t, strength: k === 0 ? 1 : 0.6 });
    }
    return out;
  };
  let list: { atSec: number; strength: number }[];
  switch (response) {
    case "beat": list = beats(); break;
    case "bass": list = ev(["kick"], 0.3); break;
    case "snare": list = ev(["snare", "accent"], 0.3); break;
    case "vocal": list = ev(["vocal-in", "adlib", "accent"]); break;
    case "melody": list = [...map.phrases.filter((p) => inside(p.startSec)).map((p) => ({ atSec: p.startSec, strength: p.major ? 1 : 0.6 })), ...ev(["accent"], 0.5)]; break;
    case "drop": {
      const drops = momentsOf(map).drops.filter((d) => d.at >= from - 4 * beat && d.at < to);
      list = drops.flatMap((d) => [{ atSec: d.at, strength: 1 }, ...beats().filter((b) => b.atSec >= d.build.from && b.atSec < d.at).map((b) => ({ atSec: b.atSec, strength: 0.3 + 0.5 * ((b.atSec - d.build.from) / Math.max(0.01, d.at - d.build.from)) }))]).filter((x) => inside(x.atSec));
      if (!list.length) list = ev(["kick", "snare", "accent"], 0.6);
      break;
    }
    case "freestyle": list = [...ev(["drop", "accent", "kick", "snare", "vocal-in"], 0.55)]; break;
    case "none": list = []; break;
  }
  if (response === "bass" && list.length < 2) list = beats().filter((b) => b.strength === 1);
  if (response === "snare" && list.length < 2) list = beats().filter((_, i) => i % 2 === 1);
  // At most one trigger a quarter-beat apart: a flam is one hit.
  const sorted = list.sort((a, b) => a.atSec - b.atSec);
  const out: typeof list = [];
  for (const t of sorted) {
    const last = out[out.length - 1];
    if (last && t.atSec - last.atSec < beat / 4) {
      if (t.strength > last.strength) out[out.length - 1] = t;
      continue;
    }
    out.push({ atSec: r3(t.atSec), strength: clamp01(t.strength) });
  }
  return out;
}

// ----- curves -----------------------------------------------------------------

/** How strong the block is at song time t: 0–1, before the block's intensity. */
export function curveAt(b: DirectionBlock, t: number, map: Pick<MusicMap, "bpm"> | null): number {
  const span = Math.max(0.001, b.durationSec);
  const x = clamp01((t - b.startSec) / span);
  const bar = (60 / Math.max(40, Math.min(220, map?.bpm || 120))) * 4;
  const bars = (t - b.startSec) / bar;
  let v: number;
  switch (b.curve) {
    case "flat": v = 1; break;
    case "build": v = 0.25 + 0.75 * x; break;
    case "burst": v = x < 0.1 ? 1 : Math.max(0.35, 1 - (x - 0.1) * 0.8); break;
    case "waves": v = 0.55 + 0.45 * Math.sin(bars * Math.PI); break;
    case "slowdown": v = 1 - 0.7 * x; break;
    case "stop": v = x < 0.88 ? 1 : 0; break;
    case "escalate": v = Math.min(1, 0.3 + 0.7 * (Math.floor(bars + 1) / Math.max(1, Math.ceil(span / bar)))); break;
    case "alternate": v = Math.floor(bars / 2) % 2 === 0 ? 0.3 : 1; break;
  }
  if (b.buildUp && x < 0.25) v *= 0.2 + 3.2 * x;
  if (b.fadeOut && x > 0.75) v *= Math.max(0, 1 - (x - 0.75) * 4);
  return clamp01(v);
}

// ----- the cut ----------------------------------------------------------------

/** One stretch of the song with the same set of active blocks. */
interface Span {
  from: number;
  to: number;
  blocks: DirectionBlock[];
  /** The block whose preset sets the cut here. */
  lead: DirectionBlock;
}

function spansOf(directions: DirectionBlock[], durationSec: number): Span[] {
  const on = directions.filter((d) => d.enabled && d.durationSec > 0.05);
  const edges = new Set<number>();
  for (const d of on) {
    edges.add(clamp(r3(d.startSec), 0, durationSec));
    edges.add(clamp(r3(endOfB(d)), 0, durationSec));
  }
  const pts = [...edges].sort((a, b) => a - b);
  const out: Span[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const from = pts[i];
    const to = pts[i + 1];
    if (to - from < 0.05) continue;
    const mid = (from + to) / 2;
    const act = on.filter((d) => d.startSec <= mid && endOfB(d) > mid);
    if (!act.length) continue;
    // Compatible blocks: the faster preset leads. A conflict: the newer block
    // wins outright and the other is dropped here (blockIssues says so).
    let blocks = act;
    const newest = [...act].sort((a, b) => b.createdAt - a.createdAt)[0];
    if (act.some((a) => !compatible(a.pacing, newest.pacing))) blocks = act.filter((a) => compatible(a.pacing, newest.pacing));
    const lead = [...blocks].sort((a, b) => pacing(b.pacing).n - pacing(a.pacing).n || b.createdAt - a.createdAt)[0];
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.to - from) < 1e-6 && prev.lead.id === lead.id && prev.blocks.length === blocks.length && prev.blocks.every((b) => blocks.includes(b))) prev.to = to;
    else out.push({ from, to, blocks, lead });
  }
  return out;
}

/** Seeded 0–1 from a block id and a counter, for Chaos Mode and joins. */
function rand(seed: string, k: number): number {
  let h = 2166136261 ^ k;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** Cut points inside [from, to): the triggers, held to the preset's shot lengths. */
function cutPoints(span: Span, map: MusicMap): number[] {
  const p = pacing(span.lead.pacing);
  const beat = beatOf(map);
  const minLen = Math.max(1 / 24 * 3, p.shotBeats[0] * beat);
  const maxLen = Math.max(minLen, p.shotBeats[1] * beat);
  const trig = span.lead.response === "none" ? [] : triggersFor(map, span.lead.response, span.from, span.to);
  const cuts: number[] = [];
  let last = span.from;
  const room = (t: number) => t - last >= minLen - 1e-6 && span.to - t >= minLen * 0.5;
  for (const t of trig) {
    // Fill a long gap on the preset's own clock before taking the trigger.
    while (t.atSec - last > maxLen + 1e-6 && room(last + maxLen)) {
      last = r3(last + maxLen);
      cuts.push(last);
    }
    if (room(t.atSec)) {
      last = t.atSec;
      cuts.push(r3(t.atSec));
    }
  }
  // Pulse cuts on every bar; Rapid Fire and Chaos never leave the max behind.
  while (span.to - last > maxLen + 1e-6) {
    const step = p.behaviour === "chaos" ? minLen + (maxLen - minLen) * rand(span.lead.id, cuts.length) : maxLen;
    if (span.to - (last + step) < minLen * 0.5) break;
    last = r3(last + step);
    cuts.push(last);
  }
  return cuts;
}

export interface DirectionsInput {
  map: MusicMap;
  directions: DirectionBlock[];
  lips?: LipBlock[];
  coverage: CoverageSlot[];
  /** Per coverage slot: true when that slot is a lip-sync performance. */
  lipSlots?: boolean[];
}

export interface DirectionsResult {
  edl: Edl;
  adapted: Adaptation[];
  issues: BlockIssue[];
  /** Plain lines for the board: what each block did. */
  notes: string[];
}

const nameOf = (id: string) => technique(id)?.name ?? id;
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Split the event list at time t (no-op when an event already starts there). */
function splitAt(events: EdlEvent[], t: number): EdlEvent[] {
  const i = events.findIndex((e) => e.atSec < t - 1e-6 && e.atSec + e.durSec > t + 1e-6);
  if (i < 0) return events;
  const e = events[i];
  const head = r3(t - e.atSec);
  const rate = !e.speed ? 1 : e.speed.kind === "constant" ? e.speed.rate : (e.speed.from + e.speed.to) / 2;
  const a: EdlEvent = { ...e, durSec: head, freezeSec: undefined, stutter: undefined, fx: e.fx.filter((f) => (f.fromSec ?? 0) < head).map((f) => (f.toSec !== undefined ? { ...f, toSec: Math.min(f.toSec, head) } : f)) };
  const b: EdlEvent = { ...e, id: `${e.id}b`, atSec: r3(t), durSec: r3(e.durSec - head), inSec: r3(e.inSec + head * rate), transitionIn: undefined, stutter: undefined, fx: e.fx.filter((f) => (f.toSec ?? e.durSec) > head).map((f) => ({ ...f, ...(f.fromSec !== undefined ? { fromSec: Math.max(0, f.fromSec - head) } : {}), ...(f.toSec !== undefined ? { toSec: f.toSec - head } : {}) })) };
  return [...events.slice(0, i), a, b, ...events.slice(i + 1)];
}

/**
 * The owner's blocks, written into the cut. Outside every block the director's
 * cut is left exactly as it was; inside, the lead preset re-cuts the stretch
 * from the same footage, so a block changes how the scene is edited, never
 * which scene it is.
 */
export function applyDirections(edlIn: Edl, input: DirectionsInput): DirectionsResult {
  const { map, coverage } = input;
  const lips = (input.lips ?? []).filter((l) => l.enabled !== false && l.durationSec > 0.05);
  const issues = blockIssues(input.directions, input.lips ?? []);
  const spans = spansOf(input.directions, edlIn.durationSec);
  const adapted: Adaptation[] = [];
  const notes: string[] = [];
  if (!spans.length && !lips.length) return { edl: edlIn, adapted, issues, notes };
  const beat = beatOf(map);
  let events = edlIn.events.map((e) => ({ ...e }));
  const grades: GradeUse[] = [...edlIn.grades];
  const overlays: OverlayUse[] = [...edlIn.overlays];
  const singsAt = (t: number) => lips.some((l) => t >= l.startSec - 1e-6 && t < endOfB(l) - 1e-6);
  const slotAt = (t: number) => coverage.findIndex((s) => t >= s.startSec - 1e-6 && t < s.startSec + s.durSec - 1e-6);

  for (const span of spans) {
    const p = pacing(span.lead.pacing);
    const light = !!span.lead.light;
    for (const t of [span.from, span.to]) events = splitAt(events, t);
    const inSpan = events.filter((e) => e.atSec >= span.from - 1e-6 && e.atSec < span.to - 1e-6);
    const before = events.filter((e) => e.atSec < span.from - 1e-6);
    const after = events.filter((e) => e.atSec >= span.to - 1e-6);
    // The footage this stretch already used, in order — the re-cut draws on it,
    // so the subject and the scene carry on.
    const pool = [...new Set(inSpan.map((e) => e.slot))];
    const cursor = new Map<number, number>(inSpan.map((e) => [e.slot, e.inSec]));
    let inside = cutPoints(span, map);
    if (light) {
      // Where the story moves on is always a cut; the pacing cuts in between.
      const turns = coverage.map((s) => r3(s.startSec)).filter((t) => t > span.from + 0.2 && t < span.to - 0.2);
      // The drop itself is one held picture: that is where the biggest thing in the film happens.
      const drops = p.behaviour === "burst" ? momentsOf(map).drops.map((d) => d.at) : [];
      inside = [...turns, ...inside.filter((t) => turns.every((x) => Math.abs(x - t) > 0.45) && !drops.some((d) => t > d + 0.1 && t < d + 8 * beat - 0.05))].sort((a, b) => a - b);
    }
    const cuts = [span.from, ...inside, span.to];
    const trig = span.lead.response === "none" ? [] : triggersFor(map, span.lead.response, span.from, span.to);
    const fresh: EdlEvent[] = [];
    const loopLen = 2 + Math.floor(rand(span.lead.id, 99) * 2);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const at = cuts[k];
      const dur = r3(cuts[k + 1] - at);
      if (dur < 1 / 24) continue;
      const mid = at + dur / 2;
      const lipHere = singsAt(mid);
      // A lip-sync stretch always shows the performance slot for that moment,
      // in sync with the song. Elsewhere the preset deals the pool.
      let slot: number;
      let inSec: number;
      const lipSlot = lipHere ? slotAt(at) : -1;
      if (lipSlot >= 0 && (input.lipSlots?.[lipSlot] ?? true)) {
        slot = lipSlot;
        inSec = r3(Math.max(0, at - coverage[lipSlot].startSec));
      } else {
        // On a story every moment shows what was planned for it; only a fast stretch may glance at its neighbours.
        const planned = light && !(["rapid", "chaos"].includes(p.behaviour) && k % 3 === 1) ? slotAt(at) : -1;
        const order = p.behaviour === "loop" ? k % Math.min(loopLen, Math.max(1, pool.length)) : p.behaviour === "chaos" ? Math.floor(rand(span.lead.id, k + 7) * pool.length) : k;
        slot = planned >= 0 ? planned : pool.length ? pool[order % pool.length] : Math.max(0, slotAt(at));
        const slotDur = coverage[slot]?.durSec ?? dur;
        if (planned >= 0) inSec = r3(Math.max(0, at - coverage[planned].startSec));
        else if (p.behaviour === "loop") inSec = r3(Math.min(Math.max(0, slotDur - dur), cursor.get(slot) ?? 0));
        else {
          const c = cursor.get(slot) ?? 0;
          inSec = c + dur * 1.6 > slotDur ? 0 : c;
          cursor.set(slot, r3(inSec + dur));
        }
      }
      const strength = curveAt(span.lead, mid, map) * span.lead.intensity;
      const ev: EdlEvent = {
        id: `${span.lead.id}-${k}`,
        atSec: r3(at),
        durSec: dur,
        slot,
        inSec: r3(inSec),
        fx: [],
        composition: inSpan.find((e) => e.slot === slot)?.composition ?? inSpan[0]?.composition ?? "performance",
        reason: `${p.name} (${fmtRange(span.lead)})${span.lead.prompt ? ` — "${span.lead.prompt.slice(0, 60)}"` : ""}`,
      };
      // Base treatments, at the curve's strength.
      if (!light) for (const id of p.base) if (id !== "speed-ramp") ev.fx.push({ id, intensity: r3(clamp01(0.35 + 0.65 * strength)) });
      // Hits on the triggers inside this shot.
      const hitsHere = trig.filter((t) => t.atSec >= at - 1e-6 && t.atSec < at + dur - 1e-6);
      if (!light) for (const [h, t] of hitsHere.entries()) {
        const pickFrom = p.behaviour === "chaos" ? [p.hits[Math.floor(rand(span.lead.id, k * 13 + h) * p.hits.length)], p.hits[Math.floor(rand(span.lead.id, k * 17 + h + 3) * p.hits.length)]] : p.hits.slice(0, t.strength >= 0.8 ? 3 : 1);
        for (const id of pickFrom) {
          if (!id || ev.fx.some((f) => f.id === id && (f.fromSec ?? 0) === r3(t.atSec - at))) continue;
          const len = id === "flash-frame" || id === "invert-flash" ? 2 / 24 : Math.min(dur - (t.atSec - at), Math.max(beat / 2, 0.12));
          ev.fx.push({ id, intensity: r3(clamp01(strength * (0.5 + 0.5 * t.strength))), fromSec: r3(t.atSec - at), toSec: r3(Math.min(dur, t.atSec - at + len)) });
        }
      }
      // Secondary blocks in a compatible overlap add their own signature, softer.
      for (const other of span.blocks) {
        if (light || other.id === span.lead.id) continue;
        const o = pacing(other.pacing);
        const sig = o.base[0] ?? o.hits[0];
        if (sig && sig !== "speed-ramp" && !ev.fx.some((f) => f.id === sig)) ev.fx.push({ id: sig, intensity: r3(clamp01(0.6 * curveAt(other, mid, map) * other.intensity)) });
      }
      // Each behaviour's own motion.
      switch (light && !["float", "ramp"].includes(p.behaviour) ? "" : p.behaviour) {
        case "float": ev.speed = { kind: "constant", rate: r3(0.75 - 0.25 * strength) }; break;
        case "ramp": ev.speed = k % 2 === 0 ? { kind: "ramp", from: 0.5, to: r3(1 + strength) } : { kind: "ramp", from: r3(1 + strength), to: 0.6 }; break;
        case "loop": if (dur >= beat && k % 4 === 3) ev.stutter = { sliceSec: r3(Math.max(2 / 24, beat / 4)), repeats: 3 }; break;
        case "burst": if (hitsHere.some((h) => h.strength >= 0.8) && dur >= beat * 1.5) ev.speed = { kind: "ramp", from: 1, to: 0.45 }; break;
        case "chaos": {
          const r = rand(span.lead.id, k * 31);
          if (r < 0.2 && dur >= beat) ev.stutter = { sliceSec: r3(Math.max(2 / 24, beat / 4)), repeats: 2 + Math.floor(rand(span.lead.id, k) * 3) };
          else if (r < 0.35) ev.reverse = true;
          else if (r < 0.6) ev.speed = { kind: "constant", rate: r3(0.6 + rand(span.lead.id, k + 5) * 1.2) };
          break;
        }
        case "impact": {
          const big = hitsHere.find((h) => h.strength >= 0.95);
          if (big && dur > beat * 1.5 && k % 3 === 0) ev.freezeSec = r3(Math.min(beat / 2, dur * 0.3));
          break;
        }
        default: break;
      }
      // The join from the shot before.
      if (k > 0 && p.joins.length && !light) {
        const id = p.behaviour === "chaos" ? p.joins[Math.floor(rand(span.lead.id, k * 3) * p.joins.length)] : p.joins[k % p.joins.length];
        const prevDur = fresh[fresh.length - 1]?.durSec ?? dur;
        const len = r3(Math.min(p.joinBeats * beat, dur * 0.45, prevDur * 0.45, 1.5));
        if (len >= 2 / 24) ev.transitionIn = { id, durSec: len };
      }
      fresh.push(ev);
    }
    // Enter and exit: how the block arrives from what was before it.
    if (fresh.length && !light) {
      const prevEvent = before[before.length - 1];
      const enterT = edgeTransition(span.lead.enter, "enter", span, prevEvent, singsAt(span.from - 0.01) !== singsAt(span.from + 0.01), beat, fresh[0].durSec, prevEvent?.durSec ?? 0);
      if (span.from > 0.01 && Math.abs(span.from - span.lead.startSec) < 0.01) fresh[0].transitionIn = enterT ?? undefined;
      const nextEvent = after[0];
      if (nextEvent && Math.abs(span.to - endOfB(span.lead)) < 0.01) {
        const exitT = edgeTransition(span.lead.exit, "exit", span, nextEvent, singsAt(span.to - 0.01) !== singsAt(span.to + 0.01), beat, nextEvent.durSec, fresh[fresh.length - 1].durSec);
        if (exitT !== undefined) after[0] = { ...nextEvent, transitionIn: exitT ?? undefined };
      }
      // Abrupt stop: the last beat of the block holds still — the dead stop
      // before the next thing lands.
      if (span.lead.curve === "stop" && Math.abs(span.to - endOfB(span.lead)) < 0.01) {
        const last = fresh[fresh.length - 1];
        if (!singsAt(last.atSec + last.durSec / 2)) last.freezeSec = r3(Math.min(last.durSec * 0.6, beat));
        last.fx = last.fx.filter((f) => (f.toSec ?? last.durSec) <= last.durSec - (last.freezeSec ?? 0));
      }
    }
    events = [...before, ...fresh, ...after];
    // The preset's grade and finish over the stretch — light and colour work
    // around a performer too, so they stay on during lip sync.
    const gi = clamp01(0.35 + 0.5 * span.lead.intensity);
    if (!light && p.grade.length) grades.push({ fromSec: r3(span.from), toSec: r3(span.to), stack: p.grade.map((id, i) => ({ id, intensity: r3(gi * (i ? 0.6 : 1)) })) });
    if (!light) for (const id of p.overlays) overlays.push({ id, intensity: r3(clamp01(0.3 + 0.4 * span.lead.intensity)), fromSec: r3(span.from), toSec: r3(span.to) });
    notes.push(`${fmtRange({ startSec: span.from, durationSec: span.to - span.from })}: ${p.name}${span.blocks.length > 1 ? ` + ${span.blocks.filter((b) => b !== span.lead).map((b) => pacing(b.pacing).name).join(", ")}` : ""} — ${fresh.length} shots${span.lead.response !== "none" ? `, on the ${RESPONSES.find((r) => r.id === span.lead.response)?.name.toLowerCase()}` : ""}`);
  }

  // Lip sync wins. First the edges: a performance starts and ends exactly on
  // its block, and every clip boundary inside it is a cut, so no shot ever
  // runs one performance clip's in-point across into the next.
  for (const l of lips) {
    events = splitAt(splitAt(events, r3(l.startSec)), r3(endOfB(l)));
    for (const s of coverage) if (s.startSec > l.startSec + 0.01 && s.startSec < endOfB(l) - 0.01) events = splitAt(events, r3(s.startSec));
  }
  // Performance ↔ cinematic never jumps: every lip edge with a shot on both
  // sides gets a blend, or a flash under a hard-hitting block.
  const leadAt = (t: number) => spans.find((sp) => t >= sp.from - 1e-6 && t < sp.to - 1e-6)?.lead ?? null;
  for (const l of lips) {
    for (const edge of [l.startSec, endOfB(l)]) {
      const i = events.findIndex((e) => Math.abs(e.atSec - edge) < 0.002);
      if (i <= 0) continue;
      const e = events[i];
      const lead = leadAt(edge);
      const block = lead && Math.abs(edge - (edge === l.startSec ? lead.startSec : endOfB(lead))) < 0.01 ? (edge === l.startSec ? lead.enter : lead.exit) : "auto";
      if (block === "cut") continue;
      const hard = (lead ? pacing(lead.pacing).n : 0) >= 7;
      const len = r3(Math.max(2 / 24, Math.min(hard ? beat / 4 : beat, e.durSec * 0.45, events[i - 1].durSec * 0.45, 1)));
      events[i] = { ...e, transitionIn: { id: hard || block === "flash" ? "flash-white" : block === "dip" ? "dip-black" : "morph-dissolve", durSec: len } };
    }
  }
  // Then every event under a lip block is made safe, and its footage pinned to
  // the song's clock.
  events = events.map((e) => {
    const mid = e.atSec + e.durSec / 2;
    if (!singsAt(mid)) return e;
    const lipSlot = slotAt(e.atSec);
    let ev = e;
    if (lipSlot >= 0 && (input.lipSlots?.[lipSlot] ?? false)) ev = { ...ev, slot: lipSlot, inSec: r3(Math.max(0, e.atSec - coverage[lipSlot].startSec)) };
    const safe = protectLip(ev);
    adapted.push(...safe.adapted);
    return safe.event;
  });

  // Fit: no event asks its clip for more than it has.
  events = events.map((e) => fitSource(e, coverage[e.slot]?.durSec ?? Infinity));
  return { edl: { ...edlIn, events, grades: mergeGrades(grades, edlIn.durationSec), overlays }, adapted, issues, notes };
}

const fmtRange = (b: { startSec: number; durationSec: number }) => `${fmt(b.startSec)}–${fmt(b.startSec + b.durationSec)}`;

function edgeTransition(edge: EdgeId, side: "enter" | "exit", span: Span, other: EdlEvent | undefined, lipChange: boolean, beat: number, durIn: number, durOut: number): Transition | null | undefined {
  if (!other) return undefined;
  const len = (beats: number) => r3(Math.max(2 / 24, Math.min(beats * beat, durIn * 0.45, durOut * 0.45, 1.2)));
  const p = pacing(span.lead.pacing);
  switch (edge) {
    case "cut": return null;
    case "flash": return { id: "flash-white", durSec: len(0.25) };
    case "dip": return { id: "dip-black", durSec: len(1) };
    case "blend": return { id: "morph-dissolve", durSec: len(1) };
    case "auto": {
      // Performance ↔ cinematic: a blend, never a jump between two films.
      if (lipChange) return { id: p.n >= 7 ? "flash-white" : "morph-dissolve", durSec: len(p.n >= 7 ? 0.25 : 1) };
      // Into a faster block: a hit; into a calmer one: a breath.
      if (side === "enter") return p.n >= 6 ? { id: p.joins[0] ?? "zoom-in", durSec: len(0.25) } : { id: "dissolve", durSec: len(1) };
      return p.n >= 6 ? { id: "dissolve", durSec: len(0.5) } : undefined;
    }
  }
}

function fitSource(e: EdlEvent, slotDur: number): EdlEvent {
  const need = () => {
    const moving = Math.max(0, e.durSec - (e.freezeSec ?? 0));
    const st = e.stutter ? e.stutter.sliceSec * Math.max(0, e.stutter.repeats - 1) : 0;
    const rate = !e.speed ? 1 : e.speed.kind === "constant" ? e.speed.rate : (e.speed.from + e.speed.to) / 2;
    return Math.max(0, moving - st) * rate;
  };
  if (e.inSec + need() <= slotDur + 0.04) return e;
  // Start earlier in the clip first; then slow the speed down to fit.
  const inSec = r3(Math.max(0, slotDur - need()));
  if (inSec + need() <= slotDur + 0.04) return { ...e, inSec };
  return { ...e, inSec: 0, speed: undefined, freezeSec: Math.max(0, r3(e.durSec - slotDur)) || undefined };
}

/** Later grades win over earlier ones on the same stretch; the first still covers the film. */
function mergeGrades(grades: GradeUse[], durationSec: number): GradeUse[] {
  if (!grades.length) return grades;
  return grades.map((g) => ({ ...g, fromSec: clamp(g.fromSec, 0, durationSec), toSec: clamp(g.toSec, 0, durationSec) })).filter((g) => g.toSec - g.fromSec > 0.01);
}

// ----- segments: what the generator is asked for, piece by piece -------------

export type SegmentKind = "performance" | "cinematic" | "performance+vfx" | "plain";

export interface Segment {
  index: number;
  fromSec: number;
  toSec: number;
  kind: SegmentKind;
  /** "into-performance" / "out-of-performance" when this piece borders the other kind. */
  transition: "into-performance" | "out-of-performance" | null;
  directions: { id: string; pacing: PacingId; name: string; prompt: string; intensity: number; response: ResponseId }[];
  performer: Performer | null;
  /** One of the owner's own videos playing here: clip time = song time + offsetSec. */
  footage?: { clipId: string; offsetSec: number; name: string } | null;
  /** footage = the owner's own video (a performer's or a shot's), nothing generated. */
  engine: "footage" | "h3-lipsync" | "h3";
  /** The words the generator gets for THIS piece and nothing else. */
  brief: string;
  /** Changes when anything that shapes this piece changes — the regenerate key. */
  key: string;
}

export interface SegmentsInput {
  durationSec: number;
  directions: DirectionBlock[];
  lips: LipBlock[];
  performers: Performer[];
  /** The whole film in a sentence, and the picked look's words. */
  film: string;
  style?: string;
  /** What the timeline's video prompt says at a time, if one is there. */
  promptAt?: (sec: number) => string;
  /** Section labels, for the brief's context line. */
  sectionAt?: (sec: number) => StructureLabel | null;
  /** H3 makes 4–15 s; longer pieces are split. */
  maxSec?: number;
  minSec?: number;
  /** Extra boundaries — the timeline's own shot edges, so a piece never spans two shots. */
  cuts?: number[];
  /** The owner's own video under a time (a shot they gave a video to), if any. */
  footageAt?: (sec: number) => { clipId: string; offsetSec: number; name: string } | null;
}

/**
 * The song cut into the pieces the generator makes. A boundary falls on every
 * block edge, so every piece has ONE set of instructions; no piece is longer
 * than H3 can make, and slivers shorter than `minSec` join a neighbour.
 */
export function planSegments(input: SegmentsInput): Segment[] {
  const maxSec = input.maxSec ?? 10;
  const minSec = input.minSec ?? 2;
  const lips = input.lips.filter((l) => l.enabled !== false);
  const dirs = input.directions.filter((d) => d.enabled);
  const edges = new Set<number>([0, r3(input.durationSec)]);
  for (const b of [...lips, ...dirs]) {
    edges.add(clamp(r3(b.startSec), 0, input.durationSec));
    edges.add(clamp(r3(endOfB(b)), 0, input.durationSec));
  }
  for (const t of input.cuts ?? []) if (t > 0 && t < input.durationSec) edges.add(r3(t));
  let pts = [...edges].sort((a, b) => a - b);
  // Fold slivers into the piece before (or after, at the very start) — but
  // never across a lip-sync edge, which must stay exact.
  const lipEdge = (t: number) => lips.some((l) => Math.abs(l.startSec - t) < 0.01 || Math.abs(endOfB(l) - t) < 0.01) || (input.cuts ?? []).some((c) => Math.abs(c - t) < 0.01);
  pts = pts.filter((t, i) => i === 0 || i === pts.length - 1 || lipEdge(t) || (t - pts[i - 1] >= minSec && pts[i + 1] - t >= minSec * 0.5));
  const pieces: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const n = Math.max(1, Math.ceil((b - a) / maxSec - 1e-9));
    for (let k = 0; k < n; k++) pieces.push([r3(a + ((b - a) * k) / n), r3(a + ((b - a) * (k + 1)) / n)]);
  }
  const performerOf = (id: string | null | undefined) => input.performers.find((p) => p.id === id) ?? null;
  const segs: Segment[] = pieces.map(([fromSec, toSec], index) => {
    const mid = (fromSec + toSec) / 2;
    const lip = lips.find((l) => mid >= l.startSec && mid < endOfB(l)) ?? null;
    const act = dirs.filter((d) => mid >= d.startSec && mid < endOfB(d));
    const performer = lip ? performerOf(lip.performerId) : null;
    const kind: SegmentKind = lip ? (act.length ? "performance+vfx" : "performance") : act.length ? "cinematic" : "plain";
    // A sung stretch with no video of its own may still sit on a shot the owner
    // gave a video to; that video plays, in sync, rather than generating a face.
    const footage = performer?.kind === "video" ? null : input.footageAt?.(mid) ?? null;
    return {
      index,
      fromSec,
      toSec,
      kind,
      transition: null,
      directions: act.map((d) => ({ id: d.id, pacing: d.pacing, name: pacing(d.pacing).name, prompt: d.prompt.trim(), intensity: d.intensity, response: d.response })),
      performer,
      footage,
      engine: performer?.kind === "video" || footage ? "footage" : lip ? "h3-lipsync" : "h3",
      brief: "",
      key: "",
    };
  });
  for (const [i, s] of segs.entries()) {
    const prev = segs[i - 1];
    const next = segs[i + 1];
    const singing = (x?: Segment) => !!x && (x.kind === "performance" || x.kind === "performance+vfx");
    if (next && !singing(s) && singing(next)) s.transition = "into-performance";
    else if (prev && !singing(s) && singing(prev)) s.transition = "out-of-performance";
    s.brief = segmentBrief(s, prev, next, input);
    s.key = hashOf(`${s.fromSec}|${s.toSec}|${s.engine}|${s.performer?.id ?? ""}|${s.performer?.clipId ?? ""}|${s.footage?.clipId ?? ""}|${(s.performer?.image ?? "").length}|${s.brief}`);
  }
  return segs;
}

const INTENSITY_WORDS = (v: number) => (v < 0.25 ? "subtle" : v < 0.5 ? "restrained" : v < 0.75 ? "strong" : v < 0.9 ? "intense" : "extreme");

function segmentBrief(s: Segment, prev: Segment | undefined, next: Segment | undefined, input: SegmentsInput): string {
  const t = `${fmt(s.fromSec)}–${fmt(s.toSec)}`;
  const parts: string[] = [];
  const base = input.promptAt?.((s.fromSec + s.toSec) / 2)?.trim();
  if (input.film.trim()) parts.push(input.film.trim());
  if (base) parts.push(base);
  // The owner's words first: the preset sets the pace, never the content.
  for (const d of s.directions) if (d.prompt) parts.push(d.prompt);
  const lead = [...s.directions].sort((a, b) => pacing(b.pacing).n - pacing(a.pacing).n)[0];
  if (lead) parts.push(`Movement: ${pacing(lead.pacing).shoot}, ${INTENSITY_WORDS(lead.intensity)}.`);
  if (s.kind === "performance" || s.kind === "performance+vfx") {
    parts.push("The performer sings these exact words to camera, mouth clearly visible and in sync, face unobstructed and recognisable; effects happen around them, never over the face.");
  }
  if (s.transition === "into-performance") parts.push("This shot leads into the performer singing — end on a composition that can hand over to them.");
  if (s.transition === "out-of-performance") parts.push("This follows the performer singing — open in the same light and colour, then move away into the scene.");
  if (prev && prev.directions[0] && (!lead || prev.directions[0].pacing !== lead.pacing)) parts.push(`Continues from a ${prev.directions[0].name.toLowerCase()} moment.`);
  if (next && next.directions[0] && (!lead || next.directions[0].pacing !== lead.pacing)) parts.push(`Builds toward a ${next.directions[0].name.toLowerCase()} moment.`);
  const sec = input.sectionAt?.((s.fromSec + s.toSec) / 2);
  if (sec) parts.push(`(${sec} of the song, ${t})`);
  if (input.style?.trim()) parts.push(input.style.trim());
  parts.push("Same people, same clothes and the same world as the rest of the film; lighting continues from the shot before.");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function hashOf(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}

// ----- the AI Director ----------------------------------------------------------

export interface Suggestion {
  id: string;
  startSec: number;
  durationSec: number;
  pacing: PacingId;
  prompt: string;
  intensity: number;
  response: ResponseId;
  curve: CurveId;
  buildUp: boolean;
  fadeOut: boolean;
  /** Why here — what the director heard. */
  reason: string;
}

/**
 * Where blocks would make the film: a build before each drop, the drop itself,
 * a dead stop on the beat before it, slow burns on the quiet, rapid fire on
 * the loud, a blend across every performance edge. Measured from the song,
 * never invented; nothing that overlaps a block the owner already placed.
 */
export function suggestDirections(map: MusicMap, existing: DirectionBlock[], lips: LipBlock[] = []): Suggestion[] {
  const beat = beatOf(map);
  const bar = beat * 4;
  const m = momentsOf(map);
  const out: Suggestion[] = [];
  const add = (s: Omit<Suggestion, "id" | "curve" | "buildUp" | "fadeOut"> & Partial<Pick<Suggestion, "curve" | "buildUp" | "fadeOut">>) => {
    const startSec = r3(clamp(s.startSec, 0, map.durationSec));
    const durationSec = r3(Math.min(s.durationSec, map.durationSec - startSec));
    if (durationSec < MIN_DIRECTION_SEC) return;
    const p = pacing(s.pacing);
    out.push({ curve: p.defaultCurve, buildUp: false, fadeOut: false, ...s, startSec, durationSec, id: `sg_${s.pacing}_${Math.round(startSec * 100)}` });
  };
  if (m.intro && m.intro.to - m.intro.from >= bar) {
    add({ startSec: m.intro.from, durationSec: m.intro.to - m.intro.from, pacing: "slow-burn", intensity: 0.4, response: "melody", buildUp: true, prompt: "Open slowly on the world of the song: atmosphere and light gather before anything happens.", reason: `The intro runs ${fmt(m.intro.from)}–${fmt(m.intro.to)} and is the quietest part of the song.` });
  }
  for (const d of m.drops) {
    const buildLen = d.at - d.build.from;
    if (buildLen >= bar) {
      add({ startSec: d.build.from, durationSec: buildLen - beat, pacing: "speed-ramp", intensity: 0.65, response: "beat", curve: "escalate", prompt: "Tension builds: movement speeds up toward the drop, everything leaning forward.", reason: `A build-up from ${fmt(d.build.from)} rises into the drop at ${fmt(d.at)}.` });
      add({ startSec: d.at - beat, durationSec: beat, pacing: "impact-cuts", intensity: 0.9, response: "none", curve: "stop", prompt: "Dead stop: everything freezes for one beat before the drop.", reason: `One beat of stillness right before the drop at ${fmt(d.at)} makes it land harder.` });
    }
    const after = Math.min(d.section.endSec, d.at + 4 * bar) - d.at;
    add({ startSec: d.at, durationSec: after, pacing: "explosive", intensity: 0.9, response: "drop", curve: "burst", prompt: "The drop: a burst of light and energy transforms the scene, then the aftermath hangs in slow motion.", reason: `The drop lands at ${fmt(d.at)} — the strongest lift in the song (${d.section.label}).` });
  }
  for (const s of map.sections) {
    const len = s.endSec - s.startSec;
    if (len < bar * 2) continue;
    if ((s.label === "chorus" || s.arousal >= 0.78) && !m.drops.some((d) => Math.abs(d.at - s.startSec) < bar)) {
      add({ startSec: s.startSec, durationSec: len, pacing: s.arousal >= 0.85 ? "rapid-fire" : "pulse", intensity: r3(0.6 + 0.3 * s.arousal), response: "bass", prompt: "High energy: the picture moves with every hit of the bass.", reason: `${cap(s.label)} at ${fmt(s.startSec)} is one of the loudest parts (energy ${Math.round(s.arousal * 100)}%).` });
    } else if (s.label === "breakdown" || s.label === "bridge") {
      add({ startSec: s.startSec, durationSec: len, pacing: s.label === "bridge" ? "hypnotic-loop" : "weightless", intensity: 0.5, response: "melody", prompt: s.label === "bridge" ? "A detour: a repeating, mesmerising pattern before the song returns." : "Everything lifts off the ground and floats while the song breathes.", reason: `The ${s.label} at ${fmt(s.startSec)} drops the energy to ${Math.round(s.arousal * 100)}%.` });
    } else if (s.label === "verse" && s.vocals >= 0.5 && s.arousal < 0.6) {
      add({ startSec: s.startSec, durationSec: len, pacing: "slow-burn", intensity: 0.45, response: "vocal", prompt: "Stay close and patient on the emotion of the words; let the light develop slowly.", reason: `A quiet verse with words over ${Math.round(s.vocals * 100)}% of it at ${fmt(s.startSec)}.` });
    }
  }
  if (m.outro && m.outro.to - m.outro.from >= bar) {
    add({ startSec: m.outro.from, durationSec: m.outro.to - m.outro.from, pacing: "slow-burn", intensity: 0.4, response: "melody", fadeOut: true, curve: "slowdown", prompt: "Let the film wind down and fade with the last notes.", reason: `The outro from ${fmt(m.outro.from)} closes the song.` });
  }
  for (const l of lips.filter((x) => x.enabled !== false)) {
    for (const edge of [l.startSec, endOfB(l)]) {
      if (edge <= bar || edge >= map.durationSec - bar) continue;
      add({ startSec: edge - beat, durationSec: beat * 2, pacing: "flow-state", intensity: 0.5, response: "none", prompt: edge === l.startSec ? "Carry the cinematic shot smoothly into the performance." : "Let the performance melt into the cinematic world.", reason: `A lip-sync edge at ${fmt(edge)}: a blend instead of a jump between performance and B-roll.` });
    }
  }
  // Never over the owner's own blocks, and never two suggestions on top of each other.
  const taken = existing.filter((b) => b.enabled);
  const overlapFrac = (s: Suggestion, b: { startSec: number; durationSec: number }) => Math.max(0, Math.min(endOfB(s), endOfB(b)) - Math.max(s.startSec, b.startSec)) / Math.max(0.01, s.durationSec);
  const kept: Suggestion[] = [];
  for (const s of out.sort((a, b) => a.startSec - b.startSec || a.durationSec - b.durationSec)) {
    if (taken.some((b) => overlapFrac(s, b) > 0.3)) continue;
    if (kept.some((k) => overlapFrac(s, k) > 0.5 && !(s.durationSec <= beat * 2 || k.durationSec <= beat * 2))) continue;
    kept.push(s);
  }
  return kept;
}

/** A suggestion the owner approved, as a block. */
export function acceptSuggestion(s: Suggestion, now = Date.now()): DirectionBlock {
  return { ...blankDirection(s.startSec, s.durationSec, s.pacing, now), prompt: s.prompt, intensity: s.intensity, response: s.response, curve: s.curve, buildUp: s.buildUp, fadeOut: s.fadeOut, suggested: true };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ----- persistence -----------------------------------------------------------

const PACING_IDS = new Set(PACING.map((p) => p.id));
const RESPONSE_IDS = new Set(RESPONSES.map((r) => r.id));
const CURVE_IDS = new Set(CURVES.map((c) => c.id));
const EDGE_IDS = new Set(EDGES.map((e) => e.id));

/** A stored block, checked field by field — a bad value falls back, never throws. */
export function cleanDirection(raw: unknown): DirectionBlock | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const start = Number(r.startSec);
  const dur = Number(r.durationSec);
  if (!Number.isFinite(start) || !Number.isFinite(dur) || dur <= 0) return null;
  const pid = PACING_IDS.has(r.pacing as PacingId) ? (r.pacing as PacingId) : "slow-burn";
  const p = pacing(pid);
  return {
    id: typeof r.id === "string" && r.id ? r.id : newId("vfx"),
    startSec: r3(Math.max(0, start)),
    durationSec: r3(Math.max(MIN_DIRECTION_SEC, dur)),
    pacing: pid,
    prompt: typeof r.prompt === "string" ? r.prompt.slice(0, 2000) : "",
    intensity: Number.isFinite(Number(r.intensity)) ? clamp01(Number(r.intensity)) : p.defaultIntensity,
    response: RESPONSE_IDS.has(r.response as ResponseId) ? (r.response as ResponseId) : p.defaultResponse,
    curve: CURVE_IDS.has(r.curve as CurveId) ? (r.curve as CurveId) : p.defaultCurve,
    buildUp: r.buildUp === true,
    fadeOut: r.fadeOut === true,
    enter: EDGE_IDS.has(r.enter as EdgeId) ? (r.enter as EdgeId) : "auto",
    exit: EDGE_IDS.has(r.exit as EdgeId) ? (r.exit as EdgeId) : "auto",
    enabled: r.enabled !== false,
    createdAt: Number.isFinite(Number(r.createdAt)) ? Number(r.createdAt) : 0,
    ...(r.suggested === true ? { suggested: true } : {}),
    ...(r.light === true ? { light: true } : {}),
    ...(typeof r.promptId === "string" && r.promptId ? { promptId: r.promptId.slice(0, 80) } : {}),
  };
}

/**
 * Pacing set from a shot's sheet follows that shot: its time is the shot's
 * time, wherever the shot has been moved or stretched to. A pacing whose shot
 * was deleted is dropped — it has nothing left to pace.
 */
export function followPrompts(directions: DirectionBlock[], placed: { id: string; startSec: number; durationSec: number }[]): DirectionBlock[] {
  return directions.flatMap((d) => {
    if (!d.promptId) return [d];
    const p = placed.find((x) => x.id === d.promptId);
    if (!p) return [];
    return [{ ...d, startSec: r3(p.startSec), durationSec: r3(p.durationSec) }];
  });
}

/** The pacing a shot's sheet shows: the one set for it, else none. */
export const pacingForPrompt = (directions: DirectionBlock[], promptId: string): DirectionBlock | null =>
  directions.find((d) => d.promptId === promptId) ?? null;

export function cleanPerformer(raw: unknown): Performer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  const kind = r.kind === "video" ? "video" : "image";
  return {
    id: r.id,
    name: typeof r.name === "string" ? r.name.slice(0, 120) : "Performer",
    kind,
    ...(typeof r.clipId === "string" && /^[a-z0-9]+$/.test(r.clipId) ? { clipId: r.clipId } : {}),
    // A picture is kept small: it lives in the synced reel.
    ...(typeof r.image === "string" && r.image.startsWith("data:image/") && r.image.length < 400_000 ? { image: r.image } : {}),
    offsetSec: Number.isFinite(Number(r.offsetSec)) ? Number(r.offsetSec) : 0,
    durationSec: Number.isFinite(Number(r.durationSec)) ? Math.max(0, Number(r.durationSec)) : 0,
  };
}

// ----- undo / redo -----------------------------------------------------------

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export const historyOf = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** Record a new state. Identical states are not recorded twice. */
export function pushHistory<T>(h: History<T>, next: T, limit = 100): History<T> {
  if (next === h.present) return h;
  return { past: [...h.past, h.present].slice(-limit), present: next, future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}
