import { NextResponse } from "next/server";
import { aiKey } from "@/lib/ai/provider";
import { callerIsHubOwner } from "@/lib/hubOwner";
import { detect } from "@/lib/capture/detect";
import { gateTurns } from "@/lib/capture/gate";
import { addBatch, drainInbox } from "@/lib/capture/inbox";
import { scrubTurns } from "@/lib/capture/scrub";
import { mcpContext } from "@/lib/jarvis/server/mcpAuth";
import type { CaptureBatch } from "@/lib/capture/types";

// ---------------------------------------------------------------------------
// The door a conversation outside the browser comes in through.
//
//   POST /api/jarvis/capture/inbox      Authorization: Bearer <JARVIS_MCP_TOKEN>
//     { turns: string[], label?: string, ref?: string }
//     A Claude Code session hands over the owner's own turns. Nothing is
//     written to their record — the facts are queued for the same popup a
//     Jarvis-chat capture uses. An outside caller can ASK; only the owner's
//     browser can write.
//
//   GET /api/jarvis/capture/inbox       (the owner's session)
//     Jarvis drains what is waiting, judges it against the real record, and
//     shows the popup.
//
// Same token and pinned account as the memory connector, so the Claude Code
// hook needs nothing the owner has not already set up. Token-exempt in
// middleware by exact path, checked here.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The inbox is keyed by the pinned account, so both sides agree on the file. */
function inboxKey(): string {
  return process.env.JARVIS_MCP_USER_ID || "owner";
}

export async function POST(req: Request) {
  const ctx = mcpContext(req);
  if (!ctx.available) return NextResponse.json({ error: ctx.reason }, { status: ctx.status });

  let turns: string[] = [];
  let label = "a Claude Code session";
  let ref: string | undefined;
  try {
    const body = (await req.json()) as { turns?: unknown; label?: unknown; ref?: unknown };
    turns = (Array.isArray(body.turns) ? body.turns : []).map((t) => String(t).slice(0, 4_000)).slice(-12);
    if (body.label) label = String(body.label).slice(0, 80);
    if (body.ref) ref = String(body.ref).slice(0, 120);
  } catch {
    return NextResponse.json({ error: "Could not read the request." }, { status: 400 });
  }

  // Scrubbed BEFORE the gate and before the model: terminal text has never
  // left the owner's machine before, so this is the line that decides what
  // this feature is allowed to have cost them.
  const scrubbed = scrubTurns(turns);
  const gated = gateTurns(scrubbed, 12);
  if (!gated.pass) return NextResponse.json({ status: "quiet", queued: 0 });

  if (!aiKey()) {
    return NextResponse.json(
      { status: "no-key", queued: 0, note: "No AI key set on the hub, so the session was not read." },
      { status: 200 },
    );
  }

  try {
    // No `known` context: this process cannot see the owner's browser record.
    // Verdicts are assigned when their browser drains the inbox.
    const { facts, knownCount } = await detect(gated.text, { profilePaths: [], people: [], folders: [] });
    if (!facts.length) return NextResponse.json({ status: "ok", queued: 0 });

    const batch: CaptureBatch = {
      id: `cb-${Date.now().toString(36)}`,
      at: new Date().toISOString(),
      source: { kind: "claude-code", label, ref },
      facts: facts.map((f) => ({ ...f, verdict: "new" as const, chosen: true })),
      knownCount,
    };
    await addBatch(inboxKey(), batch);
    return NextResponse.json({ status: "ok", queued: facts.length });
  } catch (err) {
    console.error("Capture inbox failed:", err);
    return NextResponse.json({ error: "The model could not read that session." }, { status: 502 });
  }
}

export async function GET() {
  if (!(await callerIsHubOwner())) {
    return NextResponse.json({ batches: [] }, { status: 403 });
  }
  const batches = await drainInbox(inboxKey());
  return NextResponse.json({ batches });
}
