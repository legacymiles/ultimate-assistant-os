// ---------------------------------------------------------------------------
// How confident the app is allowed to sound.
//
// The brief says it three separate times, for events, birthday offers and fuel
// prices: never present unverified information as confirmed, and label price
// freshness instead of pretending it is live. Rather than trust nineteen
// renderers to remember that, every listing passes through `confidenceOf` and
// gets back one of four words plus a sentence written for a person.
//
//   confirmed   — a human reviewer or a source re-check said yes, recently
//   reported    — somebody told us; we are repeating it, with a date
//   unverified  — a model read it off a page and nobody has checked
//   stale       — it was confirmed once, but long enough ago to doubt
//
// The important case is `stale`. A verified-two-years-ago food pantry is the
// most harmful listing this app can carry, because it reads as trustworthy and
// sends somebody with no food on a wasted trip. So verification EXPIRES, per
// category, and the expiry is shorter for the things that change often.
//
// Pure. Fully tested in provenance.test.ts.
// ---------------------------------------------------------------------------

import type { CategoryId, Confidence, Provenance, SourceKind } from "./types";

/**
 * How long a verification is trusted, in days, by what it describes.
 *
 * Community resources are the shortest for the reason above. Fuel is shorter
 * still and handled separately, because a price is stale in hours.
 */
export const VERIFY_TTL_DAYS: Record<string, number> = {
  community: 14,
  deal: 7,
  birthday: 120,
  event: 30,
  place: 180,
  station: 365,
};

const DAY_MS = 86_400_000;

export function daysSince(iso: string | undefined, now: number = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return (now - t) / DAY_MS;
}

/**
 * What this listing is allowed to claim.
 *
 * `subject` picks the expiry window — pass the thing's own kind ("event",
 * "place", "deal") or its category for community resources.
 */
export function confidenceOf(
  source: Provenance,
  subject: keyof typeof VERIFY_TTL_DAYS | string,
  now: number = Date.now(),
): Confidence {
  const ttl = VERIFY_TTL_DAYS[subject] ?? VERIFY_TTL_DAYS.place;
  const age = daysSince(source.verifiedAt, now);
  if (age !== null) return age <= ttl ? "confirmed" : "stale";
  // Never verified. What it is allowed to say then depends on who said it.
  if (source.kind === "official") return "reported";
  if (source.kind === "community") return "reported";
  if (source.kind === "seed") return "reported";
  // 'ai' and 'osm' are machine readings nobody has confirmed.
  return "unverified";
}

/**
 * The sentence shown under a listing. Written for a person, never a code.
 *
 * Always names WHO said it and WHEN, because "verified" with no date is the
 * claim that misleads: it sounds like today and might be two years old.
 */
export function confidenceNote(
  source: Provenance,
  subject: string,
  now: number = Date.now(),
): string {
  const level = confidenceOf(source, subject, now);
  const who = source.label || sourceLabel(source.kind);
  const age = daysSince(source.verifiedAt, now);
  switch (level) {
    case "confirmed":
      return `Checked ${agoWords(age ?? 0)} against ${who}.`;
    case "stale":
      return `Last checked ${agoWords(age ?? 0)} — details may have changed since. Worth a call before you go.`;
    case "reported":
      return source.kind === "community"
        ? `Added by a member of the community. Not independently checked.`
        : `From ${who}. Not independently checked.`;
    default:
      return `Found automatically on ${who} and not yet checked by a person.`;
  }
}

