// ---------------------------------------------------------------------------
// The heavy half, in a Web Worker: decode, shrink, hash, label, and (only when
// asked) find and measure faces. One picture at a time, memory let go at once.
// onnxruntime-web is loaded by address from /images-videos/ort, so it is never
// part of the Next or server bundle.
// ---------------------------------------------------------------------------

import { dHashFromGray } from "@/lib/recall/photos/fingerprint";
import { analyzeImage, type Vision } from "./analyze";
import { context, encodeUnder, fit, grayOf, scaled, surface, type Surface } from "./canvas";
import { groupScores } from "./classify";
import { alignTransform, decodeYunet } from "./faceMath";
import { loadModel, MODEL_CACHE, type LoadDeps, type Manifest } from "./models";
import { sharpnessOf, textSigns } from "./pixels";
import type { AnalyzeJob, FoundFace, WhoWord } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any -- the runtime is loaded by address, so it has no types here */
type Session = { inputNames: string[]; run(feed: Record<string, unknown>): Promise<Record<string, { data: Float32Array }>> };

let base = "/images-videos/";
let ortReady: Promise<any> | null = null;
let manifest: Promise<Manifest> | null = null;
let labels: Promise<{ scenes: Record<string, number[][]>; who: Record<string, number[][]> }> | null = null;
const sessions = new Map<string, Promise<Session>>();

const deps = async (): Promise<LoadDeps> => ({
  fetch: (u, i) => fetch(u, i),
  cache: typeof caches === "undefined" ? null : await caches.open(MODEL_CACHE).catch(() => null /* private windows have no cache: the model downloads again */),
});

async function json<T>(path: string): Promise<T> {
  const r = await fetch(`${base}${path}`);
  if (!r.ok) throw new Error(`model fetch failed: ${path} ${r.status}`);
  return r.json() as Promise<T>;
}

/** A failed load is forgotten, so the next picture tries again. */
function once<T>(make: () => Promise<T>, forget: () => void): Promise<T> {
  const p = make();
  p.catch(forget);
  return p;
}

function ort(): Promise<any> {
  return (ortReady ??= once(async () => {
    const url = new URL(`${base}ort/ort.wasm.min.mjs`, self.location.href).href;
    const lib = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
    lib.env.wasm.numThreads = 1;
    lib.env.wasm.wasmPaths = new URL(`${base}ort/`, self.location.href).href;
    lib.env.logLevel = "error";
    return lib;
  }, () => (ortReady = null)));
}

function session(name: "clip" | "yunet" | "sface"): Promise<Session> {
  let s = sessions.get(name);
  if (!s) {
    s = once(async () => {
      manifest ??= once(() => json<Manifest>("models/manifest.json"), () => (manifest = null));
      const bytes = await loadModel(`${base}models/`, (await manifest)[name], await deps());
      return (await ort()).InferenceSession.create(bytes, { logSeverityLevel: 3 }) as Promise<Session>;
    }, () => sessions.delete(name));
    sessions.set(name, s);
  }
  return s;
}

const loadLabels = () => (labels ??= once(() => json<NonNullable<Awaited<typeof labels>>>("models/labels.json"), () => (labels = null)));

/** Planes of floats from a square picture, in the channel order each model wants. */
function tensorData(c: Surface, order: number[], mean = [0, 0, 0], std = [1, 1, 1], scale = 1): Float32Array {
  const n = c.width * c.height;
  const d = context(c).getImageData(0, 0, c.width, c.height).data;
  const x = new Float32Array(3 * n);
  for (let ch = 0; ch < 3; ch++)
    for (let i = 0; i < n; i++) x[ch * n + i] = (d[i * 4 + order[ch]] * scale - mean[ch]) / std[ch];
  return x;
}

async function run(name: "clip" | "yunet" | "sface", data: Float32Array, size: number) {
  const s = await session(name);
  const lib = await ort();
  return s.run({ [s.inputNames[0]]: new lib.Tensor("float32", data, [1, 3, size, size]) });
}

function unit(v: ArrayLike<number>): number[] {
  const len = Math.hypot(...Array.from(v)) || 1;
  return Array.from(v, (x) => x / len);
}

/** TinyCLIP's image half: shortest side 224, centre crop. */
async function look(source: Surface | ImageBitmap): Promise<number[]> {
  const s = 224 / Math.min(source.width, source.height);
  const c = surface(224, 224);
  context(c).drawImage(source, (224 - source.width * s) / 2, (224 - source.height * s) / 2, source.width * s, source.height * s);
  const x = tensorData(c, [0, 1, 2], [0.48145466, 0.4578275, 0.40821073], [0.26862954, 0.26130258, 0.27577711], 1 / 255);
  return unit((await run("clip", x, 224)).image_embeds.data);
}

