// ---------------------------------------------------------------------------
// AI Rankings — turning a mentioned model into a board record.
//
// Shared by three doors that must all file a model the same way:
//
//   the AI News feed   a link the weekly video talked about
//   Add from OpenRouter  a model the owner searched for and clicked
//   the daily check      an LLM added without being asked
//
// Pure, so the rule that decides what gets added can be tested without a
// server — and the rule is the point. `autoAddable` is the only thing that
// ever adds a model unprompted, and it opens for exactly one case: a model the
// OpenRouter catalogue lists with text, and nothing but text, as its output.
// ---------------------------------------------------------------------------

import { isTextOnly, outputLabel, type OrModel } from "./openrouter";
import type { FeedItem, FeedVideo, ItemState } from "./channel";
import type { Model } from "./leaderboard";
import type { Access } from "./types";

export const OPENROUTER_SOURCE = "OpenRouter";

/**
 * What the owner has already decided about one mentioned thing.
 *
 * "open" is the decision Undo leaves behind: the row goes back to Your call,
 * but it is no longer undecided as far as the daily run is concerned. Once the
 * owner has touched a row, the run leaves that row alone — otherwise undoing
 * an automatic add would be silently reversed the next night.
 */
export interface ChannelDecision {
  state: "added" | "skipped" | "open";
  /** True when the daily check added it rather than the owner. */
  auto?: boolean;
  /** The board record it became. */
  modelId?: string;
  at: string;
}

export type Decisions = Record<string, ChannelDecision>;

/**
 * Whether an item is an LLM on hard evidence.
 *
 * Two things count, and nothing else does:
 *
 *   the OpenRouter catalogue lists it and every output modality is text
 *   its link is a Hugging Face repo whose pipeline writes text
 *
 * A name is never evidence. "Lyria 4" and "Gemini Helium" shipped in the same
 * video from the same company with the same shape of version number, and the
 * catalogue is the only thing that knows one makes music.
 */
export function isConfirmedLlm(item: Pick<FeedItem, "orId" | "orOutputs" | "hfId">, hfPipeline?: string): boolean {
  if (item.orId && item.orOutputs) {
    return isTextOnly({ outputModalities: item.orOutputs });
  }
  if (item.hfId && hfPipeline) {
    return ["text-generation", "text2text-generation", "image-text-to-text"].includes(hfPipeline);
  }
  return false;
}

/** The sentence a row shows: why it was added, or why it is the owner's call. */
export function verdictFor(item: Pick<FeedItem, "orId" | "orOutputs" | "isLlm" | "kind" | "hfId">): string {
  if (item.orId && item.orOutputs?.length) {
    const outputs = outputLabel({ outputModalities: item.orOutputs });
    return item.isLlm
      ? `On OpenRouter as ${item.orId} — text out only, so it is a language model.`
      : `On OpenRouter as ${item.orId}, but it outputs ${outputs} — not a language model, so it was left for you.`;
  }
  if (item.isLlm && item.hfId) {
    return `A Hugging Face text-generation model (${item.hfId}).`;
  }
  if (item.hfId) return `A Hugging Face repo (${item.hfId}) that doesn't generate text.`;
  return "Not in the OpenRouter catalogue, so nothing here proves it is a language model.";
}

/** How a mentioned thing stands, given what has been decided and what's on the board. */
export function stateOf(item: FeedItem, decisions: Decisions, onBoard: boolean): ItemState {
  const d = decisions[item.key];
  if (d?.state === "skipped") return "skipped";
  if (d?.state === "added") return d.auto ? "added-auto" : "added";
  // An "open" decision falls through on purpose: the row reads Your call
  // again, unless the model is still on the board (it was the owner's own
  // scoring that kept it there), in which case saying so is the honest thing.
  if (onBoard) return "on-board";
  return "open";
}

/**
 * Every item the daily check should add on its own.
 *
 * Confirmed language models that nobody has decided about and that are not
 * already on the board. Order is newest video first, which is also the order
 * the feed is read in, so a run that is cut short has done the useful half.
 */
export function autoAddable(
  videos: FeedVideo[],
  decisions: Decisions,
  isOnBoard: (item: FeedItem) => boolean,
): FeedItem[] {
  const out: FeedItem[] = [];
  for (const video of videos) {
    for (const item of video.items) {
      if (!item.isLlm) continue;
      if (decisions[item.key]) continue;
      if (isOnBoard(item)) continue;
      out.push(item);
    }
  }
  return out;
}

// ----- building the record ---------------------------------------------------

