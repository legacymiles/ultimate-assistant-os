// ---------------------------------------------------------------------------
// "Get it with my PC" — the way out for a video no server can reach.
//
// The deployed site is a Cloudflare Worker, so every download route it has is
// plain `fetch`: good for TikTok, X, YouTube and public Facebook posts, and a
// dead end for anything a network only shows a signed-in person.
//
// Measured 2026-12-09 on the owner's failing link (facebook.com/share/r/
// 1MatczN2ou): every Facebook page shape — story.php, <profile>/videos/<id>,
// the embed player, desktop, mobile and crawler user-agents — answered HTTP
// 200 with 300-500 KB of app shell, title "Facebook", no og:* tags and no
// video data. A real browser on the same link said why: "Log in to view this
// 18+ content". There was no keyless route to find, so the old tile's "try
// again later" was never going to come true.
//
// The owner's PC can reach it, because the Jarvis browser profile there can be
// signed in. The bridge downloads the file (tools/jarvis-bridge/video-grab.mjs)
// and hands the bytes back over 127.0.0.1; from there the clip takes exactly
// the same path as a video the owner picked by hand — the signed upload link
// and `withUpload` — so nothing new had to be built to store or play it.
//
// Pure, so the rules are tested rather than eyeballed.
// ---------------------------------------------------------------------------

import { UPLOAD_MAX_BYTES, type ConnectSite } from "./stuck";
import type { Clip } from "./types";

/** What the bridge sends back for one link. */
export interface PcGrabAnswer {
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

/** The sites where asking the PC is worth offering at all. */
export const PC_GRAB_SITES = ["facebook", "instagram", "youtube", "tiktok", "x", "pinterest", "web"] as const;

/**
 * Whether a stuck clip should offer the PC route.
 *
 * Any stuck clip qualifies: yt-dlp on the PC knows ~1,800 sites, and the PC is
 * the only route that can be signed in. The one thing it cannot help with is a
 * clip that already plays.
 */
export function canGrabWithPc(clip: Pick<Clip, "play">): boolean {
  return clip.play.kind === "none";
}

/** True when this PC can actually be asked right now. */
export function pcReady(health: { up?: boolean; paired?: boolean } | null | undefined): boolean {
  return Boolean(health?.up && health.paired);
}

/** Why it cannot be asked, in the owner's language, or "" when it can. */
export function pcWhy(health: { up?: boolean; paired?: boolean; problem?: string } | null | undefined): string {
  if (pcReady(health)) return "";
  if (!health?.up) return "Jarvis's helper isn't running on this computer. Press Connect to my PC.";
  return health.problem || "This computer answered, but isn't paired yet. Press Connect to my PC.";
}

/** Why a bridge answer can't be used, or null when it can. */
export function grabProblem(answer: unknown): string | null {
  const a = answer as Partial<PcGrabAnswer> | null;
  if (!a || typeof a !== "object") return "The helper on this PC sent something unreadable.";
  if (typeof a.video !== "string" || a.video.length < 64) return "The helper on this PC sent no video.";
  if (!/^video\/(mp4|webm|quicktime)$/.test(String(a.contentType ?? ""))) return "That download isn't an MP4, MOV or WebM.";
  const size = Number(a.size);
  if (!Number.isFinite(size) || size <= 0) return "That download is empty.";
  if (size > UPLOAD_MAX_BYTES) return `That video is over ${Math.round(UPLOAD_MAX_BYTES / 1024 / 1024)} MB. Trim it and upload it instead.`;
  return null;
}

/** A filename that says where the clip came from, for the owner's storage. */
export function grabFileName(answer: Pick<PcGrabAnswer, "site" | "ext" | "title">): string {
  const ext = /^(mp4|webm|mov)$/.test(answer.ext) ? answer.ext : "mp4";
  const stem =
    (answer.title || answer.site || "video")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "video";
  return `${stem}.${ext}`;
}

/** The base64 the bridge sent, as bytes. */
export function grabBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** The bridge's answer as a File, ready for the upload the tile already uses. */
export function fileFromGrab(answer: PcGrabAnswer): File {
  const bytes = grabBytes(answer.video);
  return new File([bytes as unknown as BlobPart], grabFileName(answer), { type: answer.contentType });
}

/**
 * The line to show when the PC couldn't get it either.
 *
 * A bridge failure already arrives as a sentence written for the owner
 * (video-grab.mjs explainFailure), so it is passed through rather than
 * replaced with something vaguer.
 */
export function grabFailureNote(err: unknown, site: ConnectSite | string | null): string {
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
