// ---------------------------------------------------------------------------
// The free feeds both apps can read from the server, parsed here so the routes
// stay thin and every shape is tested against what the service really sends.
//
// Measured 2026-12-27:
// - GSA Auctions (api.gsa.gov, DEMO_KEY or a free api.data.gov key): a 303 to a
//   signed S3 file holding every active federal surplus lot — 441 that day, each
//   with the current high bid, a photo and where it sits.
// - zippopotam.us: zip → city, state, lat/lng, no key.
// - FCC Area API: lat/lng → county name and FIPS, no key.
// - ArcGIS Online search: public map layers, e.g. a county's delinquent-tax or
//   vacant-parcel layer (14 for "cuyahoga tax delinquent"), no key.
// - FEMA National Flood Hazard Layer: flood zone at a point, no key.
// - Slickdeals and DealNews: RSS.
// ---------------------------------------------------------------------------

import type { Place } from "./sources";

// --- Place ------------------------------------------------------------------

export interface ZipPlace extends Place {
  zip: string;
  city: string;
  state: string;
  stateName: string;
  lat: number;
  lng: number;
  county?: string;
  countyFips?: string;
}

/** zippopotam.us → a place, or null when the zip is unknown. */
export function parseZippopotam(raw: unknown): Omit<ZipPlace, "county" | "countyFips"> | null {
  const r = raw as { "post code"?: string; places?: Record<string, string>[] } | null;
  const p = r?.places?.[0];
  if (!r?.["post code"] || !p) return null;
  const lat = Number(p.latitude);
  const lng = Number(p.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    zip: r["post code"],
    city: p["place name"] ?? "",
    state: p["state abbreviation"] ?? "",
    stateName: (p.state ?? "").toLowerCase(),
    lat,
    lng,
  };
}

/** FCC Area API → county name without the word "County", and its FIPS. */
export function parseFccArea(raw: unknown): { county: string; countyFips: string } | null {
  const r = (raw as { results?: { county_name?: string; county_fips?: string }[] } | null)?.results?.[0];
  if (!r?.county_name) return null;
  return {
    county: r.county_name.replace(/\s+(County|Parish|Borough|Census Area|Municipality)$/i, "").trim(),
    countyFips: r.county_fips ?? "",
  };
}

/** RealAuction-style county subdomain: "Miami-Dade" → "miamidade", "St. Lucie" → "stlucie". */
export function countySlug(county: string): string {
  return county.toLowerCase().replace(/[^a-z0-9]/g, "");
}

// --- Federal surplus (GSA Auctions) ------------------------------------------

export interface SurplusLot {
  id: string;
  title: string;
  /** Current high bid, dollars; 0 when nobody has bid. */
  bid: number;
  bidders: number;
  city: string;
  state: string;
  zip: string;
  ends: string;
  agency: string;
  url: string;
  image: string | null;
}

