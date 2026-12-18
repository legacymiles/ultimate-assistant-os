// ---------------------------------------------------------------------------
// Fuel prices, honestly.
//
// THE SITUATION, STATED PLAINLY
//
// There is no free public API for per-station fuel prices. GasBuddy publishes
// none. The commercial feeds (OPIS, Wex) are priced for fleet operators. So an
// app that shows a price per station is either paying for a feed, scraping
// somebody in breach of their terms, or making it up.
//
// This one does none of those. It has exactly two sources:
//
//   1. USER REPORTS — somebody standing at the pump types what the sign says.
//      Timestamped, attributed, and shown with its age in hours.
//   2. EIA REGIONAL AVERAGES — the US Energy Information Administration
//      publishes real weekly average prices by region, free, with an API key
//      anybody can get. These are AVERAGES and are labelled as such everywhere
//      they appear: "Regional average — not this station".
//
// The second exists so the route planner has something to work with on day one,
// before any user has reported anything. It is never dressed up as a station's
// own price, and `fuelFreshness` in provenance.ts enforces that wording.
//
// Without EIA_API_KEY the app still works: stations show "No price reported
// yet" and the planner says it cannot compare prices until someone reports
// some. A missing key degrades visibly and never 500s (checklist R4).
// ---------------------------------------------------------------------------

import "server-only";

import { T } from "./store";
import { fuelReportFrom } from "./repo";
import { recordHealth } from "./sources";
import type { FuelGrade, FuelReport, Station } from "../types";
import { newId } from "./access";

/**
 * EIA's weekly retail gasoline series, by PADD region.
 *
 * The series ids are stable and documented. Mapping is by state because that is
 * what we know about a station; a state sits in exactly one PADD.
 */
const PADD_BY_STATE: Record<string, string> = {
  // PADD 1A New England
  CT: "R1X", ME: "R1X", MA: "R1X", NH: "R1X", RI: "R1X", VT: "R1X",
  // PADD 1B Central Atlantic
  DE: "R1Y", DC: "R1Y", MD: "R1Y", NJ: "R1Y", NY: "R1Y", PA: "R1Y",
  // PADD 1C Lower Atlantic
  FL: "R1Z", GA: "R1Z", NC: "R1Z", SC: "R1Z", VA: "R1Z", WV: "R1Z",
  // PADD 2 Midwest
  IL: "R20", IN: "R20", IA: "R20", KS: "R20", KY: "R20", MI: "R20", MN: "R20",
  MO: "R20", NE: "R20", ND: "R20", OH: "R20", OK: "R20", SD: "R20", TN: "R20", WI: "R20",
  // PADD 3 Gulf Coast
  AL: "R30", AR: "R30", LA: "R30", MS: "R30", NM: "R30", TX: "R30",
  // PADD 4 Rocky Mountain
  CO: "R40", ID: "R40", MT: "R40", UT: "R40", WY: "R40",
  // PADD 5 West Coast
  AK: "R50", AZ: "R50", CA: "R50", HI: "R50", NV: "R50", OR: "R50", WA: "R50",
};

const GRADE_SERIES: Record<FuelGrade, string | null> = {
  regular: "EMM_EPMR_PTE",
  midgrade: "EMM_EPMM_PTE",
  premium: "EMM_EPMP_PTE",
  diesel: "EMD_EPD2D_PTE",
  // E85 has no EIA retail series. Honest answer: no average available.
  e85: null,
};

export function eiaConfigured(): boolean {
  return Boolean(process.env.EIA_API_KEY);
}

const cache = new Map<string, { price: number; at: number }>();
const CACHE_TTL_MS = 6 * 3_600_000; // EIA updates weekly; six hours is plenty.

/**
 * The regional average for a state and grade, or null.
 *
 * Returns null rather than a guess for: no key, an unknown state, a grade with
 * no series, or any failure reaching EIA. Every caller treats null as "no price
 * available", which renders as "No price reported yet".
 */
