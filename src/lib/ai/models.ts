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

// ---------------------------------------------------------------------------
// The standing assignments live in ./assigned, which is PURE — the Router page
// renders them in the browser, and this file cannot be imported there because
// it fetches OpenRouter's catalogue. Re-exported here so every existing caller
// keeps working and there is still only one copy of each constant.
// ---------------------------------------------------------------------------
export {
  /** Non-Claude defaults for the fallback chain: free, vision-capable, JSON-mode. */
  DEFAULT_FALLBACKS,
  /** The paid pair DEFAULT_FALLBACKS used to be, so a stored copy can be recognised. */
  LEGACY_PAID_FALLBACKS,
  /** Reads text, images and video. Has a JSON mode, so JSON-shaped calls stay free. */
  VISION_MODEL,
  /** Reads text, audio, images AND video — the only free model here that listens. */
  AUDIO_MODEL,
} from "./assigned";

import { AUDIO_MODEL, PINNED, VISION_MODEL } from "./assigned";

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
 *
 * INTELLECT-4 (free) thinks too, but it cannot be told not to: see
 * REASONING_REQUIRED below, which is what a capped call to it gets instead.
 */
const THINKS_BY_DEFAULT = new Set([
  VISION_MODEL,
  AUDIO_MODEL,
  "prime-intellect/intellect-4:free",
  // The two readers added behind VISION_MODEL on 26 Dec 2026 think by default
  // too, and a capped turn with reasoning on comes back empty.
  "particle-ai/particle-1:free",
  "google/gemma-4-31b-it:free",
  ...ORCA_MODELS.map((m) => m.id),
]);

/** True when this model thinks unless told not to, so a cap has to make room. */
export function thinksByDefault(model: string): boolean {
  return THINKS_BY_DEFAULT.has(model);
}

/**
 * Models that REFUSE to have their thinking switched off, and the lightest
 * effort each one takes.
 *
 * Measured 29 Dec 2026: INTELLECT-4 with `reasoning: {enabled: false}` (and with
 * `effort: "none"`) is `400 "Reasoning is mandatory for this endpoint and cannot
 * be disabled."` So the guard that keeps a capped reply from coming back empty
 * was refusing the free text rung outright, on every capped text call in the
 * hub, and the call moved on to the next model. Its default effort is "max".
 *
 * `npm run check:router` compares this with OpenRouter's own `reasoning.mandatory`
 * for every model on the ladder. A model that is not here is learned the first
 * time it says so (learnReasoningRequired).
 */
const REASONING_REQUIRED: Record<string, string> = {
  "prime-intellect/intellect-4:free": "low",
};

/** Learned from a refusal, per instance. Its efforts are unknown, so none is named. */
const learnedRequired = new Set<string>();

/** Null when the model's thinking can be switched off; otherwise the lightest it takes. */
export function requiredReasoning(model: string): { effort?: string } | null {
  if (Object.hasOwn(REASONING_REQUIRED, model)) return { effort: REASONING_REQUIRED[model] };
  return learnedRequired.has(model) ? {} : null;
}

/** Remember a model that answered "Reasoning is mandatory". */
export function learnReasoningRequired(model: string): void {
  learnedRequired.add(model);
}

/**
 * EVERY free reader that can take `need`, best first.
 *
 * `pinnedReader` answers "who leads this chain"; this answers "and who catches
 * it when they refuse". A free pool returning 503 or 429 is an ordinary
 * Tuesday — the pools are shared and the providers rate-limit them — so the
 * reader behind the leader is what stands between a 503 and a screen that says
 * the picture could not be read.
 */
export function freeReaders(need: Set<string>, strictJson = false): string[] {
  if (!need.size) return [];
  return PINNED.filter(
    // `need` is read off a request body, so it is plain strings, not Modality.
    (p) => [...need].every((n) => (p.reads as readonly string[]).includes(n)) && (!strictJson || p.json),
  ).map((p) => p.model);
}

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
  return freeReaders(need, strictJson)[0] ?? null;
}

/** True when a body asks the provider for a JSON object or schema it must obey. */
export function wantsStrictJson(body: Record<string, unknown>): boolean {
  const format = body.response_format as { type?: string } | undefined;
  return format?.type === "json_object" || format?.type === "json_schema";
}
