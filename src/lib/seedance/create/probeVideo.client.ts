"use client";

// ---------------------------------------------------------------------------
// Measuring an uploaded video, in the browser.
//
// The owner's ask: a tab where you upload a video, it works out what kind of
// video it is, and copies its style — both the look and the editing.
//
// fromVideo.ts does the reading and is pure, so it is tested. This is the half
// that cannot be: it decodes the file. It runs entirely on the user's own
// machine — the video is never uploaded, no key is needed and nothing is paid
// for, which is why this feature works on a fresh install with nothing set up.
//
// Only the STYLE is measured. No frame is kept, nothing is sent anywhere, and
// the object URL is revoked when the measurement finishes.
//
// Sampling is by seeking rather than playing: playing a 3-minute video to read
// it would take 3 minutes. Seeking costs a few milliseconds a frame, so the
// whole measurement takes a few seconds, and the step is chosen so the number
// of seeks stays bounded however long the file is.
// ---------------------------------------------------------------------------

import type { FrameStats, VideoProbe } from "./fromVideo";

/** The most frames we will seek to. Keeps a 10-minute file as quick as a short one. */
const MAX_SAMPLES = 120;
/** The longest stretch we measure. A style is established well inside this. */
const MAX_WINDOW_SEC = 40;
/** How wide a frame is drawn for measuring. Small on purpose: this is statistics, not a picture. */
const W = 160;
const H = 90;

/** Luma difference above this between neighbouring samples reads as a cut. */
const CUT_THRESHOLD = 0.115;

export interface ProbeProgress {
  /** 0–1. */
  done: number;
  note: string;
}

export class ProbeError extends Error {}

function statsOf(data: Uint8ClampedArray, t: number): { stats: FrameStats; luma: Float32Array; rows: Float32Array } {
  const n = W * H;
  const luma = new Float32Array(n);
  const rows = new Float32Array(H);
  let sumL = 0;
  let sumSat = 0;
  let sumR = 0;
  let sumB = 0;
  const seen = new Set<number>();
  for (let i = 0; i < n; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    luma[i] = l;
    rows[(i / W) | 0] += l / W;
    sumL += l;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    sumSat += mx === 0 ? 0 : (mx - mn) / mx;
    sumR += r;
    sumB += b;
    // 4 bits a channel: enough to tell a flat cartoon palette from a photograph.
    seen.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
  }
  const brightness = sumL / n;
  let varSum = 0;
  for (let i = 0; i < n; i += 1) varSum += (luma[i] - brightness) ** 2;
  const contrast = Math.min(1, Math.sqrt(varSum / n) / 0.35);

  // Edge density: mean neighbour difference. Flat ink reads high, film reads low.
  let edgeSum = 0;
  let edgeN = 0;
  for (let y = 1; y < H - 1; y += 1) {
    for (let x = 1; x < W - 1; x += 1) {
      const i = y * W + x;
      edgeSum += Math.abs(luma[i] - luma[i + 1]) + Math.abs(luma[i] - luma[i + W]);
      edgeN += 2;
    }
  }
  const edges = Math.min(1, (edgeSum / Math.max(1, edgeN)) / 0.22);

  return {
    stats: {
      t,
      brightness,
      saturation: Math.min(1, sumSat / n),
      contrast,
      edges,
      colourCount: Math.min(1, seen.size / 1400),
      warmth: Math.max(-1, Math.min(1, (sumR - sumB) / n / 120)),
    },
    luma,
    rows,
  };
}

/** Seek and wait for the frame to actually be there. */
function seekTo(video: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new ProbeError("The video stopped part-way through being read."));
    };
    const cleanup = () => {
      video.removeEventListener("seeked", done);
      video.removeEventListener("error", fail);
      window.clearTimeout(timer);
    };
    // A seek that never lands must not hang the tab for ever.
    const timer = window.setTimeout(done, 2500);
    video.addEventListener("seeked", done);
    video.addEventListener("error", fail);
    video.currentTime = t;
  });
}

/**
 * Measure a video file into a `VideoProbe` that `readStyle` can read.
 *
 * Throws `ProbeError` with a plain sentence when the browser cannot decode the
 * file — the caller shows that sentence rather than a stack.
 */
export async function probeVideo(file: File | Blob, onProgress?: (p: ProbeProgress) => void): Promise<VideoProbe> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = url;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  try {
    if (!ctx) throw new ProbeError("This browser cannot read frames out of a video.");
    onProgress?.({ done: 0.02, note: "Opening the video…" });

    await new Promise<void>((resolve, reject) => {
      const ok = () => resolve();
      const bad = () => reject(new ProbeError("That file could not be opened as a video. MP4, MOV and WebM all work."));
      video.addEventListener("loadedmetadata", ok, { once: true });
      video.addEventListener("error", bad, { once: true });
      window.setTimeout(() => reject(new ProbeError("That video took too long to open.")), 20000);
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (!duration) throw new ProbeError("That video has no length the browser can read, so its pace cannot be measured.");
    if (!video.videoWidth || !video.videoHeight) throw new ProbeError("That video has no picture the browser can read.");

    // Skip the first tenth: titles and fades are not the style.
    const start = Math.min(duration * 0.1, 5);
    const window_ = Math.min(duration - start, MAX_WINDOW_SEC);
    const span = window_ > 0.5 ? window_ : duration;
    const step = Math.max(span / MAX_SAMPLES, 0.12);
    const count = Math.max(2, Math.min(MAX_SAMPLES, Math.floor(span / step)));

    const frames: FrameStats[] = [];
    const cuts: number[] = [];
    let prevLuma: Float32Array | null = null;
    let motionSum = 0;
    let motionN = 0;
    let letterSum = 0;

    for (let i = 0; i < count; i += 1) {
      const t = Math.min(duration - 0.02, start + i * step);
      await seekTo(video, t);
      ctx.drawImage(video, 0, 0, W, H);
      const { stats, luma, rows } = statsOf(ctx.getImageData(0, 0, W, H).data, t);
      frames.push(stats);

      // Letterbox: how much of the top and bottom is near-black.
      let bars = 0;
      for (let y = 0; y < H; y += 1) {
        if (rows[y] < 0.06) bars += 1;
        else if (y > H * 0.25) break;
      }
      for (let y = H - 1; y >= 0; y -= 1) {
        if (rows[y] < 0.06) bars += 1;
        else if (y < H * 0.75) break;
      }
      letterSum += bars / H;

      if (prevLuma) {
        let diff = 0;
        for (let k = 0; k < luma.length; k += 1) diff += Math.abs(luma[k] - prevLuma[k]);
        diff /= luma.length;
        if (diff > CUT_THRESHOLD) cuts.push(t);
        else {
          motionSum += diff;
          motionN += 1;
        }
      }
      prevLuma = luma;
      if (i % 4 === 0) onProgress?.({ done: 0.05 + (i / count) * 0.92, note: `Reading the cut rhythm… ${Math.round((i / count) * 100)}%` });
    }

    onProgress?.({ done: 1, note: "Measured." });
    return {
      // The cut count was measured over `span`, not the whole file, so the rate
      // is reported against the stretch actually watched. Saying otherwise
      // would under-report the pace of any video longer than the window.
      durationSec: span,
      cuts,
      frames,
      letterbox: Math.min(1, letterSum / Math.max(1, frames.length)),
      motion: Math.min(1, (motionSum / Math.max(1, motionN)) / 0.06),
    };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
