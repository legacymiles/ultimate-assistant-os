import "server-only";

// ---------------------------------------------------------------------------
// The LLM catalogue behind the hub's model picker: OpenRouter's public model
// list (no key needed), trimmed to text-answering models, cached an hour.
//
// The provider also asks it one question — "can this model read the images /
// audio this request carries?" — so a text-only pick never breaks an app that
// sends a photo; that call falls through to a model that can see it.
// ---------------------------------------------------------------------------

export interface ModelInfo {
  id: string;
  name: string;
  /** "text", "image", "audio", "video", "file" */
  input: string[];
  /** Dollars per million tokens. */
  promptPrice: number;
  completionPrice: number;
  context: number;
  json: boolean;
  created: number;
}

/** Non-Claude defaults for the fallback chain: vision-capable, JSON-mode, cheap enough. */
/**
 * What answers when nobody chose: free, both of them.
 *
 * The owner's rule (11 Dec 2026): *"we have free models so no reason to be
 * using my credits unless i know what its for."* So the chain that runs with no
 * front-page pick, and the chain a failing pick falls back to, spends nothing.
 * A call still reaches a paid model when the ROUTER decides the work needs one
 * (router.ts tiers) or when the owner picks one by hand — both are a choice
 * somebody made, which is the whole distinction they drew.
 *
 * These are the same two the router's free tier uses, rather than a third
 * opinion: Super VL reads text, pictures and video and has a JSON mode (the
 * only free model here that does, checked against OpenRouter's catalogue), and
 * Nano Omni adds listening. `npm run check:router` re-reads both.
 *
 * It was `google/gemini-3.8-flash` then `openai/gpt-5.6-sol` — both paid, and
 * the first of them doubled as UNPICKED_MODEL, so the hub's idea of "no
 * preference" was a bill.
 */
