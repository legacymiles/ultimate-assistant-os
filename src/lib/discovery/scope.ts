// ---------------------------------------------------------------------------
// Where and when — the filters that keep the feed usable.
//
// The brief states the problem precisely in §6: "A user in Ohio should not see
// California events dominating their normal feed. However, California
// discoveries must remain saved and accessible."
//
// That is two different reads over one set of rows, and the distinction is the
// whole design here:
//
//   FEED reads are scoped. Default `near`, which is the home point plus the
//   saved radius. California is excluded.
//
//   LIBRARY reads are not. Scope `anywhere` is a first-class option and a save
//   is never hidden by it — only re-ordered, nearest first.
//
// So a scope narrows what is DISCOVERED, never what is OWNED. Getting that
// backwards is how an app loses somebody's saved trip.
//
// Geography comes from Friends Night Out (src/lib/friends-night-out/geo.ts)
// rather than being written again: the haversine, the bounding box and the
// browser's position prompt are already there and already tested.
//
// Pure. Fully tested in scope.test.ts.
// ---------------------------------------------------------------------------

import { distanceMi as fnoDistanceMi } from "@/lib/friends-night-out/geo";
import type { Coords } from "./types";

/**
 * Friends Night Out names the second axis `lon`; this app, its database columns
 * and Leaflet all name it `lng`. Rather than rename a field across a working
 * app, the two meet here — the single place the conversion happens.
 *
 * This was a real bug, not a theoretical one: passing `{lat, lng}` straight to
 * the FNO helper returns NaN silently, every distance comparison then reads
 * false, and the whole radius filter quietly passes nothing.
 */
function distanceMi(a: Coords, b: Coords): number {
  return fnoDistanceMi({ lat: a.lat, lon: a.lng }, { lat: b.lat, lon: b.lng });
}

// ----- location ---------------------------------------------------------------

export type LocationScopeId =
  | "near"
  | "city"
  | "mi10"
  | "mi25"
  | "mi50"
  | "mi100"
  | "saved"
  | "travel"
  | "place"
  | "anywhere";

export interface LocationScope {
  id: LocationScopeId;
  label: string;
  /** Radius in miles, when the scope is a radius. */
  radiusMi?: number;
  /** For `place`: the city/state/country being browsed. */
  city?: string;
  state?: string;
  country?: string;
  /** For `travel`: the destination being planned for. */
  destinationId?: string;
}

export const LOCATION_SCOPES: { id: LocationScopeId; label: string; radiusMi?: number }[] = [
  { id: "near", label: "Near me" },
  { id: "city", label: "My city" },
  { id: "mi10", label: "Within 10 miles", radiusMi: 10 },
  { id: "mi25", label: "Within 25 miles", radiusMi: 25 },
  { id: "mi50", label: "Within 50 miles", radiusMi: 50 },
  { id: "mi100", label: "Within 100 miles", radiusMi: 100 },
  { id: "saved", label: "Anywhere I've saved" },
  { id: "travel", label: "My travel destinations" },
  { id: "anywhere", label: "Anywhere" },
];

/**
 * The scope that can actually be answered, given what we know about where the
 * person is.
 *
 * A distance band with no point to measure from filters everything away, so a
 * first-time visitor who has not shared a location — the most common visitor
 * there is — got "0 things near you" and an empty screen on the feed, the
 * deals tab and the events list. Found live, on all three.
 *
 * Widening to "anywhere" is the honest answer: we are not pretending to know
 * what is near them, we are showing everything until they say where they are.
 * The screen still carries the location ask.
 */
export function effectiveScopeId(
  wanted: LocationScopeId,
  origin: Coords | null,
  homeCity?: string,
): LocationScopeId {
  if (wanted === "city") return homeCity ? "city" : "anywhere";
  if (!NEEDS_POINT.has(wanted)) return wanted;
  return origin ? wanted : "anywhere";
}

/** The bands that are meaningless without a point to measure from. */
const NEEDS_POINT: ReadonlySet<LocationScopeId> = new Set<LocationScopeId>(["near", "mi10", "mi25", "mi50", "mi100"]);

/** The scope object for an id, ready to hand to `applyScope`. */
export function scopeFor(id: LocationScopeId): LocationScope {
  const preset = LOCATION_SCOPES.find((s) => s.id === id);
  return { id, label: preset?.label ?? "Near me", radiusMi: preset?.radiusMi };
}

export function radiusOf(scope: LocationScope, fallbackMi: number): number | null {
  if (scope.radiusMi) return scope.radiusMi;
  switch (scope.id) {
    case "near":
      return fallbackMi;
    case "city":
    case "saved":
    case "travel":
    case "place":
    case "anywhere":
      return null;
    default:
      return fallbackMi;
  }
}

