// ---------------------------------------------------------------------------
// AI Rankings — reading the AI News channel and the OpenRouter catalogue.
//
// Two outside reads, both free and keyless, both cached in the module for six
// hours so a visitor never waits on them twice:
//
//   YouTube RSS          the channel's 15 most recent videos, descriptions and all
//   OpenRouter /models   every model it serves, with modalities and prices
//
// The catalogue is what classifies the video's links, so the two are built
// together. Hugging Face is asked about at most a handful of links per build —
// only the ones that point at a repo and that the catalogue did not already
// settle — because a per-link API call across fifteen videos would be six
// hundred requests for an answer that matters for about twenty of them.
//
// Nothing here publishes. Adding to the board goes through the board route's
// own owner check, same as every other write.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";
import { readDocStrict, writeDoc } from "@/lib/server/docStore";
import {
  CHANNEL_FEED_URL,
  FEED_TTL_MS,
  guessKind,
  headlineOf,
  hfIdFrom,
  joinChapters,
  parseChannelFeed,
  parseChapters,
  parseLinks,
  splitNames,
  videoUrlAt,
  type FeedItem,
  type FeedVideo,
} from "./channel";
import { autoAddable, isConfirmedLlm, modelFromOr, verdictFor, type Decisions } from "./channelAdd";
import { applyAction } from "./boardActions";
import { findExisting } from "./leaderboard";
import type { Model, PublicBoard } from "./leaderboard";
import { buildOrIndex, isTextOnly, matchOrModel, normaliseCatalogue, type OrIndex, type OrModel } from "./openrouter";
// One definition of the endpoint, shared with the Performance lab, which has
// been reading OpenRouter's prices from it since before this feature existed.
import { OPENROUTER_MODELS_URL } from "./perf";

const DOC = "ai-rankings-channel";
const FETCH_TIMEOUT_MS = 15_000;
/** How many Hugging Face repos one build will ask about. */
const HF_PROBE_BUDGET = 24;
/** Videos kept on the feed page. The channel posts a round-up most weeks. */
export const MAX_VIDEOS = 12;

function dir(): string {
  return path.join(process.cwd(), ".data", "ai-rankings");
}

