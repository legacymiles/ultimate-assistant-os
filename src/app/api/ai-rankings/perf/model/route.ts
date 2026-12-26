import { NextResponse } from "next/server";
import { aaSlugCandidates, parseAaModelPage, type AaModelPage } from "@/lib/ai-rankings/perf";
import { reportServer } from "@/lib/site-errors/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

// GET /api/ai-rankings/perf/model?or=<openrouter id>&name=<display name>
//
// One model's measurements from its own Artificial Analysis page, for a
// model the leaderboard slice does not carry. Public, like the perf route
// beside it: it reads one public page and exposes nothing of the owner's.
//
// The browser cannot fetch artificialanalysis.ai itself (no CORS), which is
// why this exists at all.

const NO_STORE = { "Cache-Control": "no-store" };
const UA = "Mozilla/5.0 (compatible; ai-rankings/1.0; +https://bighomieai.com)";

/** Measurements live a day: AA re-benchmarks far more slowly than that. */
const TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: (AaModelPage & { slug: string }) | null }>();

async function readSlug(slug: string): Promise<AaModelPage | null> {
  const res = await fetch(`https://artificialanalysis.ai/models/${slug}`, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return null;
  const page = parseAaModelPage(await res.text());
  // A page that answers 200 but measures nothing is the same as no page:
  // AA serves a shell for models it has only listed.
  return page.intel === null && page.tps === null ? null : page;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const or = (url.searchParams.get("or") ?? "").trim();
  const name = (url.searchParams.get("name") ?? "").trim();
  if (!or) return NextResponse.json({ error: "Which model?" }, { status: 400, headers: NO_STORE });

  const key = `${or}|${name}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return NextResponse.json({ found: Boolean(hit.value), ...(hit.value ?? {}) }, { headers: NO_STORE });
  }

  try {
    for (const slug of aaSlugCandidates(or, name)) {
      const page = await readSlug(slug);
      if (page) {
        const value = { ...page, slug };
        cache.set(key, { at: Date.now(), value });
        return NextResponse.json({ found: true, ...value }, { headers: NO_STORE });
      }
    }
    cache.set(key, { at: Date.now(), value: null });
    return NextResponse.json({ found: false }, { headers: NO_STORE });
  } catch (err) {
    await reportServer(err, "ai-rankings/perf-model");
    // Never a 500 for this: the chart simply keeps saying the model has no
    // measured numbers, which is true from where it is standing.
    return NextResponse.json(
      { found: false, error: "Artificial Analysis couldn't be reached just now." },
      { headers: NO_STORE },
    );
  }
}
