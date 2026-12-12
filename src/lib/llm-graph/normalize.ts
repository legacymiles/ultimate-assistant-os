// ---------------------------------------------------------------------------
// OpenRouter's /models response -> points on the graph. Pure, so it is tested.
//
// OpenRouter serves 474 models in a 0.9 MB document. This runs on the SERVER,
// and the browser is sent what comes out of it: no description paragraphs, no
// per-endpoint blocks, no parameter lists. That is a ~90% cut, and it is the
// difference between a graph that opens instantly on a phone and one that
// ships a megabyte of prose nobody reads.
// ---------------------------------------------------------------------------

import { readMetrics, type AaBlock } from "./metrics";
import type { ArenaPlacing, GraphPayload, LlmPoint, Tier, Variant } from "./types";

/**
 * How much of the blended x-axis price is the output price.
 *
 * Output tokens cost 3-5x input nearly everywhere, and real traffic is the
 * other way round — a long prompt, a short answer. A straight 50/50 average
 * therefore flatters any model that is cheap to read and expensive to write,
 * which is most of the frontier. 25% output is a 3:1 input:output blend, which
 * is on the conservative side of typical chat and tool traffic.
 *
 * It is a constant with a name because it IS a judgement, and the axis says so
 * out loud. Both raw prices travel on the point and the model sheet shows them
 * separately, so nobody has to accept this ratio to use the graph.
 */
export const OUTPUT_SHARE = 0.25;

/** Models that are not models: OpenRouter's own routers and meta-endpoints. */
const ROUTER_VENDOR = "openrouter";

const DAY = 24 * 60 * 60 * 1000;

/** Listed within this many days gets the "just dropped" ring. */
export const FRESH_DAYS = 30;

/** The raw shape, narrowed to the fields this file reads. */
export interface RawModel {
  id?: unknown;
  name?: unknown;
  created?: unknown;
  description?: unknown;
  context_length?: unknown;
  is_open_weight?: unknown;
  hugging_face_id?: unknown;
  knowledge_cutoff?: unknown;
  architecture?: { input_modalities?: unknown; output_modalities?: unknown } | null;
  pricing?: Record<string, unknown> | null;
  top_provider?: { context_length?: unknown; max_completion_tokens?: unknown; is_moderated?: unknown } | null;
  reasoning?: { mandatory?: unknown; supported_efforts?: unknown } | null;
  benchmarks?: { artificial_analysis?: AaBlock; design_arena?: unknown } | null;
}

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

