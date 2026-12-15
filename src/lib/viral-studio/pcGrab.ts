// ---------------------------------------------------------------------------
// Viral Studio's names for the shared "get it with my PC" route.
//
// This screen had the route to itself for a week — it was the only one of the
// four link boxes that knew the PC could be asked, while Cook Connect, Dance
// Studio and the queue told the owner "get it with your PC" with nothing on
// screen that would. So the rules moved to src/lib/social-import/pcVideo.ts,
// where every screen can reach them, and this file keeps the names the Viral
// Studio board already uses.
//
// The measurements behind it (and why Facebook and Instagram now go to the PC
// first rather than last) are in pcVideo.ts's header.
// ---------------------------------------------------------------------------

import {
  dataUrlFromPcVideo,
  fileFromPcVideo,
  pcVideoBytes,
  pcVideoFailureNote,
  pcVideoFileName,
  pcVideoProblem,
  pcReady,
  pcWhy,
  type PcVideo,
} from "@/lib/social-import/pcVideo";

import type { Clip } from "./types";

/** What the bridge sends back for one link. */
export type PcGrabAnswer = PcVideo;

export { pcReady, pcWhy };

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

/** Why a bridge answer can't be used, or null when it can. */
export const grabProblem = pcVideoProblem;

/** A filename that says where the clip came from, for the owner's storage. */
export const grabFileName = pcVideoFileName;

/** The base64 the bridge sent, as bytes. */
export const grabBytes = pcVideoBytes;

/** The bridge's answer as a File, ready for the upload the tile already uses. */
export const fileFromGrab = fileFromPcVideo;

/** The bridge's answer as a data URL, for a route that takes one. */
export const dataUrlFromGrab = dataUrlFromPcVideo;

/** The line to show when the PC couldn't get it either. */
export const grabFailureNote = pcVideoFailureNote;
