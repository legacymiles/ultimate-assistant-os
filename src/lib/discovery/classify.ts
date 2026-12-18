// ---------------------------------------------------------------------------
// Save anything, and it files itself.
//
// The brief's §6: "Do not force users to organize every discovery manually."
// So a save goes through here, which works out what the thing is and which
// automatic collection it belongs in.
//
// TWO PASSES, AND THE ORDER MATTERS
//
//   1. `classifyOffline` — keyword and shape rules, deterministic, instant,
//      no network. This ALWAYS runs, and its answer is what gets saved.
//   2. `applyAiClassification` — a model's reading, merged over the top when
//      one is available and only where it is more specific.
//
// It is this way round because a save must never wait on a model, never fail
// because a key is missing, and never block the person who is about to put
// their phone in their pocket. The offline pass is right most of the time; the
// model upgrades the rest, later, idempotently.
//
// Pure. Fully tested in classify.test.ts.
// ---------------------------------------------------------------------------

import { AUTO_COLLECTIONS, CATEGORY_META, autoCollectionFor } from "./categories";
import { CATEGORY_IDS } from "./types";
import type { CategoryId, PriceTier, Recurrence, TargetKind } from "./types";

export interface Classifiable {
  name: string;
  description?: string;
  tags?: string[];
  /** The source's own category word, when it had one. */
  rawCategory?: string;
  priceNote?: string;
  startsAt?: string;
  scheduleNote?: string;
  city?: string;
  state?: string;
}

export interface Classification {
  kind: "place" | "event";
  category: CategoryId;
  priceTier: PriceTier;
  recurrence: Recurrence;
  adultOnly: boolean;
  tags: string[];
  /** Which automatic collection this files into. */
  autoKey: string;
  /** 0-1. Below 0.5 the UI asks rather than assumes. */
  confidence: number;
}

// ----- the signals -----------------------------------------------------------

/**
 * Words that mean a venue is adult-only. This is the one place the audience
 * floor is decided, and it errs toward flagging: a false positive keeps a
 * brewery out of a kids feed, a false negative puts a strip club in one.
 */
const ADULT_WORDS = [
  "21+", "21 +", "18+", "18 +", "adults only", "adult only", "over 21", "over 18",
  "strip club", "nightclub", "casino", "cocktail bar", "hookah", "cannabis",
  "dispensary", "brewery tour", "wine tasting", "distillery", "taproom",
  "burlesque", "gentlemen's club", "late night bar",
];

const FREE_WORDS = ["free", "no cost", "no charge", "free admission", "complimentary", "free entry", "$0"];
const DONATION_WORDS = ["donation", "pay what you can", "pay-what-you-wish", "suggested donation", "freewill"];

const WEEKLY_WORDS = ["every week", "weekly", "every monday", "every tuesday", "every wednesday", "every thursday", "every friday", "every saturday", "every sunday", "each week"];
const MONTHLY_WORDS = ["every month", "monthly", "first saturday", "second saturday", "third saturday", "last friday", "first friday"];
const SEASONAL_WORDS = ["seasonal", "summer only", "winter only", "through the summer", "holiday season", "all summer", "all winter"];
const ONGOING_WORDS = ["open daily", "year round", "year-round", "always open", "permanent", "ongoing", "anytime"];

function haystack(input: Classifiable): string {
  return [input.name, input.description ?? "", (input.tags ?? []).join(" "), input.rawCategory ?? "", input.scheduleNote ?? "", input.priceNote ?? ""]
    .join(" ")
    .toLowerCase();
}

function hasAny(hay: string, words: string[]): boolean {
  return words.some((w) => hay.includes(w));
}

// ----- category ------------------------------------------------------------------

/**
 * Score every category by keyword hits and take the winner.
 *
 * A longer keyword scores higher than a shorter one, so "food pantry" beats
 * "food" and a giveaway is filed as a community resource rather than a
 * restaurant. That one rule is what makes the community category usable at all,
 * since almost every pantry description contains the word "food".
 */
