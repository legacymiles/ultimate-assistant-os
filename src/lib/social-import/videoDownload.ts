// ---------------------------------------------------------------------------
// Any post link → the video FILE, with a workflow per website.
//
// Each network gets an ordered list of strategies; the first that produces a
// real video wins, and every attempt leaves a sentence in `trail` so the UI
// can say exactly what was tried.
//
//   tiktok     tikwm mirror → yt-dlp → cobalt
//   youtube    youtube player → yt-dlp → cobalt
//   instagram  yt-dlp → cobalt → page og:video
//   facebook   share link → real reel address, then
//              facebook pages → yt-dlp → cobalt → page og:video
//   x          fxtwitter API → yt-dlp → cobalt
//   pinterest  pin video list → yt-dlp → page og:video → cobalt
//   web        page og:video → yt-dlp (it knows ~1,800 sites)
//
// The first strategy for every site except Instagram is now one that needs
// nothing but fetch, because yt-dlp is a program and Cloudflare Workers run no
// programs — on the deployed site every yt-dlp attempt is a dead end. See
// youtubePlayer.ts and pinterest.ts for what was measured there, and what each
// one gives up.
//
// Strategies:
//   tikwm      free TikTok mirror with a watermark-free mp4 (no key)
//   fxtwitter  api.fxtwitter.com — X/Twitter status JSON with mp4 links (no key)
//   youtube    youtubePlayer.ts — YouTube's own player endpoint, which is plain
//              fetch. Serves some videos and answers a bot check for most; its
//              header has the numbers
//   pinterest  pinterest.ts — the pin page's own video data: its schema.org
//              VideoObject first, then the inline rendition list in whichever
//              of Pinterest's two page shapes this copy is (a video pin has no
//              og:video at all)
//   yt-dlp     github.com/yt-dlp/yt-dlp, see ytdlp.ts; per-site cookies unlock
//              login-walled posts
//   cobalt     github.com/imputnet/cobalt — only when you run your own and set
//              COBALT_API_URL (+ COBALT_API_KEY); the public instance forbids
//              third-party use
//   page       the post page's own og:video tag
//   facebook   facebook.ts — the embed player, desktop, mobile and crawler
//              versions of the post, read for a direct video URL (no key,
//              and no login for public reels)
//
// A Facebook or Instagram session the owner connected in the app
// (cookieStore.ts) is used by every strategy that talks to that site.
//
// Downloading from these sites can breach their terms of service; use it for
// content you have the right to use.
// ---------------------------------------------------------------------------

import { FacebookLoginWallError, canonicalFacebookUrl, findFacebookVideo, isFacebookShareLink, resolveFacebookShare } from "./facebook";
import { metaTags } from "./jsonld";
import { PLATFORM_LABEL, type Platform } from "./platform";
import { findPinterestVideo } from "./pinterest";
import { fetchBytes, fetchJson, fetchText } from "./safeFetch";
import { findYouTubeVideo } from "./youtubePlayer";
import { YtDlpError, cookiesFor, ytDlpDownload } from "./ytdlp";

export type Strategy = "tikwm" | "fxtwitter" | "youtube" | "pinterest" | "yt-dlp" | "cobalt" | "page" | "facebook";

export const VIDEO_WORKFLOWS: Record<Platform, Strategy[]> = {
  tiktok: ["tikwm", "yt-dlp", "cobalt"],
  youtube: ["youtube", "yt-dlp", "cobalt"],
  instagram: ["yt-dlp", "cobalt", "page"],
  facebook: ["facebook", "yt-dlp", "cobalt", "page"],
  x: ["fxtwitter", "yt-dlp", "cobalt"],
  pinterest: ["pinterest", "yt-dlp", "page", "cobalt"],
  web: ["page", "yt-dlp"],
};

const STRATEGY_LABEL: Record<Strategy, string> = {
  tikwm: "TikTok mirror",
  fxtwitter: "FxTwitter",
  youtube: "YouTube's own player",
  pinterest: "the pin's own video data",
  "yt-dlp": "yt-dlp",
  cobalt: "cobalt",
  page: "the page's video tag",
  facebook: "Facebook's video player",
};

/** The sound a post credits, as the network reports it. */
export interface SourceMusic {
  title: string;
  artist: string;
  /** The poster's own "original sound" — a voice, a joke, a clip — not a released song. */
  original: boolean;
}

/** How a post was doing when it was read. Any of these may be unknown. */
export interface SourceStats {
  views: number | null;
  likes: number | null;
  /** ISO date the post went up. */
  postedAt: string | null;
}

