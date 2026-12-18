// ---------------------------------------------------------------------------
// Driving routes, and geocoding a typed place name.
//
// Both are free and keyless, and both can be unavailable, so both have an
// honest fallback rather than an error page:
//
//   OSRM        the public demo router. No key, no SLA. When it is down the
//               corridor falls back to the straight line, marked `exact:
//               false`, and the UI says the route is approximate.
//   Nominatim   OpenStreetMap's geocoder, for "Cincinnati, Ohio" → coordinates.
//               Rate limited and requires a descriptive User-Agent, so results
//               are cached and requests are serialised.
//
// Nominatim's usage policy asks for an identifying User-Agent. It gets the
// application's name and nothing about the person using it — never the owner's
// email or any account detail.
// ---------------------------------------------------------------------------

import "server-only";

import { osrmUrl, parseOsrm, straightLine, type RouteGeometry } from "../fuel";
import { recordHealth } from "./sources";
import type { Coords } from "../types";

const UA = "UltimateAssistantOS-Discovery/1.0 (local discovery app)";

// ----- routing ---------------------------------------------------------------

const routeCache = new Map<string, { route: RouteGeometry; at: number }>();
const ROUTE_TTL_MS = 30 * 60_000;

function routeKey(from: Coords, to: Coords): string {
  const r = (n: number) => n.toFixed(3);
  return `${r(from.lat)},${r(from.lng)}>${r(to.lat)},${r(to.lng)}`;
}

/**
 * The driving route, or the straight line.
 *
 * Never throws: a journey the router cannot describe is still a journey, and
 * refusing to plan it would be a dead end (checklist rule A). The `exact` flag
 * is what the UI reads to decide whether to promise anything about the geometry.
 */
export async function drivingRoute(from: Coords, to: Coords): Promise<RouteGeometry> {
  const key = routeKey(from, to);
  const cached = routeCache.get(key);
  if (cached && Date.now() - cached.at < ROUTE_TTL_MS) return cached.route;

  try {
    const res = await fetch(osrmUrl(from, to), {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = parseOsrm(await res.json());
    if (!parsed) throw new Error("unrecognised answer");
    routeCache.set(key, { route: parsed, at: Date.now() });
    await recordHealth({ id: "osrm", label: "OSRM routing", ok: true, reason: "", lastCount: 1, lastError: "" });
    return parsed;
  } catch (err) {
    await recordHealth({
      id: "osrm",
      label: "OSRM routing",
      ok: false,
      reason: "Using straight-line corridor instead",
      lastCount: 0,
      lastError: err instanceof Error ? err.message : String(err),
    });
    return straightLine(from, to);
  }
}

// ----- geocoding ----------------------------------------------------------------

export interface GeoResult {
  label: string;
  coords: Coords;
  city: string;
  state: string;
  country: string;
}

const geoCache = new Map<string, { results: GeoResult[]; at: number }>();
const GEO_TTL_MS = 24 * 3_600_000;

/** Serialised: Nominatim asks for no more than one request a second. */
let geoChain: Promise<unknown> = Promise.resolve();

function queue<T>(task: () => Promise<T>): Promise<T> {
  const next = geoChain.then(task, task);
  geoChain = next.then(
    () => new Promise((r) => setTimeout(r, 1100)),
    () => new Promise((r) => setTimeout(r, 1100)),
  );
  return next;
}

/**
 * "Cincinnati, Ohio" → coordinates, so a destination can be typed rather than
 * dropped on the map.
 *
 * Returns an empty list rather than throwing. A search that finds nothing shows
 * "No place by that name" and the map stays where it was.
 */
export async function geocode(query: string, limit = 5): Promise<GeoResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const key = `${q.toLowerCase()}|${limit}`;
  const cached = geoCache.get(key);
  if (cached && Date.now() - cached.at < GEO_TTL_MS) return cached.results;

  try {
    const results = await queue(async () => {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("q", q);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("limit", String(limit));

      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        display_name?: string;
        lat?: string;
        lon?: string;
        address?: Record<string, string>;
      }[];

      return json
        .map((r) => {
          const lat = Number(r.lat);
          const lng = Number(r.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          const a = r.address ?? {};
          return {
            label: r.display_name ?? q,
            coords: { lat, lng },
            city: a.city ?? a.town ?? a.village ?? a.hamlet ?? a.county ?? "",
            state: a.state ?? "",
            country: a.country_code?.toUpperCase() ?? "US",
          } satisfies GeoResult;
        })
        .filter((r): r is GeoResult => r !== null);
    });

    geoCache.set(key, { results, at: Date.now() });
    return results;
  } catch (err) {
    console.error("[discovery] geocode failed:", err);
    return [];
  }
}

/** The first match, or null. Used where a route needs one point, not a list. */
export async function geocodeOne(query: string): Promise<GeoResult | null> {
  const [first] = await geocode(query, 1);
  return first ?? null;
}

/**
 * Coordinates → a town name, best effort.
 *
 * Used to fill `city`/`state` on a community submission so the location scopes
 * work on it. A failure here is not an error: the row saves without a town and
 * the scope filters keep it visible rather than hiding it.
 */
export async function reverseGeocode(coords: Coords): Promise<{ city: string; state: string; address: string } | null> {
  try {
    return await queue(async () => {
      const url = new URL("https://nominatim.openstreetmap.org/reverse");
      url.searchParams.set("lat", String(coords.lat));
      url.searchParams.set("lon", String(coords.lng));
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("addressdetails", "1");

      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as { address?: Record<string, string> };
      const a = json.address ?? {};
      return {
        city: a.city ?? a.town ?? a.village ?? a.hamlet ?? a.county ?? "",
        state: a.state ?? "",
        address: [a.house_number, a.road].filter(Boolean).join(" "),
      };
    });
  } catch {
    return null;
  }
}
