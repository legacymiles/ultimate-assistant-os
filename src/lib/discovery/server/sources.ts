// ---------------------------------------------------------------------------
// Where real listings come from.
//
// Every adapter here is free and keyless, or says plainly what key it wants.
// The Overpass transport — mirror rotation, hedged requests, per-query cache —
// is Friends Night Out's, reused rather than rewritten: it already solved the
// problem that a 25-mile sweep on a slow mirror took 144 seconds.
//
// WHAT EACH ONE IS GOOD FOR
//
//   OpenStreetMap  locations, names, brands, addresses. NOT opening hours,
//                  NOT prices — those are frequently years stale in OSM and
//                  presenting them as current is the dishonesty this app is
//                  built to avoid. So an OSM row arrives as `unverified`.
//   EIA            regional fuel averages. Real, free, official, and an
//                  AVERAGE — never a station's own price.
//   Ticketmaster   events, if TICKETMASTER_API_KEY is set. Friends Night Out
//                  already has the adapter; Discovery reuses it unchanged.
//
// Every sweep records its own health so the Sources panel can say "needs
// TICKETMASTER_API_KEY" rather than silently returning nothing.
// ---------------------------------------------------------------------------

import "server-only";

import { boundingBox } from "@/lib/friends-night-out/geo";
import { overpassQuery, type OverpassElement } from "@/lib/friends-night-out/sources/overpass";
import { canonicalKey } from "../dedupe";
import { classifyOffline } from "../classify";
import { T } from "./store";
import { placeRow, stationRow } from "./repo";
import type { CategoryId, Coords, Place, SourceHealth, Station } from "../types";

// ----- health ----------------------------------------------------------------

