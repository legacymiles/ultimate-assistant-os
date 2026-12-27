// ---------------------------------------------------------------------------
// The user's own videos, as files on this PC (Music Video Studio › Your
// footage). Pure helpers for server.mjs's POST /clip, so the naming rules are
// tested without a server.
//
// A clip's file name is never the user's: it is a fresh id plus a known video
// extension, so nothing a page sends can become a path, and a name with spaces,
// emoji or "../" lands as safely as "a.mp4".
// ---------------------------------------------------------------------------

import { randomBytes } from "node:crypto";

/** What ffmpeg reads and phones and cameras actually record. */
export const CLIP_EXTS = ["mp4", "mov", "m4v", "webm", "mkv", "avi", "3gp", "mts"];

/** One clip may be up to 4 GB — a long phone recording in 4K. */
export const MAX_CLIP_BYTES = 4 * 1024 ** 3;

/** `{ id, ext }` for a name the user gave, or null when it is not a video we read. */
export function clipFileName(name, id = randomBytes(6).toString("hex").replace(/[^a-z0-9]/g, "")) {
  const m = /\.([A-Za-z0-9]{2,4})$/.exec(String(name ?? "").trim());
  const ext = (m?.[1] ?? "mp4").toLowerCase();
  if (!CLIP_EXTS.includes(ext)) return null;
  return { id: `c${id}`, ext };
}

/** The frame size the motion is measured at, and seconds per motion value. */
export const MOTION_W = 64;
export const MOTION_H = 36;
export const MOTION_STEP = 0.5;

/**
 * Motion per step from raw grey frames sampled at 2 per step: the mean |Δ|
 * between each pair, 0–1. A still clip reads ~0, a whip pan ~0.2+. Kept to two
 * decimals and at most 600 values (5 minutes), which is all the editor needs.
 */
export function motionFrom(buf, w = MOTION_W, h = MOTION_H) {
  const px = w * h;
  const n = Math.floor(buf.length / px);
  const out = [];
  for (let k = 0; k + 1 < n && out.length < 600; k += 2) {
    let sum = 0;
    for (let p = 0; p < px; p++) sum += Math.abs(buf[(k + 1) * px + p] - buf[k * px + p]);
    out.push(Math.round((sum / px / 255) * 100) / 100);
  }
  return out;
}
