import { NextResponse } from "next/server";
import { AgentError, beat, claim, fail, noteWorker, parseReport, report, type Job } from "@/lib/new-jarvis/agents";
import { updateAgents, workerUid } from "@/lib/new-jarvis/server/agentsStore";

// ---------------------------------------------------------------------------
// The VPS worker's door (scripts/agents-worker.mjs). Token-authenticated with
// JARVIS_MCP_TOKEN, pinned to one account; session-exempt in middleware.
//
//   POST { action: "claim", worker, os?, version?, claude? }
//        -> { job } | 204 when nothing is due        (also: "I'm alive")
//   POST { action: "beat", id, worker, lines[] }     -> { stop }   keep the lease, feed the live view
//   POST { action: "report", id, worker, raw }       -> { ok, parsed }  raw = Claude Code's final text
//   POST { action: "fail", id, worker, error }       -> { ok }    the step died; agent goes Interrupted
//
// The worker is deliberately dumb: what a step is told, and what its answer
// means, are both decided here, by the tested functions in agents.ts.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function str(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export async function POST(req: Request) {
  const who = workerUid(req);
  if ("error" in who) return NextResponse.json({ error: who.error }, { status: who.status });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Empty request." }, { status: 400 });
  const worker = str(body.worker, 80) || "worker";
  const id = str(body.id, 80);
  const now = new Date().toISOString();

  try {
    switch (body.action) {
      case "claim": {
        let job: Job | null = null;
        await updateAgents(who.uid, (d) => {
          const seen = noteWorker(d, { name: worker, os: str(body.os, 40), version: str(body.version, 20), claude: body.claude === true }, now);
          // The VPS worker only takes VPS agents; website agents run from the tick.
          const r = claim(seen, worker, now, "vps");
          job = r.job;
          return r.doc;
        });
        if (!job) return new NextResponse(null, { status: 204 });
        const j = job as Job;
        return NextResponse.json({
          job: {
            id: j.agent.id,
            name: j.agent.name,
            step: j.step,
            workspace: j.agent.workspace,
            stepMinutes: j.agent.budget.stepMinutes,
            prompt: j.prompt,
          },
        });
      }
      case "beat": {
        let stop = true;
        const lines = Array.isArray(body.lines) ? body.lines.filter((l): l is string => typeof l === "string").slice(0, 40) : [];
        await updateAgents(who.uid, (d) => {
          const r = beat(noteWorker(d, { name: worker, os: d.worker?.os, version: d.worker?.version, claude: d.worker?.claude }, now), id, worker, lines, now);
          stop = r.stop;
          return r.doc;
        });
        return NextResponse.json({ stop });
      }
      case "report": {
        const raw = typeof body.raw === "string" ? body.raw.slice(0, 60_000) : "";
        const parsed = parseReport(raw);
        await updateAgents(who.uid, (d) =>
          parsed
            ? report(d, id, worker, parsed, now)
            : // Claude Code finished but wrote no report block: keep the tail of
              // what it said, so the step is not a blank, and carry on.
              report(d, id, worker, { summary: `Step ended without a report. Last words: ${raw.replace(/\s+/g, " ").slice(-400) || "(nothing)"}` }, now),
        );
        return NextResponse.json({ ok: true, parsed: Boolean(parsed) });
      }
      case "fail": {
        await updateAgents(who.uid, (d) => fail(d, id, worker, str(body.error, 800), now));
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof AgentError) return NextResponse.json({ error: e.message }, { status: 400 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong." }, { status: 500 });
  }
}
