// ---------------------------------------------------------------------------
// "Get it with my PC" — the one download route that actually works, shared by
// every screen with a link box.
//
// Why this is the shared layer and not a Viral Studio detail. The deployed site
// is a Cloudflare Worker: it runs no programs, so every download it has is
// plain `fetch`, and plain fetch is now a dead end on the two sites the owner
// pastes most.
//
// Measured 2026-12-15 on the owner's own failing link
// (facebook.com/share/r/156ZPFCBqNn — a PUBLIC reel, 3.8 MB):
//
//   route                                            result
//   facebook.com/reel/<id>/, crawler UA              200, 452 KB app shell,
//                                                    no og:video, no video URL
//   facebook.com/watch/?v=<id>, crawler UA           empty
//   plugins/video.php?href=<post>, crawler UA        200, 35 KB, no video
//   the PC helper (POST /video/grab)                 the file, 6.7 s, NOT
//                                                    signed in to anything
//
// Every one of those page routes was serving the video on 2026-12-09. Six days
// later all three were dead. That is the shape of this problem: the keyless
// routes are an arms race the site loses weekly, and chasing them is how the
// owner ended up at "it works one time in five". yt-dlp on the PC is the route
// that keeps working, because somebody else fights that arms race full time.
//
// So the rule is: on Facebook and Instagram, ask the PC FIRST when it is there
// — don't spend a minute failing through dead pages to earn the right. On
// TikTok, X and YouTube the keyless mirrors still answer (tikwm and
// api.fxtwitter.com both verified the same day), so those keep the server
// route and only fall back to the PC.
//
// Pure, so the rules are tested rather than eyeballed. The React side is
// usePcVideo.ts; the PC side is tools/jarvis-bridge/video-grab.mjs.
// ---------------------------------------------------------------------------

import type { Platform } from "./platform";

/** The same ceiling the hub's own uploads accept. */
export const PC_VIDEO_MAX_BYTES = 500 * 1024 * 1024;

/** What the PC helper sends back for one link. */
export interface PcVideo {
  site: string;
  /** Whether a saved sign-in was used. False means it managed without one. */
  signedIn: boolean;
  contentType: string;
  ext: string;
  size: number;
  title: string;
  caption: string;
  author: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  thumbnailUrl: string | null;
  /** The video file itself, base64 — it travels as JSON over 127.0.0.1. */
  video: string;
}

/** What a screen needs to know about the PC before it offers the button. */
export interface PcHealth {
  up?: boolean;
  paired?: boolean;
  problem?: string;
}

/**
 * The sites whose keyless routes are measured dead, so the PC is tried first
 * rather than last. See the header for the measurements behind each.
 */
export const PC_FIRST_PLATFORMS: readonly Platform[] = ["facebook", "instagram"] as const;

/** True when this PC can actually be asked right now. */
export function pcReady(health: PcHealth | null | undefined): boolean {
  return Boolean(health?.up && health.paired);
}

/** Why it cannot be asked, in the owner's language, or "" when it can. */
export function pcWhy(health: PcHealth | null | undefined): string {
  if (pcReady(health)) return "";
  if (!health?.up) return "Jarvis's helper isn't running on this computer. Press Connect to my PC.";
  return health.problem || "This computer answered, but isn't paired yet. Press Connect to my PC.";
}

/**
 * Whether to go to the PC before the server on this link.
 *
 * Only when the PC is actually there: on a phone, or with the helper off, the
 * server route is still the only one, and it does work for TikTok, X, YouTube
 * and Pinterest.
 */
export function askPcFirst(platform: Platform, health: PcHealth | null | undefined): boolean {
  return pcReady(health) && PC_FIRST_PLATFORMS.includes(platform);
}

/** Why a PC answer can't be used, or null when it can. */
export function pcVideoProblem(answer: unknown): string | null {
  const a = answer as Partial<PcVideo> | null;
  if (!a || typeof a !== "object") return "The helper on this PC sent something unreadable.";
  if (typeof a.video !== "string" || a.video.length < 64) return "The helper on this PC sent no video.";
  if (!/^video\/(mp4|webm|quicktime)$/.test(String(a.contentType ?? ""))) return "That download isn't an MP4, MOV or WebM.";
  const size = Number(a.size);
  if (!Number.isFinite(size) || size <= 0) return "That download is empty.";
  if (size > PC_VIDEO_MAX_BYTES) {
    return `That video is over ${Math.round(PC_VIDEO_MAX_BYTES / 1024 / 1024)} MB. Trim it and upload it instead.`;
  }
  return null;
}

/** A filename that says where the clip came from. */
export function pcVideoFileName(answer: Pick<PcVideo, "site" | "ext" | "title">): string {
  const ext = /^(mp4|webm|mov)$/.test(answer.ext) ? answer.ext : "mp4";
  const stem =
    (answer.title || answer.site || "video")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "video";
  return `${stem}.${ext}`;
}

/** The base64 the helper sent, as bytes. */
export function pcVideoBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The helper's answer as a File, ready for an upload the screen already has. */
export function fileFromPcVideo(answer: PcVideo): File {
  const bytes = pcVideoBytes(answer.video);
  return new File([bytes as unknown as BlobPart], pcVideoFileName(answer), { type: answer.contentType });
}

/** The helper's answer as a data URL, for a route that takes one (Cook Connect). */
export function dataUrlFromPcVideo(answer: PcVideo): string {
  return `data:${answer.contentType};base64,${answer.video.replace(/\s+/g, "")}`;
}

/**
 * The line to show when the PC couldn't get it either.
 *
 * A helper failure already arrives as a sentence written for the owner
 * (video-grab.mjs explainFailure), so it is passed through rather than
 * replaced with something vaguer.
 */
export function pcVideoFailureNote(err: unknown, site: string | null): string {
  const message = err instanceof Error ? err.message.trim() : String(err ?? "").trim();
  // An older helper simply has no such route. "No route POST /video/grab" is
  // true and useless; the owner needs the one thing that fixes it.
  if (/no route\b/i.test(message) || (err as { status?: number })?.status === 404) {
    return "Jarvis's helper on this PC is an older copy that can't download videos yet. Restart it and try again.";
  }
  if (message && message.length > 12) return message;
  const where = site ? site[0].toUpperCase() + site.slice(1) : "That site";
  return `This PC couldn't get the video either. ${where} may have taken it down — upload it instead.`;
}