interface Picture { bitmap: ImageBitmap; work: Surface }

async function signatureOf(crop: Surface): Promise<number[]> {
  // The face and its mirror image, averaged: steadier than either alone.
  const flip = surface(112, 112);
  const f = context(flip);
  f.translate(112, 0);
  f.scale(-1, 1);
  f.drawImage(crop, 0, 0);
  const sum = new Array(128).fill(0);
  for (const c of [crop, flip]) {
    const out = await run("sface", tensorData(c, [0, 1, 2]), 112);
    unit(Object.values(out)[0].data).forEach((v, i) => (sum[i] += v));
  }
  return unit(sum).map((v) => Math.round(v * 1e5) / 1e5);
}

async function findFaces(p: Picture): Promise<FoundFace[]> {
  const scale = 640 / Math.max(p.work.width, p.work.height);
  const square = surface(640, 640);
  context(square).drawImage(p.work, 0, 0, p.work.width * scale, p.work.height * scale);
  // YuNet takes blue-green-red.
  const out = await run("yunet", tensorData(square, [2, 1, 0]), 640);
  const found = decodeYunet(out as any).sort((a, b) => b.box[2] - a.box[2]).slice(0, 8);
  const toOriginal = p.bitmap.width / p.work.width / scale;
  const faces: FoundFace[] = [];
  for (const d of found) {
    const size = Math.round(d.box[2] * toOriginal);
    if (size < 32) continue;
    const crop = surface(112, 112);
    const ctx = context(crop);
    ctx.setTransform(...alignTransform(d.points.map(([x, y]) => [x / scale, y / scale])));
    ctx.drawImage(p.work, 0, 0);
    const [bx, by, bw, bh] = d.box.map((v) => v / scale);
    const side = Math.max(bw, bh) * 1.5;
    const head = surface(224, 224);
    context(head).drawImage(p.work, bx + bw / 2 - side / 2, by + bh / 2 - side / 2, side, side, 0, 0, 224, 224);
    const who = groupScores(await look(head), (await loadLabels()).who) as Partial<Record<WhoWord, number>>;
    faces.push({
      signature: await signatureOf(crop),
      score: Math.round(d.score * 1000) / 1000,
      size,
      sharpness: Math.round(sharpnessOf(grayOf(crop, 112, 112), 112, 112)),
      crop: (await encodeUnder(scaled(head, 96, 96), 6_000)).dataUrl,
      who,
    });
  }
  return faces;
}

const vision: Vision<Picture> = {
  async open(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const [w, h] = fit(bitmap.width, bitmap.height, 1600);
    return { bitmap, work: scaled(bitmap, w, h) };
  },
  async basics(p) {
    const [tw, th] = fit(p.work.width, p.work.height, 480);
    const thumb = await encodeUnder(scaled(p.work, tw, th), 40_000);
    const [sw, sh] = fit(p.work.width, p.work.height, 512);
    const [cw, ch] = fit(p.work.width, p.work.height, 640);
    return {
      width: p.bitmap.width,
      height: p.bitmap.height,
      previews: [{ variant: "thumb" as const, ...thumb }],
      phash: dHashFromGray(grayOf(p.work, 9, 8)) || null,
      sharpness: Math.round(sharpnessOf(grayOf(p.work, sw, sh), sw, sh)),
      text: textSigns(grayOf(p.work, cw, ch), cw, ch),
    };
  },
  async scene(p) {
    return groupScores(await look(p.work), (await loadLabels()).scenes);
  },
  faces: findFaces,
  close(p) {
    p.bitmap.close();
    // Shrinking a canvas frees its pixels now rather than at the next collection.
    p.work.width = p.work.height = 1;
  },
};

export type ToWorker =
  | { id: number; type: "image"; job: AnalyzeJob; base: string }
  | { id: number; type: "scene"; frame: ImageBitmap; base: string };

const scope = self as unknown as { onmessage: (e: MessageEvent<ToWorker>) => void; postMessage(m: unknown): void };
scope.onmessage = async ({ data }) => {
  base = data.base;
  try {
    let result: unknown;
    if (data.type === "image") result = await analyzeImage(data.job, vision);
    else {
      result = groupScores(await look(data.frame), (await loadLabels()).scenes);
      data.frame.close();
    }
    scope.postMessage({ id: data.id, result });
  } catch (err) {
    scope.postMessage({ id: data.id, error: err instanceof Error ? err.message : String(err) });
  }
};
/* eslint-enable @typescript-eslint/no-explicit-any */
