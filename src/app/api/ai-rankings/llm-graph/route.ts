import { NextResponse } from "next/server";
import { toPayload } from "@/lib/llm-graph/normalize";
import type { GraphPayload } from "@/lib/llm-graph/types";

export const runtime = "nodejs";
export const maxDuration = 30;

// GET /api/ai-rankings/llm-graph        read-through, cached
// GET /api/ai-rankings/llm-graph?fresh=1  skip the cache (the Refresh button)
//
// Why this is read-through and stores nothing
// -------------------------------------------
// The board next door is curated and persisted; this is not. OpenRouter is the
// register of what exists, and it changed 40-odd times in the last month. Any
// copy of it this app kept would be a copy that is wrong by an unknown amount,
// and worse, wrong invisibly. So the graph is whatever OpenRouter is serving,
// trimmed on the way past, with the read time printed on the page.
//
// NO API KEY. /api/v1/models is public, which is the whole reason this feature
// can be free and automatic rather than another row in Connections.
//
// It never 500s. A dead upstream returns an empty payload with `stale` set and
// the page says "couldn't reach OpenRouter" in plain words — the hub's rule is
// that a missing dependency degrades visibly, and a graph that throws is a
// white page.

const SOURCE = "https://openrouter.ai/api/v1/models";

/**
 * How long a read is good for.
 *
 * Half an hour. Models do not appear minute by minute, and OpenRouter's list
 * is a 0.9 MB document — re-reading it per visitor would be rude to them and
 * slow for us. The Refresh button exists for the moment someone wants to see a
 * model they know landed ten minutes ago.
 */
const TTL_SECONDS = 1800;

export async function GET(req: Request) {
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";

  let payload: GraphPayload;
  try {
    const res = await fetch(SOURCE, {
      headers: {
        accept: "application/json",
        // Generic on purpose: nothing about the owner or this project goes to
        // a third party in a header.
        "user-agent": "Mozilla/5.0 (compatible; AiRankings/1.0)",
      },
      signal: AbortSignal.timeout(20_000),
      ...(fresh ? { cache: "no-store" as const } : { next: { revalidate: TTL_SECONDS } }),
    });
    if (!res.ok) throw new Error(`OpenRouter answered ${res.status}`);
    payload = toPayload(await res.json());
    if (!payload.points.length) throw new Error("OpenRouter listed no language models");
  } catch (err) {
    return NextResponse.json(
      {
        points: [],
        readAt: new Date().toISOString(),
        listed: 0,
        skipped: { notText: 0, router: 0 },
        stale: err instanceof Error ? err.message : "Could not reach OpenRouter",
      } satisfies GraphPayload,
      // 200, not 5xx: the browser has a payload it can render a message from,
      // and a failed graph is a state of the page, not a broken endpoint.
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  }

  return NextResponse.json(payload, {
    headers: {
      // Let the CDN hold it for the TTL and keep serving the old copy for a day
      // while it refreshes behind the scenes, so a slow upstream never becomes
      // a slow page.
      "cache-control": fresh
        ? "no-store"
        : `public, max-age=60, s-maxage=${TTL_SECONDS}, stale-while-revalidate=86400`,
    },
  });
}
