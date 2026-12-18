// ---------------------------------------------------------------------------
// Cheapest fuel along the route.
//
// POST { action: "route", from, to, grade, tankGal, mpg }  — plan it
// POST { action: "report", stationId, grade, price }        — report a pump price
// GET  ?lat&lng&radius&grade                                — stations near a point
//
// Every number this returns is either a user's timestamped report or a labelled
// regional average. There is no live price feed for fuel anywhere in this
// application, and the response says which kind each price is so the UI cannot
// accidentally present one as the other.
// ---------------------------------------------------------------------------

import { NextResponse } from "next/server";

import {
  HttpError,
  coords as asCoords,
  errorResponse,
  num,
  oneOf,
  readJson,
  requireUser,
  str,
} from "@/lib/discovery/server/access";
import { T } from "@/lib/discovery/server/store";
import { stationFrom } from "@/lib/discovery/server/repo";
import { addReport, eiaConfigured, priceSourceNote, reportsFor, withAverages } from "@/lib/discovery/server/fuelPrices";
import { drivingRoute, geocodeOne } from "@/lib/discovery/server/routing";
import { sweepStations } from "@/lib/discovery/server/sources";
import { DEFAULT_VEHICLE, fuelPicks, pickExplanation, stationsOnRoute, tripCost } from "@/lib/discovery/fuel";
import { fuelFreshness } from "@/lib/discovery/provenance";
import { FUEL_GRADES } from "@/lib/discovery/types";
import { boundingBox } from "@/lib/friends-night-out/geo";
import type { Coords, FuelGrade } from "@/lib/discovery/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const lat = num(url.searchParams.get("lat"), -90, 90, NaN);
    const lng = num(url.searchParams.get("lng"), -180, 180, NaN);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      throw new HttpError(400, "Where should we look for fuel?");
    }
    const radiusMi = num(url.searchParams.get("radius"), 1, 60, 10);
    const grade = oneOf<FuelGrade>(url.searchParams.get("grade"), FUEL_GRADES, "regular");

    const box = boundingBox({ lat, lon: lng }, radiusMi);
    let stations = (await T.stations.list({ box, limit: 200 })).map(stationFrom);

    // Nothing mapped here yet: fetch it rather than showing an empty screen.
    if (stations.length === 0) {
      const swept = await sweepStations({ lat, lng }, radiusMi);
      stations = swept.stations;
    }

    const base = await reportsFor(stations.map((s) => s.id));
    const reports = await withAverages(stations, base, grade);
    const hasUserReports = Object.values(base).some((rs) => rs.some((r) => r.kind === "user"));

    return NextResponse.json({
      grade,
      stations: stations.map((st) => {
        const best = (reports[st.id] ?? []).filter((r) => r.grade === grade)[0];
        return {
          ...st,
          price: best ?? null,
          freshness: fuelFreshness(best),
        };
      }),
      priceNote: priceSourceNote(hasUserReports),
      eiaConfigured: eiaConfigured(),
    });
  } catch (err) {
    return errorResponse(err, "fuel");
  }
}

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const action = oneOf(body.action, ["route", "report"] as const, "route");
    if (action === "report") return await reportPrice(body);
    return await planRoute(body);
  } catch (err) {
    return errorResponse(err, "fuel");
  }
}

/** Resolve either a dropped point or a typed place name into coordinates. */
async function resolvePoint(point: unknown, text: unknown, what: string): Promise<{ coords: Coords; label: string }> {
  const given = asCoords(point);
  if (given) return { coords: given, label: str(text, 120) || "Your point" };
  // A caller that puts the town in `from` rather than `fromText` is not wrong
  // enough to deserve "A starting point is missing" when it plainly gave one.
  const query = str(text, 160) || (typeof point === "string" ? str(point, 160) : "");
  if (!query) throw new HttpError(400, `${what} is missing.`);
  const hit = await geocodeOne(query);
  if (!hit) throw new HttpError(404, `We couldn't find “${query}”. Try a town and state, like “Dayton, Ohio”.`);
  return { coords: hit.coords, label: hit.label };
}

/**
 * What to call a station on screen.
 *
 * OpenStreetMap carries plenty of fuel nodes with no name and no brand — the
 * cheapest stop on the first real Columbus→Dayton route was one of them, and
 * the pick card came back with an empty title. A nameless station is still a
 * real place with a real price, so it gets said plainly rather than left blank.
 */
function stationLabel(st: { brand?: string | null; name?: string | null; city?: string | null }): string {
  const named = (st.brand || st.name || "").trim();
  if (named) return named;
  return st.city ? `Unnamed station, ${st.city}` : "Unnamed station";
}