export const DEFAULT_FALLBACKS = ["nvidia/nemotron-3.5-super-vl:free", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"];

/** The paid pair DEFAULT_FALLBACKS used to be, so a stored copy of it can be recognised. */
export const LEGACY_PAID_FALLBACKS = ["google/gemini-3.8-flash", "openai/gpt-5.6-sol"];

/**
 * The models only OrcaRouter serves, so the pickers can offer them.
 *
 * Written here rather than fetched for two reasons. A live /v1/models call hides
 * every cyber model until the workspace is entitled — the list would go empty at
 * exactly the moment the owner needs to see what is wrong. And the catalogue is
 * also what prices a call the provider did not bill in its reply, so the numbers
 * have to be right offline.
 *
 * These ids are valid at OrcaRouter ONLY; provider.ts pins them to it.
 */
export const ORCA_MODELS: ModelInfo[] = [
  {
    id: "orca/orcacyber-flash-1.0",
    name: "OrcaCyber: DeepSeek V4.1 Flash Abliterated / Uncensored",
    input: ["text", "image"],
    promptPrice: 0.8,
    completionPrice: 1.6,
    context: 1_048_576,
    json: true,
    created: 0,
  },
  {
    // The heavier OrcaCyber tier: dearer per token, and the only uncensored model
    // here that watches a reference clip as well as reading stills.
    id: "orca/orcacyber-k3.1-pro",
    name: "OrcaCyber: Kimi K3.1 Pro Abliterated / Uncensored",
    input: ["text", "image", "video"],
    promptPrice: 4,
    completionPrice: 20,
    context: 1_048_576,
    json: true,
    created: 0,
  },
];

const TTL = 3600_000;
let cache: { at: number; list: ModelInfo[] } | null = null;
let loading: Promise<ModelInfo[]> | null = null;

/** The catalogue the hub offers: OrcaRouter's own first, then OpenRouter's list. */
export async function listModels(): Promise<ModelInfo[]> {
  const list = await openRouterModels();
  return list.length ? [...ORCA_MODELS, ...list.filter((m) => !ORCA_MODELS.some((o) => o.id === m.id))] : ORCA_MODELS;
}

async function openRouterModels(): Promise<ModelInfo[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.list;
  loading ??= (async () => {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { data?: Record<string, unknown>[] };
      const list: ModelInfo[] = [];
      for (const m of body.data ?? []) {
        const id = String(m.id ?? "");
        const arch = (m.architecture ?? {}) as { input_modalities?: string[]; output_modalities?: string[] };
        const out = arch.output_modalities ?? ["text"];
        // Chat answers only: skip image/audio generators and batch-only aliases.
        if (!id || id.endsWith(":batch") || !out.includes("text") || out.includes("image") || out.includes("audio")) continue;
        const pricing = (m.pricing ?? {}) as { prompt?: string; completion?: string };
        list.push({
          id,
          name: String(m.name ?? id),
          input: arch.input_modalities ?? ["text"],
          promptPrice: Math.max(0, Number(pricing.prompt ?? 0) * 1e6),
          completionPrice: Math.max(0, Number(pricing.completion ?? 0) * 1e6),
          context: Number(m.context_length ?? 0),
          json: Array.isArray(m.supported_parameters) && (m.supported_parameters as string[]).includes("response_format"),
          created: Number(m.created ?? 0),
        });
      }
      list.sort((a, b) => b.created - a.created);
      cache = { at: Date.now(), list };
      return list;
    } catch {
      return cache?.list ?? [];
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** What a chat-completions body asks the model to read besides text. */
export function mediaIn(body: Record<string, unknown>): Set<string> {
  const need = new Set<string>();
  for (const msg of Array.isArray(body.messages) ? (body.messages as { content?: unknown }[]) : []) {
    if (!Array.isArray(msg?.content)) continue;
    for (const part of msg.content as { type?: string }[]) {
      if (part?.type === "image_url") need.add("image");
      else if (part?.type === "input_audio") need.add("audio");
      else if (part?.type === "video_url") need.add("video");
      else if (part?.type === "file") need.add("file");
    }
  }
  return need;
}

/** True when the catalogue says the model reads everything in `need`; unknown models get the benefit of the doubt. */
export async function canRead(model: string, need: Set<string>): Promise<boolean> {
  if (!need.size) return true;
  const info = (await listModels()).find((m) => m.id === model);
  if (!info) return true;
  return [...need].every((n) => info.input.includes(n));
}

// ---------------------------------------------------------------------------
// The two models every call that carries a picture or a sound starts at.
//
// The owner's rule (2 Dec 2026): reading an image or listening to audio is the
// one job in this hub that must never cost anything, because it is the job the
// apps do most — a reverse prompt, a chat with a reference photo, a clip being
// described. Both of these are free on OpenRouter and both are genuinely
// multimodal, so they lead the chain for any request that carries media and the
// model that WOULD have taken it follows behind as the retry.
//
// This is also the fix for "The vision model couldn't read that image": the
// front-page model pick used to win over capability, so a text-only pick was
// handed a photo and refused it. A pinned reader cannot be out-voted by a pick
// that cannot see.
// ---------------------------------------------------------------------------

/** Reads text, images and video. Has a JSON mode, so JSON-shaped calls stay free. */
export const VISION_MODEL = "nvidia/nemotron-3.5-super-vl:free";

/** Reads text, audio, images AND video — the only free model here that listens. */
export const AUDIO_MODEL = "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free";

/**
 * Models that THINK by default, and pay for it out of `max_tokens`.
 *
 * The reason this list exists rather than a guess: a capped request to one of
 * these comes back with the whole budget spent on reasoning and `content: ""`,
 * which is not a worse answer but NO answer. Measured on OrcaRouter on 7 Dec
 * 2026 — `max_tokens: 16` produced 0 characters of reply and a paragraph of
 * thinking; the same request with reasoning off answered "Ready." So every
 * capped call to one of these gets `reasoning: {enabled: false}` unless the
 * caller asked for reasoning themselves (provider.ts quietThinking).
 *
 * The two free readers are here because the pinned-reader path already learned
 * this the hard way; the OrcaCyber pair is here because the Jarvis chat offers
 * them by name, caps every turn at 1,600 tokens, and so would have shown the
 * owner an empty reply every time they picked one.
 */
const THINKS_BY_DEFAULT = new Set([VISION_MODEL, AUDIO_MODEL, ...ORCA_MODELS.map((m) => m.id)]);

/** True when this model thinks unless told not to, so a cap has to make room. */
export function thinksByDefault(model: string): boolean {
  return THINKS_BY_DEFAULT.has(model);
}

/** What each pinned reader can take, so a chain can be built without a catalogue fetch. */
const PINNED: { model: string; reads: string[]; json: boolean }[] = [
  // Narrowest first, so a plain photo goes to the reader built for pictures and
  // only a prompt that actually carries sound reaches the one that listens.
  { model: VISION_MODEL, reads: ["text", "image", "video"], json: true },
  { model: AUDIO_MODEL, reads: ["text", "image", "audio", "video"], json: false },
];

/**
 * The model to put at the head of the chain for a request carrying `need`, or
 * null when nothing is pinned for it.
 *
 * The first reader that can take everything in `need` wins, and the table is
 * ordered narrowest-first: a photo goes to the vision model, while a prompt
 * that carries sound (with or without pictures) goes to the Omni one, which
 * reads all four. `strictJson` is honoured rather
 * than ignored: asking a model without a JSON mode for `response_format` is a
 * 400, and a free reader is not worth a guaranteed failure — those calls fall
 * through to whatever would have taken them.
 */
export function pinnedReader(need: Set<string>, strictJson = false): string | null {
  if (!need.size) return null;
  for (const p of PINNED) {
    if (![...need].every((n) => p.reads.includes(n))) continue;
    if (strictJson && !p.json) continue;
    return p.model;
  }
  return null;
}

/** True when a body asks the provider for a JSON object or schema it must obey. */
export function wantsStrictJson(body: Record<string, unknown>): boolean {
  const format = body.response_format as { type?: string } | undefined;
  return format?.type === "json_object" || format?.type === "json_schema";
}
