// ---------------------------------------------------------------------------
// Cheapest fuel along the ACTUAL route.
//
// The brief is specific about why this is not "cheapest gas in the city": a
// station four dollars cheaper that sits twenty minutes off the highway is not
// cheaper. So every station is measured against the route line, not the
// destination, and the saving is reported NET of the fuel burned reaching it.
//
// WHAT IS REAL HERE AND WHAT IS NOT
//
// Station locations: real and free, from OpenStreetMap via Overpass — the same
// adapter Friends Night Out already uses for venues.
//
// Route geometry: real and free, from OSRM's public routing service. When it
// cannot be reached the corridor falls back to the straight line between the
// two ends, which is honest but wider, and the UI says the route is
// approximate.
//
// Prices: there is NO free live fuel price API. GasBuddy publishes none. So a
// price here is either somebody's timestamped report from the pump, or the
// EIA's published regional average standing in for an unknown — and the second
// is labelled "regional average, not this station" everywhere it appears. This
// module never produces a number it calls live.
//
// Pure. Fully tested in fuel.test.ts.
// ---------------------------------------------------------------------------

import type { Coords, FuelGrade, FuelReport, Station, StationOnRoute } from "./types";

const R_MI = 3958.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineMi(a: Coords, b: Coords): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_MI * Math.asin(Math.min(1, Math.sqrt(h)));
}

// ----- geometry ---------------------------------------------------------------

/**
 * Project to a local flat plane before doing segment maths.
 *
 * Over a few miles the error is negligible and the alternative — great-circle
 * cross-track distance — is both slower and harder to read. Longitude is scaled
 * by cos(lat) so a degree of longitude is the right width at this latitude,
 * which is the mistake that makes naive implementations wrong by 30% in Ohio.
 */
function planar(p: Coords, originLat: number): { x: number; y: number } {
  return { x: rad(p.lng) * R_MI * Math.cos(rad(originLat)), y: rad(p.lat) * R_MI };
}

/** Distance in miles from a point to a line segment, plus where along it the foot falls (0-1). */
export function pointToSegment(p: Coords, a: Coords, b: Coords): { mi: number; t: number } {
  const lat0 = (a.lat + b.lat) / 2;
  const P = planar(p, lat0);
  const A = planar(a, lat0);
  const B = planar(b, lat0);
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return { mi: haversineMi(p, a), t: 0 };
  let t = ((P.x - A.x) * dx + (P.y - A.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const fx = A.x + t * dx;
  const fy = A.y + t * dy;
  return { mi: Math.hypot(P.x - fx, P.y - fy), t };
}

export interface RouteGeometry {
  /** Ordered points along the road. Two points means the straight-line fallback. */
  points: Coords[];
  /** Driving miles, from the router. Falls back to the straight-line distance. */
  distanceMi: number;
  /** Driving minutes, from the router. */
  durationMin: number;
  /** False when the router could not be reached and this is the straight line. */
  exact: boolean;
}

/** Total length of a polyline, in miles. */
export function polylineMi(points: Coords[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += haversineMi(points[i - 1], points[i]);
  return total;
}

/**
 * How far off the route a station is, and how far along.
 *
 * `progress` is cumulative distance to the nearest point divided by the whole
 * length — which is what lets the UI say "92 miles in, just past Springfield"
 * rather than only a detour figure.
 */
export function offRoute(station: Coords, route: RouteGeometry): { detourMi: number; progress: number } {
  const pts = route.points;
  if (pts.length < 2) {
    return { detourMi: pts.length === 1 ? haversineMi(station, pts[0]) : 0, progress: 0 };
  }
  let bestMi = Number.POSITIVE_INFINITY;
  let bestAt = 0;
  let travelled = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const segLen = haversineMi(pts[i - 1], pts[i]);
    const { mi, t } = pointToSegment(station, pts[i - 1], pts[i]);
    if (mi < bestMi) {
      bestMi = mi;
      bestAt = travelled + segLen * t;
    }
    travelled += segLen;
  }
  const total = travelled || 1;
  return { detourMi: bestMi, progress: Math.max(0, Math.min(1, bestAt / total)) };
}

/**
 * Extra minutes to reach a station and get back on the route.
 *
 * Doubled, because you have to come back. 30 mph assumed rather than highway
 * speed: a station off an interchange is reached on surface streets with lights,
 * and over-optimistic detour times are what make a route planner untrustworthy.
 * Plus three minutes of stopping that you would not otherwise have spent.
 */
export function detourMinutes(detourMi: number): number {
  if (detourMi <= 0.1) return 0;
  return Math.round((detourMi * 2 * 60) / 30 + 3);
}

// ----- the money ---------------------------------------------------------------------

export interface Vehicle {
  /** Gallons the tank holds — how much you are buying. */
  tankGal: number;
  /** Miles per gallon, for the cost of the detour itself. */
  mpg: number;
}

export const DEFAULT_VEHICLE: Vehicle = { tankGal: 14, mpg: 26 };

/** What a fill costs at this price. */
export function fillCost(pricePerGal: number, gallons: number): number {
  return Math.round(pricePerGal * gallons * 100) / 100;
}

/** The fuel spent driving the detour, in dollars at that station's own price. */
export function detourCost(detourMi: number, vehicle: Vehicle, pricePerGal: number): number {
  const gallons = (detourMi * 2) / Math.max(1, vehicle.mpg);
  return Math.round(gallons * pricePerGal * 100) / 100;
}

/**
 * Savings against a baseline price, net of the detour.
 *
 * This is the number the brief actually asks for — "best savings relative to
 * extra driving" — and it is routinely negative for the cheapest station on the
 * list, which is exactly the insight the feature exists to deliver.
 */
export function netSaving(
  pricePerGal: number,
  baselinePerGal: number,
  detourMi: number,
  vehicle: Vehicle,
): { gross: number; detour: number; net: number } {
  const gross = Math.round((baselinePerGal - pricePerGal) * vehicle.tankGal * 100) / 100;
  const detour = detourCost(detourMi, vehicle, pricePerGal);
  return { gross, detour, net: Math.round((gross - detour) * 100) / 100 };
}

// ----- picking the price -------------------------------------------------------------

/**
 * The most recent usable report for a grade.
 *
 * A user report always beats a regional average, however old, UNLESS it is
 * ancient — past four days a price from the pump is no better evidence than the
 * average, and pretending otherwise is the dishonesty this module exists to
 * avoid.
 */
export function bestReport(reports: FuelReport[], grade: FuelGrade, now: number = Date.now()): FuelReport | undefined {
  const forGrade = reports.filter((r) => r.grade === grade);
  if (forGrade.length === 0) return undefined;
  const STALE_MS = 4 * 86_400_000;
  const fresh = forGrade
    .filter((r) => r.kind !== "eia-average" && now - Date.parse(r.reportedAt) <= STALE_MS)
    .sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));
  if (fresh.length > 0) return fresh[0];
  const averages = forGrade
    .filter((r) => r.kind === "eia-average")
    .sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt));
  if (averages.length > 0) return averages[0];
  return forGrade.sort((a, b) => Date.parse(b.reportedAt) - Date.parse(a.reportedAt))[0];
}

