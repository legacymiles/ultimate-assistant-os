// ---------------------------------------------------------------------------
// A pasted link in, everything we can legally see about that post out:
// caption, author, cover image, and — when one is reachable — the video itself.
//
// App-agnostic. Cook Connect turns a SocialPost into a recipe; any other app
// can turn the same SocialPost into a workout, a product, a travel spot.
//
// What each platform gives an anonymous server (verified 2026-09-13):
//
//   TikTok     oEmbed returns the full caption. tikwm.com (a free third-party
//              mirror, ~1 req/s) returns the caption with line breaks and a
//              direct mp4 URL. TikTok's own playAddr needs session cookies.
//   YouTube    oEmbed + the watch page's shortDescription. The video needs no
//              download at all: Gemini accepts a YouTube URL directly.
//   Instagram  Every anonymous route (page, /embed/captioned, crawler UAs)
//              returns a login wall. We still try Open Graph tags, but the
//              honest fallback is "paste the caption or upload the video".
//   Facebook   refuses a plain desktop request outright (HTTP 400, measured
//              2026-12-09). Handled by resolveFacebook below, which asks the
//              same way facebook.ts does and still gets the caption.
//   Web page   Open Graph + schema.org JSON-LD + page text.
//
// Nothing here throws for an unavailable source. Each attempt appends a plain
// sentence to `trail`, so the UI can say exactly what was and wasn't used.
// ---------------------------------------------------------------------------

import {
  canonicalFacebookUrl,
  findFacebookCaption,
  isFacebookShareLink,
  resolveFacebookShare,
} from "./facebook";
import { extractJsonLd, htmlToText, metaTags, titleTag } from "./jsonld";
import { PLATFORM_LABEL, isSocialHost, parseLink, youTubeId, type Platform } from "./platform";
import { assertPublic, fetchJson, fetchText } from "./safeFetch";

export interface LinkedPage {
  url: string;
  jsonLd: any[];
  /** Page text, only kept when the page had no JSON-LD to rely on. */
  text: string;
}

export type PostVideo =
  | { kind: "youtube"; url: string }
  | { kind: "file"; url: string };

export interface SocialPost {
  url: string;
  platform: Platform | "upload";
  title: string;
  caption: string;
  author: string;
  thumbnailUrl: string | null;
  durationSec: number | null;
  video: PostVideo | null;
  jsonLd: any[];
  pageText: string;
  linked: LinkedPage[];
  trail: string[];
}

export class NotALinkError extends Error {}

export function emptyPost(url = "", platform: SocialPost["platform"] = "upload"): SocialPost {
  return {
    url,
    platform,
    title: "",
    caption: "",
    author: "",
    thumbnailUrl: null,
    durationSec: null,
    video: null,
    jsonLd: [],
    pageText: "",
    linked: [],
    trail: [],
  };
}

export async function resolveSocialPost(input: string, { followLinks = 2 } = {}): Promise<SocialPost> {
  const link = parseLink(input);
  if (!link) throw new NotALinkError("That doesn't look like a link.");
  await assertPublic(link.url);

  const post =
    link.platform === "tiktok"
      ? await resolveTikTok(link.url)
      : link.platform === "youtube"
        ? await resolveYouTube(link.url)
        : link.platform === "facebook"
          ? await resolveFacebook(link.url)
          : await resolvePage(link.url, link.platform);

  await followCaptionLinks(post, followLinks);
  return post;
}

/**
 * Facebook, which no longer answers a plain desktop request for a post at all
 * — measured 2026-12-09: HTTP 400. Its words have to be asked for the same way
 * the video is (facebook.ts): follow the share link to the real post, then
 * read the small mobile page, which still carries og:title and og:description.
 *
 * This is where a recipe's caption comes from, and the caption is where the
 * "full recipe: https://…" link lives that followCaptionLinks goes after.
 */
