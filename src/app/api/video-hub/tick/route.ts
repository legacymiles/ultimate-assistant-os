import { accountsWithTimers } from "@/lib/video-hub/server/store";
import { runDueFor } from "@/lib/video-hub/server/generate";

export const runtime = "nodejs";
export const maxDuration = 300;

// GET|POST: the idea timers' heartbeat (GitHub Actions every 15 minutes, beside
// the posting tick in .github/workflows/personas-tick.yml). Runs only channels
// whose owner switched the timer on and whose time has come, rests a channel
// with enough ideas already waiting, and takes a lock per channel, so calling
// it early or often writes nothing extra. Nothing it makes is posted or
// rendered: it only adds ideas for the owner to decide on. If
// PERSONAS_TICK_TOKEN is set, callers must present it as a bearer token.
async function tick(req: Request) {
  const token = process.env.PERSONAS_TICK_TOKEN;
  if (token && req.headers.get("authorization") !== `Bearer ${token}`) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  const started = Date.now();
  const budget = 200_000;
  let ideas = 0;
  try {
    for (const uid of await accountsWithTimers()) {
      const left = budget - (Date.now() - started);
      if (left < 20_000) break;
      ideas += await runDueFor(uid, left);
    }
    return Response.json({ ok: true, ideas });
  } catch (err) {
    console.error("[video-hub] tick failed:", err);
    return Response.json({ ok: false, error: "The idea timer hit a problem; it'll run again on the next tick." }, { status: 500 });
  }
}

export const GET = tick;
export const POST = tick;
