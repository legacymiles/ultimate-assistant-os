// ---------------------------------------------------------------------------
// Pinterest — easy once you read the right thing, and the right thing is not
// the one that looks obvious.
//
// A video pin's page carries its own player data inline. The trap is that
// Pinterest serves the SAME pin in two different page shapes, apparently at
// random, and they do not share a single key name:
//
//   Redux shape    "video_list": { "V_720P": { "url": … } }
//                  "closeup_unified_description", "pinner":{ "full_name" }
//   Relay shape    "videoList":  { "v720P":  { "url": … } }
//                  "closeupUnifiedDescription", "fullName", and a "pinner"
//                  object that has no name in it at all
//
// Measured 2026-12-09 inside the real workerd runtime (`wrangler dev` over a
// bundle of this file), signed out, safeFetch's ordinary browser user-agent, no
// crawler impersonation, no key, no cookies. Six fetches of pin
// 844493677059040, one after another:
//
//   copy   bytes       video_list / V_720P   videoList / v720P   JSON-LD VideoObject
//   1-4    1.44-1.47M  yes                   no                  yes
//   5      1.45M       NO                    yes                 yes
//
// Reading only `V_720P` is therefore a coin toss — which is exactly what the
// first version of this file did, and it failed roughly one request in three
// while looking correct every time it was tested against a saved page.
//
// What BOTH shapes always carry is a schema.org `VideoObject` in a
// `<script type="application/ld+json">`, with identical contents:
//
//   contentUrl    v1.pinimg.com/videos/iht/expMp4/…_720w.mp4   ← a plain mp4
//   thumbnailUrl  i.pinimg.com/videos/thumbnails/originals/….jpg
//   duration      "PT19S"          width "720 px"   height "1280 px"
//   description   "10 Jan 2026 — <the pin's text>"  (date-prefixed)
//   creator.name  the account that made it
//   author.name   the account that pinned this copy
//
// So JSON-LD is read first and the rendition objects are the fallback, rather
// than the other way round. That mp4 downloaded in the Worker: 3,665,290 bytes,
// video/mp4, ftypisom, 745-1090 ms.
//
// Two more things worth knowing:
//
//   1. `og:video` is NOT how to find it. A video pin's page has no `og:video`
//      tag in either shape, which is why the generic `page` strategy has always
//      come up empty here.
//   2. A pin with no video is not a failure. Image pins, and pins that merely
//      link somewhere else (pin 676736281556321667 points at a YouTube short),
//      legitimately have none — so this returns null and the next strategy gets
//      its turn.
//
// The caption is taken from the inline `closeup*` field when there is one,
// because JSON-LD's `description` is prefixed with the pin's date and
// `og:description` is that same text with the line breaks flattened. Pin text
// is exactly where a recipe's one-ingredient-per-line list lives.
//
// `pin.it` short links need no special handling: they redirect to the pin page,
// safeFetch follows every hop, and the data is read off wherever it lands.
//
// The pure parts are exported and tested; none of them touch the network.
// ---------------------------------------------------------------------------

import { extractJsonLd, metaTags } from "./jsonld";
import { fetchText } from "./safeFetch";

export interface PinterestFind {
  videoUrl: string;
  /** Where it was found — "VideoObject" or a rendition name — for the trail. */
  rendition: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  thumbnailUrl: string | null;
  title: string;
  caption: string;
  author: string;
}

const QUOTE = '"';
const BACKSLASH = "\\";

/**
 * Undo the JSON string escaping the inline blob wraps its text in. `raw` comes
 * from readJsonString, so it is already the body of a JSON string — escapes
 * intact, no bare quotes — and quoting it is all JSON needs. Re-escaping here
 * was a bug: it turned every `\"` into `\\"`, which ends the string early and
 * threw the whole value away.
 */
function unescapeJsonString(raw: string): string {
  try {
    return JSON.parse(`${QUOTE}${raw}${QUOTE}`) as string;
  } catch {
    return raw;
  }
}

/**
 * Read the JSON string whose opening quote is at `from`, honouring backslash
 * escapes. Scanned by hand rather than matched by a pattern: these values hold
 * quotes, newlines and emoji, and "a regex for a JSON string" is the kind of
 * thing that looks right and quietly stops at the first escaped quote.
 */
