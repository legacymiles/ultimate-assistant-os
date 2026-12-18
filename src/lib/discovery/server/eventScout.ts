// ---------------------------------------------------------------------------
// Event Scout — the network half.
//
// The spec asks for events found automatically "from permitted public sources".
// This does NOT go and scrape event sites. It uses the two doors that are open
// by invitation:
//
//   1. **Calendars that venues publish for exactly this purpose.** A library,
//      a metro park, a church, a brewery, a university — thousands of them ship
//      an .ics or an events REST endpoint precisely so other software can read
//      it. Friends Night Out already finds those (discoverFeeds walks the
//      institutions OpenStreetMap knows about in an area and probes each site
//      for a published calendar) and already parses them (fetchFeeds).
//
//   2. **Ticketmaster's Discovery API**, with the owner's free key.
//
// Everything here is reuse. Writing a second iCal parser, a second RRULE
// reader, a second geohash and a second set of adapters next to Friends Night
// Out's working ones would be the duplication §16 of the brief forbids — and
// would be the version with the bugs, because theirs has been run against real
// feeds for months.
//
// What this file adds on top is Discovery's own half: provenance in the three
// words the spec names, our dedupe, our categories, and the honest refusal to
// mark anything confirmed.
// ---------------------------------------------------------------------------

import { fetchFeeds } from "@/lib/friends-night-out/sources/feeds";
import { discoverFeeds } from "@/lib/friends-night-out/sources/discover";
import { fetchTicketmaster } from "@/lib/friends-night-out/sources/ticketmaster";
import type { FeedKind, RawEvent, SearchCtx } from "@/lib/friends-night-out/types";

import { eventKey } from "../dedupe";
import { classifyOffline } from "../classify";
import { decodeEntities, hasFinished, readRrule, scoutSourceKind, tidyTitle, worthKeeping } from "../eventScout";
import type { CategoryId, Coords, DiscoveryEvent, Recurrence } from "../types";
import { eventRow } from "./repo";
import { T } from "./store";
import { recordHealth } from "./sources";

/** A feed the owner saved, or one discovery found for this area. */
export interface ScoutFeed {
  id: string;
  label: string;
  url: string;
  /** Friends Night Out's own feed kinds; "auto" lets its parser sniff. */
  kind: FeedKind;
}

export interface ScoutResult {
  found: number;
  kept: number;
  bySource: { id: string; label: string; found: number; error: string }[];
  feedsDiscovered: number;
  note: string;
}

const HORIZON_DAYS = 120;
/** Politeness: a scout run is a lot of other people's bandwidth. */
const MAX_FEEDS = 25;

/**
 * Sweep an area for events and file what comes back.
 *
 * Nothing it writes is ever marked verified. A calendar saying a thing is on is
 * strong evidence, not proof, and the rule the whole app rests on is that only
 * a person or a re-check sets verifiedAt.
 */