async function resolveFacebook(url: URL): Promise<SocialPost> {
  const post = emptyPost(url.href, "facebook");
  const cookies = await facebookCookies();
  const target = isFacebookShareLink(url) ? ((await resolveFacebookShare(url, cookies)) ?? url) : canonicalFacebookUrl(url);
  if (target.href !== url.href) {
    post.url = target.href;
    post.trail.push("Opened the share link to find the post.");
  }

  const words = await findFacebookCaption(target, cookies);
  if (!words) {
    // Say what happened, not what it proves: downloadVideo runs after this and
    // usually gets the video — and its caption — anyway.
    post.trail.push("Facebook's pages gave no caption to a signed-out visitor.");
    return post;
  }
  post.title = words.title;
  post.caption = words.caption;
  post.thumbnailUrl = words.thumbnailUrl;
  post.trail.push("Read the caption.");
  return post;
}

/** The Facebook session the owner connected in the app, if there is one. */
async function facebookCookies(): Promise<string | null> {
  try {
    const { cookiesFor } = await import("./ytdlp");
    return await cookiesFor("facebook");
  } catch {
    return null;
  }
}

async function resolveTikTok(url: URL): Promise<SocialPost> {
  const post = emptyPost(url.href, "tiktok");
  const enc = encodeURIComponent(url.href);

  const [oembed, mirror] = await Promise.all([
    fetchJson(`https://www.tiktok.com/oembed?url=${enc}`),
    fetchJson(`https://www.tikwm.com/api/?url=${enc}`),
  ]);

  if (oembed?.title) {
    post.caption = String(oembed.title);
    post.author = String(oembed.author_name ?? "");
    post.thumbnailUrl = oembed.thumbnail_url ?? null;
    post.trail.push("Read the caption.");
  }

  const d = mirror?.code === 0 ? mirror.data : null;
  if (d) {
    // content_desc keeps the caption's line breaks, which is where recipe
    // creators put one ingredient per line. oEmbed flattens them.
    const lines = Array.isArray(d.content_desc) ? d.content_desc.join("\n").trim() : "";
    if (lines) post.caption = lines;
    else if (!post.caption && d.title) post.caption = String(d.title);
    if (!post.caption) post.trail.push("Read the caption.");
    if (d.play) post.video = { kind: "file", url: absolute(String(d.play), "https://www.tikwm.com") };
    post.durationSec = Number(d.duration) || null;
    post.thumbnailUrl ??= d.cover ?? null;
    post.author ||= String(d.author?.nickname ?? "");
    if (post.video) post.trail.push("Found the video file.");
  }

  if (!oembed && !d) post.trail.push("TikTok wouldn't show that post — it may be private, deleted, or region-locked.");
  else if (!post.video) post.trail.push("Couldn't get the video file, so only the caption is available.");
  return post;
}

