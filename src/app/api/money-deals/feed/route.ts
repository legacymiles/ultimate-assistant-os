import { NextResponse } from "next/server";
import { parseRss } from "@/lib/money-agents/radar";
import {
  hudCountyEntity,
  parseArcgisSearch,
  parseFccArea,
  parseFemaFlood,
  parseGsaLots,
  parseHudFmr,
  parseZippopotam,
  pickSurplus,
  type SurplusLot,
} from "@/lib/money-deals/feeds";
import { cleanZip } from "@/lib/money-deals/sources";
import { calendarQueries, followUpQueries, onListOnly, saleKindOf, sweepQueries, toSweepRows } from "@/lib/money-deals/sweep";
import { reportServer } from "@/lib/site-errors/store";

export const runtime = "nodejs";

// GET ?kind=place&zip=44108                → { place }
// GET ?kind=surplus&q=trailer&state=OH     → { lots, total }
// GET ?kind=county&county=Cuyahoga&state=OH → { layers }
// GET ?kind=flood&lat=&lng=                → { flood }
// GET ?kind=rent&zip=&countyFips=          → { rent } | { ready: false, why }
// GET ?kind=clearance&q=                   → { items }
// GET ?kind=geocode&q=<address>            → { lat, lng, label } | { found: false }
//
// Deal Scout's live feeds: only free sources that answer a server (measured
// 2026-12-27; see src/lib/money-deals/feeds.ts). Every failure is logged with
// reportServer and answered in plain words with what to do next — the page
// keeps every other source working and says which one is down.

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