// ----- the corridor ------------------------------------------------------------------

export interface CorridorOptions {
  grade: FuelGrade;
  /** How far off the route to look, miles. */
  maxDetourMi?: number;
  vehicle?: Vehicle;
  now?: number;
}

/**
 * Stations along this route, priced, with detour and savings worked out.
 *
 * The baseline for savings is the MOST EXPENSIVE priced station on the route,
 * not the average — so "you save $4.20" answers "versus pulling in at the worst
 * place you'd have passed anyway", which is the comparison a driver is actually
 * making.
 */
export function stationsOnRoute(
  stations: Station[],
  reportsByStation: Record<string, FuelReport[]>,
  route: RouteGeometry,
  opts: CorridorOptions,
): StationOnRoute[] {
  const maxDetour = opts.maxDetourMi ?? 5;
  const vehicle = opts.vehicle ?? DEFAULT_VEHICLE;
  const now = opts.now ?? Date.now();

  const near: StationOnRoute[] = [];
  for (const station of stations) {
    if (station.removed) continue;
    const { detourMi, progress } = offRoute(station.coords, route);
    if (detourMi > maxDetour) continue;
    near.push({
      station,
      price: bestReport(reportsByStation[station.id] ?? [], opts.grade, now),
      detourMi: Math.round(detourMi * 100) / 100,
      detourMin: detourMinutes(detourMi),
      progress,
    });
  }

  const priced = near.filter((s) => s.price).map((s) => s.price!.price);
  if (priced.length > 1) {
    const baseline = Math.max(...priced);
    for (const s of near) {
      if (!s.price) continue;
      const { gross, net } = netSaving(s.price.price, baseline, s.detourMi, vehicle);
      s.savings = gross;
      s.netSavings = net;
    }
  }

  // Along the route, so the list reads like the drive itself.
  return near.sort((a, b) => a.progress - b.progress);
}

// ----- the four answers -----------------------------------------------------------------

