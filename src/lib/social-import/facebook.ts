// ---------------------------------------------------------------------------
// Facebook, the hard one — getting a public reel's video without a login.
//
// Why links failed before:
//   1. Share links (facebook.com/share/r/<code>, /share/v/…, fb.watch/…) are
//      what the iPhone share sheet hands out. They are a redirect, and to a
//      logged-out visitor the redirect often lands on the login page — which
//      yt-dlp reads as "this video needs a login" even when the reel itself is
//      public. So the share link is first turned into the real address
//      (facebook.com/reel/<id>), digging it out of the login page's `next=`
//      when that is where it went.
//   2. Facebook serves different pages to different visitors. The embed
//      player (plugins/video.php), the desktop page and the mobile page each
//      sometimes carry the video when the others don't, and Facebook's own
//      link-preview crawler is shown og:video. So several are tried, and the
//      first real video URL in any of them wins.
//
// What was measured on 2026-12-09, on the laptop AND inside the real workerd
// runtime the deployed site uses, against the six share links that were
// failing. It is the reason the order below is what it is:
//
//   page                                       UA        video?  caption?
//   plugins/video.php?href=<post>              desktop   YES     no
//   plugins/video.php?href=<post>              crawler   YES     no
//   plugins/video.php?href=<post>              mobile    no      no
//   www.facebook.com/reel/<id>/                crawler   YES     YES
//   www.facebook.com/watch/?v=<id>             crawler   YES     YES
//   www.facebook.com/reel/<id>                 desktop   HTTP 400
//   m.facebook.com/reel/<id>                   mobile    no      YES (12 KB)
//   mbasic.facebook.com/…                      any       login wall
//   plugins/video/oembed.json                  any       HTTP 400
//
// Two things in that table used to break every one of those links:
//   * The desktop user-agent now gets HTTP 400 from facebook.com/reel/<id>,
//     and the old code asked desktop first and treated the 400 as "no video".
//   * The share link's redirect chain does not go straight to the reel. It is
//     share → story.php?story_fbid=<id> → /<page>/videos/<slug> → /reel/<id>,
//     and which of those a visitor is left on depends on where they are
//     asking from. The id is in a MIDDLE hop, so the chain is now read hop by
//     hop (safeFetch's `trace`) and the first id anywhere in it wins.
//
// When the owner has connected Facebook (the Record extension or a pasted
// cookies.txt — see cookieStore.ts), those cookies ride along on these page
// fetches too, which unlocks the videos that truly are login-only.
//
// The pure parts (link shapes, pulling video URLs out of a page, turning a
// cookies.txt into a Cookie header) are exported and tested.
// ---------------------------------------------------------------------------

import { metaTags, titleTag } from "./jsonld";
import { safeFetch, fetchText } from "./safeFetch";

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36";
const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
/** Facebook's own link-preview crawler; public posts show it their og:video. */
const CRAWLER_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

/** A share-sheet link that has to be followed to find the real post. */
export function isFacebookShareLink(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  if (host === "fb.watch" || host.endsWith(".fb.watch")) return true;
  return /^\/share\/(?:r|v|p|[a-z])\//i.test(url.pathname) || /^\/share\/[A-Za-z0-9]+\/?$/.test(url.pathname);
}

/** The numeric video / reel id in any Facebook post address, or null. */
export function facebookVideoId(url: URL): string | null {
  const stated = facebookPostVideoId(url);
  if (stated) return stated;
  // story.php?story_fbid=<id> and video.php?video_id=<id> are hops a share
  // link passes through. Measured 2026-12-09: story_fbid is SOMETIMES the
  // video and sometimes the post around it — share/r/1A46dND9Wt carries
  // story_fbid=122217480206784159 for reel 28585602464437525 — so they are
  // read only when nothing states an id outright. See resolveFacebookShare.
  for (const key of ["story_fbid", "video_id"]) {
    const got = url.searchParams.get(key);
    if (got && /^\d{5,}$/.test(got)) return got;
  }
  return null;
}

/** The video id a post address states outright: its path, or watch's `v`. */
export function facebookPostVideoId(url: URL): string | null {
  const v = url.searchParams.get("v");
  if (v && /^\d{5,}$/.test(v)) return v;
  const m =
    url.pathname.match(/\/(?:reel|reels|videos|watch)\/(?:[^/]+\/)?(\d{5,})/i) ??
    url.pathname.match(/\/videos\/(?:vb\.\d+\/)?(\d{5,})/i);
  return m?.[1] ?? null;
}

/**
 * Where a redirect really meant to go. A logged-out visitor is often sent to
 * facebook.com/login/?next=<the reel>; the reel is in `next`.
 */