async function getJson(url: string, init: RequestInit = {}, ms = 15_000): Promise<unknown> {
  const res = await fetch(url, { ...init, headers: { "User-Agent": UA, Accept: "application/json", ...(init.headers ?? {}) }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return res.json();
}

function fail(where: string, err: unknown, plain: string, status = 502) {
  void reportServer(err, `money-deals/${where}`);
  return NextResponse.json({ error: plain }, { status });
}

// The whole federal surplus list is one 1.5 MB file; keep it 30 minutes per instance.
let surplusCache: { at: number; lots: SurplusLot[] } | null = null;
const SURPLUS_TTL = 30 * 60 * 1000;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind");

  if (kind === "place") {
    const zip = cleanZip(u.searchParams.get("zip") ?? "");
    if (!zip) return NextResponse.json({ error: "That is not a US zip code — type five digits, like 44108." }, { status: 400 });
    try {
      const base = parseZippopotam(await getJson(`https://api.zippopotam.us/us/${zip}`));
      if (!base) return NextResponse.json({ error: `No town found for ${zip}. Check the digits.` }, { status: 404 });
      // The county is a nice-to-have (it fills county auction links); its failure is not the zip's.
      let county: { county: string; countyFips: string } | null = null;
      try {
        county = parseFccArea(await getJson(`https://geo.fcc.gov/api/census/area?lat=${base.lat}&lon=${base.lng}&format=json`));
      } catch (err) {
        void reportServer(err, "money-deals/place-county");
      }
      return NextResponse.json({ place: { ...base, ...(county ?? {}) } }, { headers: { "Cache-Control": "public, max-age=86400" } });
    } catch (err) {
      return fail("place", err, "The zip lookup service did not answer. The sources still open with your zip — try Search again in a minute.");
    }
  }

  if (kind === "surplus") {
    try {
      if (!surplusCache || Date.now() - surplusCache.at > SURPLUS_TTL) {
        const key = process.env.GSA_API_KEY || "DEMO_KEY";
        const raw = await getJson(`https://api.gsa.gov/assets/gsaauctions/v2/auctions?api_key=${encodeURIComponent(key)}&format=JSON`, {}, 40_000);
        surplusCache = { at: Date.now(), lots: parseGsaLots(raw) };
      }
      const lots = pickSurplus(surplusCache.lots, { q: u.searchParams.get("q") ?? "", state: u.searchParams.get("state") ?? "", limit: 80 });
      return NextResponse.json({ lots, total: surplusCache.lots.length, at: new Date(surplusCache.at).toISOString() });
    } catch (err) {
      const limited = err instanceof Error && /429/.test(err.message);
      return fail(
        "surplus",
        err,
        limited
          ? "The federal surplus feed's shared demo key is busy. A free api.data.gov key (GSA_API_KEY) removes the limit — or open GSA Auctions from Sources."
          : "The federal surplus feed did not answer. Open GSA Auctions from Sources, or try again in a minute.",
      );
    }
  }

  if (kind === "county") {
    const county = (u.searchParams.get("county") ?? "").trim();
    const state = (u.searchParams.get("state") ?? "").trim();
    if (!county) return NextResponse.json({ error: "Search a zip first so the county is known." }, { status: 400 });
    try {
      const q = `${county} ${state} (tax delinquent OR "tax sale" OR "land bank" OR foreclosure OR vacant OR forfeited)`;
      const raw = await getJson(`https://www.arcgis.com/sharing/rest/search?q=${encodeURIComponent(q)}&f=json&num=20&sortField=modified&sortOrder=desc`);
      return NextResponse.json({ layers: parseArcgisSearch(raw) }, { headers: { "Cache-Control": "public, max-age=3600" } });
    } catch (err) {
      return fail("county", err, "The county open-data search did not answer. The county's own treasurer and sheriff pages are in Sources.");
    }
  }

  if (kind === "flood") {
    const lat = Number(u.searchParams.get("lat"));
    const lng = Number(u.searchParams.get("lng"));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return NextResponse.json({ error: "A map point is needed for the flood check." }, { status: 400 });
    try {
      const url = `https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query?geometry=${lng},${lat}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=FLD_ZONE,ZONE_SUBTY&returnGeometry=false&f=json`;
      return NextResponse.json({ flood: parseFemaFlood(await getJson(url, {}, 20_000)) });
    } catch (err) {
      return fail("flood", err, "FEMA's flood map did not answer. Check the flood zone at msc.fema.gov before you bid.");
    }
  }

  if (kind === "rent") {
    const zip = cleanZip(u.searchParams.get("zip") ?? "") ?? "";
    const entity = hudCountyEntity(u.searchParams.get("countyFips") ?? "");
    const token = process.env.HUD_API_TOKEN;
    if (!token) {
      // Degrade visibly: the page shows a "set up free rents" button, never a 500.
      return NextResponse.json({ ready: false, why: "HUD rents need a free HUD token (HUD_API_TOKEN). Until it is set, rent is typed by hand or read from a listing." });
    }
    if (!entity) return NextResponse.json({ error: "Search a zip first so the county is known." }, { status: 400 });
    try {
      const raw = await getJson(`https://www.huduser.gov/hudapi/public/fmr/data/${entity}`, { headers: { Authorization: `Bearer ${token}` } });
      const rent = parseHudFmr(raw, zip);
      if (!rent) return NextResponse.json({ error: "HUD had no fair market rent for this area." }, { status: 404 });
      return NextResponse.json({ ready: true, rent }, { headers: { "Cache-Control": "public, max-age=86400" } });
    } catch (err) {
      return fail("rent", err, "HUD's rent service did not answer. Type the rent by hand for now — the math still runs.");
    }
  }

  if (kind === "clearance") {
    const q = (u.searchParams.get("q") ?? "").trim();
    const feeds = [
      { name: "Slickdeals", url: `https://slickdeals.net/newsearch.php?mode=frontpage&searcharea=deals&searchin=first&rss=1${q ? `&q=${encodeURIComponent(q)}` : ""}` },
      { name: "DealNews", url: "https://www.dealnews.com/?rss=1" },
    ];
    const results = await Promise.allSettled(
      feeds.map(async (f) => {
        const res = await fetch(f.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12_000) });
        if (!res.ok) throw new Error(`${f.name} answered ${res.status}`);
        return parseRss(await res.text(), 25).map((i) => ({ ...i, source: f.name }));
      }),
    );
    const items = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
    const down = results.flatMap((r, i) => (r.status === "rejected" ? [feeds[i].name] : []));
    results.forEach((r) => r.status === "rejected" && void reportServer(r.reason, "money-deals/clearance"));
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = q ? items.filter((i) => words.every((w) => i.title.toLowerCase().includes(w)) || i.source === "Slickdeals") : items;
    if (!items.length) return NextResponse.json({ error: "Neither deal feed answered. Open Slickdeals or DealNews from Sources." }, { status: 502 });
    return NextResponse.json({ items: shown, down });
  }

  if (kind === "geocode") {
    // An address → a spot on the map (OpenStreetMap Nominatim, gentle use, US only).
    const q = (u.searchParams.get("q") ?? "").trim().slice(0, 200);
    if (q.length < 5) return NextResponse.json({ error: "Type a street address first." }, { status: 400 });
    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("countrycodes", "us");
      url.searchParams.set("limit", "1");
      url.searchParams.set("q", q);
      const raw = (await getJson(url.toString(), { headers: { "User-Agent": "UltimateAssistantOS-DealScout/1.0", "Accept-Language": "en" } }, 6_000)) as { lat?: string; lon?: string; display_name?: string }[];
      const hit = Array.isArray(raw) ? raw[0] : undefined;
      const lat = Number(hit?.lat), lng = Number(hit?.lon);
      if (!hit || !Number.isFinite(lat) || !Number.isFinite(lng)) return NextResponse.json({ found: false });
      return NextResponse.json({ lat, lng, label: hit.display_name ?? q });
    } catch (err) {
      return fail("geocode", err, "The map lookup did not answer. The deal is saved; it will show in the list until it can be placed.");
    }
  }

  if (kind === "sweep" || kind === "calendar") {
    // Both read the web through the owner's own search service (SearXNG + fallbacks).
    const { searchWeb } = await import("@/lib/search/client");
    const { SEED_SOURCES } = await import("@/lib/money-deals/sourcesSeed");
    if (kind === "sweep") {
      const app = u.searchParams.get("app") === "property" ? "property" : "deals";
      const terms = (u.searchParams.get("q") ?? "").trim().slice(0, 120);
      if (!terms) return NextResponse.json({ error: "Type what you are looking for first — e.g. tractor trailer, or a city." }, { status: 400 });
      const category = u.searchParams.get("category") ?? "";
      const pool = SEED_SOURCES.filter((s) => s.app === app && (!category || s.category === category) && !s.unverified);
      const queries = sweepQueries(pool, terms).slice(0, 6);
      const settled = await Promise.allSettled(queries.map((x) => searchWeb(x.q, { app: "money-deals", limit: 10 })));
      const results = settled.flatMap((r) => (r.status === "fulfilled" ? r.value.results : []));
      const failed = settled.filter((r) => r.status === "rejected");
      failed.forEach((r) => r.status === "rejected" && void reportServer(r.reason, "money-deals/sweep"));
      if (!results.length && failed.length === settled.length && settled.length) {
        return NextResponse.json({ error: "The search service did not answer. Every source still opens from the list — or try again in a minute." }, { status: 502 });
      }
      let rows = onListOnly(toSweepRows(results, pool));
      let searched = queries.flatMap((x) => x.hosts).length;
      let partial = failed.length > 0;
      // Some engines ignore the grouped site: filter and answer with zip maps;
      // when the first pass is thin, ask the strongest sources one site at a time.
      if (rows.length < 12) {
        const more = followUpQueries(pool, terms, rows, 8);
        const again = await Promise.allSettled(more.map((x) => searchWeb(x.q, { app: "money-deals", limit: 6 })));
        again.forEach((r) => r.status === "rejected" && void reportServer(r.reason, "money-deals/sweep-follow-up"));
        const extra = again.flatMap((r) => (r.status === "fulfilled" ? r.value.results : []));
        rows = onListOnly(toSweepRows([...results, ...extra], pool));
        searched += more.length;
        partial = partial || again.some((r) => r.status === "rejected");
      }
      return NextResponse.json({ rows, searched, partial });
    }
    const county = (u.searchParams.get("county") ?? "").trim();
    const state = (u.searchParams.get("state") ?? "").trim();
    if (!county || !state) return NextResponse.json({ error: "Search a zip first so the county is known." }, { status: 400 });
    const year = new Date().getFullYear();
    const qs = [...calendarQueries(county, state, year), ...calendarQueries(county, state, year + 1).slice(0, 2)];
    const settled = await Promise.allSettled(qs.map((q) => searchWeb(q, { app: "money-deals", limit: 8 })));
    const results = settled.flatMap((r) => (r.status === "fulfilled" ? r.value.results : []));
    if (!results.length) {
      settled.forEach((r) => r.status === "rejected" && void reportServer(r.reason, "money-deals/calendar"));
      return NextResponse.json({ error: "The search service did not answer. Open the county's sale pages from Sources, or add a date by hand." }, { status: 502 });
    }
    const rows = toSweepRows(results, SEED_SOURCES);
    const dates = rows.flatMap((r) => r.dates.map((date) => ({ date, kind: saleKindOf(`${r.title} ${r.snippet}`), title: r.title, url: r.url, note: r.snippet })));
    return NextResponse.json({ dates, pages: rows.slice(0, 20) });
  }

  return NextResponse.json({ error: "Unknown feed." }, { status: 400 });
}
