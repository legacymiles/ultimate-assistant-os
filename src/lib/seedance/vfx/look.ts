// ---------------------------------------------------------------------------
// Footage intelligence — what is really in the user's clips.
//
// tools/studio-bridge/vfx/analyse.py watches every clip on the owner's PC (the
// same person cut-out, face finder and camera tracker the compositor uses) and
// sends back one row of numbers per half second. This file turns the numbers
// into the things an editor says out loud: that is a close-up, that camera is
// too shaky to pin lettering to, that chain will sparkle, there is no
// establishing shot in this pile. Everything here is read from a measurement;
// nothing is guessed from a file name.
//
// Pure.
// ---------------------------------------------------------------------------

import { techniqueById, type VfxTechnique } from "./techniques";

/** One clip as measured. Every list has one value per `step` seconds. */
export interface ClipLook {
  id: string;
  durationSec: number;
  step: number;
  /** How sure the cut-out is that there is somebody, 0–1. */
  person: number[];
  /** Height of the person as a share of the frame. */
  height: number[];
  /** How much of the person an edge of the picture cuts off (a side, or the head against the top). Missing on clips measured before this was read. */
  side?: number[];
  /** Share of the frame the cut-out covers. */
  area?: number[];
  /** Largest face height as a share of the frame, 0 = none, and how many faces. */
  face: number[];
  faces: number[];
  /** Camera travel per second as a share of the frame, and how well it could be tracked. */
  camera: number[];
  track: number[];
  /** How much moves that is not the camera. */
  move: number[];
  light: number[];
  /** Share of small, hard, bright points. */
  shine: number[];
  /** Sharp centre over soft surround: 1 = even focus, 2+ = an insert with a blurred background. */
  focus: number[];
  /** −1 cold … 1 warm. */
  warm: number[];
  /** Which way the picture travels, a second, as shares of the frame: sideways, down, and in. Missing on clips measured before this was read. */
  panX?: number[];
  panY?: number[];
  push?: number[];
  /** Seconds where the clip itself already cuts. */
  cuts: number[];
}

export type ShotSize = "close" | "medium" | "wide" | "none";
export type ShotRole = "performance" | "action" | "establishing" | "detail" | "atmosphere";
export const ROLE_NAME: Record<ShotRole, string> = { performance: "Performance", action: "Action", establishing: "Establishing", detail: "Detail", atmosphere: "Atmosphere" };

/** A stretch of a clip, in words an effect planner can use. */
export interface ShotLook {
  person: number;
  /** False when the edge of the picture cuts them off, or somebody drops out of the cut-out part way. Unknown (absent) counts as a maybe. */
  whole?: boolean;
  size: ShotSize;
  faces: number;
  steady: boolean;
  dark: boolean;
  shine: boolean;
  move: number;
  role: ShotRole;
  warm: number;
  /** The way the picture travels (x, y, push), shares of the frame a second. */
  travel?: [number, number, number];
  /** Where the shot is, when the clip has been watched (treatment/watch.ts). */
  setting?: string;
  /** The footage already carries a spectacle: finishing and camera only. */
  busy?: boolean;
  /** The story is quiet here: two people, a loss, a memory. Nothing explodes over it. */
  quiet?: boolean;
}

/** What somebody who watched the clip said about it, whether or not it was also measured. */
export type Where = Pick<ShotLook, "setting" | "busy" | "quiet">;

/** What may still go on a shot that is already full: light, lens, film and time, never another object. */
const QUIET_FAMILIES = new Set(["time", "invisible", "transition"]);
const addsNothing = (t: VfxTechnique) => QUIET_FAMILIES.has(t.family) ? !/^(suspended|silk)/.test(t.id) : t.layer === "film" || (t.layer === "lens" && t.force < 0.95);

/**
 * Effects that make no sense in a place, whoever asks the style for them: fire
 * does not burn under water and nothing explodes inside a moving car. This is
 * most of what separates an effect that belongs from a sticker.
 */
