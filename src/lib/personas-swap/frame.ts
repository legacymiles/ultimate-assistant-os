// What a clip's tile shows: its own first frame, how long it runs, and
// whether that frame is worth fetching yet.
//
// Pure on purpose. The tile itself is full of browser objects — an observer,
// a <video>, a decode callback — and none of the rules below need any of it.

import type { SwapClip } from "./clips";

/**
 * How long the clip runs, the way a video player writes it: "0:09", "1:12",
 * "1:02:03". A video that has not loaded its metadata reports NaN, a stream
 * reports Infinity, and a broken file reports 0 — none of those are a length,
 * so they get no chip rather than a wrong one.
 */
export function clipLength(seconds: number | null | undefined): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null;
  const whole = Math.round(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`;
}

/**
 * Whether this tile should load the video to paint its first frame.
 *
 * Every frame costs a range request over the owner's phone data, and the shelf
 * holds up to 60 clips. So a tile paints only once it is near the screen —
 * until then it keeps the glyph, which costs nothing.
 */
export function framePolicy(
  clip: Pick<SwapClip, "state" | "videoUrl">,
  near: boolean,
): "frame" | "glyph" {
  if (clip.state !== "ready") return "glyph";
  if (!clip.videoUrl) return "glyph";
  return near ? "frame" : "glyph";
}

/**
 * The source a tile loads for its still. The `#t=0.1` seek is what makes a
 * frame appear at all: a video parked at 0 paints grey on an iPhone, and the
 * owner reads grey as a broken clip.
 */
export function stillSource(videoUrl: string): string {
  return `${videoUrl}#t=0.1`;
}