export function categoryOf(input: Classifiable): { category: CategoryId; confidence: number } {
  // A category somebody already settled on beats anything guessed from the
  // title. Saving "Worthington Farmers Market" — a community resource in the
  // database — filed it under Shopping, because the word "market" outscored
  // everything else. The classifier is for rows that have NO category yet.
  if (input.rawCategory && (CATEGORY_IDS as readonly string[]).includes(input.rawCategory)) {
    return { category: input.rawCategory as CategoryId, confidence: 0.98 };
  }

  const hay = haystack(input);
  let best: CategoryId = "other";
  let bestScore = 0;

  for (const meta of CATEGORY_META) {
    let score = 0;
    for (const kw of meta.keywords) {
      if (!hay.includes(kw)) continue;
      // Weight by specificity: a two-word phrase is far better evidence.
      score += kw.includes(" ") ? kw.length * 2 : kw.length;
      // A hit in the NAME is stronger than one buried in a description.
      if (input.name.toLowerCase().includes(kw)) score += kw.length * 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = meta.id;
    }
  }

  // "Free" is a cross-cutting property, not usually the primary category: a
  // free concert is a concert. Only let it win when nothing else matched.
  if (best === "free" && bestScore < 30) {
    const withoutFree = CATEGORY_META.filter((m) => m.id !== "free");
    let alt: CategoryId = "other";
    let altScore = 0;
    for (const meta of withoutFree) {
      let score = 0;
      for (const kw of meta.keywords) if (hay.includes(kw)) score += kw.includes(" ") ? kw.length * 2 : kw.length;
      if (score > altScore) {
        altScore = score;
        alt = meta.id;
      }
    }
    if (altScore > 0) return { category: alt, confidence: Math.min(0.75, altScore / 40) };
  }

  if (bestScore === 0) return { category: "other", confidence: 0.2 };
  return { category: best, confidence: Math.min(0.95, 0.35 + bestScore / 60) };
}

// ----- price, recurrence, kind ----------------------------------------------------

export function priceTierOf(input: Classifiable): PriceTier {
  const hay = haystack(input);
  if (hasAny(hay, DONATION_WORDS)) return "donation";
  if (hasAny(hay, FREE_WORDS)) return "free";
  // A dollar figure anywhere means paid. "$0" was caught as free above.
  if (/\$\s?\d/.test(hay)) return "paid";
  // Deliberately NOT defaulting to paid — see the Price note in types.ts.
  return "unknown";
}

export function recurrenceOf(input: Classifiable): Recurrence {
  const hay = haystack(input);
  if (hasAny(hay, WEEKLY_WORDS)) return "weekly";
  if (hasAny(hay, MONTHLY_WORDS)) return "monthly";
  if (hasAny(hay, SEASONAL_WORDS)) return "seasonal";
  if (hasAny(hay, ONGOING_WORDS)) return "ongoing";
  if (input.startsAt) return "once";
  return "ongoing";
}

export function isAdultOnly(input: Classifiable): boolean {
  return hasAny(haystack(input), ADULT_WORDS);
}

/**
 * Place or event?
 *
 * A date is the strongest signal, then a schedule, then the category. The
 * fallback is `place`, because a thing with no time attached that you can go to
 * is a place — and misfiling a place as an undated event hides it from the map,
 * which is where this app lives.
 */
export function kindOf(input: Classifiable): "place" | "event" {
  if (input.startsAt && Number.isFinite(Date.parse(input.startsAt))) return "event";
  if (input.scheduleNote && input.scheduleNote.trim()) return "event";
  const hay = haystack(input);
  if (/\b(concert|festival|game|match|tournament|service|market|drive|fundraiser|workshop|class|meetup|screening|parade)\b/.test(hay)) {
    return "event";
  }
  return "place";
}

// ----- tags -------------------------------------------------------------------------

/**
 * Tags are the cross-cutting truths a single category cannot hold: free, family
 * friendly, outdoor, romantic. They are what the filters actually read.
 */
