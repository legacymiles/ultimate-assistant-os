import { body, fail, tooMany, viewerUid, withinRate } from "@/lib/social-personas/server/http";
import { runChannel, runDueFor } from "@/lib/video-hub/server/generate";

export const runtime = "nodejs";
export const maxDuration = 300;

// POST { channelId, count?, direction?, by? } → { ideas }   ideas now, for one channel
// POST { due: true }                          → { made }    whatever timers are due, while the page is open
export async function POST(req: Request) {
  const b = await body(req);
  const uid = await viewerUid();
  try {
    if (b?.due) return Response.json({ made: await runDueFor(uid, 120_000) });
    if (typeof b?.channelId !== "string") return fail(400, "Which channel?");
    if (!withinRate(`hub-ideas:${uid}`, 12, 60_000)) return tooMany("idea runs");
    const ideas = await runChannel(uid, b.channelId, {
      by: b.by === "jarvis" ? "jarvis" : "owner",
      count: Number(b.count) || undefined,
      direction: typeof b.direction === "string" ? b.direction : undefined,
      moveTimer: false,
    });
    return Response.json({ ideas });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : "The ideas didn't come through. Try again.");
  }
}