export function unwrapLoginRedirect(url: URL): URL {
  const next = url.searchParams.get("next");
  if (/\/login|checkpoint/i.test(url.pathname) && next) {
    try {
      const inner = new URL(next, "https://www.facebook.com");
      if (/(^|\.)facebook\.com$/i.test(inner.hostname)) return inner;
    } catch {
      // Not a URL — keep what we had.
    }
  }
  return url;
}

/** facebook.com/reel/<id> for anything that names a video id; otherwise the link, tidied. */
export function canonicalFacebookUrl(url: URL): URL {
  const real = unwrapLoginRedirect(url);
  const id = facebookVideoId(real);
  if (id) return new URL(/\/reels?\//i.test(real.pathname) ? `https://www.facebook.com/reel/${id}` : `https://www.facebook.com/watch/?v=${id}`);
  const out = new URL(real.href);
  for (const k of [...out.searchParams.keys()]) if (/^(mibextid|rdid|share_url|__|fs|s$|sfnsn)/i.test(k)) out.searchParams.delete(k);
  return out;
}

/** Undo the JSON string escaping Facebook wraps its URLs in (\/, %, &amp;). */
function unescapeUrl(raw: string): string {
  let s = raw;
  try {
    s = JSON.parse(`"${raw.replace(/"/g, '\\"')}"`);
  } catch {
    s = raw.replace(/\\\//g, "/");
  }
  return s.replace(/&amp;/g, "&");
}

/**
 * Every direct video URL in a Facebook page, best first: HD before SD, the
 * newer field names before the old ones, og:video last.
 */
export function extractFacebookVideoUrls(html: string): string[] {
  const keys = [
    "browser_native_hd_url",
    "playable_url_quality_hd",
    "hd_src_no_ratelimit",
    "hd_src",
    "progressive_url",
    "browser_native_sd_url",
    "playable_url",
    "sd_src_no_ratelimit",
    "sd_src",
  ];
  const found: string[] = [];
  for (const key of keys) {
    const re = new RegExp(`["']?${key}["']?\\s*:\\s*"((?:https?:)?(?:\\\\/|/)(?:\\\\/|/)[^"]+)"`, "g");
    for (const m of html.matchAll(re)) found.push(unescapeUrl(m[1]));
  }
  const meta = metaTags(html);
  for (const k of ["og:video:secure_url", "og:video:url", "og:video"]) if (meta[k]) found.push(meta[k].replace(/&amp;/g, "&"));
  return [...new Set(found.filter((u) => /^https:\/\/[^/]*(fbcdn\.net|facebook\.com)\//i.test(u)))];
}

/** The caption Facebook shows for the post, when the page carries one. */
export function facebookCaption(html: string): { title: string; caption: string; thumbnailUrl: string | null } {
  const meta = metaTags(html);
  return {
    title: meta["og:title"] ?? "",
    caption: meta["og:description"] ?? meta["description"] ?? "",
    thumbnailUrl: meta["og:image"] ?? null,
  };
}

/**
 * A Cookie header for one host out of a Netscape cookies.txt — only the
 * cookies whose domain covers that host, never the rest of the file.
 */
export function cookieHeader(cookiesTxt: string | null, host: string): string | null {
  if (!cookiesTxt) return null;
  const h = host.toLowerCase();
  const nowSec = Date.now() / 1000;
  const pairs: string[] = [];
  for (const raw of cookiesTxt.split(/\r?\n/)) {
    const line = raw.startsWith("#HttpOnly_") ? raw.slice("#HttpOnly_".length) : raw;
    if (!line.trim() || line.startsWith("#")) continue;
    const parts = line.split("\t");
    if (parts.length < 7) continue;
    const [domain, , , , expires, name, value] = parts;
    const d = domain.toLowerCase().replace(/^\./, "");
    if (!(h === d || h.endsWith(`.${d}`))) continue;
    const exp = Number(expires);
    if (exp > 0 && exp < nowSec) continue;
    pairs.push(`${name}=${value}`);
  }
  return pairs.length ? pairs.join("; ") : null;
}

/** Facebook's logged-out wall, whichever page served it. */
export function isFacebookLoginWall(html: string): boolean {
  const meta = metaTags(html);
  const where = `${meta["og:title"] ?? ""} ${titleTag(html)}`;
  return /log ?in(?: ?to)? facebook|you must log in|sign up for facebook/i.test(where);
}

/**
 * Facebook's newer wall, which does not announce itself in the title.
 *
 * Measured 2026-12-09 against share/r/1MatczN2ou (an 18+ post): every page
 * shape — story.php, /<profile>/videos/<id>, the embed player, desktop and
 * crawler alike — answered HTTP 200 with 300-500 KB of app shell, title
 * "Facebook", NO og:* tags at all and no video data anywhere in it. Four
 * rounds, identical every time. The only thing on all of them was Facebook's
 * own login chrome, so that is what is read here.
 *
 * It is deliberately NOT asked before a video has been looked for: Facebook
 * puts that login chrome on pages that serve a video too, so asking first
 * would throw away videos we had already been handed. See findFacebookVideo.
 */
export function isFacebookShellWall(html: string): boolean {
  if (!/LoginFormController|login_form|loginform/i.test(html)) return false;
  // A page carrying real post words is a post, not a wall, however much login
  // chrome Facebook hangs off it.
  const meta = metaTags(html);
  return !meta["og:video"] && !meta["og:video:url"] && !meta["og:description"];
}

/**
 * The 18+ gate, when the page admits to it. Facebook renders the words
 * ("Log in to view this 18+ content") on the client, so this fires only
 * sometimes — it is a bonus on top of isFacebookShellWall, never the test.
 */
export function isFacebookAgeGate(html: string): boolean {
  return /18\+ content|inappropriate for people under|age-appropriate-content/i.test(html);
}

/** Why a Facebook page gave up no video: its age gate, its login wall, or neither. */
export type FacebookRefusal = "age" | "login" | null;

export function facebookRefusal(html: string): FacebookRefusal {
  if (isFacebookAgeGate(html)) return "age";
  if (isFacebookLoginWall(html) || isFacebookShellWall(html)) return "login";
  return null;
}

/** Thrown when Facebook answered with its login wall rather than the post. */
export class FacebookLoginWallError extends Error {
  /** True when Facebook said outright that the post is 18+. */
  readonly ageGated: boolean;

  constructor(ageGated = false) {
    super(ageGated ? "Facebook gates this post behind an adult, signed-in account." : "Facebook answered with its login page.");
    this.ageGated = ageGated;
  }
}

/**
 * A real post address the embed player can be pointed at: on Facebook, not a
 * share link, not the login wall, and not one of the `*.php` hops whose ids
 * are read separately and cannot be trusted on their own.
 */
function isUsablePost(url: URL): boolean {
  if (!/(^|\.)facebook\.com$/i.test(url.hostname)) return false;
  if (isFacebookShareLink(url)) return false;
  if (/^\/(?:login|checkpoint|privacy|policies|help)\b/i.test(url.pathname)) return false;
  if (/\.php$/i.test(url.pathname)) return false;
  return url.pathname.length > 1;
}

/**
 * Follow a share link to the post it points at, reading EVERY hop.
 *
 * The chain is share → story.php?story_fbid=<id> → /<page>/videos/<slug> →
 * /reel/<id>, and a visitor can be left on any of them. So the first hop that
 * names a video id wins; failing that, the first hop that is at least a real
 * post address, which the embed player can still be pointed at. Null only when
 * no visitor type got anywhere.
 */
export async function resolveFacebookShare(url: URL, cookies: string | null): Promise<URL | null> {
  let loose: URL | null = null;
  let fallback: URL | null = null;
  // Crawler first: measured 2026-12-09, it is the visitor type Facebook still
  // walks all the way to the reel. Desktop gets HTTP 400 on the way.
  for (const ua of [CRAWLER_UA, MOBILE_UA, DESKTOP_UA]) {
    const trace: string[] = [];
    try {
      const headers: Record<string, string> = { "user-agent": ua };
      const c = cookieHeader(cookies, "www.facebook.com");
      if (c) headers.cookie = c;
      const res = await safeFetch(url, { timeoutMs: 12_000, accept: "text/html", headers, trace });
      await res.body?.cancel().catch(() => undefined);
      if (res.url) trace.push(res.url);
      const hops: URL[] = [];
      for (const hop of trace) {
        try {
          hops.push(new URL(hop));
        } catch {
          // A Location header that isn't a URL.
        }
      }
      // Deepest hop first: the end of the chain is the post Facebook meant,
      // and the `*.php` hops on the way there can name the wrong thing.
      hops.reverse();
      for (const hop of hops) if (facebookPostVideoId(hop)) return canonicalFacebookUrl(hop);
      for (const hop of hops) {
        if (!fallback && isUsablePost(hop)) fallback = canonicalFacebookUrl(hop);
        if (!loose && facebookVideoId(hop)) loose = canonicalFacebookUrl(hop);
      }
    } catch {
      // Try the next visitor type.
    }
  }
  // A real post address beats an id read off a story.php hop, because the
  // embed player accepts any post URL but a wrong id finds nothing.
  return fallback ?? loose;
}

export interface FacebookFind {
  videoUrl: string;
  pageUrl: string;
  title: string;
  caption: string;
  thumbnailUrl: string | null;
}

function embedPage(target: string, ua: string): { url: string; ua: string } {
  return {
    url: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(target)}&show_text=false&width=560`,
    ua,
  };
}

/**
 * The pages worth reading for one post, in measured order of how often they
 * actually hand over a video. The embed player is first because it is the
 * smallest (≈230 KB against the 1 MB post page) and the least fussy about who
 * is asking; the crawler's view of the post page is second because it carries
 * the caption as well as the video.
 */
export function facebookPagesToTry(post: URL): { url: string; ua: string }[] {
  const href = canonicalFacebookUrl(post).href;
  const id = facebookVideoId(post);
  const pages = [embedPage(href, DESKTOP_UA)];
  if (id) {
    pages.push({ url: `https://www.facebook.com/reel/${id}/`, ua: CRAWLER_UA });
    pages.push(embedPage(`https://www.facebook.com/watch/?v=${id}`, DESKTOP_UA));
    pages.push({ url: `https://www.facebook.com/watch/?v=${id}`, ua: CRAWLER_UA });
  }
  pages.push({ url: href, ua: CRAWLER_UA });
  pages.push(embedPage(href, CRAWLER_UA));
  // Last resort: the plain mobile post page. It carries no video, but a page
  // that answers at all proves the post exists, and its caption is read below.
  return [...new Map(pages.map((p) => [`${p.url}\u0000${p.ua}`, p])).values()];
}

/**
 * Pages that carry the post's words but no video. m.facebook.com answers in
 * ~12 KB with og:title and og:description, which is how a recipe gets its
 * caption when the video came from the embed player (which has no og tags).
 */
export function facebookCaptionPages(post: URL): { url: string; ua: string }[] {
  const id = facebookVideoId(post);
  if (!id) return [{ url: canonicalFacebookUrl(post).href, ua: CRAWLER_UA }];
  return [
    { url: `https://m.facebook.com/reel/${id}`, ua: MOBILE_UA },
    { url: `https://m.facebook.com/watch/?v=${id}`, ua: MOBILE_UA },
    { url: `https://www.facebook.com/reel/${id}/`, ua: CRAWLER_UA },
  ];
}

async function readPage(page: { url: string; ua: string }, cookies: string | null, maxBytes: number): Promise<string | null> {
  const headers: Record<string, string> = { "user-agent": page.ua, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
  const c = cookieHeader(cookies, new URL(page.url).hostname);
  if (c) headers.cookie = c;
  return fetchText(page.url, maxBytes, headers);
}

/** The post's own words, for when the page that had the video had no caption. */
export async function findFacebookCaption(
  post: URL,
  cookies: string | null,
): Promise<{ title: string; caption: string; thumbnailUrl: string | null } | null> {
  for (const page of facebookCaptionPages(post)) {
    const html = await readPage(page, cookies, 2_000_000);
    if (!html || isFacebookLoginWall(html)) continue;
    const info = facebookCaption(html);
    if (info.caption || info.title) return info;
  }
  return null;
}

/**
 * The first direct video URL any version of the post's page gives up, with the
 * post's caption alongside it.
 *
 * Throws FacebookLoginWallError when every page that answered was the login
 * wall — that is a different problem from "no video here", and the person
 * pasting the link needs to be told which one it is.
 */
export async function findFacebookVideo(post: URL, cookies: string | null): Promise<FacebookFind | null> {
  let caption: Omit<FacebookFind, "videoUrl" | "pageUrl"> = { title: "", caption: "", thumbnailUrl: null };
  let answered = 0;
  let walls = 0;
  let aged = false;
  for (const page of facebookPagesToTry(post)) {
    const html = await readPage(page, cookies, 6_000_000);
    if (!html) continue;
    answered++;
    const info = facebookCaption(html);
    if (!caption.caption && info.caption) caption = info;
    // The video comes FIRST, before any verdict about why a page might not
    // have one: Facebook hangs its login chrome off pages that do serve a
    // video, and the old order threw those away as "the login wall".
    const [videoUrl] = extractFacebookVideoUrls(html);
    if (videoUrl) {
      const words = caption.caption ? caption : info;
      const filled = words.caption ? words : ((await findFacebookCaption(post, cookies)) ?? words);
      return { videoUrl, pageUrl: page.url, ...filled };
    }
    const refusal = facebookRefusal(html);
    if (refusal) walls++;
    if (refusal === "age") aged = true;
  }
  if (walls > 0 && walls === answered) throw new FacebookLoginWallError(aged);
  return null;
}
