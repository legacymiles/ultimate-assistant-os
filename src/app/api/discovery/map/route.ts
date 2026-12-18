// ---------------------------------------------------------------------------
// What the map draws, and searching for a place to point it at.
//
// GET  ?lat&lng&radius&mode[&time]  — markers inside a bounding box
// GET  ?q=cincinnati                — geocode, to move the map somewhere
// POST { action: "sweep" }          — import real listings from OpenStreetMap
//
// The marker read is deliberately capped and category-filtered server-side. The
// brief's instruction is explicit — "Do not overwhelm the map with hundreds of
// markers" — and a client that fetches everything and filters in the browser
// has already paid the cost by the time it decides what to hide.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import {
  caller,
  errorResponse,
  num,
  oneOf,
  readJson,
  requireUser,
  str,
} from "@/lib/discovery/server/access";
import { bootstrap, dealsNear, eventsNear, getProfile, placesNear } from "@/lib/discovery/server/repo";
import { sweepPlaces, sweepStations } from "@/lib/discovery/server/sources";
import { geocode } from "@/lib/discovery/server/routing";
import { T } from "@/lib/discovery/server/store";
import { stationFrom } from "@/lib/discovery/server/repo";
import { categoriesForMode, categoryHue, audienceAllows } from "@/lib/discovery/categories";
import { applyScope, type LocationScope, type TimeScopeId } from "@/lib/discovery/scope";
import { confidenceOf } from "@/lib/discovery/provenance";
import { boundingBox } from "@/lib/friends-night-out/geo";
import type { CategoryId } from "@/lib/discovery/types";

export const dynamic = "force-dynamic";

/** How many markers may reach the browser. Beyond this the map is unreadable. */
const MARKER_CAP = 240;

