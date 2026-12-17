"use client";

// ---------------------------------------------------------------------------
// Reverse Engineer in the browser: get the video, find its cuts from real
// frame differences, take a key frame per shot, cut a short muted hover loop,
// and draw the card picture free on the owner's GPU (Flux 2 Klein through the
// studio bridge). Nothing here is guessed — every number is measured from the
// file that was actually loaded.
// ---------------------------------------------------------------------------

import { grabVideoWithPc, pcWorthAsking } from "@/lib/social-import/pcVideoDirect";
import { parseLink } from "@/lib/social-import/platform";
import { BRIDGE, bridgeStatus } from "@/lib/studio/render";
import { findCuts, sampleStep, type ShotCut } from "./reverse";

export interface LoadedVideo {
  blob: Blob;
  url: string;
  title: string;
  platform: string;
  caption?: string;
  link?: string;
}

/** The video behind a social link, as a file (the shared downloader the Video Knowledge reader uses). */
export async function fetchLinkVideo(link: string): Promise<LoadedVideo> {
  // Facebook and Instagram have no keyless route left, and the deployed site is
  // a Worker, which cannot run yt-dlp — so on those two the owner's own PC is
  // asked FIRST rather than after a minute of failing. Everything else goes
  // straight to the server, which is faster for it. See pcVideo.ts.
  const platform = parseLink(link)?.platform ?? "web";
  if (await pcWorthAsking(platform)) {
    const got = await grabVideoWithPc(link, "video-director");
    if (got) {
      const caption = got.answer.caption || got.answer.title || "";
      return {
        blob: got.file,
        url: URL.createObjectURL(got.file),
        title: (got.answer.title || caption).split("\n")[0].slice(0, 120) || "Linked video",
        caption: caption || undefined,
        platform: got.answer.site || platform,
        link,
      };
    }
  }

  const res = await fetch("/api/video-knowledge/fetch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link }) });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? `That link couldn't be fetched (${res.status}).`);
  }
  const blob = await res.blob();
  if (!blob.size) throw new Error("The link answered with an empty file.");
  const title = decodeURIComponent(res.headers.get("x-video-title") ?? "");
  return { blob, url: URL.createObjectURL(blob), title: title.split("\n")[0].slice(0, 120) || "Linked video", caption: title || undefined, platform: res.headers.get("x-video-platform") ?? "Link", link };
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error("This browser can't play that video file."));
    v.src = url;
  });
}

function seek(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const at = Math.min(Math.max(0, t), Math.max(0, (v.duration || 0) - 0.05));
    const timer = setTimeout(() => resolve(), 2500);
    v.onseeked = () => {
      clearTimeout(timer);
      resolve();
    };
    v.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Couldn't read that moment of the video."));
    };
    v.currentTime = at;
  });
}

export interface Measured {
  durationSec: number;
  width: number;
  height: number;
  shots: ShotCut[];
}

/**
 * Sample the whole video small (48×27-ish), score how different each sample is
 * from the one before, and let findCuts pick the real cuts from that series.
 */
export async function measure(url: string, onProgress?: (p: number) => void): Promise<Measured> {
  const v = await loadVideo(url);
  const duration = Number.isFinite(v.duration) ? v.duration : 0;
  const width = v.videoWidth;
  const height = v.videoHeight;
  if (!duration || !width) throw new Error("That file has no readable video in it.");
  const step = sampleStep(duration);
  const W = 48;
  const H = Math.max(12, Math.round((48 * height) / width));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("This browser can't draw frames.");
  const diffs: number[] = [];
  let prev: Uint8ClampedArray | null = null;
  const count = Math.floor(duration / step);
  for (let i = 0; i <= count; i += 1) {
    await seek(v, i * step);
    g.drawImage(v, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    if (!prev) diffs.push(0);
    else {
      let sum = 0;
      for (let p = 0; p < px.length; p += 4) {
        // Luma plus a little colour, so a cut between two equally bright shots still shows.
        const y = 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2];
        const y0 = 0.299 * prev[p] + 0.587 * prev[p + 1] + 0.114 * prev[p + 2];
        sum += Math.abs(y - y0) * 0.7 + (Math.abs(px[p] - prev[p]) + Math.abs(px[p + 2] - prev[p + 2])) * 0.15;
      }
      diffs.push(sum / (W * H) / 255);
    }
    prev = px;
    if (i % 8 === 0) onProgress?.(i / Math.max(1, count));
  }
  v.removeAttribute("src");
  v.load();
  return { durationSec: Math.round(duration * 100) / 100, width, height, shots: findCuts(diffs, step, duration) };
}

/** One JPEG still per requested time, longest edge `edge`. */
export async function stills(url: string, times: number[], edge = 384): Promise<string[]> {
  const v = await loadVideo(url);
  const scale = Math.min(1, edge / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(v.videoWidth * scale));
  c.height = Math.max(1, Math.round(v.videoHeight * scale));
  const g = c.getContext("2d");
  if (!g) throw new Error("This browser can't draw frames.");
  const out: string[] = [];
  for (const t of times) {
    await seek(v, t);
    g.drawImage(v, 0, 0, c.width, c.height);
    out.push(c.toDataURL("image/jpeg", 0.8));
  }
  v.removeAttribute("src");
  v.load();
  return out;
}

/**
 * A short muted loop cut from the real video, recorded in real time from a
 * hidden player (MediaRecorder). Null when this browser can't record.
 */