export interface FuelPicks {
  /** Lowest price, whatever the detour. */
  cheapest?: StationOnRoute;
  /** Lowest price within half a mile of the route. */
  cheapestOnWay?: StationOnRoute;
  /** Highest net saving — the one that is actually worth it. */
  bestValue?: StationOnRoute;
  /** Cheapest in the last fifth of the route. */
  nearDestination?: StationOnRoute;
}

/**
 * The four comparisons the brief asks for, as named picks rather than a sorted
 * list, because they are genuinely different questions and the same station is
 * often not the answer to two of them.
 */
export function fuelPicks(onRoute: StationOnRoute[]): FuelPicks {
  const priced = onRoute.filter((s) => s.price);
  if (priced.length === 0) return {};
  const byPrice = [...priced].sort((a, b) => a.price!.price - b.price!.price);
  const onWay = byPrice.filter((s) => s.detourMi <= 0.5);
  const byNet = [...priced].filter((s) => s.netSavings !== undefined).sort((a, b) => b.netSavings! - a.netSavings!);
  const late = byPrice.filter((s) => s.progress >= 0.8);
  return {
    cheapest: byPrice[0],
    cheapestOnWay: onWay[0],
    bestValue: byNet[0],
    nearDestination: late[0],
  };
}

/**
 * One sentence per pick, in plain words, naming the trade-off.
 *
 * "Cheapest, but the detour eats $1.80 of it" is the whole product. A table of
 * prices is not.
 */
export function pickExplanation(pick: StationOnRoute, label: keyof FuelPicks): string {
  const price = pick.price;
  if (!price) return "No price reported here yet.";
  const money = `$${price.price.toFixed(2)}/gal`;
  const where =
    pick.detourMi <= 0.3
      ? "right on the route"
      : `${pick.detourMi.toFixed(1)} mi off the route, about ${pick.detourMin} min each way`;
  switch (label) {
    case "cheapest":
      if (pick.netSavings !== undefined && pick.savings !== undefined && pick.netSavings < pick.savings * 0.6) {
        return `${money}, ${where}. Saves $${pick.savings.toFixed(2)} on paper but the detour eats $${(pick.savings - pick.netSavings).toFixed(2)} of it.`;
      }
      return `${money}, ${where}.`;
    case "cheapestOnWay":
      return `${money}, ${where}. No real detour — you drive past the door.`;
    case "bestValue":
      return `${money}, ${where}. Best once the detour is paid for: $${(pick.netSavings ?? 0).toFixed(2)} actually saved.`;
    default:
      return `${money}, ${where}. Near the end of the drive, so you arrive with a full tank.`;
  }
}

// ----- OSRM ---------------------------------------------------------------------------------

/** Public OSRM demo server. No key, no cost, no SLA — hence the fallback below. */
export const OSRM_URL = "https://router.project-osrm.org/route/v1/driving";

export function osrmUrl(from: Coords, to: Coords): string {
  return `${OSRM_URL}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=simplified&geometries=geojson`;
}

/** Parse OSRM's answer. Returns null on anything unexpected rather than throwing. */
export function parseOsrm(json: unknown): RouteGeometry | null {
  const body = json as { routes?: { geometry?: { coordinates?: [number, number][] }; distance?: number; duration?: number }[] };
  const route = body?.routes?.[0];
  const coords = route?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const points: Coords[] = [];
  for (const c of coords) {
    if (!Array.isArray(c) || c.length < 2) continue;
    const [lng, lat] = c;
    if (Number.isFinite(lat) && Number.isFinite(lng)) points.push({ lat, lng });
  }
  if (points.length < 2) return null;
  return {
    points,
    distanceMi: typeof route?.distance === "number" ? route.distance / 1609.344 : polylineMi(points),
    durationMin: typeof route?.duration === "number" ? route.duration / 60 : 0,
    exact: true,
  };
}

/**
 * The straight line, used when the router is unreachable.
 *
 * Marked `exact: false` so the UI can say the route is approximate rather than
 * drawing a confident line through a lake. The corridor still works — it is
 * just wider and will include stations a real road would not pass.
 */
export function straightLine(from: Coords, to: Coords): RouteGeometry {
  const mi = haversineMi(from, to);
  // A handful of interpolated points, so the corridor is a band rather than a
  // single segment and `progress` still means something.
  const steps = Math.max(2, Math.min(24, Math.round(mi / 10)));
  const points: Coords[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push({ lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t });
  }
  return { points, distanceMi: mi, durationMin: (mi / 55) * 60, exact: false };
}

/** Trip fuel cost at a given price. Shown next to the route total. */
export function tripCost(route: RouteGeometry, vehicle: Vehicle, pricePerGal: number): number {
  return Math.round((route.distanceMi / Math.max(1, vehicle.mpg)) * pricePerGal * 100) / 100;
}