export interface DownloadedVideo {
  bytes: Buffer;
  contentType: string;
  via: Strategy;
  title: string;
  /** The post's own text, when the strategy could read it. */
  caption: string;
  author: string;
  thumbnailUrl: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  music?: SourceMusic | null;
  stats?: SourceStats | null;
  trail: string[];
}

export class VideoUnavailableError extends Error {
  constructor(
    message: string,
    public needsLogin: boolean,
    public trail: string[],
  ) {
    super(message);
  }
}

type Found = Omit<DownloadedVideo, "via" | "trail" | "contentType">;

/** What the bytes actually are — a login page served as "video" must not pass. */
function sniff(bytes: Buffer): string | null {
  if (bytes.length > 12 && bytes.subarray(4, 8).toString("latin1") === "ftyp") {
    return bytes.subarray(8, 12).toString("latin1") === "qt  " ? "video/quicktime" : "video/mp4";
  }
  if (bytes.length > 4 && bytes.readUInt32BE(0) === 0x1a45dfa3) return "video/webm";
  return null;
}

const empty = { title: "", caption: "", author: "", thumbnailUrl: null, durationSec: null, width: null, height: null };

async function grab(url: string, maxBytes: number): Promise<Buffer | null> {
  const got = await fetchBytes(url, { maxBytes, timeoutMs: 120_000, accept: "video/mp4,video/*;q=0.9,*/*;q=0.5" });
  return got?.bytes ?? null;
}

