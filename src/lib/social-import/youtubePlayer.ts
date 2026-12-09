// ---------------------------------------------------------------------------
// YouTube without a program to run.
//
// yt-dlp is the only thing that has ever downloaded a YouTube video here, and
// it cannot run on Cloudflare Workers — `node:child_process` is not
// implemented there, so the deployed site has had no YouTube route at all.
// What CAN run in a Worker is plain fetch, and YouTube's own player endpoint,
// `youtubei/v1/player`, is plain fetch: one POST with a client description,
// one JSON answer carrying `streamingData`.
//
// Measured 2026-12-09 inside the real workerd runtime (`wrangler dev` over a
// bundle of this file), signed out, no key beyond the public innertube one, no
// cookies. Five client identities against dQw4w9WgXcQ:
//
//   client                        answer        formats  plain URLs  ciphered
//   ANDROID_VR                    OK            27       27          0
//   IOS                           OK            19       19          0   (no progressive)
//   WEB_EMBEDDED_PLAYER           ERROR         —        —           —
//   TVHTML5_SIMPLY_EMBEDDED       ERROR         —        —           —
//   MWEB                          UNPLAYABLE    0        —           —
//
// ANDROID_VR is the one worth having: every URL comes back plain, so nothing
// has to decipher a signature, and it is the only client that offered a
// progressive format — itag 18, 360p, H.264 video and AAC audio in one mp4,
// which is exactly the single stream this codebase wants (no ffmpeg merge).
// That URL downloaded in the Worker: 11,829,048 bytes, video/mp4, ftypmp42,
// in 705-1167 ms over three runs. Title, author and a 2,376-character
// description came back with it, so a caption needs no second request.
//
// THE LIMIT, AND IT IS THE HEADLINE: of 13 video ids tried from a residential
// address, ONE was served. The other twelve answered
// `playabilityStatus.status = "LOGIN_REQUIRED"`, reason "Sign in to confirm
// you're not a bot" — including Despacito, Gangnam Style, Big Buck Bunny and
// three Shorts. It is not a rate limit: dQw4w9WgXcQ kept working, repeatably,
// between the failures, and a minute's pause changed nothing. YouTube decides
// per video, and for most videos the answer to an anonymous server is no.
//
// So this is a cheap first try, not a solution: two fetches, and when YouTube
// refuses, its own words go in the trail so the next step is obvious instead
// of mysterious. Getting past that refusal is not attempted here, and should
// not be added: it is a bot check, and defeating it is both off-limits and the
// sort of thing that breaks every few weeks. The supported way through is the
// owner's own signed-in session (`YTDLP_COOKIES_YOUTUBE`) on a machine where
// yt-dlp runs.
//
// Worth knowing before reaching for this: UNDERSTANDING a YouTube video needs
// no download at all. `resolve.ts` hands Gemini the watch URL directly
// (`PostVideo.kind === "youtube"`), and `understand.ts` passes it straight
// through, so Cook Connect's recipe reading already works on the Worker and
// never comes here. The file is only wanted where the bytes themselves are —
// Viral Studio's clip tiles, and the h3-recreate executor.
//
// The pure parts are exported and tested; none of them touch the network.
// ---------------------------------------------------------------------------

import { youTubeId } from "./platform";
import { fetchJsonPost } from "./safeFetch";

/** The long-standing public innertube key; it carries no account. */
const INNERTUBE_KEY = "AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8";
const PLAYER_URL = `https://www.youtube.com/youtubei/v1/player?key=${INNERTUBE_KEY}&prettyPrint=false`;

/**
 * The headset app. Chosen because it is the only measured client whose URLs
 * arrive unsigned AND which offers a progressive (video+audio) format.
 */
const CLIENT = {
  clientName: "ANDROID_VR",
  clientVersion: "1.60.19",
  deviceMake: "Oculus",
  deviceModel: "Quest 3",
  androidSdkVersion: 32,
  osName: "Android",
  osVersion: "12L",
  hl: "en",
  gl: "US",
};

export interface YouTubeFormat {
  itag: number;
  url: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  /** Bytes, when YouTube declares it — progressive formats often do not. */
  contentLength: number | null;
  /** A format with both tracks, so no merge is needed. */
  progressive: boolean;
}

export interface YouTubeFind {
  format: YouTubeFormat;
  title: string;
  caption: string;
  author: string;
  thumbnailUrl: string | null;
  durationSec: number | null;
}

