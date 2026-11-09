import { NextResponse } from "next/server";
import { FEEDS, type FeedName } from "@/lib/gods-eye/feeds";

export const runtime = "nodejs";
export const maxDuration = 60;

// ---------------------------------------------------------------------------
// GET /api/gods-eye/:feed
//
// A thin caching proxy in front of the public, keyless sources God's Eye View
// draws: OpenSky / adsb.lol flights, adsb.lol military, CelesTrak TLEs, USGS
// earthquakes, public traffic cameras (TfL, the 511 DOT sites, Caltrans, DriveBC,
// Digitraffic, NZTA, HK TD, LTA and optionally Windy) and the submarine cable map. The browser can't call
// most of them directly (CORS, size, rate limits), and several ask callers not
// to hammer them — so each feed has a TTL and serves its last good copy when
// the upstream fails.
// ---------------------------------------------------------------------------

export async function GET(req: Request, ctx: { params: Promise<{ feed: string }> }) {
  const { feed } = await ctx.params;
  if (!(feed in FEEDS)) {
    return NextResponse.json({ error: `Unknown feed "${feed}"` }, { status: 404 });
  }
  const url = new URL(req.url);
  try {
    const result = await FEEDS[feed as FeedName](url.searchParams);
    return NextResponse.json(result, {
      // The per-feed TTL already lives in lib/gods-eye/cache, so this only says
      // how long a shared cache may reuse the answer. `private` was defeating
      // the CDN entirely, turning every client poll into an invocation.
      headers: { "Cache-Control": "public, max-age=15, s-maxage=20, stale-while-revalidate=120" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Feed unavailable";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
