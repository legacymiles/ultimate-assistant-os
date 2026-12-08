// ---------------------------------------------------------------------------
// Websites — what the AI works out about a page.
//
// Split in two on purpose:
//   * `enrichmentPrompt` + `parseEnrichment` are pure, so the contract with the
//     model is unit tested. A model that answers with prose around its JSON, or
//     a string where a list belongs, is the normal case, not the exception.
//   * `heuristicEnrichment` is what a page gets with no key and no network. It
//     is honest about being a guess (`engine: "heuristic"`), and it exists
//     because a library where half the rows say "not indexed" is a library
//     nobody browses.
// ---------------------------------------------------------------------------

import type { IndexStatus, WebsiteEnrichment, WebsiteRecord } from "./types";
import { canonicalCategory, CATEGORIES } from "./types";
import { nameFromDomain } from "./urlKey";

export interface EnrichTarget {
  key: string;
  url: string;
  /** What Jarvis already knows: the title and note from wherever it was saved. */
  title: string;
  context: string;
}

export function targetOf(record: WebsiteRecord): EnrichTarget {
  const places = record.sources
    .slice(0, 4)
    .map((s) => `${s.label}${s.title ? ` — "${s.title}"` : ""}`)
    .join("; ");
  return {
    key: record.key,
    url: record.url,
    title: record.title,
    context: [record.description, places && `Saved in: ${places}`, record.tags.length && `Tagged: ${record.tags.join(", ")}`]
      .filter(Boolean)
      .join("\n")
      .slice(0, 1200),
  };
}

export const ENRICH_SYSTEM = [
  "You index web pages for a personal website library.",
  "The owner will later search this library from memory, with half-remembered words:",
  '"the place with the cheap poster frames", "that printer that did bulk orders".',
  "So your job is to write down everything someone might remember about the page:",
  "what it sells, what it is for, what it covers, and the words they would use.",
  "Use only what the page and the owner's own note actually say. Never invent a product,",
  "a price or a claim. If the page could not be read, say so by leaving lists empty",
  "rather than guessing from the domain name.",
  "Answer with one JSON object and nothing else.",
].join(" ");

export function enrichmentPrompt(target: EnrichTarget, pageText: string): string {
  return [
    `URL: ${target.url}`,
    target.title ? `The owner calls it: ${target.title}` : "",
    target.context ? `What Jarvis already knows:\n${target.context}` : "",
    pageText
      ? `Readable text from the page (truncated):\n"""\n${pageText.slice(0, 6000)}\n"""`
      : "The page could not be fetched. Index it from the owner's own note only.",
    "",
    "Return exactly this shape:",
    JSON.stringify(
      {
        category: `one of: ${CATEGORIES.join(" | ")}`,
        subcategory: "a short free-text sub-category, e.g. Poster printing",
        tags: ["6-12 short lowercase tags"],
        products: ["what you can buy or hire there"],
        topics: ["what it is about"],
        purpose: "one line: what this site is FOR",
        summary: "two or three sentences a person would recognise it from",
        searchTerms: ["8-15 phrases the owner might half-remember and search for"],
      },
      null,
      2,
    ),
  ]
    .filter(Boolean)
    .join("\n");
}

function asList(value: unknown, cap = 20): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,\n;]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of raw) {
    const t = String(v ?? "").trim().replace(/^[-*•]\s*/, "");
    if (!t || t.length > 80) continue;
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length >= cap) break;
  }
  return out;
}

function asText(value: unknown, cap: number): string {
  return typeof value === "string" ? value.trim().slice(0, cap) : "";
}

/**
 * A sub-category is a SHELF LABEL, so it has to read like one on a chip.
 *
 * Asked about a page it could not fetch, the model answered with the sentence
 * "Unknown — page could not be fetched", which rendered as
 * "Printing & production › Unknown — page could not be fetched" on the card
 * and looked like a bug. A label that is really a sentence is dropped: better
 * no sub-category than a broken-looking one, and the reason the page could not
 * be read is already said properly by `statusNote`.
 */
function asSubcategory(value: unknown): string {
  const text = asText(value, 60);
  if (!text) return "";
  const sentence = /[.!?—:;]/.test(text) || text.split(/\s+/).length > 4;
  if (sentence) return "";
  return /^(unknown|n\/a|none|other|uncategorised|uncategorized)$/i.test(text) ? "" : text;
}