async function viaTikwm(url: URL, maxBytes: number): Promise<Found | null> {
  const json = await fetchJson(`https://www.tikwm.com/api/?url=${encodeURIComponent(url.href)}`);
  const d = json?.code === 0 ? json.data : null;
  if (!d?.play) return null;
  const bytes = await grab(new URL(String(d.play), "https://www.tikwm.com").href, maxBytes);
  if (!bytes) return null;
  return {
    ...empty,
    bytes,
    title: String(d.title ?? ""),
    caption: String(d.title ?? ""),
    author: String(d.author?.nickname ?? ""),
    thumbnailUrl: d.cover ?? null,
    durationSec: Number(d.duration) || null,
    music: tikwmMusic(d),
    stats: tikwmStats(d),
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any -- tikwm's JSON is untyped */
function tikwmMusic(d: any): SourceMusic | null {
  const m = d?.music_info;
  if (!m || (!m.title && !m.author)) return null;
  return { title: String(m.title ?? ""), artist: String(m.author ?? ""), original: m.original === true };
}

function tikwmStats(d: any): SourceStats | null {
  const t = Number(d?.create_time);
  return {
    views: Number.isFinite(Number(d?.play_count)) ? Number(d.play_count) : null,
    likes: Number.isFinite(Number(d?.digg_count)) ? Number(d.digg_count) : null,
    postedAt: t > 0 ? new Date(t * 1000).toISOString() : null,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** A TikTok post's sound and numbers without downloading the video — for clips already on a board. */
export async function tiktokDetails(url: URL): Promise<{ music: SourceMusic | null; stats: SourceStats | null } | null> {
  const json = await fetchJson(`https://www.tikwm.com/api/?url=${encodeURIComponent(url.href)}`);
  const d = json?.code === 0 ? json.data : null;
  if (!d) return null;
  return { music: tikwmMusic(d), stats: tikwmStats(d) };
}

async function viaFxTwitter(url: URL, maxBytes: number): Promise<Found | null> {
  const id = url.pathname.match(/\/status(?:es)?\/(\d+)/)?.[1];
  if (!id) return null;
  const json = await fetchJson(`https://api.fxtwitter.com/status/${id}`);
  const videos: any[] = json?.tweet?.media?.videos ?? [];
  const best = videos.filter((v) => v?.url).sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
  if (!best) return null;
  const bytes = await grab(best.url, maxBytes);
  if (!bytes) return null;
  return {
    bytes,
    title: String(json.tweet.text ?? "").slice(0, 120),
    caption: String(json.tweet.text ?? ""),
    author: String(json.tweet.author?.name ?? ""),
    thumbnailUrl: best.thumbnail_url ?? null,
    durationSec: Number(best.duration) || null,
    width: Number(best.width) || null,
    height: Number(best.height) || null,
  };
}

/**
 * Cobalt that answered nothing is not asked again this process.
 *
 * COBALT_API_URL has been set to http://localhost:42030/ on the owner's laptop
 * since October while nothing has been listening on that port — so every single
 * failed link queued another doomed attempt and another line of trail saying so.
 * One honest line is enough.
 */
let cobaltDown = false;

async function viaCobalt(url: URL, maxBytes: number): Promise<Found | null> {
  const api = process.env.COBALT_API_URL;
  if (!api) throw new Error("not configured (set COBALT_API_URL to your own cobalt instance)");
  if (cobaltDown) throw new Error(`isn't running at ${api}`);
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
  if (process.env.COBALT_API_KEY) headers.authorization = `Api-Key ${process.env.COBALT_API_KEY}`;
  let res: Response;
  try {
    res = await fetch(api, {
      method: "POST",
      headers,
      body: JSON.stringify({ url: url.href, videoQuality: "1080", youtubeVideoCodec: "h264", youtubeVideoContainer: "mp4", downloadMode: "auto" }),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (err) {
    cobaltDown = true;
    throw new Error(`isn't running at ${api} (${err instanceof Error ? err.message : "no answer"})`);
  }
  const json = (await res.json().catch(() => ({}))) as any;
  if (json.status === "error") throw new Error(String(json.error?.code ?? "error"));
  const link = json.status === "tunnel" || json.status === "redirect" ? json.url : json.status === "picker" ? json.picker?.find((p: any) => p.type === "video")?.url : null;
  if (!link) return null;
  // Your own instance is trusted and may live on a private address, so no SSRF guard here.
  const file = await fetch(link, { signal: AbortSignal.timeout(120_000) });
  if (!file.ok) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  return bytes.length > maxBytes ? null : { ...empty, bytes, title: String(json.filename ?? "") };
}

async function viaPage(url: URL, maxBytes: number): Promise<Found | null> {
  const html = await fetchText(url.href);
  if (!html) return null;
  const meta = metaTags(html);
  const video = meta["og:video:secure_url"] ?? meta["og:video:url"] ?? meta["og:video"];
  if (!video || !/^https?:\/\//i.test(video)) return null;
  const bytes = await grab(video, maxBytes);
  if (!bytes) return null;
  return { ...empty, bytes, title: meta["og:title"] ?? "", caption: meta["og:description"] ?? "", thumbnailUrl: meta["og:image"] ?? null };
}

async function viaFacebook(url: URL, maxBytes: number, cookies: string | null): Promise<Found | null> {
  const found = await findFacebookVideo(url, cookies);
  if (!found) return null;
  const bytes = await grab(found.videoUrl, maxBytes);
  if (!bytes) return null;
  return { ...empty, bytes, title: found.title, caption: found.caption, thumbnailUrl: found.thumbnailUrl };
}

async function viaYouTube(url: URL, maxBytes: number): Promise<Found | null> {
  const found = await findYouTubeVideo(url);
  if (!found) return null;
  const bytes = await grab(found.format.url, maxBytes);
  if (!bytes) return null;
  return {
    ...empty,
    bytes,
    title: found.title,
    caption: found.caption,
    author: found.author,
    thumbnailUrl: found.thumbnailUrl,
    durationSec: found.durationSec,
    width: found.format.width,
    height: found.format.height,
  };
}

async function viaPinterest(url: URL, maxBytes: number): Promise<Found | null> {
  const found = await findPinterestVideo(url);
  if (!found) return null;
  const bytes = await grab(found.videoUrl, maxBytes);
  if (!bytes) return null;
  return {
    ...empty,
    bytes,
    title: found.title,
    caption: found.caption,
    author: found.author,
    thumbnailUrl: found.thumbnailUrl,
    durationSec: found.durationSec,
    width: found.width,
    height: found.height,
  };
}

/** True when a strategy failed because the site wants a logged-in session. */
function isLoginWall(err: unknown): boolean {
  if (err instanceof FacebookLoginWallError) return true;
  return err instanceof YtDlpError && err.needsLogin;
}

async function viaYtDlp(url: URL, platform: Platform, maxBytes: number): Promise<Found> {
  const v = await ytDlpDownload(url.href, platform, { maxBytes });
  return {
    bytes: v.bytes,
    title: v.title,
    caption: v.description,
    author: v.uploader,
    thumbnailUrl: v.thumbnail,
    durationSec: v.durationSec,
    width: v.width,
    height: v.height,
    music: v.track ? { title: v.track, artist: v.artist, original: false } : null,
    stats: { views: v.views, likes: v.likes, postedAt: v.postedAt },
  };
}

export async function downloadVideo(input: URL, platform: Platform, { maxBytes }: { maxBytes: number }): Promise<DownloadedVideo> {
  const trail: string[] = [];
  let needsLogin = false;
  let url = input;
  const cookies = platform === "facebook" || platform === "instagram" ? await cookiesFor(platform).catch(() => null) : null;

  // The iPhone share sheet hands out facebook.com/share/r/<code> links, which
  // send a logged-out visitor to the login page. Follow them to the real reel
  // first, so nothing downstream mistakes a share redirect for a private video.
  if (platform === "facebook") {
    if (isFacebookShareLink(url)) {
      const real = await resolveFacebookShare(url, cookies);
      if (real) {
        url = real;
        trail.push(`Opened the share link to find the post: ${real.href}`);
      } else {
        // Nothing downstream can do much with a share link, so say so here
        // rather than leaving a page-by-page list of empty answers.
        trail.push("Facebook wouldn't say which post that share link points at.");
      }
    } else {
      url = canonicalFacebookUrl(url);
    }
  }

  for (const strategy of VIDEO_WORKFLOWS[platform]) {
    const label = STRATEGY_LABEL[strategy];
    try {
      const found =
        strategy === "tikwm"
          ? await viaTikwm(url, maxBytes)
          : strategy === "fxtwitter"
            ? await viaFxTwitter(url, maxBytes)
            : strategy === "youtube"
              ? await viaYouTube(url, maxBytes)
              : strategy === "pinterest"
                ? await viaPinterest(url, maxBytes)
                : strategy === "cobalt"
                  ? await viaCobalt(url, maxBytes)
                  : strategy === "page"
                    ? await viaPage(url, maxBytes)
                    : strategy === "facebook"
                      ? await viaFacebook(url, maxBytes, cookies)
                      : await viaYtDlp(url, platform, maxBytes);
      if (!found) {
        trail.push(`${label}: no video found.`);
        continue;
      }
      const contentType = sniff(found.bytes);
      if (!contentType) {
        trail.push(`${label}: got something that isn't a video file.`);
        continue;
      }
      trail.push(`Downloaded with ${label}.`);
      return { ...found, contentType, via: strategy, trail };
    } catch (err) {
      if (isLoginWall(err)) needsLogin = true;
      trail.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new VideoUnavailableError(unavailableMessage(platform, needsLogin, Boolean(cookies)), needsLogin, trail);
}

/**
 * The one sentence the person who pasted the link reads. Plain words, and only
 * things that were actually observed: "sign in" is said when a site really
 * answered with a login wall, and never as a guess at why a download failed.
 *
 * Instagram gets its own sentence because its failure has a measured cause.
 * Signed out, on 2026-12-09, inside the deployed runtime, all three of its own
 * addresses for a reel — the post page, /embed/ and /embed/captioned/ —
 * answered 200 with the same ~618 KB app shell: title "Instagram", no og:*
 * tags, no video_url, no shortcode, nothing about the post. So there is no
 * keyless route to find, and telling the owner to "connect Instagram" would be
 * worse than useless on Cloudflare: the saved session only ever reaches
 * Instagram through yt-dlp, which cannot run there.
 */
/**
 * The one next step, named as a thing on screen.
 *
 * "Get it with your PC" was shown for a week on screens that had no such
 * button — including the one the owner hit on 2026-12-15 — which makes a fixable
 * failure read like a dead end. Say what to press.
 */
const PC_ROUTE =
  "with Jarvis's helper running on your PC it downloads by itself (press Connect to my PC), or save the video to your phone and upload it.";

export function unavailableMessage(platform: Platform, needsLogin: boolean, haveCookies: boolean): string {
  const site = PLATFORM_LABEL[platform];
  if (needsLogin) {
    return haveCookies
      ? `${site} still wouldn't show this video, even signed in. It may be private, deleted, or only for the poster's friends — ${PC_ROUTE}`
      : `${site} only shows this video to a signed-in account, and a server is never signed in. ${PC_ROUTE}`;
  }
  if (platform === "facebook" || platform === "instagram") {
    // Measured 2026-12-15, and the reason the pages ask their PC first now: all
    // of Facebook's keyless routes answered with an app shell and no video —
    // including the three that WERE serving it on 2026-12-09 — while the PC
    // helper downloaded the same public reel in 6.7 seconds, signed in to
    // nothing. So this is not "that post is gone": it is "the server can't,
    // your PC can", and the sentence has to say which.
    return `${site} hands a server no video at all any more, signed in or not — it only answers a real browser. Start Jarvis's helper on your PC and this downloads by itself; otherwise save the video to your phone and upload it.`;
  }
  return `Couldn't download a video from that ${site} link. ${PC_ROUTE}`;
}