async function getText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "user-agent": "Mozilla/5.0 (compatible; AiRankings/1.0)" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function getJson<T>(url: string): Promise<T | null> {
  const text = await getText(url);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

// ----- the OpenRouter catalogue ----------------------------------------------

let catalogueCache: { models: OrModel[]; at: number } | null = null;

/**
 * Every model OpenRouter serves.
 *
 * Returns the last good read when the endpoint is unreachable rather than an
 * empty list: an empty catalogue would silently classify every model as "not
 * proven to be an LLM", which reads on the page as a confident no.
 */
export async function getOrCatalogue(force = false): Promise<{ models: OrModel[]; fresh: boolean }> {
  const now = Date.now();
  if (!force && catalogueCache && now - catalogueCache.at < FEED_TTL_MS) {
    return { models: catalogueCache.models, fresh: false };
  }
  const data = await getJson<{ data?: unknown }>(OPENROUTER_MODELS_URL);
  const models = data ? normaliseCatalogue(data.data) : [];
  if (models.length) {
    catalogueCache = { models, at: now };
    return { models, fresh: true };
  }
  return { models: catalogueCache?.models ?? [], fresh: false };
}

// ----- Hugging Face, for the links the catalogue didn't settle ----------------

const hfPipelines = new Map<string, string>();

async function hfPipeline(hfId: string): Promise<string | undefined> {
  const known = hfPipelines.get(hfId);
  if (known !== undefined) return known || undefined;
  const data = await getJson<{ pipeline_tag?: unknown }>(
    `https://huggingface.co/api/models/${encodeURIComponent(hfId)}`,
  );
  const tag = typeof data?.pipeline_tag === "string" ? data.pipeline_tag : "";
  // Cached either way: a repo with no pipeline tag must not be asked about
  // again on every rebuild.
  hfPipelines.set(hfId, tag);
  return tag || undefined;
}

// ----- building the feed -------------------------------------------------------

/**
 * Every catalogue entry one link names.
 *
 * Usually one. "Mistral 5 Nano and Flash" is one line naming two models, and
 * adding only the first would quietly lose the other — which it did on the
 * first live run, where the 19 Dec round-up added Nano and dropped Flash.
 */
function matchAll(name: string, index: OrIndex): OrModel[] {
  const out: OrModel[] = [];
  for (const candidate of splitNames(name)) {
    const hit = matchOrModel(candidate, index);
    if (hit && !out.some((m) => m.id === hit.id)) out.push(hit);
  }
  return out;
}

/** The single best catalogue entry for a link, for classifying its row. */
function matchLink(name: string, index: OrIndex): OrModel | undefined {
  return matchAll(name, index)[0];
}

const itemKey = (videoId: string, name: string): string =>
  `${videoId}:${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}`;

async function buildVideos(xml: string, index: OrIndex): Promise<FeedVideo[]> {
  const entries = parseChannelFeed(xml).slice(0, MAX_VIDEOS);
  const videos: FeedVideo[] = [];
  let probes = 0;

  for (const entry of entries) {
    const chapters = parseChapters(entry.description);
    const links = joinChapters(parseLinks(entry.description), chapters);
    const items: FeedItem[] = [];

    for (const link of links) {
      const or = matchLink(link.name, index);
      const hfId = hfIdFrom(link.url);
      const guess = guessKind(link.name, link.url);

      let pipeline: string | undefined;
      // Only worth asking when the catalogue said nothing and the link really
      // is a repo. Everything else is answered already.
      if (!or && hfId && probes < HF_PROBE_BUDGET) {
        probes++;
        pipeline = await hfPipeline(hfId);
      }

      const base = {
        orId: or?.id,
        orOutputs: or?.outputModalities,
        hfId,
      };
      const isLlm = isConfirmedLlm(base, pipeline);

      const item: FeedItem = {
        key: itemKey(entry.videoId, link.name),
        name: link.name,
        url: link.url,
        // The catalogue outranks the name guess: it knows what the thing
        // actually does, and the guess only exists for rows it cannot see.
        kind: isLlm ? "llm" : guess.kind,
        why: or ? `OpenRouter lists it` : pipeline ? `Hugging Face calls it ${pipeline}` : guess.why,
        at: link.at,
        seconds: link.seconds,
        ...base,
        isLlm,
        verdict: "",
      };
      item.verdict = verdictFor(item);
      items.push(item);
    }

    videos.push({
      videoId: entry.videoId,
      title: entry.title,
      url: videoUrlAt(entry.videoId),
      publishedAt: entry.publishedAt,
      thumbnail: entry.thumbnail,
      headline: headlineOf(entry.description),
      chapters,
      items,
    });
  }
  return videos;
}

let feedCache: { videos: FeedVideo[]; at: number; fetchedAt: string } | null = null;

export interface ChannelFeedResult {
  videos: FeedVideo[];
  /** When the feed was last read from YouTube. */
  fetchedAt: string;
  source: "live" | "cache" | "unavailable";
  note?: string;
}

/**
 * The channel's recent videos with every link classified.
 *
 * Cached for six hours. A weekly channel does not need to be asked more often
 * than that, and the daily check (the sweep) forces a fresh read anyway, so a
 * new video is on the page within a day of going up without anyone pressing
 * anything.
 */
export async function getChannelFeed(force = false): Promise<ChannelFeedResult> {
  const now = Date.now();
  if (!force && feedCache && now - feedCache.at < FEED_TTL_MS) {
    return { videos: feedCache.videos, fetchedAt: feedCache.fetchedAt, source: "cache" };
  }

  const [xml, catalogue] = await Promise.all([getText(CHANNEL_FEED_URL), getOrCatalogue(force)]);
  if (!xml) {
    if (feedCache) {
      return {
        videos: feedCache.videos,
        fetchedAt: feedCache.fetchedAt,
        source: "cache",
        note: "YouTube didn't answer, so this is the last good read.",
      };
    }
    return { videos: [], fetchedAt: "", source: "unavailable", note: "YouTube's feed couldn't be reached." };
  }

  const index = buildOrIndex(catalogue.models);
  const videos = await buildVideos(xml, index);
  const fetchedAt = new Date().toISOString();
  feedCache = { videos, at: now, fetchedAt };
  return {
    videos,
    fetchedAt,
    source: "live",
    note: catalogue.models.length ? undefined : "OpenRouter didn't answer, so nothing could be confirmed as a language model.",
  };
}

// ----- what the owner has decided ----------------------------------------------

export interface ChannelDoc {
  version: 1;
  decisions: Decisions;
  lastCheckedAt?: string;
  /** The newest video id the daily check has seen, so "new this week" is real. */
  lastVideoId?: string;
  lastNote?: string;
}

const EMPTY_DOC: ChannelDoc = { version: 1, decisions: {} };

export async function readChannelDoc(): Promise<ChannelDoc> {
  const doc = await readDocStrict<ChannelDoc>(DOC, dir());
  if (!doc) return { ...EMPTY_DOC, decisions: {} };
  return {
    version: 1,
    decisions: doc.decisions && typeof doc.decisions === "object" ? doc.decisions : {},
    lastCheckedAt: doc.lastCheckedAt,
    lastVideoId: doc.lastVideoId,
    lastNote: doc.lastNote,
  };
}

export async function saveChannelDoc(doc: ChannelDoc): Promise<boolean> {
  return writeDoc(DOC, dir(), doc);
}

// ----- the daily check -----------------------------------------------------

/**
 * Apply a check's auto-adds to a board.
 *
 * Shared by the daily sweep and the owner's "Check for a new video", so both
 * do exactly the same thing — the button is not a second, weaker code path
 * that only re-reads the feed and leaves the owner to add the models by hand.
 *
 * Each record goes through applyAction, so one added here is cleaned exactly
 * like one typed in. A record that fails cleaning is skipped and left on the
 * feed for the owner rather than dropped silently.
 */
export function applyChannelAdds(
  board: PublicBoard,
  check: ChannelCheck,
  now: string,
): { board: PublicBoard; added: string[] } {
  let next = board;
  const added: string[] = [];
  for (const add of check.adds) {
    const upserted = applyAction(next, { type: "upsert", model: add.model }, now);
    if (!upserted.ok) continue;
    next = upserted.board;
    check.doc.decisions[add.key] = { state: "added", auto: true, modelId: upserted.id, at: now };
    added.push(add.name);
  }
  check.doc.lastCheckedAt = now;
  check.doc.lastNote = check.note;
  // Remembering the newest video is what makes "new this week" true once and
  // not every day after.
  if (check.latestVideoId) check.doc.lastVideoId = check.latestVideoId;
  return { board: next, added };
}

export interface ChannelCheck {
  /** The records to upsert, each already priced from the catalogue. */
  adds: { key: string; name: string; model: Partial<Model> }[];
  /** True when the channel has published since the last check. */
  newVideo: boolean;
  latestTitle: string;
  latestVideoId: string;
  /** Mentioned models still waiting on the owner. */
  waiting: number;
  note: string;
  doc: ChannelDoc;
}

/**
 * Re-read the channel and work out what to add without being asked.
 *
 * Called by the daily sweep, which is what makes "auto update when the channel
 * drops a new video" true with nobody pressing anything: the channel posts
 * weekly, this runs daily, so a new round-up is read and its language models
 * are on the board within a day.
 *
 * It decides; it does not write. The caller upserts through the board's own
 * action pipeline so a model added here is cleaned exactly like one typed in
 * by hand.
 */
export async function checkChannel(board: PublicBoard, now: string): Promise<ChannelCheck> {
  const feed = await getChannelFeed(true);
  const doc = await readChannelDoc().catch(() => ({ version: 1, decisions: {} }) as ChannelDoc);

  const isOnBoard = (item: FeedItem) => Boolean(findExisting(board.models, { name: item.name, hfId: item.hfId }));
  const pending = autoAddable(feed.videos, doc.decisions, isOnBoard);

  const { models: catalogue } = await getOrCatalogue();
  const index = buildOrIndex(catalogue);

  const adds: ChannelCheck["adds"] = [];
  for (const item of pending) {
    // Confirmed only ever comes from the catalogue or a text-generation repo;
    // without a catalogue entry there is no price to add it with, so it waits
    // for the owner rather than landing as an empty record.
    const hits = matchAll(item.name, index);
    for (const or of hits) {
      // Each sibling is checked on its own: a line could name one text model
      // and one that is not, and only the text one may be added.
      if (!isTextOnly(or)) continue;
      if (findExisting(board.models, { name: or.name, hfId: or.hfId ?? undefined })) continue;
      adds.push({
        key: item.key,
        name: or.name,
        // The announcement link is only this model's address when the line
        // named one model. "Mistral 5 Nano and Flash" points both at
        // mistral.ai/news/mistral-5, and the board treats a shared URL as the
        // same record — which is how the first live run added Nano and
        // silently dropped Flash. Siblings each get their own OpenRouter page.
        model: modelFromOr(or, now, {
          category: "llm",
          url: hits.length === 1 ? item.url : undefined,
          summary: or.summary || undefined,
        }).model,
      });
    }
  }

  const latest = feed.videos[0];
  const newVideo = Boolean(latest && latest.videoId !== doc.lastVideoId);
  const waiting = feed.videos
    .flatMap((v) => v.items)
    .filter((i) => !i.isLlm && !doc.decisions[i.key] && !isOnBoard(i)).length;

  const note = feed.source === "unavailable"
    ? "couldn't reach the AI News channel"
    : [
        newVideo && latest ? `new video: ${latest.title.slice(0, 60)}` : "no new video",
        adds.length ? `${adds.length} language model${adds.length === 1 ? "" : "s"} added` : "nothing to add",
        waiting ? `${waiting} waiting on you` : "",
      ]
        .filter(Boolean)
        .join(", ");

  return { adds, newVideo, latestTitle: latest?.title ?? "", latestVideoId: latest?.videoId ?? "", waiting, note, doc };
}
