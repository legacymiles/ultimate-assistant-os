// ---------------------------------------------------------------------------
// Event Scout — the pure half.
//
// Turning somebody else's event into one of ours is all judgement and no I/O:
// which source kind it counts as, whether an RRULE means "every Saturday" or
// "the first Saturday of the month", what to call the schedule in words, and
// whether the thing has already finished. Every one of those is a decision the
// app can get wrong in a way a person notices, so every one of them is tested
// here rather than buried in a fetch.
//
// The network half lives in server/eventScout.ts.
// ---------------------------------------------------------------------------

import type { CategoryId, Price, Recurrence, SourceKind } from "./types";

/** What a scouted event looks like before it becomes a row. */
export interface ScoutedEvent {
  title: string;
  description: string;
  startsAt?: string;
  endsAt?: string;
  venueName: string;
  city: string;
  state: string;
  address: string;
  coords?: { lat: number; lng: number };
  url: string;
  imageUrl?: string;
  price: Price;
  recurrence: Recurrence;
  scheduleNote: string;
  organizer: string;
  sourceKind: SourceKind;
  sourceLabel: string;
  sourceUrl: string;
  externalId: string;
  category: CategoryId;
}

/**
 * What kind of source a scouted event came from, in the spec's three words.
 *
 * The rule the whole provenance system turns on: a calendar a venue publishes
 * about ITSELF is official, because the organisation that runs the thing is
 * the one saying it is on. A ticket seller listing it is official too — they
 * take the money. Anything a model found by reading around is `ai`, however
 * confident it sounded, and a person typing it in is `community`.
 */
export function scoutSourceKind(sourceId: string): SourceKind {
  if (sourceId === "ticketmaster") return "official";
  // Friends Night Out labels every published calendar "feed"; our own
  // discovered ones carry the url after it.
  if (sourceId === "feed" || sourceId.startsWith("feed:") || sourceId === "feeds" || sourceId === "organizers") {
    return "official";
  }
  if (sourceId === "overpass" || sourceId.startsWith("osm")) return "osm";
  if (sourceId === "community") return "community";
  return "ai";
}

const DAYS: Record<string, string> = {
  MO: "Mondays",
  TU: "Tuesdays",
  WE: "Wednesdays",
  TH: "Thursdays",
  FR: "Fridays",
  SA: "Saturdays",
  SU: "Sundays",
};

const ORDINALS: Record<string, string> = {
  "1": "First",
  "2": "Second",
  "3": "Third",
  "4": "Fourth",
  "-1": "Last",
};

/**
 * An iCalendar RRULE in the words the Happening now list shows.
 *
 * Why not just render the next date: a weekly story time shown as "Saturday 20
 * December" reads as a one-off, so somebody who misses it thinks they have
 * missed it for good. The spec asks for recurring events with their individual
 * occurrences, and this is the half a person reads.
 *
 * Returns `null` when the rule says nothing useful, so the caller can fall back
 * to the plain date rather than printing a half-sentence.
 */
export function readRrule(rrule: string | undefined): { recurrence: Recurrence; note: string } | null {
  if (!rrule) return null;
  const parts = new Map<string, string>();
  for (const bit of rrule.replace(/^RRULE:/i, "").split(";")) {
    const [k, v] = bit.split("=");
    if (k && v) parts.set(k.trim().toUpperCase(), v.trim().toUpperCase());
  }
  const freq = parts.get("FREQ");
  if (!freq) return null;

  const byDay = (parts.get("BYDAY") ?? "").split(",").filter(Boolean);
  const until = parts.get("UNTIL");
  const tail = until ? ` until ${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}` : "";

  if (freq === "WEEKLY") {
    const interval = Number(parts.get("INTERVAL") ?? "1");
    const names = byDay.map((d) => DAYS[d.slice(-2)]).filter(Boolean);
    const when = names.length > 0 ? names.join(" and ") : "Every week";
    if (interval > 1) return { recurrence: "weekly", note: `Every ${interval} weeks${names.length ? `, ${names.join(" and ")}` : ""}${tail}` };
    return { recurrence: "weekly", note: `${when}${tail}` };
  }

  if (freq === "MONTHLY") {
    // BYDAY on a monthly rule carries an ordinal: "1SA" is the first Saturday.
    const first = byDay[0] ?? "";
    const m = first.match(/^(-?\d)([A-Z]{2})$/);
    if (m && DAYS[m[2]] && ORDINALS[m[1]]) {
      return { recurrence: "monthly", note: `${ORDINALS[m[1]]} ${DAYS[m[2]].replace(/s$/, "")} of the month${tail}` };
    }
    const byMonthDay = parts.get("BYMONTHDAY");
    if (byMonthDay) return { recurrence: "monthly", note: `Day ${byMonthDay} of each month${tail}` };
    return { recurrence: "monthly", note: `Every month${tail}` };
  }

  if (freq === "DAILY") {
    const names = byDay.map((d) => DAYS[d.slice(-2)]).filter(Boolean);
    if (names.length > 0 && names.length < 7) return { recurrence: "weekly", note: `${names.join(", ")}${tail}` };
    return { recurrence: "ongoing", note: `Every day${tail}` };
  }

  if (freq === "YEARLY") return { recurrence: "seasonal", note: `Once a year${tail}` };
  return null;
}