function readJsonString(html: string, from: number): string | null {
  if (html[from] !== QUOTE) return null;
  let out = "";
  for (let i = from + 1; i < html.length; i++) {
    const ch = html[i];
    if (ch === BACKSLASH) {
      out += ch + (html[i + 1] ?? "");
      i++;
      continue;
    }
    if (ch === QUOTE) return unescapeJsonString(out);
    out += ch;
  }
  return null;
}

/** Step over the `:` and any spaces between a key and its value. */
function afterKey(html: string, at: number, key: string): number {
  let i = at + key.length;
  while (i < html.length && (html[i] === " " || html[i] === ":" || html[i] === "\n")) i++;
  return i;
}

/** The first `"<field>": "<string>"` at or after `from`, unescaped. */
export function stringField(html: string, field: string, from = 0): string {
  const key = `${QUOTE}${field}${QUOTE}`;
  for (let at = html.indexOf(key, from); at >= 0; at = html.indexOf(key, at + 1)) {
    const value = readJsonString(html, afterKey(html, at, key));
    if (value !== null) return value.trim();
  }
  return "";
}

/** The first `"<field>": <number>` inside `chunk`, or null. */
function numberField(chunk: string, field: string): number | null {
  const key = `${QUOTE}${field}${QUOTE}`;
  const at = chunk.indexOf(key);
  if (at < 0) return null;
  const digits = chunk.slice(afterKey(chunk, at, key)).match(/^\d+/);
  const n = digits ? Number(digits[0]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A pinimg mp4, and nothing else — not an HLS or DASH playlist, not another host. */
function isPinterestMp4(url: string): boolean {
  return /^https:\/\/[^/]*pinimg\.com\//i.test(url) && /\.mp4(\?|$)/i.test(url);
}

/** "720 px" → 720, 720 → 720, anything else → null. */
export function pixels(value: unknown): number | null {
  const n = Number(String(value ?? "").match(/\d+/)?.[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** An ISO 8601 duration as seconds: "PT19S" → 19, "PT1M19S" → 79. */
export function isoDurationSec(value: unknown): number | null {
  const m = String(value ?? "").match(/^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!m) return null;
  const [, d, h, min, s] = m;
  const total = Number(d ?? 0) * 86400 + Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(s ?? 0);
  return total > 0 ? Math.round(total) : null;
}

/**
 * JSON-LD's description is the pin's text with the date glued on the front
 * ("10 Jan 2026 — …", "Oct 8, 2026 — …"). Only that prefix is removed, and only
 * when the separator is there, so ordinary text starting with a date survives.
 */
export function stripDatePrefix(text: string): string {
  return text.replace(/^(?:\d{1,2} \w{3,9} \d{4}|\w{3,9} \d{1,2},? \d{4})\s+[—–-]\s+/, "");
}

export interface Rendition {
  name: string;
  url: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  thumbnailUrl: string | null;
}

/**
 * Every progressive mp4 rendition named in the page, tallest first, in either
 * page shape — the key is `V_720P` in one and `v720P` in the other, so the name
 * is matched case-insensitively. The HLS and DASH entries are skipped: they are
 * the same video cut into pieces, and a piece is not a file anyone can play.
 */
export function pinterestRenditions(html: string): Rendition[] {
  const found: Rendition[] = [];
  for (const m of html.matchAll(/"(v_?[a-z0-9_]{2,16})"\s*:\s*\{([^{}]*)\}/gi)) {
    const [, name, body] = m;
    const urlKey = `${QUOTE}url${QUOTE}`;
    const urlAt = body.indexOf(urlKey);
    if (urlAt < 0) continue;
    const url = readJsonString(body, afterKey(body, urlAt, urlKey));
    if (!url || !isPinterestMp4(url)) continue;
    const ms = numberField(body, "duration");
    const thumbKey = `${QUOTE}thumbnail${QUOTE}`;
    const thumbAt = body.indexOf(thumbKey);
    found.push({
      name,
      url,
      width: numberField(body, "width"),
      height: numberField(body, "height"),
      durationSec: ms ? Math.round(ms / 1000) : null,
      thumbnailUrl: thumbAt < 0 ? null : readJsonString(body, afterKey(body, thumbAt, thumbKey)),
    });
  }
  const seen = new Set<string>();
  return found
    .filter((r) => (seen.has(r.url) ? false : (seen.add(r.url), true)))
    .sort((a, b) => (b.height ?? 0) - (a.height ?? 0));
}

/* eslint-disable @typescript-eslint/no-explicit-any -- JSON-LD is untyped by nature */

/** The page's schema.org VideoObject, which both page shapes carry. */
export function pinterestVideoObject(html: string): any | null {
  for (const block of extractJsonLd(html)) {
    const type = block?.["@type"];
    const types = Array.isArray(type) ? type : [type];
    if (types.includes("VideoObject") && typeof block.contentUrl === "string") return block;
  }
  return null;
}

function personName(value: any): string {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return personName(value[0]);
  return typeof value.name === "string" ? value.name.trim() : "";
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Whose pin it is. The creator — the account that made the video — is the right
 * attribution for an imported recipe, so it is preferred over the pinner, who
 * may just have repinned it. In the Redux shape the name sits inside the
 * `pinner` object; in the Relay shape that object has no name at all, which is
 * why this asks JSON-LD first.
 */
export function pinterestAuthor(html: string): string {
  const ld = pinterestVideoObject(html);
  const fromLd = personName(ld?.creator) || personName(ld?.author);
  if (fromLd) return fromLd;
  const at = html.indexOf(`${QUOTE}pinner${QUOTE}`);
  const scoped = at < 0 ? "" : stringField(html, "full_name", at);
  return scoped || stringField(html, "full_name") || stringField(html, "fullName");
}

/** The pin's own words, line breaks intact, from whichever shape this page is. */
export function pinterestCaption(html: string): string {
  const inline =
    stringField(html, "closeup_unified_description") || stringField(html, "closeupUnifiedDescription");
  if (inline) return inline;
  const ld = pinterestVideoObject(html);
  const described = typeof ld?.description === "string" ? stripDatePrefix(ld.description) : "";
  if (described) return described;
  const meta = metaTags(html);
  return stripDatePrefix(meta["og:description"] ?? "");
}

/** A pin page → its video and the words around it, or null when the pin has no video of its own. */
export function extractPinterestVideo(html: string): PinterestFind | null {
  const ld = pinterestVideoObject(html);
  const [rendition] = pinterestRenditions(html);
  const fromLd = ld && isPinterestMp4(String(ld.contentUrl));
  if (!fromLd && !rendition) return null;

  const videoUrl = fromLd ? String(ld.contentUrl) : rendition.url;
  const where = fromLd ? "VideoObject" : rendition.name;
  const caption = pinterestCaption(html);
  // Pinterest's own og:title and JSON-LD name carry an SEO tail ("… [Video] |
  // board, board"), so the pin's own first line is the better title — the same
  // choice tikwm's caption-as-title makes for TikTok.
  const firstLine = caption.split("\n").find((line) => line.trim())?.trim() ?? "";
  const meta = metaTags(html);
  return {
    videoUrl,
    rendition: where,
    width: rendition?.width ?? pixels(ld?.width),
    height: rendition?.height ?? pixels(ld?.height),
    durationSec: rendition?.durationSec ?? isoDurationSec(ld?.duration),
    thumbnailUrl:
      rendition?.thumbnailUrl ??
      (typeof ld?.thumbnailUrl === "string" ? ld.thumbnailUrl : null) ??
      meta["og:image"] ??
      null,
    title: (firstLine || stringField(html, "grid_title") || stringField(html, "gridTitle") || meta["og:title"] || "").slice(0, 120),
    caption,
    author: pinterestAuthor(html),
  };
}

/** Read a pin page and pull its video out. Null when the pin has none. */
export async function findPinterestVideo(url: URL): Promise<PinterestFind | null> {
  const html = await fetchText(url.href, 6_000_000);
  if (!html) return null;
  return extractPinterestVideo(html);
}