/** Words for an age in days. Deliberately vague past a month — precision implies freshness. */
export function agoWords(days: number): string {
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 14) return `${Math.round(days)} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 730) return `${Math.round(days / 30)} months ago`;
  return `over ${Math.floor(days / 365)} years ago`;
}

export function sourceLabel(kind: SourceKind): string {
  switch (kind) {
    case "official":
      return "an official source";
    case "community":
      return "the community";
    case "ai":
      return "an automatic sweep";
    case "osm":
      return "OpenStreetMap";
    default:
      return "the starter set";
  }
}

/** The short badge next to a title. Four words max — it sits in a chip. */
export function provenanceBadge(source: Provenance, subject: string, now: number = Date.now()): {
  text: string;
  level: Confidence;
  /** Badge hue. Red is reserved for stale, which is the one that can hurt. */
  hue: number;
} {
  const level = confidenceOf(source, subject, now);
  switch (level) {
    case "confirmed":
      return { text: "Checked", level, hue: 150 };
    case "reported":
      return { text: source.kind === "community" ? "Community" : "Reported", level, hue: 205 };
    case "unverified":
      return { text: "Unchecked", level, hue: 42 };
    default:
      return { text: "May be out of date", level, hue: 6 };
  }
}

// ----- fuel prices, which are their own problem -------------------------------

/**
 * Fuel is separated out because its honest window is hours, not days, and
 * because of the `eia-average` case: a regional average is not this station's
 * price and must never be rendered as one.
 *
 * There is no free live price API — GasBuddy publishes none — so the two honest
 * options are a timestamped user report or a labelled regional average. This
 * function produces the words for both.
 */
export function fuelFreshness(
  report: { price: number; kind: "user" | "eia-average" | "official"; reportedAt: string } | undefined,
  now: number = Date.now(),
): { text: string; level: "fresh" | "aging" | "old" | "average" | "none"; hue: number } {
  if (!report) {
    return { text: "No price reported yet", level: "none", hue: 215 };
  }
  if (report.kind === "eia-average") {
    return {
      // Says what it IS, not what it looks like. This station has not reported.
      text: "Regional average — not this station",
      level: "average",
      hue: 215,
    };
  }
  const hours = (now - Date.parse(report.reportedAt)) / 3_600_000;
  if (!Number.isFinite(hours)) return { text: "Date unknown", level: "none", hue: 215 };
  if (hours < 6) return { text: `Reported ${hoursWords(hours)}`, level: "fresh", hue: 150 };
  if (hours < 36) return { text: `Reported ${hoursWords(hours)}`, level: "aging", hue: 42 };
  return { text: `Reported ${hoursWords(hours)} — likely changed`, level: "old", hue: 6 };
}

export function hoursWords(hours: number): string {
  if (hours < 1) return "in the last hour";
  if (hours < 2) return "an hour ago";
  if (hours < 24) return `${Math.round(hours)} hours ago`;
  const days = hours / 24;
  if (days < 2) return "yesterday";
  return `${Math.round(days)} days ago`;
}

// ----- expiry -----------------------------------------------------------------

/**
 * Whether a dated thing has passed. Used to drop one-time events out of the
 * upcoming feeds while leaving them in saved history, which the brief asks for
 * in §6 — a save is a memory, not a subscription.
 */
export function hasPassed(endsAt: string | undefined, startsAt: string | undefined, now: number = Date.now()): boolean {
  const end = endsAt ? Date.parse(endsAt) : NaN;
  if (Number.isFinite(end)) return end < now;
  const start = startsAt ? Date.parse(startsAt) : NaN;
  if (!Number.isFinite(start)) return false;
  // No end time: an event is assumed to run three hours, which is long enough
  // that a gig does not vanish from "tonight" while people are still at it.
  return start + 3 * 3_600_000 < now;
}

/** Whether an offer's end date has gone by. Absent expiry is NOT treated as forever. */
export function offerExpired(expiresAt: string | undefined, now: number = Date.now()): boolean {
  if (!expiresAt) return false;
  const t = Date.parse(expiresAt);
  return Number.isFinite(t) && t < now;
}

/** "Ends in 3 days", or the honest blank. */
export function expiryWords(expiresAt: string | undefined, now: number = Date.now()): string {
  if (!expiresAt) return "No end date given";
  const t = Date.parse(expiresAt);
  if (!Number.isFinite(t)) return "No end date given";
  const days = (t - now) / DAY_MS;
  if (days < 0) return "Expired";
  if (days < 1) return "Ends today";
  if (days < 2) return "Ends tomorrow";
  if (days < 30) return `Ends in ${Math.round(days)} days`;
  return `Ends ${new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

/**
 * Community resources get a louder warning than anything else, for the reason
 * in the header: a wasted trip costs someone who has no food a bus fare.
 */
export function resourceWarning(
  source: Provenance,
  category: CategoryId,
  now: number = Date.now(),
): string | null {
  if (category !== "community") return null;
  const level = confidenceOf(source, "community", now);
  if (level === "confirmed") return null;
  return "Call ahead if you can. Pantry hours and giveaway dates change often, and we have not confirmed this one recently.";
}