export async function regionalAverage(state: string, grade: FuelGrade): Promise<number | null> {
  const key = process.env.EIA_API_KEY;
  if (!key) return null;

  const padd = PADD_BY_STATE[state.toUpperCase()];
  const series = GRADE_SERIES[grade];
  if (!padd || !series) return null;

  const seriesId = `${padd}_${series}_DPG`;
  const cached = cache.get(seriesId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.price;

  try {
    const url = new URL("https://api.eia.gov/v2/petroleum/pri/gnd/data/");
    url.searchParams.set("api_key", key);
    url.searchParams.set("frequency", "weekly");
    url.searchParams.set("data[0]", "value");
    url.searchParams.set("facets[series][]", seriesId);
    url.searchParams.set("sort[0][column]", "period");
    url.searchParams.set("sort[0][direction]", "desc");
    url.searchParams.set("length", "1");

    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      await recordHealth({
        id: "eia",
        label: "EIA fuel averages",
        ok: false,
        reason: "",
        lastCount: 0,
        lastError: `HTTP ${res.status}`,
      });
      return null;
    }
    const json = (await res.json()) as { response?: { data?: { value?: number | string }[] } };
    const raw = json.response?.data?.[0]?.value;
    const price = typeof raw === "string" ? Number(raw) : raw;
    if (!Number.isFinite(price)) return null;

    cache.set(seriesId, { price: price as number, at: Date.now() });
    await recordHealth({ id: "eia", label: "EIA fuel averages", ok: true, reason: "", lastCount: 1, lastError: "" });
    return price as number;
  } catch (err) {
    await recordHealth({
      id: "eia",
      label: "EIA fuel averages",
      ok: false,
      reason: "",
      lastCount: 0,
      lastError: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

/** Every report for a set of stations, newest first, grouped by station. */
export async function reportsFor(stationIds: string[]): Promise<Record<string, FuelReport[]>> {
  if (stationIds.length === 0) return {};
  const out: Record<string, FuelReport[]> = {};
  // Chunked: `in` with a thousand ids exceeds the URL length PostgREST accepts.
  for (let i = 0; i < stationIds.length; i += 100) {
    const chunk = stationIds.slice(i, i + 100);
    const rows = await T.fuelReports.list({
      in: { station_id: chunk },
      limit: 2000,
      order: { column: "reported_at", ascending: false },
    });
    for (const row of rows) {
      const report = fuelReportFrom(row);
      (out[report.stationId] ??= []).push(report);
    }
  }
  return out;
}

/**
 * Fill the gaps with regional averages, so a route with no user reports can
 * still be compared.
 *
 * These are written as reports with `kind: 'eia-average'`, which is what makes
 * them impossible to confuse with a pump report later: the kind travels with the
 * number all the way to the badge.
 *
 * They are NOT persisted. An average is derived from a weekly figure and a
 * state; storing per-station copies would multiply one fact into hundreds of
 * rows that then go stale independently.
 */
export async function withAverages(
  stations: Station[],
  reports: Record<string, FuelReport[]>,
  grade: FuelGrade,
): Promise<Record<string, FuelReport[]>> {
  if (!eiaConfigured()) return reports;

  const states = [...new Set(stations.map((st) => st.state).filter(Boolean))];
  const averages = new Map<string, number>();
  for (const state of states) {
    const avg = await regionalAverage(state, grade);
    if (avg !== null) averages.set(state.toUpperCase(), avg);
  }
  if (averages.size === 0) return reports;

  const now = new Date().toISOString();
  const out: Record<string, FuelReport[]> = { ...reports };
  for (const st of stations) {
    const existing = out[st.id] ?? [];
    const hasUserReport = existing.some((r) => r.kind === "user" || r.kind === "official");
    if (hasUserReport) continue;
    const avg = averages.get(st.state.toUpperCase());
    if (avg === undefined) continue;
    out[st.id] = [
      ...existing,
      {
        id: `avg_${st.id}_${grade}`,
        stationId: st.id,
        grade,
        price: avg,
        kind: "eia-average",
        reportedAt: now,
      },
    ];
  }
  return out;
}

/** Somebody at the pump reported a price. */
export async function addReport(input: {
  stationId: string;
  userId: string;
  grade: FuelGrade;
  price: number;
}): Promise<FuelReport> {
  const report: FuelReport = {
    id: newId("fuel"),
    stationId: input.stationId,
    userId: input.userId,
    grade: input.grade,
    price: Math.round(input.price * 1000) / 1000,
    kind: "user",
    reportedAt: new Date().toISOString(),
  };
  await T.fuelReports.upsert({
    id: report.id,
    station_id: report.stationId,
    user_id: report.userId,
    grade: report.grade,
    price: report.price,
    kind: report.kind,
    reported_at: report.reportedAt,
  });
  return report;
}

/**
 * The sentence shown above any price list, so nobody has to infer where the
 * numbers came from.
 */
export function priceSourceNote(hasUserReports: boolean): string {
  if (hasUserReports && eiaConfigured()) {
    return "Prices come from people at the pump, with the time they were reported. Where nobody has reported one, the regional average from the US Energy Information Administration stands in — marked as an average, not that station's price.";
  }
  if (hasUserReports) {
    return "Prices come from people at the pump, with the time they were reported. There is no live price feed for fuel, so anything unreported shows as unknown.";
  }
  if (eiaConfigured()) {
    return "Nobody has reported a pump price here yet, so these are regional averages from the US Energy Information Administration — real figures, but averages, not these stations' own prices.";
  }
  return "No prices yet. There is no free live fuel price feed, so prices here come from people at the pump — report one and it appears for everyone. Setting EIA_API_KEY would also show official regional averages in the meantime.";
}
