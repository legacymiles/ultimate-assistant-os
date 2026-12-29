// ---------------------------------------------------------------------------
// My styles, as folders on this PC. A VFX editing style somebody made from
// their own video (or their own words) is theirs: it is never part of the
// studio's built-in collection, and its original video is never re-encoded,
// moved or cut from.
//
//   <root>/<style id>/style.json      the record (src/lib/seedance/vfx/mine.ts)
//                     original.<ext>  the upload, byte for byte
//                     preview.mp4     made by the style's own recipe, once there is one
//                     poster.webp     its still
//                     art.webp        its promo poster, drawn on this PC
//
// The root sits with the other music-video work, not inside the repo, so
// updating or moving the app cannot lose it. Removing a style moves its folder
// to <root>/_removed; nothing here deletes.
// ---------------------------------------------------------------------------

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";

export const styleRoot = (fallback) => process.env.MY_STYLES_DIR || (existsSync("C:/dev/music-video-studio") ? "C:/dev/music-video-studio/my-styles" : fallback);

/** An id is a folder name, so it is only ever this. */
export const goodStyleId = (id) => typeof id === "string" && /^my-[a-z0-9][a-z0-9-]{0,60}$/.test(id);

export function styleStore(root) {
  mkdirSync(root, { recursive: true });
  const dir = (id) => join(root, id);
  const original = (id) => {
    if (!existsSync(dir(id))) return null;
    const f = readdirSync(dir(id)).find((n) => /^original\.[a-z0-9]{2,4}$/.test(n));
    return f ? join(dir(id), f) : null;
  };
  const read = (id) => {
    try {
      const record = JSON.parse(readFileSync(join(dir(id), "style.json"), "utf8"));
      const at = (n) => (existsSync(join(dir(id), n)) ? Math.round(statSync(join(dir(id), n)).mtimeMs) : 0);
      return { record, original: !!original(id), preview: at("preview.mp4"), poster: at("poster.webp"), art: at("art.webp") };
    } catch {
      return null;
    }
  };
  return {
    root,
    list: () => readdirSync(root).filter(goodStyleId).map(read).filter(Boolean).sort((a, b) => String(b.record.createdAt).localeCompare(String(a.record.createdAt))),
    read,
    has: (id) => existsSync(join(dir(id), "style.json")),
    /** The upload goes in once, untouched. A second one never replaces it. */
    keepOriginal(id, file) {
      if (original(id)) return original(id);
      mkdirSync(dir(id), { recursive: true });
      const to = join(dir(id), `original${extname(file).toLowerCase() || ".mp4"}`);
      copyFileSync(file, to);
      return to;
    },
    save(id, record) {
      mkdirSync(dir(id), { recursive: true });
      writeFileSync(join(dir(id), "style.json"), JSON.stringify({ ...record, id }, null, 2));
      return read(id);
    },
    file(id, what) {
      const f = what === "original" ? original(id) : join(dir(id), what === "preview" ? "preview.mp4" : what === "art" ? "art.webp" : "poster.webp");
      return f && existsSync(f) ? f : null;
    },
    path: (id, name) => join(dir(id), name),
    remove(id) {
      if (!existsSync(dir(id))) return false;
      mkdirSync(join(root, "_removed"), { recursive: true });
      renameSync(dir(id), join(root, "_removed", `${id}-${Date.now()}`));
      return true;
    },
  };
}

/**
 * How a video is cut, from ffmpeg's scene scores: the cut times, cuts a second
 * in its busiest five seconds, and the middle shot length.
 */
export function paceOf(cuts, durationSec) {
  const at = [0, ...cuts.filter((t) => t > 0.05 && t < durationSec - 0.05), durationSec];
  const shots = at.slice(1).map((t, i) => t - at[i]).filter((d) => d > 0.04).sort((a, b) => a - b);
  let busiest = 0;
  for (const t of at) busiest = Math.max(busiest, cuts.filter((c) => c >= t && c < t + 5).length / Math.min(5, Math.max(1, durationSec)));
  return { cuts: cuts.length, cutsPerSec: Math.round(busiest * 100) / 100, shotSec: Math.round((shots[Math.floor(shots.length / 2)] ?? durationSec) * 100) / 100 };
}

/** Times worth showing a reader: a moment after each cut, spread over the video, at most `n`. */
export function readingTimes(cuts, durationSec, n = 12) {
  const marks = [0, ...cuts].map((t) => t + 0.12).filter((t) => t < durationSec - 0.05);
  const even = Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * durationSec);
  if (marks.length < n) return even.map((t) => Math.round(t * 100) / 100);
  return Array.from({ length: n }, (_, i) => Math.round(marks[Math.floor(((i + 0.5) / n) * marks.length)] * 100) / 100);
}
