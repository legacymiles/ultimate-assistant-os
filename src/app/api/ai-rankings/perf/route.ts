import { NextResponse } from "next/server";
import { getPerfDataset } from "@/lib/ai-rankings/perf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/ai-rankings/perf — public, like the board GET beside it.
//
// The Performance lab's dataset: intelligence + measured speed from
// Artificial Analysis, prices from OpenRouter, rebuilt at most every six
// hours (perf.ts owns the cache) so new models appear on their own. When
// both sources are unreachable it serves the dated seed snapshot with
// source:"seed" — the lab labels that stale rather than failing.
//
// This path is public in hubAccess alongside the board route; it only
// reads public pages and exposes nothing the owner hasn't published.

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const data = await getPerfDataset();
    return NextResponse.json(data, { headers: NO_STORE });
  } catch (err) {
    console.error("ai-rankings perf: build failed", err);
    return NextResponse.json(
      { error: "The performance data couldn't be loaded right now. Try again in a minute." },
      { status: 503, headers: NO_STORE },
    );
  }
}