/** Anything with a position and a town. Places, events, deals and stations all fit. */
export interface Locatable {
  coords?: Coords;
  city?: string;
  state?: string;
  country?: string;
}

/**
 * Does this row belong in this scope?
 *
 * The `anywhere` and `saved` scopes always return true — they are the library
 * reads, and a save is never hidden. Everything else is a radius or a town
 * match from the viewer's origin.
 *
 * A row with NO coordinates and no town is kept rather than dropped: a
 * community submission that has not been geocoded yet is still real, and
 * silently hiding it is worse than showing it with "location not confirmed".
 */
export function inLocationScope(
  row: Locatable,
  scope: LocationScope,
  origin: Coords | null,
  opts: { homeCity?: string; homeState?: string; defaultRadiusMi?: number } = {},
): boolean {
  if (scope.id === "anywhere" || scope.id === "saved" || scope.id === "travel") return true;

  if (scope.id === "city") {
    const city = (scope.city ?? opts.homeCity ?? "").trim().toLowerCase();
    const state = (scope.state ?? opts.homeState ?? "").trim().toLowerCase();
    if (!city) return true;
    const rowCity = (row.city ?? "").trim().toLowerCase();
    if (!rowCity) return true; // not yet geocoded — see header
    return rowCity === city && (!state || (row.state ?? "").trim().toLowerCase() === state);
  }

  if (scope.id === "place") {
    const city = (scope.city ?? "").trim().toLowerCase();
    const state = (scope.state ?? "").trim().toLowerCase();
    const rowCity = (row.city ?? "").trim().toLowerCase();
    const rowState = (row.state ?? "").trim().toLowerCase();
    if (city) return rowCity === city && (!state || rowState === state);
    if (state) return rowState === state;
    return true;
  }

  const radius = radiusOf(scope, opts.defaultRadiusMi ?? 25);
  if (radius === null) return true;
  if (!origin) return true; // no location yet: show everything rather than nothing
  if (!row.coords) return true;
  return distanceMi(origin, row.coords) <= radius;
}

/** Miles from the viewer, or undefined when either end is unknown. */
export function distanceFrom(origin: Coords | null, row: Locatable): number | undefined {
  if (!origin || !row.coords) return undefined;
  return distanceMi(origin, row.coords);
}

// ----- time ---------------------------------------------------------------------

export type TimeScopeId =
  | "today"
  | "week"
  | "weekend"
  | "month"
  | "upcoming"
  | "recurring"
  | "undated"
  | "past";

export const TIME_SCOPES: { id: TimeScopeId; label: string }[] = [
  { id: "today", label: "Happening today" },
  { id: "weekend", label: "This weekend" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "upcoming", label: "Upcoming" },
  { id: "recurring", label: "Recurring" },
  { id: "undated", label: "No specific date" },
  { id: "past", label: "Past events" },
];

export interface TimeWindow {
  /** ms epoch, inclusive. */
  from: number;
  /** ms epoch, exclusive. Infinity for "upcoming". */
  to: number;
}

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * The window a time scope covers, in the viewer's own timezone.
 *
 * "This weekend" is the interesting one: on a Monday it means the Friday
 * coming, and on a Saturday it means today and tomorrow. Treating it as a
 * fixed Sat-Sun of the current week shows an empty list to anybody asking on
 * a Sunday night, which is exactly when people ask.
 */
export function timeWindow(scope: TimeScopeId, now: number = Date.now()): TimeWindow {
  const today = startOfDay(now);
  const DAY = 86_400_000;
  const dow = new Date(now).getDay(); // 0 Sun .. 6 Sat

  switch (scope) {
    case "today":
      return { from: today, to: today + DAY };
    case "week":
      return { from: today, to: today + 7 * DAY };
    case "weekend": {
      // Friday 17:00 to Monday 00:00. Already inside it? Start from now.
      if (dow === 0) return { from: today, to: today + DAY }; // Sunday: today only
      if (dow === 6) return { from: today, to: today + 2 * DAY }; // Saturday: today + Sunday
      if (dow === 5) return { from: today + 17 * 3_600_000, to: today + 3 * DAY };
      const daysToFri = 5 - dow;
      const fri = today + daysToFri * DAY;
      return { from: fri + 17 * 3_600_000, to: fri + 3 * DAY };
    }
    case "month":
      return { from: today, to: today + 31 * DAY };
    case "upcoming":
      return { from: today, to: Number.POSITIVE_INFINITY };
    case "past":
      return { from: Number.NEGATIVE_INFINITY, to: now };
    default:
      // recurring / undated are not windows; callers branch before this.
      return { from: Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY };
  }
}