/**
 * Has this already happened?
 *
 * A recurring event never expires on its start date — that is the whole point
 * of a recurrence — so only a one-off with a finished end time counts. An event
 * with no date at all ("ongoing", "most weekdays") is never expired either:
 * guessing it is over hides a thing that is still running.
 */
export function hasFinished(
  ev: { recurrence: Recurrence; startsAt?: string; endsAt?: string },
  now: Date = new Date(),
): boolean {
  if (ev.recurrence !== "once" && ev.recurrence !== "limited") return false;
  const end = ev.endsAt || ev.startsAt;
  if (!end) return false;
  const t = Date.parse(end);
  if (!Number.isFinite(t)) return false;
  // A start time with no end gets the rest of its day: a 7pm gig is not over
  // at 7:01, and dropping it off the list mid-event is worse than keeping it.
  const grace = ev.endsAt ? 0 : 6 * 60 * 60 * 1000;
  return t + grace < now.getTime();
}

/**
 * Should the scout keep this one?
 *
 * Deliberately strict about two things a real sweep produces constantly: an
 * event with no title worth reading, and one whose date is so far out it is a
 * placeholder rather than a plan.
 */
export function worthKeeping(
  ev: { title?: string; startsAt?: string; endsAt?: string; recurrence?: Recurrence },
  now: Date = new Date(),
  horizonDays = 180,
): boolean {
  const title = (ev.title ?? "").trim();
  if (title.length < 3) return false;
  if (/^(untitled|event|tbd|tba|test)$/i.test(title)) return false;
  if (!ev.startsAt) return true; // "ongoing" and "most weekdays" have no date
  const t = Date.parse(ev.startsAt);
  if (!Number.isFinite(t)) return true;
  if (t > now.getTime() + horizonDays * 24 * 60 * 60 * 1000) return false;
  // A one-off that already happened is not an event anybody can go to, and on
  // a plain RSS feed it is usually not an event at all: the first real sweep
  // brought back eighteen museum PRESS RELEASES — "AMA Mourns the Passing
  // of…" — because a blog post has a date and a title just like a listing
  // does. Requiring the date to still be ahead is what tells them apart, and
  // it costs nothing: a recurring event has no single date to be past.
  const recurrence = ev.recurrence ?? "once";
  if ((recurrence === "once" || recurrence === "limited") && hasFinished({ recurrence, startsAt: ev.startsAt, endsAt: ev.endsAt }, now)) {
    return false;
  }
  return true;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  rsquo: "\u2019",
  lsquo: "\u2018",
  ldquo: "\u201c",
  rdquo: "\u201d",
};

/**
 * HTML entities as the characters they stand for.
 *
 * Feeds are full of them — `&#8220;Saved by the Bell&#8221;` arrived on the
 * first sweep — and a title with raw entities in it reads as broken software
 * to the person looking at it, whoever's fault it actually is.
 */
export function decodeEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => safeChar(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => safeChar(Number(dec)))
    .replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m);
}

function safeChar(code: number): string {
  if (!Number.isFinite(code) || code < 32 || code > 0x10ffff) return "";
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

/** Longest-standing lesson from the feeds: titles arrive SHOUTING or padded. */
export function tidyTitle(raw: string): string {
  let s = decodeEntities(raw).replace(/\s+/g, " ").trim();
  // Strip a leading date the feed baked into the title.
  s = s.replace(/^\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?\s*[-–:]\s*/, "");
  const letters = s.replace(/[^A-Za-z]/g, "");
  if (letters.length > 6 && letters === letters.toUpperCase()) {
    s = s
      .toLowerCase()
      .replace(/(^|[\s(["'])([a-z])/g, (_m, pre: string, ch: string) => pre + ch.toUpperCase());
  }
  return s.slice(0, 160);
}