export async function scoutEvents(
  origin: Coords,
  radiusMi: number,
  opts: { feeds?: ScoutFeed[]; discover?: boolean; timeZone?: string } = {},
): Promise<ScoutResult> {
  const now = new Date();
  const to = new Date(now.getTime() + HORIZON_DAYS * 24 * 60 * 60 * 1000);
  const bySource: ScoutResult["bySource"] = [];

  // ---- 1. which calendars to read -----------------------------------------
  // Start from the ones a previous sweep already found. Discovery goes through
  // OpenStreetMap, which rate-limits, so a run that cannot discover anything
  // today must still be able to read the calendars found last week — otherwise
  // the second press of the button does nothing and looks broken.
  const remembered = await rememberedFeeds();
  let feeds: ScoutFeed[] = [...(opts.feeds ?? []), ...remembered.filter((r) => !(opts.feeds ?? []).some((f) => f.url === r.url))];
  let feedsDiscovered = 0;
  let discoveryError = "";
  if (opts.discover !== false && feeds.length < MAX_FEEDS) {
    try {
      const found = await discoverFeeds({ lat: origin.lat, lon: origin.lng }, Math.min(radiusMi, 25));
      feedsDiscovered = found.length;
      for (const f of found) {
        if (feeds.length >= MAX_FEEDS) break;
        if (feeds.some((x) => x.url === f.url)) continue;
        feeds.push({
          id: `feed:${f.url}`,
          label: f.label || f.url,
          url: f.url,
          kind: f.kind,
        });
      }
      await saveFeeds(feeds);
      await recordHealth({
        id: "feed-discovery",
        label: "Finding published calendars",
        ok: true,
        reason: "",
        lastCount: found.length,
        lastError: "",
      });
    } catch (err) {
      await recordHealth({
        id: "feed-discovery",
        label: "Finding published calendars",
        ok: false,
        reason: "",
        lastCount: 0,
        lastError: plainly(err),
      });
      discoveryError = plainly(err);
      bySource.push({ id: "feed-discovery", label: "Finding published calendars", found: 0, error: discoveryError });
    }
  }
  feeds = feeds.slice(0, MAX_FEEDS);
  const reusedCount = feeds.length - feedsDiscovered;

  const ctx: SearchCtx = {
    lat: origin.lat,
    lon: origin.lng,
    radiusMi,
    from: now.toISOString(),
    to: to.toISOString(),
    feeds: feeds.map((f) => ({ id: f.id, label: f.label, url: f.url, kind: f.kind })),
    skipAiSweep: true,
    timeZone: opts.timeZone,
  };

  const raw: RawEvent[] = [];

  // ---- 2. the calendars ----------------------------------------------------
  if (feeds.length > 0) {
    try {
      const got = await fetchFeeds(ctx);
      raw.push(...got.events);
      bySource.push({ id: "feeds", label: `${feeds.length} published calendars`, found: got.events.length, error: "" });
      await recordHealth({
        id: "feeds",
        label: "Published calendars",
        ok: got.errors.length < feeds.length,
        reason: "",
        lastCount: got.events.length,
        lastError: got.errors.length ? `${got.errors.length} of ${feeds.length} did not answer` : "",
      });
    } catch (err) {
      bySource.push({ id: "feeds", label: "Published calendars", found: 0, error: message(err) });
    }
  }

  // ---- 3. Ticketmaster, when the owner has added the free key --------------
  if (process.env.TICKETMASTER_API_KEY) {
    try {
      const got = await fetchTicketmaster(ctx);
      raw.push(...got);
      bySource.push({ id: "ticketmaster", label: "Ticketmaster", found: got.length, error: "" });
      await recordHealth({ id: "ticketmaster", label: "Ticketmaster", ok: true, reason: "", lastCount: got.length, lastError: "" });
    } catch (err) {
      bySource.push({ id: "ticketmaster", label: "Ticketmaster", found: 0, error: message(err) });
      await recordHealth({ id: "ticketmaster", label: "Ticketmaster", ok: false, reason: "", lastCount: 0, lastError: message(err) });
    }
  } else {
    bySource.push({
      id: "ticketmaster",
      label: "Ticketmaster",
      found: 0,
      error: "needs TICKETMASTER_API_KEY — free at developer.ticketmaster.com",
    });
  }

  // ---- 4. ours now ---------------------------------------------------------
  const byKey = new Map<string, DiscoveryEvent>();
  for (const r of raw) {
    const ev = toDiscoveryEvent(r, now);
    if (!ev) continue;
    // Same thing from two calendars: keep the first, which is the one with the
    // earlier source in this list — a venue's own feed before a ticket seller.
    if (byKey.has(ev.canonicalKey)) continue;
    byKey.set(ev.canonicalKey, ev);
  }

  const kept = [...byKey.values()];
  if (kept.length > 0) await T.events.upsertMany(kept.map(eventRow));

  return {
    found: raw.length,
    kept: kept.length,
    bySource,
    feedsDiscovered,
    note: noteFor(kept.length, raw.length, feeds.length, Boolean(process.env.TICKETMASTER_API_KEY), reusedCount, discoveryError),
  };
}

function noteFor(
  kept: number,
  found: number,
  feedCount: number,
  hasTm: boolean,
  reused = 0,
  discoveryError = "",
): string {
  if (found === 0 && feedCount === 0) {
    // "Nothing there" and "the lookup broke" are different answers, and saying
    // the first when the second happened is exactly the kind of confident
    // wrongness this app is not allowed to produce.
    if (discoveryError) {
      return `Could not look for calendars just now: ${discoveryError} Nothing was filed, and nothing was lost — press it again shortly.`;
    }
    return "No published calendars found around there yet. The scout reads calendars that venues publish themselves — libraries, parks, churches, breweries, universities — so a thinly mapped area has little for it to read.";
  }
  if (found === 0) {
    return `Read ${feedCount} published calendar${feedCount === 1 ? "" : "s"} and none of them had anything in the next four months.`;
  }
  const tail = hasTm ? "" : " Ticketmaster is off: its key is free at developer.ticketmaster.com and it adds every ticketed show.";
  const reusedNote = reused > 0 ? ` ${reused} of those ${reused === 1 ? "was" : "were"} found on an earlier sweep.` : "";
  return `${kept} event${kept === 1 ? "" : "s"} filed from ${found} found across ${feedCount} published calendar${feedCount === 1 ? "" : "s"}. Every one is listed as found automatically and none is marked confirmed — somebody still has to check them.${reusedNote}${tail}`;
}

/**
 * Somebody else's event → ours, or null when it is not worth a row.
 *
 * Exported for the tests, which is the point: the mapping is where provenance,
 * recurrence and expiry are decided, and all three are things the UI states as
 * fact to a person deciding whether to drive somewhere.
 */