export async function loopClip(url: string, start: number, end: number): Promise<Blob | null> {
  const v = await loadVideo(url);
  const cap = (v as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream;
  if (typeof MediaRecorder === "undefined" || !cap) return null;
  const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) return null;
  await seek(v, start);
  const stream = cap.call(v);
  for (const t of stream.getAudioTracks()) stream.removeTrack(t);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1_400_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start(250);
  await v.play().catch(() => undefined);
  await new Promise((r) => setTimeout(r, Math.max(1200, Math.min(3400, (end - start) * 1000))));
  v.pause();
  rec.stop();
  await done;
  v.removeAttribute("src");
  v.load();
  const blob = new Blob(parts, { type: "video/webm" });
  return blob.size > 2000 ? blob : null;
}

/** The card picture, free on this PC: Flux 2 Klein via the studio bridge, the best frame as its mood reference. */
export async function cardPicture(prompt: string, ref: string | undefined, onNote?: (s: string) => void): Promise<Blob> {
  if (!(await bridgeStatus()).ok) throw new Error("The free local renderer (tools/studio-bridge) isn't running, so the card uses a frame from the video instead.");
  const res = await fetch(`${BRIDGE}/image`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, aspectRatio: "1:1", refs: ref ? [{ label: "Mood reference", dataUrl: ref }] : [] }),
  });
  const { id, error } = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!id) throw new Error(error ?? "The local renderer refused the picture.");
  for (let i = 0; i < 240; i += 1) {
    await new Promise((r) => setTimeout(r, 3000));
    const view = (await (await fetch(`${BRIDGE}/job/${id}`)).json().catch(() => ({}))) as { status?: string; position?: number; seconds?: number; error?: string };
    if (view.status === "error") throw new Error(view.error ?? "The card picture failed.");
    if (view.status === "done") {
      const file = await fetch(`${BRIDGE}/file/${id}`);
      if (!file.ok) throw new Error("The picture finished but couldn't be fetched from the renderer.");
      return toJpeg(await file.blob());
    }
    onNote?.(view.status === "queued" ? `Card picture: #${view.position ?? "?"} in line on your GPU` : `Card picture: drawing on your GPU (${view.seconds ?? 0}s)`);
  }
  throw new Error("The card picture has taken over 12 minutes — check the bridge window.");
}

/**
 * Every frame on ONE labelled contact sheet (shot reference + time burned into
 * each tile, in reading order). A vision model reads one sheet far more
 * reliably than a dozen separate pictures — the free one hangs on eight.
 */
export async function contactSheet(frames: { ref: string; at: number; url: string }[], cols = 4): Promise<string> {
  const imgs = await Promise.all(
    frames.map(
      (f) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const i = new Image();
          i.onload = () => resolve(i);
          i.onerror = () => reject(new Error("A frame couldn't be drawn."));
          i.src = f.url;
        }),
    ),
  );
  const wide = imgs[0] ? imgs[0].width >= imgs[0].height : true;
  const tw = wide ? 320 : 200;
  const th = Math.round(imgs[0] ? (tw * imgs[0].height) / imgs[0].width : tw * 0.5625);
  const c = Math.min(cols, frames.length);
  const rows = Math.ceil(frames.length / c);
  const gap = 6;
  const canvas = document.createElement("canvas");
  canvas.width = c * tw + (c + 1) * gap;
  canvas.height = rows * th + (rows + 1) * gap;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("This browser can't draw the contact sheet.");
  g.fillStyle = "#000";
  g.fillRect(0, 0, canvas.width, canvas.height);
  imgs.forEach((img, k) => {
    const x = gap + (k % c) * (tw + gap);
    const y = gap + Math.floor(k / c) * (th + gap);
    g.drawImage(img, x, y, tw, th);
    const label = `${k + 1} · shot ${frames[k].ref} · ${frames[k].at.toFixed(1)}s`;
    g.font = "bold 15px system-ui, sans-serif";
    const w = g.measureText(label).width + 12;
    g.fillStyle = "rgba(0,0,0,0.78)";
    g.fillRect(x, y, w, 24);
    g.fillStyle = "#fff";
    g.fillText(label, x + 6, y + 17);
  });
  return canvas.toDataURL("image/jpeg", 0.82);
}

/** Any picture (blob or data URL) as a JPEG blob, longest edge ≤ 1024. */
export async function toJpeg(src: Blob | string): Promise<Blob> {
  const url = typeof src === "string" ? src : URL.createObjectURL(src);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("The picture couldn't be read."));
    i.src = url;
  });
  const s = Math.min(1, 1024 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * s);
  c.height = Math.round(img.height * s);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  if (typeof src !== "string") URL.revokeObjectURL(url);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture couldn't be saved."))), "image/jpeg", 0.88));
}

/**
 * Is this frame blank — one flat colour (black, usually)? An iPhone's player
 * can hand back black frames when a video is seeked but not played, and a
 * contact sheet of black tiles reads as "nothing to say". Blank frames are
 * dropped rather than sent; the video itself is still watched from storage.
 */
export async function isBlankFrame(dataUrl: string): Promise<boolean> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("unreadable"));
      i.src = dataUrl;
    });
    const c = document.createElement("canvas");
    c.width = 24;
    c.height = 24;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    let sum = 0;
    let sq = 0;
    const n = d.length / 4;
    for (let k = 0; k < d.length; k += 4) {
      const y = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2];
      sum += y;
      sq += y * y;
    }
    const mean = sum / n;
    return sq / n - mean * mean < 12;
  } catch {
    return true;
  }
}