export async function recordHealth(health: Omit<SourceHealth, "lastRunAt"> & { lastRunAt?: string }): Promise<void> {
  try {
    await T.sources.upsert({
      id: health.id,
      label: health.label,
      ok: health.ok,
      reason: health.reason,
      last_run_at: health.lastRunAt ?? new Date().toISOString(),
      last_count: health.lastCount,
      last_error: health.lastError,
      updated_at: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[discovery] could not record source health:", err);
  }
}

export async function listHealth(): Promise<SourceHealth[]> {
  try {
    const rows = await T.sources.list({ limit: 50 });
    return rows.map((r) => ({
      id: String(r.id ?? ""),
      label: String(r.label ?? ""),
      ok: r.ok === true,
      reason: String(r.reason ?? ""),
      lastRunAt: typeof r.last_run_at === "string" ? r.last_run_at : undefined,
      lastCount: Number(r.last_count) || 0,
      lastError: String(r.last_error ?? ""),
    }));
  } catch {
    return [];
  }
}

/** What each adapter needs, checked without running it. */
export function sourceStatuses(): SourceHealth[] {
  const tm = Boolean(process.env.TICKETMASTER_API_KEY);
  const eia = Boolean(process.env.EIA_API_KEY);
  return [
    { id: "overpass", label: "OpenStreetMap", ok: true, reason: "Free, no key needed", lastCount: 0, lastError: "" },
    { id: "osrm", label: "OSRM routing", ok: true, reason: "Free public server, no key", lastCount: 0, lastError: "" },
    {
      id: "ticketmaster",
      label: "Ticketmaster",
      ok: tm,
      reason: tm ? "Key set" : "needs TICKETMASTER_API_KEY",
      lastCount: 0,
      lastError: "",
    },
    {
      id: "eia",
      label: "EIA fuel averages",
      ok: eia,
      reason: eia ? "Key set" : "needs EIA_API_KEY (free from eia.gov/opendata)",
      lastCount: 0,
      lastError: "",
    },
  ];
}

// ----- OpenStreetMap: places ------------------------------------------------------

/**
 * The OSM tags worth importing, mapped to our categories.
 *
 * Deliberately narrow. Importing every `amenity` turns the map into a wall of
 * post boxes and bus shelters, which is the "do not overwhelm the map with
 * hundreds of markers" failure the brief calls out directly.
 */
const PLACE_TAGS: { filter: string; category: CategoryId }[] = [
  { filter: 'node["amenity"="restaurant"]', category: "restaurant" },
  { filter: 'node["amenity"="cafe"]', category: "restaurant" },
  { filter: 'node["leisure"="park"]', category: "parks" },
  { filter: 'node["leisure"="nature_reserve"]', category: "parks" },
  { filter: 'node["tourism"="museum"]', category: "attraction" },
  { filter: 'node["tourism"="attraction"]', category: "attraction" },
  { filter: 'node["tourism"="zoo"]', category: "attraction" },
  { filter: 'node["leisure"="playground"]', category: "kids" },
  { filter: 'node["shop"="mall"]', category: "shopping" },
  { filter: 'node["shop"="second_hand"]', category: "shopping" },
  { filter: 'node["amenity"="place_of_worship"]', category: "church" },
  { filter: 'node["amenity"="social_facility"]', category: "community" },
  { filter: 'node["amenity"="bar"]', category: "nightlife" },
  { filter: 'node["amenity"="nightclub"]', category: "nightlife" },
];

/** Tags that mean adult-only, whatever the category says. */
const ADULT_TAGS = new Set(["bar", "nightclub", "casino", "stripclub", "adult_gaming_centre"]);

function elementCoords(el: OverpassElement): Coords | null {
  const lat = el.lat ?? el.center?.lat;
  const lon = el.lon ?? el.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat: lat as number, lng: lon as number };
}

function addressOf(tags: Record<string, string>): { address: string; city: string; state: string } {
  const house = tags["addr:housenumber"] ?? "";
  const street = tags["addr:street"] ?? "";
  return {
    address: [house, street].filter(Boolean).join(" "),
    city: tags["addr:city"] ?? "",
    state: tags["addr:state"] ?? "",
  };
}

/**
 * Sweep OpenStreetMap for places around a point.
 *
 * Arrives as `osm` provenance with no verifiedAt, so every imported row renders
 * as "Found automatically on OpenStreetMap and not yet checked by a person".
 * That is accurate and it is the point.
 */
export async function sweepPlaces(
  origin: Coords,
  radiusMi: number,
): Promise<{ places: Place[]; imported: number; error?: string }> {
  const box = boundingBox({ lat: origin.lat, lon: origin.lng }, Math.min(radiusMi, 25));
  const bbox = `${box.south},${box.west},${box.north},${box.east}`;
  const body = `[out:json][timeout:25];(${PLACE_TAGS.map((t) => `${t.filter}(${bbox});`).join("")});out center 400;`;

  try {
    const elements = await overpassQuery(body);
    const now = new Date().toISOString();
    const byKey = new Map<string, Place>();

    for (const el of elements) {
      const tags = el.tags ?? {};
      const name = tags.name?.trim();
      if (!name) continue; // an unnamed node is not a place anyone can visit
      const coords = elementCoords(el);
      if (!coords) continue;

      const rawCategory =
        PLACE_TAGS.find((t) => {
          const m = t.filter.match(/\["([^"]+)"="([^"]+)"\]/);
          return m ? tags[m[1]] === m[2] : false;
        })?.category ?? "other";

      const classified = classifyOffline({ name, rawCategory, tags: Object.values(tags).slice(0, 10) });
      const adultOnly =
        classified.adultOnly ||
        ADULT_TAGS.has(tags.amenity ?? "") ||
        tags["adult"] === "yes" ||
        tags["min_age"] !== undefined;

      const key = canonicalKey(name, coords);
      if (byKey.has(key)) continue;

      const where = addressOf(tags);
      byKey.set(key, {
        id: `osm_${el.type}_${el.id}`,
        canonicalKey: key,
        name,
        category: rawCategory as CategoryId,
        subcategory: tags.cuisine ?? "",
        description: "",
        where: { ...where, country: "US" },
        coords,
        phone: tags.phone ?? tags["contact:phone"] ?? "",
        website: tags.website ?? tags["contact:website"] ?? "",
        // OSM has no photos. A place shows its category mark until somebody
        // from the community adds a picture.
        photoUrl: undefined,
        // Deliberately NOT reading tags.fee or tags.opening_hours into a price:
        // those are routinely years stale. Unknown is the honest answer.
        price: { tier: "unknown" },
        adultOnly,
        tags: classified.tags,
        source: {
          kind: "osm",
          url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
          label: "OpenStreetMap",
        },
        externalId: `${el.type}/${el.id}`,
        saveCount: 0,
        likeCount: 0,
        removed: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    const places = [...byKey.values()];
    if (places.length > 0) await T.places.upsertMany(places.map(placeRow));
    await recordHealth({
      id: "overpass",
      label: "OpenStreetMap",
      ok: true,
      reason: "",
      lastCount: places.length,
      lastError: "",
    });
    return { places, imported: places.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await recordHealth({
      id: "overpass",
      label: "OpenStreetMap",
      ok: false,
      reason: "",
      lastCount: 0,
      lastError: message,
    });
    return { places: [], imported: 0, error: "OpenStreetMap could not be reached just now." };
  }
}

// ----- OpenStreetMap: fuel stations ------------------------------------------------

/**
 * Station LOCATIONS, which OSM is genuinely good at. Prices are never read from
 * here — see fuelPrices.ts for why there is no live price source at all.
 */
export async function sweepStations(
  origin: Coords,
  radiusMi: number,
): Promise<{ stations: Station[]; error?: string }> {
  const box = boundingBox({ lat: origin.lat, lon: origin.lng }, Math.min(radiusMi, 60));
  const bbox = `${box.south},${box.west},${box.north},${box.east}`;
  const body = `[out:json][timeout:25];(node["amenity"="fuel"](${bbox});way["amenity"="fuel"](${bbox}););out center 300;`;

  try {
    const elements = await overpassQuery(body);
    const byKey = new Map<string, Station>();

    for (const el of elements) {
      const tags = el.tags ?? {};
      const coords = elementCoords(el);
      if (!coords) continue;
      const brand = tags.brand ?? tags.operator ?? "";
      // A fuel station with no name is still a usable pin — unlike a place,
      // "the Shell on the corner" needs no name to be findable.
      const name = tags.name ?? brand ?? "Fuel station";
      const key = canonicalKey(`${name} ${brand}`, coords);
      if (byKey.has(key)) continue;
      const where = addressOf(tags);
      byKey.set(key, {
        id: `osm_fuel_${el.type}_${el.id}`,
        canonicalKey: key,
        name,
        brand,
        address: where.address,
        city: where.city,
        state: where.state,
        coords,
        source: {
          kind: "osm",
          url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
          label: "OpenStreetMap",
        },
        externalId: `${el.type}/${el.id}`,
        removed: false,
      });
    }

    const stations = [...byKey.values()];
    if (stations.length > 0) await T.stations.upsertMany(stations.map(stationRow));
    await recordHealth({
      id: "overpass",
      label: "OpenStreetMap",
      ok: true,
      reason: "",
      lastCount: stations.length,
      lastError: "",
    });
    return { stations };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { stations: [], error: `Could not reach OpenStreetMap: ${message}` };
  }
}