/** OpenRouter quotes per-token; the cost dimension wants $ per 1M, 3:1 blended. */
export function blendedCost(pin: number | null, pout: number | null): number | undefined {
  if (pin === null && pout === null) return undefined;
  const a = pin ?? pout!;
  const b = pout ?? pin!;
  return Math.round(((3 * a + b) / 4) * 10000) / 10000;
}

function accessFor(m: OrModel): Access {
  if (m.free) return "free";
  // Open weights you can download and a paid hosted endpoint is exactly what
  // "free tier" means on this board's axes.
  return m.openWeights ? "freemium" : "paid";
}

/** Unix seconds → yyyy-mm-dd, or "" when there is no date to tell. */
export function isoDay(unixSeconds: number): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) return "";
  const d = new Date(unixSeconds * 1000);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export interface BuiltModel {
  model: Partial<Model>;
  /** What the row should say once it is on the board. */
  note: string;
}

/**
 * A board record from an OpenRouter catalogue entry.
 *
 * The measurements are real — price and context window come straight from the
 * catalogue — and each is marked as OpenRouter's in `metricsFrom`, so the
 * daily refresh may update them and a number the owner later types by hand is
 * never overwritten by this.
 *
 * `releasedAt` is left blank when the catalogue has no date. Dating a model to
 * the day it was found would hand it a full recency score it has not earned,
 * which is the same mistake the arena half of the sweep already refuses to
 * make.
 */
export function modelFromOr(
  m: OrModel,
  now: string,
  opts: { category?: string; url?: string; summary?: string } = {},
): BuiltModel {
  const metrics: Record<string, number> = {};
  const metricsFrom: Record<string, string> = {};

  const cost = blendedCost(m.pin, m.pout);
  if (cost !== undefined) {
    metrics.cost = cost;
    metricsFrom.cost = OPENROUTER_SOURCE;
  }
  if (m.contextLength) {
    metrics.context = m.contextLength;
    metricsFrom.context = OPENROUTER_SOURCE;
  }

  const tags = ["openrouter"];
  if (m.openWeights) tags.push("open-weights");
  if (m.supportsVision) tags.push("vision");
  if (m.supportsTools) tags.push("tools");
  if (m.free) tags.push("free-endpoint");

  const features: string[] = [];
  if (m.contextLength) features.push(`${Math.round(m.contextLength / 1000).toLocaleString()}k context`);
  if (m.supportsVision) features.push("Reads images");
  if (m.supportsTools) features.push("Tool calling");
  if (m.free) features.push("Has a free endpoint on OpenRouter");

  return {
    model: {
      name: m.name,
      maker: m.vendor,
      category: opts.category ?? "llm",
      url: opts.url || `https://openrouter.ai/${m.id.replace(/:free$/, "")}`,
      hfId: m.hfId ?? undefined,
      summary: (opts.summary || m.summary || `${m.vendor}'s ${m.name}.`).slice(0, 300),
      releasedAt: isoDay(m.created),
      openSource: m.openWeights,
      runsLocally: m.openWeights,
      access: accessFor(m),
      features,
      tags,
      metrics: Object.keys(metrics).length ? metrics : undefined,
      metricsFrom: Object.keys(metricsFrom).length ? metricsFrom : undefined,
      measuredAt: now.slice(0, 10),
      ...(m.elo
        ? {
            publicScore: {
              value: m.elo,
              kind: "elo" as const,
              label: "Design Arena Elo",
              source: "OpenRouter",
              url: `https://openrouter.ai/${m.id.replace(/:free$/, "")}`,
              asOf: now.slice(0, 10),
            },
          }
        : {}),
    },
    note: cost !== undefined ? `$${cost}/M blended, ${m.contextLength ? `${Math.round(m.contextLength / 1000)}k context` : "context unknown"}` : "no price published",
  };
}

/**
 * A board record from a feed item that the catalogue could not price.
 *
 * Used for a model the owner adds by hand off the feed — a video model, a
 * research release. It carries no measurements at all, which is the honest
 * state: it stays unranked until a real number arrives, exactly as the board's
 * "a derivation alone is never a score" rule requires.
 */
export function modelFromItem(item: FeedItem, now: string, category: string): Partial<Model> {
  return {
    name: item.name,
    maker: "",
    category,
    url: item.url,
    hfId: item.hfId,
    summary: `Covered by AI Search${item.at ? ` at ${item.at}` : ""}.`,
    releasedAt: "",
    openSource: Boolean(item.hfId),
    runsLocally: false,
    access: "paid",
    features: [],
    tags: ["ai-news"],
    measuredAt: now.slice(0, 10),
  };
}