/** Pull the JSON object out of whatever the model actually sent. */
export function parseEnrichment(
  raw: string,
  target: EnrichTarget,
  status: IndexStatus = "ok",
  pageTitle?: string,
): WebsiteEnrichment | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }

  const category = canonicalCategory(asText(obj.category, 60));

  return {
    key: target.key,
    status,
    category,
    subcategory: asSubcategory(obj.subcategory),
    tags: asList(obj.tags, 14).map((t) => t.toLowerCase()),
    products: asList(obj.products, 16),
    topics: asList(obj.topics, 16),
    purpose: asText(obj.purpose, 200),
    summary: asText(obj.summary, 700),
    searchTerms: asList(obj.searchTerms, 18).map((t) => t.toLowerCase()),
    pageTitle,
    engine: "ai",
    indexedAt: new Date().toISOString(),
  };
}

/**
 * Domain-shape guesses, used when there is no AI key or the model declined.
 * Deliberately shallow: it fills the category so browsing works, and marks
 * itself a guess so the card can say "not indexed yet" honestly.
 */
const DOMAIN_HINTS: [RegExp, string, string[]][] = [
  [/alibaba|aliexpress|dhgate|made-in-china|1688|globalsources|faire|tundra/i, "Suppliers & wholesale", ["wholesale", "supplier", "bulk"]],
  [/print|vistaprint|printful|printify|gelato|stickermule|moo\./i, "Printing & production", ["printing", "custom print"]],
  [/amazon|ebay|etsy|walmart|target|shopify|temu|wayfair|shein/i, "Shopping & retail", ["shopping", "retail"]],
  [/openai|anthropic|claude|huggingface|replicate|midjourney|runway|elevenlabs|openrouter|fal\.ai|civitai/i, "AI & automation", ["ai", "model"]],
  [/youtube|vimeo|capcut|premiere|davinci|higgsfield|kling|pika|luma/i, "Video & film", ["video"]],
  [/spotify|soundcloud|bandcamp|suno|udio|splice|beatport/i, "Music & audio", ["music", "audio"]],
  [/figma|dribbble|behance|awwwards|unsplash|pexels|fonts\.google|fontshare/i, "Design & creative", ["design"]],
  [/github|gitlab|vercel|netlify|supabase|cloudflare|npmjs|stackoverflow|railway|render\.com/i, "Development & hosting", ["dev", "hosting"]],
  [/stripe|paypal|wise|quickbooks|xero|chase|kalshi|tradingview|myfxbook/i, "Business & finance", ["finance"]],
  [/tiktok|instagram|facebook|twitter|x\.com|linkedin|reddit|pinterest|mailchimp|klaviyo/i, "Marketing & social", ["social"]],
  [/wikipedia|coursera|udemy|khanacademy|docs\.|developer\.|\.edu$/i, "Learning & reference", ["reference"]],
  [/bbc|cnn|nytimes|guardian|reuters|substack|medium/i, "News & reading", ["news"]],
  [/airbnb|booking|expedia|tripadvisor|maps\.google|skyscanner/i, "Travel & places", ["travel"]],
];

export function heuristicEnrichment(
  target: EnrichTarget,
  status: IndexStatus = "heuristic",
  note?: string,
): WebsiteEnrichment {
  const hit = DOMAIN_HINTS.find(([re]) => re.test(target.url));
  const name = target.title || nameFromDomain(target.url);
  return {
    key: target.key,
    status,
    category: canonicalCategory(hit?.[1]),
    subcategory: "",
    tags: hit?.[2] ?? [],
    products: [],
    topics: [],
    purpose: "",
    summary: target.context.split("\n")[0]?.slice(0, 300) || `${name} — not indexed yet.`,
    searchTerms: [],
    note,
    engine: "heuristic",
    indexedAt: new Date().toISOString(),
  };
}

/** The sentence a card shows when a page could not be read. */
export function statusNote(status: IndexStatus, note?: string): string {
  if (note) return note;
  switch (status) {
    case "dead":
      return "This link looks dead — the page is gone. Indexed from your own note instead.";
    case "unreachable":
      return "The page would not load — indexed from your own note instead.";
    case "failed":
      return "Indexing failed. It will be retried next time you open Websites.";
    case "heuristic":
      return "Not indexed by AI yet — this is a guess from the address.";
    default:
      return "";
  }
}

/** One line of text per website, which is what the embedding is made from. */
export function indexText(record: WebsiteRecord, e: WebsiteEnrichment | null): string {
  return [
    record.title,
    record.url,
    e?.purpose,
    e?.summary,
    record.description,
    e?.category && `Category: ${e.category}${e.subcategory ? ` › ${e.subcategory}` : ""}`,
    e?.products.length && `Sells: ${e.products.join(", ")}`,
    e?.topics.length && `About: ${e.topics.join(", ")}`,
    [...record.tags, ...(e?.tags ?? [])].length &&
      `Tags: ${[...new Set([...record.tags, ...(e?.tags ?? [])])].join(", ")}`,
    e?.searchTerms.length && `Also known as: ${e.searchTerms.join(", ")}`,
    `Saved in: ${[...new Set(record.sources.map((s) => s.label))].join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");
}