export function toDiscoveryEvent(r: RawEvent, now: Date = new Date()): DiscoveryEvent | null {
  const title = tidyTitle(r.title ?? "");
  const rule = readRrule(r.rrule);
  const recurrence: Recurrence = rule?.recurrence ?? "once";
  if (!worthKeeping({ title, startsAt: r.startsAt, endsAt: r.endsAt, recurrence }, now, HORIZON_DAYS)) return null;

  const coords =
    typeof r.venue?.lat === "number" && typeof r.venue?.lon === "number"
      ? { lat: r.venue.lat, lng: r.venue.lon }
      : undefined;

  const description = decodeEntities(r.description ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
  const classified = classifyOffline(
    { name: title, description, tags: [r.category ?? ""].filter(Boolean) },
    { kindHint: "event" },
  );

  const city = cityFrom(r.venue?.address ?? "");
  // eventKey, not canonicalKey: the place key needs coordinates, and almost no
  // calendar publishes them, so every undated feed event was keying on 0,0 —
  // "Worship Night" at one church would have swallowed "Worship Night" at the
  // next one. eventKey falls back to a locality string, and the venue (then
  // the calendar's own name) is the one thing a feed always has.
  const key = eventKey(title, {
    startsAt: r.startsAt,
    scheduleNote: rule?.note,
    coords,
    city: city || r.venue?.name || r.source?.label || "",
  });
  const sourceKind = scoutSourceKind(r.source?.id ?? "");
  const stamp = now.toISOString();
  const expired = hasFinished({ recurrence, startsAt: r.startsAt, endsAt: r.endsAt }, now);

  return {
    // The canonical key is in the id on purpose. Without it, a feed that gives
    // every item the same page link (plenty do) collapses a whole calendar
    // into one row — 83 events became 18 the first time this ran.
    id: `scout_${hash(`${r.source?.id ?? ""}|${r.uid ?? r.url ?? ""}|${key}`)}`,
    canonicalKey: key,
    title,
    description,
    category: (classified.category ?? "community") as CategoryId,
    venueName: r.venue?.name ?? "",
    where: {
      address: r.venue?.address ?? "",
      city,
      state: "",
      country: "US",
    },
    coords,
    recurrence,
    // Words, not a date, for anything repeating — the single thing that stops a
    // weekly story time reading as a one-off somebody has already missed.
    scheduleNote: rule?.note ?? "",
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    price: r.price ?? { tier: "unknown" },
    adultOnly: classified.adultOnly,
    ageNote: "",
    registrationUrl: r.url ?? "",
    organizer: r.source?.label ?? "",
    photoUrl: r.imageUrl,
    tags: classified.tags,
    source: {
      kind: sourceKind,
      url: r.source?.url ?? r.url ?? "",
      label: r.source?.label ?? "Found automatically",
      // Never set. A calendar is evidence, not a confirmation; only a person
      // or a re-check writes verifiedAt, and the UI reads the difference.
    },
    externalId: r.uid ?? r.source?.externalId ?? "",
    expired,
    saveCount: 0,
    likeCount: 0,
    removed: false,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

/** The town out of a one-line address, best effort. Blank beats a wrong guess. */
function cityFrom(address: string): string {
  const parts = address.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return "";
  // "123 Main St, Columbus, OH 43215" → Columbus
  const candidate = parts[parts.length - 2];
  if (!candidate || /\d/.test(candidate)) return "";
  return candidate;
}

/**
 * Calendars found on an earlier sweep.
 *
 * Kept in the sources table rather than a new one: they are source health in
 * every sense — a list of addresses that answered, with the label they gave.
 */
async function rememberedFeeds(): Promise<ScoutFeed[]> {
  try {
    const row = await T.sources.get(FEED_STORE_ID);
    const raw = row?.last_error;
    if (typeof raw !== "string" || !raw.startsWith("[")) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (f): f is ScoutFeed =>
        Boolean(f) && typeof (f as ScoutFeed).url === "string" && (f as ScoutFeed).url.startsWith("http"),
    );
  } catch {
    return [];
  }
}

async function saveFeeds(feeds: ScoutFeed[]): Promise<void> {
  try {
    await T.sources.upsert({
      id: FEED_STORE_ID,
      label: "Calendars found so far",
      ok: feeds.length > 0,
      reason: "",
      last_count: feeds.length,
      last_error: JSON.stringify(feeds.slice(0, MAX_FEEDS)),
      last_run_at: new Date().toISOString(),
    });
  } catch {
    // Remembering is an optimisation. A sweep that cannot save its list still
    // worked; the next one just has to look again.
  }
}

/**
 * An error in words somebody can act on.
 *
 * Overpass answers a rate limit with an XML error page, so the raw message is
 * `Unexpected token '<'` — true, and useless to the person reading the desk.
 */
export function plainly(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/Unexpected token '<'|is not valid JSON/i.test(raw)) {
    return "OpenStreetMap answered with an error page instead of data — usually its rate limit. Try again in a few minutes.";
  }
  if (/abort|timeout|ETIMEDOUT/i.test(raw)) return "That took too long to answer. Try again in a moment.";
  if (/ENOTFOUND|EAI_AGAIN|fetch failed/i.test(raw)) return "Could not reach it just now — check the connection.";
  return raw.slice(0, 160);
}

const FEED_STORE_ID = "scout-feeds";

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
