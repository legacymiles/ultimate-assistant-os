// ---------------------------------------------------------------------------
// One place, one pin.
//
// The brief's §16: "The same place should not be duplicated simply because
// different users recommend it." That is enforced in two layers and this file
// is both of them.
//
//   1. canonicalKey() — a deterministic string from the name and coordinates.
//      It becomes a UNIQUE index in the database, so the duplicate is rejected
//      by Postgres rather than by a check that races itself under concurrency.
//
//   2. findDuplicate() — a fuzzier look for the near-misses a key cannot
//      catch: "Joe's Pizza" vs "Joes Pizza Co." 80 metres apart, where the
//      rounding happened to fall either side of a boundary. Used by the
//      submission reviewer, which may suggest a merge but never performs one
//      silently.
//
// Why rounding rather than a radius: a key must be computable from one record
// alone, with no query. ~150m is small enough that two genuinely different
// venues in one plaza keep separate keys, and large enough to absorb the
// difference between a pin dropped at the door and one at the car park.
//
// Pure. Fully tested in dedupe.test.ts.
// ---------------------------------------------------------------------------

import type { Coords } from "./types";

/**
 * Words that carry no identity. Stripped before comparison so "The Coffee Shop"
 * and "Coffee Shop" are one place.
 *
 * Deliberately short: an aggressive list merges real distinct businesses. "Bar"
 * is not here, because "Milk Bar" and "Milk" are different places.
 */
const NOISE = new Set([
  "the", "a", "an", "and", "of", "at", "on", "in",
  "llc", "inc", "co", "corp", "ltd", "company",
]);

/**
 * Name forms that mean the same thing. Applied after stripping punctuation.
 */
const SYNONYMS: Record<string, string> = {
  saint: "st",
  mount: "mt",
  mountain: "mtn",
  fort: "ft",
  street: "st",
  avenue: "ave",
  boulevard: "blvd",
  road: "rd",
  drive: "dr",
  restaurant: "rest",
  pizzeria: "pizza",
  bbq: "barbecue",
};

/**
 * A name reduced to its identifying words: lower case, no punctuation, no
 * accents, noise words dropped, synonyms folded, words sorted.
 *
 * Sorting is what makes "Pizza Joe's" and "Joe's Pizza" the same key. That is
 * the intended behaviour — word order in business names is not reliable across
 * sources, and OpenStreetMap in particular reorders freely.
 */
export function normalizeName(name: string): string {
  const words = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    // Apostrophes are DELETED, not turned into a space: "Joe's" must become
    // one word "joes", never the two words "joe" and "s". Splitting it strands
    // a bare "s" token that wrecks the similarity score against "Joes Pizza",
    // which is the single most common way the same place is written twice.
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => SYNONYMS[w] ?? w)
    .filter((w) => !NOISE.has(w));
  // Every word was noise ("The Co."): fall back to the raw letters rather than
  // returning an empty key that would collide with every other empty one.
  if (words.length === 0) {
    return name.toLowerCase().replace(/[^a-z0-9]/g, "") || "unnamed";
  }
  return words.sort().join("-");
}

/**
 * ~150m at the equator, and less as you go north, which is the safe direction:
 * cells get smaller, so distinct venues stay distinct.
 *
 * What a grid CANNOT do is absorb an arbitrary small offset: two pins 60 m
 * apart either side of a cell boundary get different keys. That is not a bug to
 * be tuned away — every fixed grid has boundaries — and it is precisely why
 * findDuplicates() exists below. The key stops the exact repeat (the same
 * listing imported twice, the same venue submitted by two people from the same
 * source); the fuzzy pass catches the rest and asks a human.
 */
const GRID = 0.0015;

function cell(n: number): string {
  // toFixed after rounding, so -0 and 0 produce the same string.
  const v = Math.round(n / GRID) * GRID;
  return (v === 0 ? 0 : v).toFixed(4);
}

/**
 * The stable identity of a place. Equal keys are treated as the same place and
 * the second submission updates the first rather than creating a row.
 */
export function canonicalKey(name: string, coords: Coords): string {
  return `${normalizeName(name)}@${cell(coords.lat)},${cell(coords.lng)}`;
}

/**
 * An event's identity: its title, its day, and where it is.
 *
 * The DAY rather than the minute, because sources disagree about start times by
 * up to an hour (doors vs show) while agreeing about the date. A recurring
 * event with no date keys on its schedule note instead, so "Farmers Market,
 * every Saturday" is one row rather than one per week.
 */
export function eventKey(
  title: string,
  opts: { startsAt?: string; scheduleNote?: string; coords?: Coords; city?: string },
): string {
  const name = normalizeName(title);
  const when = opts.startsAt
    ? opts.startsAt.slice(0, 10)
    : normalizeName(opts.scheduleNote || "undated");
  const where = opts.coords
    ? `${cell(opts.coords.lat)},${cell(opts.coords.lng)}`
    : normalizeName(opts.city || "anywhere");
  return `${name}@${when}@${where}`;
}

// ----- the fuzzy pass ---------------------------------------------------------

/** Haversine, miles. Duplicated from geo on purpose: this file stays pure and dependency-free. */
function distanceMi(a: Coords, b: Coords): number {
  const R = 3958.8;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Token overlap, 0-1. Jaccard over the normalised word sets. */
export function nameSimilarity(a: string, b: string): number {
  const sa = new Set(normalizeName(a).split("-").filter(Boolean));
  const sb = new Set(normalizeName(b).split("-").filter(Boolean));
  if (sa.size === 0 || sb.size === 0) return 0;
  let shared = 0;
  for (const w of sa) if (sb.has(w)) shared += 1;
  return shared / (sa.size + sb.size - shared);
}

export interface DuplicateCandidate<T> {
  row: T;
  /** 0-1. Above 0.82 the reviewer defaults to "duplicate". */
  score: number;
  /** Plain words for the reviewer: "same name, 40 m apart". */
  why: string;
}

/**
 * The near-miss search a unique key cannot do.
 *
 * Deliberately returns a RANKED LIST rather than a verdict. A near-duplicate is
 * a judgement — two Starbucks across a wide road are genuinely two places — so
 * this proposes and the moderation queue decides. The only automatic merge in
 * the system is an exact key match.
 */
export function findDuplicates<T extends { name: string; coords: Coords }>(
  candidate: { name: string; coords: Coords },
  rows: T[],
  opts: { maxMi?: number; minScore?: number } = {},
): DuplicateCandidate<T>[] {
  const maxMi = opts.maxMi ?? 0.25;
  const minScore = opts.minScore ?? 0.45;
  const out: DuplicateCandidate<T>[] = [];
  for (const row of rows) {
    const mi = distanceMi(candidate.coords, row.coords);
    if (mi > maxMi) continue;
    const sim = nameSimilarity(candidate.name, row.name);
    if (sim < minScore) continue;
    // Distance and name both matter; a perfect name 200m away and a 60% name
    // next door are both worth showing, so they combine rather than gate.
    const near = 1 - mi / maxMi;
    const score = sim * 0.7 + near * 0.3;
    const metres = Math.round(mi * 1609);
    out.push({
      row,
      score,
      why:
        sim > 0.95
          ? `same name, ${metres} m apart`
          : `similar name (${Math.round(sim * 100)}% match), ${metres} m apart`,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** The strongest candidate, or null. Above 0.82 is treated as the same thing. */
export function findDuplicate<T extends { name: string; coords: Coords }>(
  candidate: { name: string; coords: Coords },
  rows: T[],
): DuplicateCandidate<T> | null {
  const [best] = findDuplicates(candidate, rows);
  return best && best.score >= 0.82 ? best : null;
}