async function resolveYouTube(url: URL): Promise<SocialPost> {
  const post = emptyPost(url.href, "youtube");
  const id = youTubeId(url);
  const watch = id ? `https://www.youtube.com/watch?v=${id}` : url.href;

  const [oembed, html] = await Promise.all([
    fetchJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(watch)}&format=json`),
    fetchText(watch),
  ]);

  post.title = String(oembed?.title ?? "");
  post.author = String(oembed?.author_name ?? "");
  post.thumbnailUrl = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : (oembed?.thumbnail_url ?? null);

  const desc = html?.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
  let description = "";
  if (desc) {
    try {
      description = JSON.parse(`"${desc[1]}"`);
    } catch {
      // Leave it empty; the title is still useful.
    }
  }
  post.caption = [post.title, description].filter(Boolean).join("\n\n");
  post.durationSec = Number(html?.match(/"lengthSeconds":"(\d+)"/)?.[1]) || null;
  if (post.caption) post.trail.push("Read the title and description.");

  if (id) post.video = { kind: "youtube", url: watch };
  else post.trail.push("Couldn't find a video id in that YouTube link.");
  return post;
}

/**
 * The id of the post a link points at: a Facebook numeric id, a `pfbid…`
 * permalink, or nothing when the shape has neither.
 */
export function postId(url: URL): string | null {
  const where = `${url.pathname}${url.search}`;
  return where.match(/pfbid[A-Za-z0-9]+/)?.[0] ?? where.match(/\d{8,}/)?.[0] ?? null;
}

/**
 * Facebook answers an anonymous request for one specific post with its generic
 * landing page: 200 OK, real-looking Open Graph tags, none of them about the
 * post. Verified 2026-09-27 — facebook.com/watch/?v=<id> comes back with
 * og:url=facebook.com/watch/ and "Video is the place to enjoy videos and shows
 * together", which reads exactly like a caption to whatever consumes it.
 * Believing that is worse than admitting we saw nothing, so the post's id has
 * to survive the round trip before its tags are trusted.
 */
export function servedTheWrongPage(url: URL, ogUrl: string | undefined): boolean {
  const id = postId(url);
  return Boolean(id && ogUrl && !ogUrl.includes(id));
}

async function resolvePage(url: URL, platform: Platform): Promise<SocialPost> {
  const post = emptyPost(url.href, platform);
  const label = PLATFORM_LABEL[platform];
  const html = await fetchText(url.href);
  if (!html) {
    post.trail.push(`${platform === "web" ? "That page" : label} wouldn't open.`);
    return post;
  }

  const meta = metaTags(html);
  if (platform !== "web" && servedTheWrongPage(url, meta["og:url"])) {
    post.trail.push(`${label} answered with its own landing page instead of that post, so nothing on it was used.`);
    return post;
  }
  post.title = meta["og:title"] ?? meta["twitter:title"] ?? titleTag(html);
  post.caption = meta["og:description"] ?? meta["twitter:description"] ?? meta["description"] ?? "";
  post.thumbnailUrl = meta["og:image"] ?? meta["twitter:image"] ?? null;
  const video = meta["og:video:secure_url"] ?? meta["og:video:url"] ?? meta["og:video"];
  if (video && /^https?:\/\//i.test(video)) post.video = { kind: "file", url: video };
  post.jsonLd = extractJsonLd(html);
  if (platform === "web") post.pageText = htmlToText(html);

  if (platform !== "web" && !post.caption && !post.video) {
    // Say what happened, not what it proves. The downloader runs after this and
    // often gets the video anyway — Instagram's public reels do — so claiming a
    // login wall here puts a false sentence in a trail the user reads.
    post.trail.push(`${label}'s page gave nothing to a signed-out visitor.`);
  } else {
    if (post.caption) post.trail.push(platform === "web" ? "Read the page." : "Read the caption.");
    if (post.video) post.trail.push("Found the video file.");
    if (post.jsonLd.length) post.trail.push("Found structured data on the page.");
  }
  return post;
}

/** Creators often write "full recipe: https://…" — that page usually has the exact amounts. */
async function followCaptionLinks(post: SocialPost, max: number) {
  if (max <= 0 || !post.caption) return;
  const ownHost = safeHost(post.url);
  const urls = [...new Set((post.caption.match(/https?:\/\/[^\s<>"')]+/gi) ?? []).map((u) => u.replace(/[.,!?]+$/, "")))]
    .filter((u) => {
      const host = safeHost(u);
      return host && host !== ownHost && !isSocialHost(host);
    })
    .slice(0, max);

  const pages = await Promise.all(
    urls.map(async (u) => {
      const html = await fetchText(u);
      if (!html) return null;
      const jsonLd = extractJsonLd(html);
      return { url: u, jsonLd, text: jsonLd.length ? "" : htmlToText(html, 6000) };
    })
  );
  for (const page of pages) {
    if (!page) continue;
    post.linked.push(page);
    post.trail.push(`Opened the link in the caption (${safeHost(page.url)}).`);
  }
}

function safeHost(u: string): string {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function absolute(u: string, base: string): string {
  try {
    return new URL(u, base).href;
  } catch {
    return u;
  }
}