const NOT_IN: Record<string, { ids: Set<string>; why: string }> = {
  underwater: { why: "the shot is under water", ids: new Set(["fireline-orbit", "elemental-overdrive", "ember-pass", "spark-shower", "smoke-pass", "fog-pass", "weather-rain", "weather-snow", "weather-dust", "weather-petals", "weather-confetti", "cash-fall", "debris-burst", "environmental-destruction", "suspended-water", "voltage-skin-wrap", "wallbreak-type", "cryo-glass-break"]) },
  vehicle: { why: "the shot is inside a car", ids: new Set(["giant-over-city", "black-water-mirror", "army-of-one", "impossible-place", "gravity-room", "smoke-pass", "fog-pass", "fireline-orbit", "elemental-overdrive", "debris-burst", "environmental-destruction", "spark-shower", "ember-pass", "weather-rain", "weather-snow", "cash-fall", "wallbreak-type", "set-extension", "silk-drift", "chrome-orbit-rig", "gravity-defiance"]) },
  indoors: { why: "the shot is indoors", ids: new Set(["weather-rain", "weather-snow"]) },
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const part = (xs: number[] | undefined, a: number, b: number) => (xs ?? []).slice(a, Math.max(a + 1, b));

/** The same people from the start to the end: a cut-out that loses half of itself has lost somebody. */
const keeps = (xs: number[]) => xs.length < 2 || Math.min(...xs) > 0.55 * Math.max(...xs);

export function lookAt(c: ClipLook, fromSec: number, lenSec: number): ShotLook {
  const n = Math.max(1, c.person.length);
  const a = Math.min(n - 1, Math.max(0, Math.floor(fromSec / c.step)));
  const b = Math.min(n, Math.max(a + 1, Math.ceil((fromSec + lenSec) / c.step)));
  const person = mean(part(c.person, a, b));
  const height = mean(part(c.height, a, b));
  const face = mean(part(c.face, a, b));
  const move = mean(part(c.move, a, b));
  const camera = mean(part(c.camera, a, b));
  const track = mean(part(c.track, a, b));
  const focus = mean(part(c.focus, a, b)) || 1;
  const somebody = person >= 0.45 || face > 0.05;
  const size: ShotSize = !somebody ? "none" : face >= 0.3 ? "close" : height < 0.5 && face < 0.12 ? "wide" : "medium";
  const role: ShotRole = somebody ? (size !== "close" && move > 0.5 && face < 0.1 ? "action" : "performance") : focus >= 1.8 ? "detail" : mean(part(c.move, a, b)) < 0.08 && mean(part(c.light, a, b)) < 0.25 ? "atmosphere" : "establishing";
  return {
    person: Math.max(person, face > 0.05 ? 0.4 : 0), ...(c.side ? { whole: Math.max(0, ...part(c.side, a, b)) <= 0.12 && keeps(part(c.area, a, b)) } : {}), size, faces: Math.round(Math.max(...part(c.faces, a, b), 0)), move, role,
    steady: camera < 0.35 && track > 0.4, dark: mean(part(c.light, a, b)) < 0.3, shine: Math.max(...part(c.shine, a, b), 0) > 0.002, warm: mean(part(c.warm, a, b)),
    ...(c.panX && c.panY && c.push && track > 0.4 ? { travel: [mean(part(c.panX, a, b)), mean(part(c.panY, a, b)), mean(part(c.push, a, b))] as [number, number, number] } : {}),
  };
}

/** Two cameras going the same way, far enough to feel: the cut between them can hide inside the move. 0 = no, 1 = the same path. */
export function sameWay(a: ShotLook | null, b: ShotLook | null): number {
  if (!a?.travel || !b?.travel) return 0;
  const la = Math.hypot(...a.travel), lb = Math.hypot(...b.travel);
  if (Math.min(la, lb) < 0.05) return 0;
  return Math.max(0, a.travel.reduce((s, v, i) => s + v * b.travel![i], 0) / (la * lb));
}

/** Can this shot carry the technique? A shot nobody measured is a maybe: the compositor checks again. */
export function carries(t: VfxTechnique, look: ShotLook | null, where: Where | null = look): { ok: boolean; why: string } {
  const place = where?.setting ? NOT_IN[where.setting] : undefined;
  if (place?.ids.has(t.id)) return { ok: false, why: place.why };
  if (where?.busy && !addsNothing(t) && !t.setPiece) return { ok: false, why: "the footage already has an effect of its own there" };
  if (where?.quiet && (t.force >= 0.6 || t.family === "impact")) return { ok: false, why: "it is a quiet moment in the story" };
  if (!look) return { ok: true, why: "" };
  if (t.needs.includes("performer") && look.person < 0.4) return { ok: false, why: "nobody clear enough to cut out" };
  if (t.needs.includes("whole") && look.whole === false) return { ok: false, why: "the edge of the picture cuts them off, or one of them walks out of it" };
  if (t.setPiece && t.needs.includes("performer") && look.person < 0.75) return { ok: false, why: "the cut-out is not clean enough to move them somewhere else" };
  if (t.needs.includes("steady-camera") && !look.steady) return { ok: false, why: "the camera moves too much to pin it to the room" };
  if (t.needs.includes("shine") && !look.shine) return { ok: false, why: "nothing in it shines" };
  return { ok: true, why: "" };
}

export interface ClipReport {
  id: string;
  role: ShotRole;
  size: ShotSize;
  /** One plain sentence: what it is. */
  is: string;
  /** Techniques it suits, best first. */
  suits: string[];
  /** What it cannot carry, and why. */
  avoid: string[];
}

const SUITS: [string, (l: ShotLook) => number][] = [
  ["jewelry-sparkle", (l) => (l.shine && l.size !== "wide" ? 0.95 : 0)],
  ["shockwave-punch-in", (l) => (l.role === "action" ? 0.95 : l.move * 0.7)],
  ["fireline-orbit", (l) => (l.person > 0.6 && l.dark && l.size !== "close" ? 0.85 : 0)],
  ["voltage-skin-wrap", (l) => (l.person > 0.6 && l.dark ? 0.75 : 0)],
  ["clone-composite", (l) => (l.person > 0.6 && l.steady && l.size !== "close" ? 0.8 : 0)],
  ["cutout-collage", (l) => (l.person > 0.7 && l.size === "medium" ? 0.78 : 0)],
  ["world-replacement", (l) => (l.person > 0.75 && l.steady && l.size === "medium" ? 0.7 : 0)],
  ["double-exposure", (l) => (l.person > 0.6 && l.move < 0.3 && l.size !== "wide" ? 0.72 : 0)],
  ["halo-bloom", (l) => (l.size === "close" ? 0.7 : 0)],
  ["silk-drift", (l) => (l.person > 0.6 && l.move < 0.25 ? 0.68 : 0)],
  ["neon-trails", (l) => (l.person > 0.5 && l.dark && l.move > 0.35 ? 0.82 : 0)],
  ["scene-locked-type", (l) => (l.steady && (l.size === "wide" || l.size === "none") ? 0.85 : 0)],
  ["depth-haze", (l) => (l.role === "establishing" ? 0.6 : 0)],
  ["relight-sweep", (l) => (l.person > 0.5 && l.size !== "wide" && l.move < 0.4 ? 0.62 : 0)],
  ["rack-focus", (l) => (l.size === "close" || l.role === "detail" ? 0.5 : 0)],
  ["body-impact", (l) => (l.person > 0.6 && l.move > 0.45 ? 0.8 : 0)],
  ["smoke-pass", (l) => (l.person > 0.5 && l.dark ? 0.66 : 0)],
  ["light-shafts", (l) => (l.dark ? 0.55 : 0.2)],
  ["scribble-marks", (l) => (l.role === "detail" ? 0.6 : 0)],
  ["fog-pass", (l) => (l.size === "none" ? 0.5 : 0)],
  ["analog-finish", () => 0.3],
];
const ROLE_SAYS: Record<ShotRole, string> = {
  performance: "somebody performing to camera", action: "a body in motion", establishing: "a place, with nobody leading it", detail: "a close detail with a soft background", atmosphere: "a quiet, dark texture",
};

export function reportClip(c: ClipLook): ClipReport {
  const l = lookAt(c, 0, c.durationSec);
  const suits = SUITS.map(([id, f]) => ({ id, v: f(l) })).filter((x) => x.v > 0.25 && carries(techniqueById(x.id)!, l).ok).sort((a, b) => b.v - a.v).slice(0, 4).map((x) => x.id);
  const avoid = [
    ...(l.person < 0.4 ? ["effects that wrap round a performer: nobody is clear enough"] : []),
    ...(!l.steady ? ["lettering, cracks and new worlds: the camera moves too much"] : []),
    ...(c.cuts.length ? [`one long effect across it: the clip already cuts ${c.cuts.length === 1 ? "once" : `${c.cuts.length} times`}`] : []),
  ];
  const bits = [l.size === "none" ? null : l.size === "close" ? "close-up" : `${l.size} shot`, l.steady ? "steady camera" : "moving camera", l.dark ? "dark" : "bright", l.shine ? "with hard highlights" : null].filter(Boolean);
  return { id: c.id, role: l.role, size: l.size, is: `${ROLE_SAYS[l.role][0].toUpperCase()}${ROLE_SAYS[l.role].slice(1)}: ${bits.join(", ")}.`, suits, avoid };
}

/**
 * What the pile is missing, said honestly. Never a promise to invent footage:
 * each line names what to film or make, and what the edit will do without it.
 */
export function missingCoverage(looks: ClipLook[], wantsPerformer = true): { need: string; without: string }[] {
  if (!looks.length) return [];
  const rep = looks.map(reportClip);
  const has = (f: (r: ClipReport) => boolean) => rep.some(f);
  const out: { need: string; without: string }[] = [];
  if (!has((r) => r.role === "establishing")) out.push({ need: "a wide shot of the place, five seconds, camera still", without: "the edit opens on the performer and place names have nowhere to stand" });
  if (!has((r) => r.role === "detail")) out.push({ need: "close details: hands, jewellery, shoes, a car, a drink", without: "cutaways reuse other moments of the same clips" });
  if (wantsPerformer && !has((r) => r.role === "performance")) out.push({ need: "somebody performing to camera, waist up, plain background", without: "effects that wrap the performer are swapped for ones that work on any shot" });
  if (wantsPerformer && has((r) => r.role === "performance") && !has((r) => r.size === "close")) out.push({ need: "one close-up of the face", without: "the quiet lines stay on medium shots" });
  if (rep.length < 4) out.push({ need: "more clips: at least four, from different angles", without: "clips come back more than once" });
  return out;
}
