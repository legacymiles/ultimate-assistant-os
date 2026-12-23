// ---------------------------------------------------------------------------
// Reference images the CALLER supplies.
//
// Not to be confused with the lead-image reference the engine attaches by
// itself to keep a set consistent. That one is internal and always on. These
// are pictures someone hands in -- "draw it like this", a product shot, a
// character, a style plate.
//
// They arrive in two shapes and have to end up as one: the CLI passes paths on
// disk, the HTTP endpoint passes data URLs (it has no filesystem in common with
// its caller). Both become a data URL, because that is what the WanGP drawer
// takes, and because holding bytes in memory means nothing has to be cleaned up
// afterwards.
//
// WHERE THEY ACTUALLY WORK, as of 2026-12-23: the Flux 2 lane on the owner's own
// card. The Flow lane cannot use them yet -- Flow gates its first upload behind
// a "Rights to use this image" agreement that only the owner can accept, so
// nothing here clicks it. `flowCanUseRefs` is the single place that records
// that, so when the agreement is given there is one flag to flip rather than a
// hunt through the engine.
// ---------------------------------------------------------------------------

import { readFileSync } from "node:fs";

/** Flow uploads are gated behind an agreement the owner has not given. */
export const flowCanUseRefs = false;

/** Why a Flow step cannot honour a caller's reference. Shown, never swallowed. */
export const FLOW_REFS_WHY =
  "Flow needs your one-time 'Rights to use this image' agreement before it will accept an upload";

/**
 * What a caller handed us.
 *
 * Pure, so the awkward cases are testable without touching a disk: an empty
 * string, a number, a data URL that is not an image, a Windows path with a
 * drive letter (which must NOT be mistaken for a URL scheme).
 */
export function refKind(input) {
  if (typeof input !== "string") return "none";
  const s = input.trim();
  if (!s) return "none";
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(s)) return "data";
  if (/^data:/i.test(s)) return "none"; // a data URL of something that is not an image
  if (/^https?:\/\//i.test(s)) return "none"; // not fetched: that would be a second downloader
  return "path";
}

/** The content type a filename claims. Only what an image model will accept. */
export function mimeFromPath(path) {
  const ext = String(path).toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return null;
}

/**
 * Turn whatever the caller gave into data URLs.
 *
 * A reference that cannot be read is reported, never dropped in silence. The
 * model-pin bug taught that lesson the expensive way: an argument that is
 * quietly ignored still returns a perfectly good picture, so nothing looks
 * wrong until a tally refuses to add up.
 */
export function loadRefs(refs = []) {
  const ok = [];
  const bad = [];
  for (const raw of Array.isArray(refs) ? refs : [refs]) {
    const kind = refKind(raw);
    if (kind === "none") {
      if (raw) bad.push(`${String(raw).slice(0, 40)} — not an image file or data URL`);
      continue;
    }
    if (kind === "data") {
      ok.push(raw.trim());
      continue;
    }
    const path = raw.trim();
    const type = mimeFromPath(path);
    if (!type) {
      bad.push(`${path} — only png, jpg, webp or gif`);
      continue;
    }
    try {
      const bytes = readFileSync(path);
      if (!bytes.length) {
        bad.push(`${path} — the file is empty`);
        continue;
      }
      ok.push(`data:${type};base64,${bytes.toString("base64")}`);
    } catch (err) {
      bad.push(`${path} — ${err.code === "ENOENT" ? "no such file" : err.message}`);
    }
  }
  return { refs: ok, bad };
}
