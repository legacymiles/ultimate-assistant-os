// ---------------------------------------------------------------------------
// Image Studio › Styleprint — the image-model registry.
//
// Adding a model is adding one object here. The generation workspace reads it
// to decide which controls exist (R4: never show a control the model does not
// honour), the route reads it to pick a lane, and `render.ts` reads `dialect`
// to decide how to word the style for it.
//
// `lane` is how it is drawn, not who made the model:
//   local  — WanGP + Flux on the owner's own card. Free. No reference images:
//            that path is not wired, and half-wiring it would quietly produce
//            pictures that ignore the reference (see src/lib/images/server/draw.ts).
//   paid   — the hub's AI provider. Costs money, carries references.
// ---------------------------------------------------------------------------

export type Lane = "local" | "paid";

/**
 * How a model wants a style said to it.
 *
 *   prose   — one flowing paragraph. What diffusion models read best.
 *   layered — labelled blocks. What instruction-following multimodal models
 *             read best, and what keeps the user's subject from being drowned
 *             by a long style description.
 */
export type Dialect = "prose" | "layered";

export interface ImageModel {
  id: string;
  name: string;
  /** The model id actually sent, for the paid lane. */
  remote?: string;
  lane: Lane;
  dialect: Dialect;
  /** Plain words: what it costs the person. */
  cost: string;
  /** Aspect ratios it will honour. The first is the default. */
  ratios: string[];
  /** Longest side it can draw, in pixels. */
  maxSide: number;
  /** Most images in one request. */
  maxCount: number;
  /** Takes a separate negative prompt. When false, the constraints are written into the style text. */
  negative: boolean;
  /** Takes a reference image alongside the prompt. */
  references: boolean;
  /** How long one image takes, said the way a person would say it. */
  speed: string;
  /** False when the model exists but cannot run here yet, with `why` saying so. */
  ready: boolean;
  why?: string;
}

export const MODELS: ImageModel[] = [
  {
    id: "flux2-klein",
    name: "Flux 2 Klein",
    lane: "local",
    dialect: "prose",
    cost: "Free — drawn on your own card",
    ratios: ["3:4", "1:1", "4:3", "16:9", "9:16"],
    maxSide: 1536,
    maxCount: 4,
    negative: true,
    references: false,
    speed: "about a minute each",
    ready: true,
  },
  {
    id: "gemini-image",
    name: "Gemini 3.1 Flash Image",
    remote: "google/gemini-3.1-flash-image",
    lane: "paid",
    dialect: "layered",
    cost: "2 of today's AI actions per image",
    ratios: ["3:4", "1:1", "4:3", "16:9", "9:16", "21:9"],
    maxSide: 2048,
    maxCount: 4,
    negative: false,
    references: true,
    speed: "a few seconds each",
    ready: true,
  },
];

export const DEFAULT_MODEL_ID = "flux2-klein";

export function modelById(id: string | undefined): ImageModel | null {
  return MODELS.find((m) => m.id === id) ?? null;
}

/**
 * The models a caller can actually use right now, each carrying why not.
 *
 * The UI shows every model and greys the ones that cannot run, rather than
 * hiding them: "the model I wanted is missing" is a worse experience than
 * "the model I wanted says it needs WanGP started".
 */
export function availableModels(state: { localUp: boolean; paidKeyed: boolean }): ImageModel[] {
  return MODELS.map((m) => {
    if (m.lane === "local" && !state.localUp) {
      return { ...m, ready: false, why: "The drawer on your PC isn't answering. Start WanGP in Pinokio to draw free." };
    }
    if (m.lane === "paid" && !state.paidKeyed) {
      return { ...m, ready: false, why: "This needs an AI key. Add OPENROUTER_API_KEY in Connections." };
    }
    return m;
  });
}

/** The best model a caller can use, or null when nothing can draw. */
export function pickModel(id: string | undefined, state: { localUp: boolean; paidKeyed: boolean }): ImageModel | null {
  const list = availableModels(state);
  const wanted = list.find((m) => m.id === id);
  if (wanted?.ready) return wanted;
  return list.find((m) => m.ready) ?? null;
}

/** Pixel sides for a ratio, rounded to the 16 that diffusion models want. */
export function sizeFor(ratio: string, maxSide: number): { width: number; height: number } {
  const [a, b] = String(ratio || "1:1").split(":").map(Number);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) return { width: maxSide, height: maxSide };
  const round16 = (n: number) => Math.max(256, Math.min(maxSide, Math.round(n / 16) * 16));
  return a >= b ? { width: round16(maxSide), height: round16((maxSide * b) / a) } : { width: round16((maxSide * a) / b), height: round16(maxSide) };
}