export function parseGsaLots(raw: unknown): SurplusLot[] {
  const rows = (raw as { Results?: Record<string, unknown>[] } | null)?.Results;
  if (!Array.isArray(rows)) return [];
  const out: SurplusLot[] = [];
  for (const r of rows) {
    const title = String(r.itemName ?? "").trim();
    const url = String(r.itemDescURL ?? "");
    if (!title || !/^https:\/\//.test(url)) continue;
    if (r.auctionStatus && String(r.auctionStatus).toLowerCase() !== "active") continue;
    out.push({
      id: `gsa-${r.saleNo}-${r.lotNo}`,
      title,
      bid: Number(r.highBidAmount) || 0,
      bidders: Number(r.biddersCount) || 0,
      city: String(r.propertyCity ?? "").trim(),
      state: String(r.propertyState ?? "").trim().toUpperCase(),
      zip: String(r.propertyZip ?? "").slice(0, 5),
      ends: String(r.aucEndDt ?? ""),
      agency: String(r.agencyName ?? "").trim(),
      url,
      image: typeof r.imageURL === "string" && /^https:\/\//.test(r.imageURL) ? r.imageURL : null,
    });
  }
  return out;
}

/** Words that tend to mean a lot worth flipping: vehicles, trailers, machines, tools. */
const FLIPPY = /truck|trailer|tractor|loader|skid|forklift|excavator|backhoe|mower|generator|boat|van|suv|sedan|pickup|bus|compressor|welder|tool|engine|semi|dump|crane|atv|utv|motorcycle|camper|rv\b/i;

/** Filter and rank surplus lots: keyword, state, then flippable kinds and the lowest bids first. */
export function pickSurplus(lots: SurplusLot[], opts: { q?: string; state?: string; limit?: number } = {}): SurplusLot[] {
  const words = (opts.q ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const st = (opts.state ?? "").toUpperCase();
  return lots
    .filter((l) => (!st || l.state === st) && words.every((w) => l.title.toLowerCase().includes(w)))
    .sort((a, b) => Number(FLIPPY.test(b.title)) - Number(FLIPPY.test(a.title)) || a.ends.localeCompare(b.ends) || a.bid - b.bid)
    .slice(0, opts.limit ?? 60);
}

// --- County open data (ArcGIS) -----------------------------------------------

export interface DataLayer {
  id: string;
  title: string;
  owner: string;
  type: string;
  url: string;
  /** The ArcGIS item page a person can open. */
  page: string;
  modified: string;
}

export function parseArcgisSearch(raw: unknown): DataLayer[] {
  const rows = (raw as { results?: Record<string, unknown>[] } | null)?.results;
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((r) => typeof r.id === "string" && typeof r.title === "string")
    .map((r) => ({
      id: r.id as string,
      title: (r.title as string).trim(),
      owner: String(r.owner ?? ""),
      type: String(r.type ?? ""),
      url: typeof r.url === "string" ? r.url : "",
      page: `https://www.arcgis.com/home/item.html?id=${r.id}`,
      modified: typeof r.modified === "number" ? new Date(r.modified).toISOString().slice(0, 10) : "",
    }));
}

// --- Flood (FEMA NFHL) --------------------------------------------------------

export interface FloodRead {
  zone: string | null;
  /** Special Flood Hazard Area: insurance is required with a mortgage. */
  highRisk: boolean;
  plain: string;
}

export function parseFemaFlood(raw: unknown): FloodRead {
  const f = (raw as { features?: { attributes?: { FLD_ZONE?: string; ZONE_SUBTY?: string } }[] } | null)?.features?.[0]?.attributes;
  const zone = f?.FLD_ZONE?.trim() || null;
  if (!zone) return { zone: null, highRisk: false, plain: "No FEMA flood map at this point — check the county." };
  const highRisk = /^(A|V)/i.test(zone);
  const plain = highRisk
    ? `Flood zone ${zone}: high risk. A mortgage will require flood insurance — price it before you bid.`
    : zone === "X" && /0\.2/.test(f?.ZONE_SUBTY ?? "")
      ? "Flood zone X (shaded): moderate risk, insurance optional."
      : `Flood zone ${zone}: minimal flood risk.`;
  return { zone, highRisk, plain };
}

// --- Distance ---------------------------------------------------------------

/** Miles between two points (haversine). */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 3958.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// --- Rent (HUD Fair Market Rents) ---------------------------------------------

export interface FairRent {
  /** Monthly rent by bedrooms: 0 = studio … 4 = four-bedroom. */
  byBeds: [number, number, number, number, number];
  /** Whether the figure is for this zip (Small Area FMR) or the whole county/metro. */
  level: "zip" | "area";
  year: string;
  area: string;
}

/** The HUD API entity id for a county: state+county FIPS + "99999". */
export function hudCountyEntity(countyFips: string): string | null {
  return /^\d{5}$/.test(countyFips) ? `${countyFips}99999` : null;
}

const BED_KEYS = ["Efficiency", "One-Bedroom", "Two-Bedroom", "Three-Bedroom", "Four-Bedroom"] as const;

function bedsOf(row: Record<string, unknown>): FairRent["byBeds"] | null {
  const v = BED_KEYS.map((k) => Number(row[k]));
  return v.every((n) => Number.isFinite(n) && n > 0) ? (v as FairRent["byBeds"]) : null;
}

/**
 * HUD's /fmr/data/{entity} answer. A metro with Small Area FMRs returns one row
 * per zip; everywhere else one row for the area. The zip's own row wins.
 */
export function parseHudFmr(raw: unknown, zip: string): FairRent | null {
  const data = (raw as { data?: { basicdata?: unknown; year?: string; area_name?: string; county_name?: string } } | null)?.data;
  if (!data?.basicdata) return null;
  const rows = (Array.isArray(data.basicdata) ? data.basicdata : [data.basicdata]) as Record<string, unknown>[];
  const own = rows.find((r) => String(r.zip_code ?? "") === zip);
  const pick = own ?? rows.find((r) => /msa level/i.test(String(r.zip_code ?? ""))) ?? rows[0];
  const beds = pick ? bedsOf(pick) : null;
  if (!beds) return null;
  return { byBeds: beds, level: own ? "zip" : "area", year: String(data.year ?? ""), area: String(data.area_name ?? data.county_name ?? "") };
}

/** Rent for a bedroom count, capped at four as HUD's table is. */
export function rentFor(fr: FairRent, beds: number): number {
  return fr.byBeds[Math.max(0, Math.min(4, Math.round(beds)))];
}