const TAG_RULES: { tag: string; words: string[] }[] = [
  { tag: "free", words: FREE_WORDS },
  { tag: "family-friendly", words: ["family friendly", "all ages", "kid friendly", "family-friendly", "children welcome"] },
  { tag: "outdoor", words: ["outdoor", "outside", "park", "trail", "garden", "patio", "open air"] },
  { tag: "indoor", words: ["indoor", "inside", "indoors"] },
  { tag: "educational", words: ["learn", "educational", "museum", "workshop", "class", "library", "science"] },
  { tag: "romantic", words: ["romantic", "date night", "candlelit", "intimate", "couples"] },
  { tag: "adventure", words: ["adventure", "zip line", "climbing", "rafting", "kayak", "escape room"] },
  { tag: "relaxation", words: ["spa", "relax", "quiet", "calm", "massage", "retreat"] },
  { tag: "accessible", words: ["wheelchair", "accessible", "step free", "step-free", "ada"] },
  { tag: "parking", words: ["free parking", "parking available", "ample parking"] },
  { tag: "reservation", words: ["reservation", "rsvp", "register", "book ahead", "ticket required"] },
];

export function tagsOf(input: Classifiable): string[] {
  const hay = haystack(input);
  const out = new Set<string>(input.tags ?? []);
  for (const rule of TAG_RULES) if (hasAny(hay, rule.words)) out.add(rule.tag);
  return [...out].sort();
}

// ----- the offline pass ------------------------------------------------------------

/**
 * The answer that gets saved. Deterministic, instant, no network.
 *
 * `travel` means the person is saving into a trip they are planning, which
 * overrides the category when choosing the collection — a restaurant saved for
 * next month's California trip belongs under Travel Destinations, not
 * Restaurants, or they will never find it again.
 */
export function classifyOffline(
  input: Classifiable,
  opts: { kindHint?: TargetKind; travel?: boolean } = {},
): Classification {
  const { category, confidence } = categoryOf(input);
  const kind = opts.kindHint === "event" || opts.kindHint === "place" ? opts.kindHint : kindOf(input);
  const priceTier = priceTierOf(input);
  const adultOnly = isAdultOnly(input);
  const tags = tagsOf(input);

  // Price and category corroborate each other: something keyworded "free" that
  // also priced as free is a confident "free things" filing.
  const bonus = priceTier === "free" && category === "free" ? 0.15 : 0;

  return {
    kind,
    category,
    priceTier,
    recurrence: recurrenceOf(input),
    adultOnly,
    tags,
    autoKey: autoCollectionFor(opts.kindHint ?? kind, category, { travel: opts.travel }),
    confidence: Math.min(0.95, confidence + bonus),
  };
}

// ----- the model pass ----------------------------------------------------------------

/** What a model is asked to return. Narrow on purpose — a wide schema invites prose. */
export interface AiClassification {
  category?: string;
  kind?: "place" | "event";
  priceTier?: string;
  adultOnly?: boolean;
  tags?: string[];
  city?: string;
  state?: string;
  country?: string;
  startsAt?: string;
  recurrence?: string;
  /** The model's own confidence, 0-1. */
  confidence?: number;
}

const CATEGORY_SET = new Set<string>(CATEGORY_META.map((c) => c.id));
const PRICE_SET = new Set<string>(["free", "paid", "donation", "unknown"]);
const RECUR_SET = new Set<string>(["once", "weekly", "monthly", "seasonal", "ongoing", "limited"]);

/**
 * Merge a model's reading over the offline one.
 *
 * Three rules, and they are all about not letting a model make things worse:
 *
 *   * An unrecognised value is DROPPED, never coerced. A model answering
 *     "food & drink" for category does not become `other` — the offline
 *     answer stands.
 *   * `adultOnly` is a one-way gate: the model may set it, never clear it.
 *     Unflagging a venue the keyword rules flagged is the one mistake with a
 *     real-world cost.
 *   * The model only wins on category when it is MORE confident than the
 *     offline pass was.
 */
