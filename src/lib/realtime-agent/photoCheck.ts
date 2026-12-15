// ---------------------------------------------------------------------------
// Is this photo going to make a face that looks like the person?
//
// Anam builds the face from ONE photo with `cara-4.1-express`, and its own
// guidance is specific (anam.ai/docs, custom-avatar best practices, read Dec
// 2026): at least 1152 x 1152, square; head, shoulders and upper chest in
// frame; "a neutral expression"; "keep the mouth closed, but not tense"; a
// plain background; hands out of view. The owner's first try was a smiling
// photo and the mouth came out wrong — the model has to invent a closed mouth
// and a talking mouth it was never shown.
//
// Two kinds of check, joined here:
//   - measured in the browser: the pixel size and the shape (no model needed)
//   - read by a vision model from a small copy: smile, open mouth, crop,
//     background, hands, how many faces, and whether the face reads as a
//     woman or a man (which only picks the first voice, see voices.ts)
//
// Pure. The model's answer is parsed defensively: anything it leaves out or
// gets wrong becomes "not checked", never a false all-clear.
// ---------------------------------------------------------------------------

import type { Presents } from "./voices";

/** Anam's own minimum, both sides. */
export const MIN_SIDE = 1152;
/** The size "Fix it" produces: exactly Anam's square. */
export const FIX_SIDE = 1152;
/** The longest side of the copy the vision model sees. Enough to read a smile. */
export const CHECK_SIDE = 512;

export interface PhotoRead {
  presents: Presents;
  faces: number;
  smiling: boolean;
  mouthOpen: boolean;
  tightCrop: boolean;
  busyBackground: boolean;
  hands: boolean;
}

/** What the model is asked for, word for word. Kept here so the test pins it. */
export function checkPrompt(): string {
  return [
    "You check a portrait photo before it is turned into a talking avatar.",
    "Answer ONLY with minified JSON with exactly these keys:",
    '{"presents":"female"|"male"|"unsure","faces":number,"smiling":boolean,"mouthOpen":boolean,"tightCrop":boolean,"busyBackground":boolean,"hands":boolean}',
    "presents: whether the person's face and styling read as a woman or a man, only to choose a default voice; " +
      '"unsure" whenever it is not clear.',
    "faces: how many human faces are visible.",
    "smiling: the mouth is in a smile (with or without teeth).",
    "mouthOpen: the lips are apart.",
    "tightCrop: the shoulders or upper chest are cut off, or the head touches the edge.",
    "busyBackground: the background has patterns, text, logos or a busy room rather than a plain wall.",
    "hands: a hand is visible.",
  ].join("\n");
}

/** The model's reply, or null when it is not the shape asked for. */
export function parseRead(raw: unknown): PhotoRead | null {
  let o: Record<string, unknown> | null = null;
  if (typeof raw === "string") {
    const m = /\{[\s\S]*\}/.exec(raw);
    if (!m) return null;
    try {
      o = JSON.parse(m[0]) as Record<string, unknown>;
    } catch {
      return null;
    }
  } else if (raw && typeof raw === "object") {
    o = raw as Record<string, unknown>;
  }
  if (!o) return null;
  const p = String(o.presents ?? "").toLowerCase();
  const presents: Presents = p === "female" || p === "male" ? p : "unsure";
  const faces = Number(o.faces);
  return {
    presents,
    faces: Number.isFinite(faces) && faces >= 0 ? Math.min(Math.round(faces), 9) : 1,
    smiling: o.smiling === true,
    mouthOpen: o.mouthOpen === true,
    tightCrop: o.tightCrop === true,
    busyBackground: o.busyBackground === true,
    hands: o.hands === true,
  };
}

export type FixKind = "resize" | "new";

export interface PhotoNote {
  id: string;
  ok: boolean;
  text: string;
  /** What the button next to it does: square it to 1152, or ask for another photo. */
  fix?: FixKind;
}

/**
 * Everything worth saying about a photo, worst first.
 *
 * `read` is null when no model could look (no key, a failed call): the size
 * and shape are still measured, and one line says the rest wasn't checked —
 * silence there would read as a pass.
 */
export function notesFor(px: { w: number; h: number } | null, read: PhotoRead | null): PhotoNote[] {
  const warn: PhotoNote[] = [];
  const ok: PhotoNote[] = [];

  if (read) {
    if (read.faces === 0) warn.push({ id: "faces", ok: false, text: "No face found in this photo", fix: "new" });
    else if (read.faces > 1) warn.push({ id: "faces", ok: false, text: `${read.faces} faces — use a photo of just you`, fix: "new" });
    if (read.smiling || read.mouthOpen) {
      warn.push({
        id: "mouth",
        ok: false,
        text: read.smiling ? "Smiling — the mouth will look off. Mouth closed works best" : "Mouth open — close it for the photo",
        fix: "new",
      });
    } else {
      ok.push({ id: "mouth", ok: true, text: "Mouth closed, relaxed face" });
    }
    if (read.hands) warn.push({ id: "hands", ok: false, text: "A hand is in the shot — keep hands out of view", fix: "new" });
    if (read.tightCrop) warn.push({ id: "crop", ok: false, text: "Cropped tight — show your shoulders and upper chest", fix: "new" });
    if (read.busyBackground) warn.push({ id: "bg", ok: false, text: "Busy background — a plain wall works best", fix: "new" });
    if (!read.tightCrop && !read.busyBackground) ok.push({ id: "frame", ok: true, text: "Framing and background look right" });
  }

  if (px) {
    const short = Math.min(px.w, px.h);
    const square = Math.abs(px.w - px.h) / Math.max(px.w, px.h) < 0.02;
    if (short < MIN_SIDE) {
      warn.push({ id: "size", ok: false, text: `${short} px — Anam wants at least ${MIN_SIDE}`, fix: "resize" });
    } else if (!square) {
      warn.push({ id: "size", ok: false, text: "Not square — Anam crops it; squaring it here keeps your head in frame", fix: "resize" });
    } else {
      ok.push({ id: "size", ok: true, text: `${px.w} × ${px.h} — big enough` });
    }
  }

  if (!read) ok.push({ id: "unread", ok: false, text: "Smile, crop and background weren't checked — no picture model is set up" });
  return [...warn, ...ok];
}

export function hasWarnings(notes: PhotoNote[]): boolean {
  return notes.some((n) => !n.ok && n.fix);
}

/**
 * The square to cut from a w x h photo, keeping the head.
 *
 * A portrait is cut from the TOP (a tenth down, never below), not the middle:
 * the middle of a tall portrait is the chest, and cutting there is how a head
 * loses its forehead. A landscape is cut from the centre. Then it is scaled to
 * FIX_SIDE — up as well as down, because Anam refuses anything smaller; an
 * enlarged photo is softer, and the note under it says so.
 */
export function squareCrop(w: number, h: number): { sx: number; sy: number; side: number; out: number; enlarged: boolean } {
  const side = Math.min(w, h);
  const sx = Math.round((w - side) / 2);
  const sy = h > w ? Math.min(Math.round(h * 0.1), h - side) : 0;
  return { sx, sy, side, out: FIX_SIDE, enlarged: side < FIX_SIDE };
}

/** The size of the copy the vision model sees: longest side CHECK_SIDE, never enlarged. */
export function checkSize(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, CHECK_SIDE / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