export async function GET(req: Request) {
  try {
    await bootstrap();
    const url = new URL(req.url);

    const q = str(url.searchParams.get("q"), 120);
    if (q) {
      const results = await geocode(q);
      return NextResponse.json({
        results,
        // An empty result is explained rather than left blank.
        message: results.length === 0 ? "No place by that name. Try a town and state, like “Dayton, Ohio”." : "",
      });
    }

    const lat = num(url.searchParams.get("lat"), -90, 90, NaN);
    const lng = num(url.searchParams.get("lng"), -180, 180, NaN);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: "The map needs a point to look at." }, { status: 400 });
    }

    const radiusMi = num(url.searchParams.get("radius"), 1, 200, 25);
    const mode = str(url.searchParams.get("mode"), 30) || "everything";
    const time = str(url.searchParams.get("time"), 20);
    const categories = categoriesForMode(mode as CategoryId | "everything");

    const box = boundingBox({ lat, lon: lng }, radiusMi);
    const who = await caller();
    const profile = who ? await getProfile(who.id) : null;

    const location: LocationScope = { id: "near", label: "Near me", radiusMi };
    const scope = {
      location,
      origin: { lat, lng },
      homeCity: profile?.city,
      homeState: profile?.state,
      time: (time && ["today", "week", "weekend", "month", "upcoming", "recurring", "undated", "past"].includes(time)
        ? (time as TimeScopeId)
        : undefined),
    };

    const wantsGas = mode === "gas" || mode === "everything";
    const wantsDeals = mode === "deal" || mode === "everything";

    const [places, events, deals, stationRows] = await Promise.all([
      placesNear({ box, categories: categories ?? undefined, limit: 400 }),
      mode === "gas" ? Promise.resolve([]) : eventsNear({ box, categories: categories ?? undefined, limit: 400 }),
      wantsDeals ? dealsNear({ box, limit: 150 }) : Promise.resolve([]),
      wantsGas ? T.stations.list({ box, limit: 150 }) : Promise.resolve([]),
    ]);

    // The audience floor, applied here rather than in the renderer.
    const safePlaces = places.filter((p) => !categories || categories.some((c) => audienceAllows(c, p.adultOnly)));
    const safeEvents = events.filter((e) => !categories || categories.some((c) => audienceAllows(c, e.adultOnly)));

    const scopedPlaces = applyScope(safePlaces, scope);
    const scopedEvents = applyScope(safeEvents, scope);
    const scopedDeals = applyScope(deals, scope);

    const markers = [
      ...scopedPlaces.map(({ row, distanceMi }) => ({
        kind: "place" as const,
        id: row.id,
        title: row.name,
        category: row.category,
        hue: categoryHue(row.category),
        lat: row.coords.lat,
        lng: row.coords.lng,
        city: row.where.city,
        priceTier: row.price.tier,
        adultOnly: row.adultOnly,
        distanceMi,
        confidence: confidenceOf(row.source, "place"),
        saveCount: row.saveCount,
      })),
      ...scopedEvents
        .filter(({ row }) => row.coords)
        .map(({ row, distanceMi }) => ({
          kind: "event" as const,
          id: row.id,
          title: row.title,
          category: row.category,
          hue: categoryHue(row.category),
          lat: row.coords!.lat,
          lng: row.coords!.lng,
          city: row.where.city,
          priceTier: row.price.tier,
          adultOnly: row.adultOnly,
          distanceMi,
          confidence: confidenceOf(row.source, "event"),
          saveCount: row.saveCount,
          startsAt: row.startsAt,
          scheduleNote: row.scheduleNote,
        })),
      ...scopedDeals
        .filter(({ row }) => row.coords)
        .map(({ row, distanceMi }) => ({
          kind: "deal" as const,
          id: row.id,
          title: row.title,
          category: "deal" as CategoryId,
          hue: categoryHue("deal"),
          lat: row.coords!.lat,
          lng: row.coords!.lng,
          city: row.city,
          priceTier: row.isFree ? "free" : "paid",
          adultOnly: false,
          distanceMi,
          confidence: confidenceOf(row.source, "deal"),
          saveCount: row.saveCount,
        })),
      ...stationRows.map(stationFrom).map((st) => ({
        kind: "station" as const,
        id: st.id,
        title: st.brand || st.name,
        category: "gas" as CategoryId,
        hue: categoryHue("gas"),
        lat: st.coords.lat,
        lng: st.coords.lng,
        city: st.city,
        priceTier: "unknown",
        adultOnly: false,
        distanceMi: undefined,
        confidence: confidenceOf(st.source, "station"),
        saveCount: 0,
      })),
    ];

    // Nearest first, then capped: if the map must drop markers, it drops the
    // far ones rather than an arbitrary slice.
    markers.sort((a, b) => (a.distanceMi ?? 9999) - (b.distanceMi ?? 9999));
    const shown = markers.slice(0, MARKER_CAP);

    return NextResponse.json({
      markers: shown,
      total: markers.length,
      capped: markers.length > MARKER_CAP,
      // Said in words, so a half-empty map is never a mystery.
      note:
        markers.length > MARKER_CAP
          ? `Showing the ${MARKER_CAP} closest of ${markers.length}. Zoom in or pick a mode to narrow it.`
          : markers.length === 0
            ? "Nothing mapped in this area yet. Switch to List and press “Import places around here” to pull in what OpenStreetMap already knows, or widen the distance."
            : "",
    });
  } catch (err) {
    return errorResponse(err, "map");
  }
}

/**
 * Import what is really at this location from OpenStreetMap.
 *
 * Signed-in only — it writes rows everybody then sees, and an unauthenticated
 * endpoint that writes shared rows is an invitation.
 */
export async function POST(req: Request) {
  try {
    await requireUser("import places");
    const body = await readJson(req);
    const action = oneOf(body.action, ["sweep", "sweep-gas"] as const, "sweep");
    const lat = num(body.lat, -90, 90, NaN);
    const lng = num(body.lng, -180, 180, NaN);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json({ error: "Where should we look?" }, { status: 400 });
    }
    const radiusMi = num(body.radiusMi, 1, 60, 10);

    if (action === "sweep-gas") {
      const { stations, error } = await sweepStations({ lat, lng }, radiusMi);
      return NextResponse.json({
        imported: stations.length,
        error: error ?? null,
        message: error
          ? error
          : stations.length === 0
            ? "OpenStreetMap has no fuel stations mapped around that point."
            : `Found ${stations.length} fuel stations. Prices come from people at the pump — report one and it shows for everyone.`,
      });
    }

    const { places, imported, error } = await sweepPlaces({ lat, lng }, radiusMi);
    return NextResponse.json({
      imported,
      error: error ?? null,
      message: error
        ? error
        : imported === 0
          ? "OpenStreetMap has nothing mapped around that point yet."
          : `Added ${imported} places from OpenStreetMap. They're marked unchecked until somebody confirms them — OpenStreetMap is reliable about where things are and unreliable about hours and prices.`,
      sample: places.slice(0, 5).map((p) => p.name),
    });
  } catch (err) {
    return errorResponse(err, "map");
  }
}
