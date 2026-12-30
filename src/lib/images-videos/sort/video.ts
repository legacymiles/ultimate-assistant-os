// Videos are opened on the page (a worker has no video player): a poster, a
// six-frame strip, and the poster handed to the worker for a label.

import { dHashFromGray } from "@/lib/recall/photos/fingerprint";
import { context, encodeUnder, fit, grayOf, scaled, surface } from "./canvas";
import { sharpnessOf } from "./pixels";
import type { Analysis } from "./types";

const WAIT_MS = 20_000;

function event(v: HTMLVideoElement, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const end = (err?: Error) => {
      clearTimeout(timer);
      v.removeEventListener(name, ok);
      v.removeEventListener("error", bad);
      if (err) reject(err);
      else resolve();
    };
    const ok = () => end();
    const bad = () => end(new Error("This video would not open."));
    const timer = setTimeout(() => end(new Error("This video took too long to open.")), WAIT_MS);
    v.addEventListener(name, ok);
    v.addEventListener("error", bad);
  });
}

export async function readVideo(file: File, label: (frame: ImageBitmap) => Promise<Record<string, number>>): Promise<Analysis> {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  try {
    const loaded = event(v, "loadeddata");
    v.src = url;
    await loaded;
    const width = v.videoWidth, height = v.videoHeight;
    if (!width || !height) throw new Error("This video has no picture.");
    const duration = Number.isFinite(v.duration) ? v.duration : 0;
    const seek = async (t: number) => {
      const seeked = event(v, "seeked");
      v.currentTime = t;
      await seeked;
    };
    const [pw, ph] = fit(width, height, 480);
    await seek(duration * 0.1);
    const poster = scaled(v, pw, ph);
    const [fw, fh] = fit(width, height, 160);
    const strip = surface(fw * 6, fh);
    for (let i = 0; i < 6; i++) {
      await seek((duration * (i + 0.5)) / 6);
      context(strip).drawImage(v, i * fw, 0, fw, fh);
    }
    const scene = await label(await createImageBitmap(poster));
    return {
      width, height, durationMs: Math.round(duration * 1000),
      previews: [
        { variant: "poster", ...(await encodeUnder(poster, 60_000)) },
        { variant: "strip", ...(await encodeUnder(strip, 60_000)) },
      ],
      phash: dHashFromGray(grayOf(poster, 9, 8)) || null,
      sharpness: Math.round(sharpnessOf(grayOf(poster, fit(pw, ph, 512)[0], fit(pw, ph, 512)[1]), fit(pw, ph, 512)[0], fit(pw, ph, 512)[1])),
      scene,
      text: { captionTop: false, captionBottom: false, bar: false },
      faces: [],
    };
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}