function strs(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

/**
 * Which listing this is, from the id's suffix.
 *
 * `:free` and `:batch` are the two OpenRouter uses for a different price on the
 * same weights. Anything else after a colon (`:nitro`, `:floor`, a dated
 * pin) is a routing preference rather than a price tier, so it is `other` and
 * grouped with the batch listings the UI hides — same reason, it is the same
 * model again at a price the base listing already shows.
 */
export function variantOf(id: string): Variant {
  const i = id.indexOf(":");
  if (i < 0) return "standard";
  const suffix = id.slice(i + 1);
  if (suffix === "free") return "free";
  if (suffix.startsWith("batch")) return "batch";
  return "other";
}

/**
 * Is this a language model, for the purpose of this graph?
 *
 * Output modality has to be text and ONLY text. OpenRouter lists image
 * generators (`image+text` out), music models (`text+audio`) and video models
 * in the same endpoint, all with token prices of 0 because they are billed per
 * image or per second somewhere else. Left in, they land on the graph as free
 * models with no intelligence score — exactly the dots the owner wants to be
 * able to trust. `google/lyria-3-pro-preview` is a music model and was one of
 * the "free LLMs" before this check existed.
 */
export function isLanguageModel(raw: RawModel): boolean {
  const out = strs(raw.architecture?.output_modalities);
  return out.length === 1 && out[0] === "text";
}

function arenasOf(v: unknown): ArenaPlacing[] {
  if (!Array.isArray(v)) return [];
  const out: ArenaPlacing[] = [];
  for (const d of v) {
    if (!d || typeof d !== "object") continue;
    const row = d as Record<string, unknown>;
    const elo = num(row.elo);
    if (elo === null) continue;
    out.push({
      arena: typeof row.arena === "string" ? row.arena : "models",
      category: typeof row.category === "string" ? row.category : "",
      elo,
      winRate: num(row.win_rate),
      rank: num(row.rank),
    });
  }
  // Strongest first, so the sheet leads with where the model does best.
  return out.sort((a, b) => b.elo - a.elo);
}

function reasoningOf(raw: RawModel): LlmPoint["reasoning"] {
  const r = raw.reasoning;
  if (!r) return "no";
  if (r.mandatory === true) return "always";
  return "optional";
}

/** One raw model -> one point, or null if it does not belong on this graph. */
export function toPoint(raw: RawModel | null | undefined, now = Date.now()): LlmPoint | null {
  // A `null` entry in the array is not hypothetical: OpenRouter's list is a
  // join over provider feeds and has shipped holes before. Everything below
  // reads fields off `raw`, so the guard belongs here rather than at each
  // caller — one of which (`toPayload`) was already careful and still crashed.
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id : "";
  if (!id) return null;
  const vendor = id.split("/")[0]?.replace(/^~/, "") ?? "";
  if (vendor === ROUTER_VENDOR) return null;
  if (!isLanguageModel(raw)) return null;

  const priceIn = (num(raw.pricing?.prompt) ?? 0) * 1e6;
  const priceOut = (num(raw.pricing?.completion) ?? 0) * 1e6;
  const blended = priceIn * (1 - OUTPUT_SHARE) + priceOut * OUTPUT_SHARE;

  // `created` is a unix second count: when this listing appeared on
  // OpenRouter. It is NOT the model's own announcement date, and the sheet
  // says so — for most models they are days apart, and conflating them would
  // put a wrong date next to a real one.
  const created = num(raw.created);
  const listedMs = created !== null ? created * 1000 : now;
  const arenas = arenasOf(raw.benchmarks?.design_arena);

  const tier: Tier = blended === 0 ? "free" : "paid";
  const context = num(raw.top_provider?.context_length) ?? num(raw.context_length) ?? 0;
  const blurb = typeof raw.description === "string" ? raw.description.trim() : "";

  return {
    id,
    name: typeof raw.name === "string" && raw.name ? raw.name : id,
    vendor,
    priceIn,
    priceOut,
    blended,
    metrics: readMetrics(raw.benchmarks?.artificial_analysis, arenas),
    tier,
    variant: variantOf(id),
    openWeights: raw.is_open_weight === true,
    context,
    maxOutput: num(raw.top_provider?.max_completion_tokens),
    listedAt: new Date(listedMs).toISOString(),
    ageDays: Math.max(0, Math.floor((now - listedMs) / DAY)),
    inputs: strs(raw.architecture?.input_modalities),
    reasoning: reasoningOf(raw),
    moderated: raw.top_provider?.is_moderated === true,
    cutoff: typeof raw.knowledge_cutoff === "string" ? raw.knowledge_cutoff : null,
    huggingFace: typeof raw.hugging_face_id === "string" && raw.hugging_face_id ? raw.hugging_face_id : null,
    arenas,
    // Two sentences is enough to know what a model is for; the rest is
    // marketing and it is what makes the payload 0.9 MB.
    blurb: blurb.length > 280 ? `${blurb.slice(0, 277).trimEnd()}…` : blurb,
    url: `https://openrouter.ai/${id.replace(/^~/, "")}`,
  };
}

/**
 * The whole response -> a payload, with the dropped models counted.
 *
 * The counts are not diagnostics, they are published: the page prints "363 of
 * 474 listings" and what the other 111 were. A graph that quietly shows two
 * thirds of its source is a graph that is wrong by an amount nobody can see.
 */
export function toPayload(raw: unknown, now = Date.now()): GraphPayload {
  const list = Array.isArray((raw as { data?: unknown } | null)?.data)
    ? ((raw as { data: unknown[] }).data as RawModel[])
    : [];
  const points: LlmPoint[] = [];
  const skipped = { notText: 0, router: 0 };
  for (const r of list) {
    const id = typeof r?.id === "string" ? r.id : "";
    if (id && id.split("/")[0]?.replace(/^~/, "") === ROUTER_VENDOR) {
      skipped.router++;
      continue;
    }
    const p = toPoint(r, now);
    if (p) points.push(p);
    else skipped.notText++;
  }
  // Newest first: the question behind this graph is usually "what just landed".
  points.sort((a, b) => b.listedAt.localeCompare(a.listedAt));
  return { points, readAt: new Date(now).toISOString(), listed: list.length, skipped };
}