async function planRoute(body: Record<string, unknown>) {
  const from = await resolvePoint(body.from, body.fromText, "A starting point");
  const to = await resolvePoint(body.to, body.toText, "A destination");
  const grade = oneOf<FuelGrade>(body.grade, FUEL_GRADES, "regular");
  const vehicle = {
    tankGal: num(body.tankGal, 4, 60, DEFAULT_VEHICLE.tankGal),
    mpg: num(body.mpg, 5, 120, DEFAULT_VEHICLE.mpg),
  };
  const maxDetourMi = num(body.maxDetourMi, 0.5, 20, 5);

  const route = await drivingRoute(from.coords, to.coords);

  // Stations within the corridor. A box around the whole route, then the exact
  // corridor test in stationsOnRoute — the same two-stage shape as every other
  // geographic read here.
  const lats = route.points.map((p) => p.lat);
  const lngs = route.points.map((p) => p.lng);
  const pad = maxDetourMi / 60;
  const box = {
    south: Math.min(...lats) - pad,
    north: Math.max(...lats) + pad,
    west: Math.min(...lngs) - pad,
    east: Math.max(...lngs) + pad,
  };

  let stations = (await T.stations.list({ box, limit: 600 })).map(stationFrom);
  if (stations.length < 3) {
    // Sweep both ends and the middle — one sweep cannot cover a 100-mile route.
    const mid = route.points[Math.floor(route.points.length / 2)];
    const sweeps = await Promise.all([
      sweepStations(from.coords, 12),
      sweepStations(mid, 15),
      sweepStations(to.coords, 12),
    ]);
    const merged = new Map(stations.map((s) => [s.id, s]));
    for (const sweep of sweeps) for (const st of sweep.stations) merged.set(st.id, st);
    stations = [...merged.values()];
  }

  const base = await reportsFor(stations.map((s) => s.id));
  const reports = await withAverages(stations, base, grade);
  const onRoute = stationsOnRoute(stations, reports, route, { grade, maxDetourMi, vehicle });
  const picks = fuelPicks(onRoute);
  const hasUserReports = Object.values(base).some((rs) => rs.some((r) => r.kind === "user"));

  const explained = Object.entries(picks)
    .filter(([, v]) => v)
    .map(([key, value]) => ({
      key,
      stationId: value!.station.id,
      name: stationLabel(value!.station),
      city: value!.station.city,
      price: value!.price?.price ?? null,
      priceKind: value!.price?.kind ?? null,
      detourMi: value!.detourMi,
      detourMin: value!.detourMin,
      savings: value!.savings ?? null,
      netSavings: value!.netSavings ?? null,
      explanation: pickExplanation(value!, key as keyof typeof picks),
    }));

  return NextResponse.json({
    from: { ...from.coords, label: from.label },
    to: { ...to.coords, label: to.label },
    route: {
      points: route.points,
      distanceMi: Math.round(route.distanceMi * 10) / 10,
      durationMin: Math.round(route.durationMin),
      exact: route.exact,
      note: route.exact
        ? ""
        : "The routing service couldn't be reached, so this is the straight line between your two points. Stations shown may not be on an actual road between them.",
    },
    tripCostAtCheapest: picks.cheapest?.price ? tripCost(route, vehicle, picks.cheapest.price.price) : null,
    stations: onRoute.map((s) => ({
      id: s.station.id,
      name: stationLabel(s.station),
      brand: s.station.brand,
      city: s.station.city,
      lat: s.station.coords.lat,
      lng: s.station.coords.lng,
      price: s.price?.price ?? null,
      priceKind: s.price?.kind ?? null,
      freshness: fuelFreshness(s.price),
      detourMi: s.detourMi,
      detourMin: s.detourMin,
      progress: Math.round(s.progress * 100),
      savings: s.savings ?? null,
      netSavings: s.netSavings ?? null,
    })),
    picks: explained,
    priceNote: priceSourceNote(hasUserReports),
    message:
      onRoute.length === 0
        ? "No fuel stations are mapped along that route yet. OpenStreetMap is the source for station locations — adding them there puts them here too."
        : explained.length === 0
          ? `Found ${onRoute.length} stations on the route, but nobody has reported a price at any of them yet. Report one and it shows for everybody.`
          : "",
  });
}

async function reportPrice(body: Record<string, unknown>) {
  const who = await requireUser("report a price");
  const stationId = str(body.stationId, 120);
  if (!stationId) throw new HttpError(400, "Which station?");
  const station = await T.stations.get(stationId);
  if (!station) throw new HttpError(404, "That station is not in the map.");

  const price = num(body.price, 0.5, 15, NaN);
  if (!Number.isFinite(price)) {
    throw new HttpError(400, "That price doesn't look right — it should be dollars per gallon, like 3.19.");
  }

  const report = await addReport({
    stationId,
    userId: who.id,
    grade: oneOf<FuelGrade>(body.grade, FUEL_GRADES, "regular"),
    price,
  });

  return NextResponse.json({
    report,
    message: `Thanks — $${report.price.toFixed(2)} recorded, with the time you reported it. It shows for everyone until it ages out.`,
  });
}