export function applyAiClassification(base: Classification, ai: AiClassification | null | undefined): Classification {
  if (!ai) return base;
  const out: Classification = { ...base };

  if (ai.kind === "place" || ai.kind === "event") out.kind = ai.kind;

  if (ai.category && CATEGORY_SET.has(ai.category)) {
    const aiConf = typeof ai.confidence === "number" ? ai.confidence : 0.7;
    if (aiConf >= base.confidence) {
      out.category = ai.category as CategoryId;
      out.confidence = Math.min(0.98, aiConf);
    }
  }

  if (ai.priceTier && PRICE_SET.has(ai.priceTier)) out.priceTier = ai.priceTier as PriceTier;
  if (ai.recurrence && RECUR_SET.has(ai.recurrence)) out.recurrence = ai.recurrence as Recurrence;

  // One-way only. See rule 2 above.
  if (ai.adultOnly === true) out.adultOnly = true;

  if (Array.isArray(ai.tags)) {
    const merged = new Set(out.tags);
    for (const t of ai.tags) {
      if (typeof t === "string" && t.length <= 32) merged.add(t.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
    }
    out.tags = [...merged].sort();
  }

  out.autoKey = autoCollectionFor(out.kind, out.category);
  return out;
}

/**
 * The prompt. Kept beside the parser so the two cannot drift — a schema change
 * here that the parser does not know about is the classic silent failure.
 */
export function classifyPrompt(input: Classifiable): string {
  return [
    "Classify this saved discovery. Answer with JSON only, no prose.",
    "",
    `Name: ${input.name}`,
    input.description ? `Description: ${input.description.slice(0, 600)}` : "",
    input.rawCategory ? `Source category: ${input.rawCategory}` : "",
    input.scheduleNote ? `Schedule: ${input.scheduleNote}` : "",
    input.priceNote ? `Price note: ${input.priceNote}` : "",
    input.city ? `City: ${input.city}${input.state ? `, ${input.state}` : ""}` : "",
    "",
    "Return exactly this shape:",
    "{",
    '  "kind": "place" | "event",',
    `  "category": one of ${[...CATEGORY_SET].join(" | ")},`,
    '  "priceTier": "free" | "paid" | "donation" | "unknown",',
    '  "recurrence": "once" | "weekly" | "monthly" | "seasonal" | "ongoing" | "limited",',
    '  "adultOnly": boolean,',
    '  "tags": string[],',
    '  "city": string, "state": string, "country": string,',
    '  "confidence": number between 0 and 1',
    "}",
    "",
    "Rules:",
    '- "unknown" price is correct and expected when no price is stated. Never guess "paid".',
    "- adultOnly is true for 21+/18+ venues, bars, clubs, casinos and dispensaries.",
    "- A food pantry, giveaway or toy drive is category \"community\", not \"restaurant\" or \"shopping\".",
    "- A free concert is category \"concert\" with priceTier \"free\" — do not use \"free\" as the category unless nothing else fits.",
    "- confidence below 0.5 if you are guessing.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Parse a model answer leniently; anything unrecognised is dropped, not coerced. */
export function parseAiClassification(text: string): AiClassification | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const raw = JSON.parse(match[0]) as Record<string, unknown>;
    const out: AiClassification = {};
    if (typeof raw.kind === "string") out.kind = raw.kind === "event" ? "event" : "place";
    if (typeof raw.category === "string") out.category = raw.category;
    if (typeof raw.priceTier === "string") out.priceTier = raw.priceTier;
    if (typeof raw.recurrence === "string") out.recurrence = raw.recurrence;
    if (typeof raw.adultOnly === "boolean") out.adultOnly = raw.adultOnly;
    if (Array.isArray(raw.tags)) out.tags = raw.tags.filter((t): t is string => typeof t === "string");
    if (typeof raw.city === "string") out.city = raw.city;
    if (typeof raw.state === "string") out.state = raw.state;
    if (typeof raw.country === "string") out.country = raw.country;
    if (typeof raw.startsAt === "string") out.startsAt = raw.startsAt;
    if (typeof raw.confidence === "number") out.confidence = Math.max(0, Math.min(1, raw.confidence));
    return out;
  } catch {
    return null;
  }
}

/** The collections a new account starts with. */
export function startingCollections(): { autoKey: string; name: string }[] {
  return AUTO_COLLECTIONS.map((c) => ({ autoKey: c.key, name: c.name }));
}