/** The POST body for one video. Pure, so the shape can be asserted in a test. */
export function playerRequestBody(videoId: string): string {
  return JSON.stringify({
    context: { client: CLIENT, user: { lockedSafetyMode: false }, request: { useSsl: true } },
    videoId,
    contentCheckOk: true,
    racyCheckOk: true,
  });
}

/* eslint-disable @typescript-eslint/no-explicit-any -- the player response is untyped */

/**
 * What YouTube said when it would not serve the video, in its own words, or
 * null when it did serve it. "Sign in to confirm you're not a bot" is a bot
 * check, and it is reported, never worked around.
 */
export function playabilityProblem(json: any): string | null {
  const status = json?.playabilityStatus;
  if (!status) return "YouTube's player sent back nothing usable.";
  const state = String(status.status ?? "");
  if (state === "OK") return null;
  const reason = String(status.reason ?? "").trim();
  if (/not a bot/i.test(reason)) {
    return "YouTube asked this server to sign in to prove it isn't a bot, so it won't hand over the file.";
  }
  return reason || `YouTube's player answered "${state || "an error"}".`;
}

function toFormat(raw: any, progressive: boolean): YouTubeFormat | null {
  if (!raw?.url || typeof raw.url !== "string") return null;
  const length = Number(raw.contentLength);
  return {
    itag: Number(raw.itag) || 0,
    url: raw.url,
    mimeType: String(raw.mimeType ?? ""),
    width: Number(raw.width) || null,
    height: Number(raw.height) || null,
    contentLength: Number.isFinite(length) && length > 0 ? length : null,
    progressive,
  };
}

/**
 * The format to download: a progressive mp4 first, because one stream needs no
 * ffmpeg to merge; failing that the tallest video-only mp4, which is still a
 * playable file and all a motion reference needs. Formats whose URL is missing
 * — the signed ones — are ignored rather than deciphered.
 */
export function pickYouTubeFormat(json: any, maxHeight = 1080): YouTubeFormat | null {
  const sd = json?.streamingData;
  const progressive: YouTubeFormat[] = [];
  const adaptive: YouTubeFormat[] = [];
  for (const raw of (sd?.formats ?? []) as any[]) {
    const f = toFormat(raw, true);
    if (f) progressive.push(f);
  }
  for (const raw of (sd?.adaptiveFormats ?? []) as any[]) {
    const f = toFormat(raw, false);
    if (f) adaptive.push(f);
  }
  const usable = (f: YouTubeFormat) => f.mimeType.includes("mp4") && (f.height ?? 0) <= maxHeight;
  const tallest = (list: YouTubeFormat[]) => list.filter(usable).sort((a, b) => (b.height ?? 0) - (a.height ?? 0))[0];
  // A progressive format is preferred even when a taller video-only one exists.
  return tallest(progressive) ?? tallest(adaptive.filter((f) => f.height)) ?? null;
}

/** Title, description, author and cover, off the same response. */
export function youTubeDetails(json: any): Omit<YouTubeFind, "format"> {
  const d = json?.videoDetails ?? {};
  const thumbs: any[] = d.thumbnail?.thumbnails ?? [];
  const best = thumbs.filter((t) => t?.url).sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
  const seconds = Number(d.lengthSeconds);
  return {
    title: String(d.title ?? ""),
    caption: String(d.shortDescription ?? ""),
    author: String(d.author ?? ""),
    thumbnailUrl: best?.url ?? null,
    durationSec: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
  };
}

/* eslint-enable @typescript-eslint/no-explicit-any */

export class YouTubePlayerError extends Error {}

/**
 * Ask YouTube's player for a video. Throws with YouTube's own reason when it
 * refuses, so the sentence the person reads is the one YouTube wrote.
 */
export async function findYouTubeVideo(url: URL, maxHeight = 1080): Promise<YouTubeFind | null> {
  const id = youTubeId(url);
  if (!id) return null;
  const json = await fetchJsonPost(PLAYER_URL, playerRequestBody(id));
  if (!json) throw new YouTubePlayerError("YouTube's player didn't answer.");
  const problem = playabilityProblem(json);
  if (problem) throw new YouTubePlayerError(problem);
  const format = pickYouTubeFormat(json, maxHeight);
  if (!format) return null;
  return { format, ...youTubeDetails(json) };
}