/** Anything with a date, a schedule, or neither. */
export interface Timeable {
  startsAt?: string;
  endsAt?: string;
  recurrence?: string;
}

const RECURRING = new Set(["weekly", "monthly", "seasonal", "ongoing"]);

/**
 * Does this row belong in this time scope?
 *
 * The rule that matters: a PAST one-time event is excluded from every
 * forward-looking scope, so the upcoming feeds clean themselves, but it still
 * answers true for `past` so saved history keeps working. An ongoing activity
 * with no date answers true for every forward scope, because "the ice rink" is
 * a valid answer to "what's on this weekend".
 */
export function inTimeScope(row: Timeable, scope: TimeScopeId, now: number = Date.now()): boolean {
  const recurring = RECURRING.has(row.recurrence ?? "");
  const hasDate = Boolean(row.startsAt && Number.isFinite(Date.parse(row.startsAt)));

  if (scope === "recurring") return recurring;
  if (scope === "undated") return !hasDate && !recurring;

  if (scope === "past") {
    if (!hasDate) return false;
    const end = row.endsAt ? Date.parse(row.endsAt) : Date.parse(row.startsAt!) + 3 * 3_600_000;
    return end < now;
  }

  // Forward-looking scopes.
  const win = timeWindow(scope, now);
  if (recurring) return true; // always available, whatever the window
  if (!hasDate) return true; // an ongoing activity answers "what's on"

  const start = Date.parse(row.startsAt!);
  const end = row.endsAt ? Date.parse(row.endsAt) : start + 3 * 3_600_000;
  if (end < now) return false; // already over
  return start < win.to && end >= win.from;
}

// ----- the combined read -------------------------------------------------------

export interface ScopeRequest {
  location: LocationScope;
  time?: TimeScopeId;
  origin: Coords | null;
  homeCity?: string;
  homeState?: string;
  defaultRadiusMi?: number;
  now?: number;
}

/**
 * One filter for both axes, so no caller applies location and forgets time.
 *
 * Returns the rows that pass, each decorated with its distance, which every
 * card needs and nothing else is positioned to compute.
 */
export function applyScope<T extends Locatable & Timeable>(
  rows: T[],
  req: ScopeRequest,
): { row: T; distanceMi?: number }[] {
  const now = req.now ?? Date.now();
  const out: { row: T; distanceMi?: number }[] = [];
  for (const row of rows) {
    if (!inLocationScope(row, req.location, req.origin, req)) continue;
    if (req.time && !inTimeScope(row, req.time, now)) continue;
    out.push({ row, distanceMi: distanceFrom(req.origin, row) });
  }
  return out;
}

/**
 * The sentence shown above a scoped list, so the person always knows why
 * something is missing. An empty list with no explanation is the single most
 * common way a discovery app looks broken.
 */
export function scopeSummary(
  scope: LocationScope,
  time: TimeScopeId | undefined,
  opts: { homeCity?: string; count: number; hasOrigin: boolean },
): string {
  const where = (() => {
    switch (scope.id) {
      case "near":
        return opts.hasOrigin ? "near you" : "everywhere (location not set yet)";
      case "city":
        return opts.homeCity ? `in ${opts.homeCity}` : "in your city";
      case "place":
        return scope.city ? `in ${scope.city}` : scope.state ? `in ${scope.state}` : "there";
      case "saved":
        return "everywhere you've saved";
      case "travel":
        return "at your travel destinations";
      case "anywhere":
        return "anywhere";
      default:
        return `within ${scope.radiusMi} miles`;
    }
  })();
  const when = time ? ` ${(TIME_SCOPES.find((t) => t.id === time)?.label ?? "").toLowerCase()}` : "";
  return `${opts.count} ${opts.count === 1 ? "thing" : "things"}${when ? when : ""} ${where}`.replace(/\s+/g, " ");
}

/**
 * The first place in a geocode answer we can actually put the map on.
 *
 * Why this is a function and not two lines in the hook: the map route answers
 * `{ results: [...] }` and the hook was reading `{ center }`, so typing a town
 * failed every single time while the server was returning a perfect match.
 * A shape that only one caller knows is a shape nothing can test. Nominatim
 * also returns the odd result with no usable point, so the first row is not
 * always the one to take.
 */
export function firstUsablePlace<T extends { coords?: { lat: number; lng: number } | null }>(
  results: readonly T[] | null | undefined,
): T | null {
  if (!results) return null;
  for (const row of results) {
    const c = row.coords;
    if (!c) continue;
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) continue;
    if (Math.abs(c.lat) > 90 || Math.abs(c.lng) > 180) continue;
    return row;
  }
  return null;
}
