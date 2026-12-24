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
// The Flux 2 lane takes them as data URLs. The Flow lane has to UPLOAD them,
// and Flow gates the first upload of a profile behind a "Rights to use this
// image" agreement that only the owner can accept -- so that is recorded on the
// profile (`uploadsAllowed` in the store) rather than compiled in, and
// `flow.mjs allow-uploads` is what puts the owner in front of the dialog.
// Uploading needs a real file, so a data URL is spilled to a temp file first.
// ---------------------------------------------------------------------------

import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Why a Flow step cannot honour a caller's reference. Shown, never swallowed. */
export const FLOW_REFS_WHY =
  "Flow needs your one-time 'Rights to use this image' agreement — run `node flow.mjs allow-uploads`";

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

/**
 * A data URL as a real file on disk, because a file chooser needs one.
 *
 * Written to the system temp directory, not the project: these are somebody
 * else's pictures passing through, and nothing should be left in a repo.
 */
export function refToFile(dataUrl, index = 0) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(String(dataUrl).trim());
  if (!m) return null;
  const ext = m[1].includes("png") ? "png" : m[1].includes("webp") ? "webp" : m[1].includes("gif") ? "gif" : "jpg";
  const dir = mkdtempSync(join(tmpdir(), "gflow-ref-"));
  // The NAME has to be unique, not just the directory: Flow's ingredients list
  // keeps every past upload, and it is matched by filename -- a second
  // "ref-1.jpg" would attach the one from last week.
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const path = join(dir, `gflow-${stamp}-${index + 1}.${ext}`);
  writeFileSync(path, Buffer.from(m[2], "base64"));
  return path;
}
