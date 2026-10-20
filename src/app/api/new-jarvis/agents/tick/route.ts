import { runCloudTick } from "@/lib/new-jarvis/server/cloudRunner";

// ---------------------------------------------------------------------------
// GET|POST — the website runner's heartbeat for 24/7 Agents.
//
// GitHub Actions calls this every 15 minutes (.github/workflows/agents-tick.yml)
// so website agents keep working with every browser closed. Each call runs
// whatever website steps are due, for every account that has them, on free
// OpenRouter models only. Safe to call any number of times: a step can only be
// claimed once. If AGENTS_TICK_TOKEN is set, callers must send it as a bearer
// token. Session-exempt in middleware.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function tick(req: Request) {
  const token = process.env.AGENTS_TICK_TOKEN;
  if (token && req.headers.get("authorization") !== `Bearer ${token}`) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  try {
    const { steps } = await runCloudTick(45_000);
    return Response.json({ ok: true, steps });
  } catch (err) {
    console.error("[24/7 agents] tick failed:", err);
    return Response.json({ ok: false, error: "The website runner hit a problem; it runs again on the next tick." }, { status: 500 });
  }
}

export const GET = tick;
export const POST = tick;
