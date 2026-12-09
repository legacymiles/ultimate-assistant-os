import { NextResponse } from "next/server";
import { aiKey } from "@/lib/ai/provider";
import { detect, type KnownContext } from "@/lib/capture/detect";
import { gateTurns } from "@/lib/capture/gate";
import { scrubTurns } from "@/lib/capture/scrub";
import type { CaptureBatch, CaptureSource } from "@/lib/capture/types";

// POST /api/jarvis/capture/detect
//   { turns: string[], known: KnownContext, source: CaptureSource }
//
// A few of the owner's own turns in, proposed facts out. Called by Jarvis after
// each turn of chat.
//
// It returns facts that have NOT been judged. Deciding "new" from "already
// knew that" needs the owner's actual record, and that record lives in their
// browser — so `judgeAll` runs there, on the full tree, and this route is told
// only the NAMES of what exists (`known`) so the model can aim a fact at the
// right folder. The values never leave the device to be compared.
//
// Always 200 with a `status`. A capture that fails must be silent: this runs
// after every turn, and an error toast on a feature nobody asked to run is
// worse than the missed fact.

export const runtime = "nodejs";
export const maxDuration = 60;

type Status = "ok" | "quiet" | "no-key" | "failed";

function done(status: Status, batch: CaptureBatch | null = null, note = "") {
  return NextResponse.json({ status, batch, note });
}

function coerceKnown(v: unknown): KnownContext {
  const o = (v ?? {}) as Record<string, unknown>;
  const list = (x: unknown, max: number) =>
    (Array.isArray(x) ? x : []).map((s) => String(s).slice(0, 80)).filter(Boolean).slice(0, max);
  return {
    profilePaths: list(o.profilePaths, 80),
    folders: list(o.folders, 60),
    people: (Array.isArray(o.people) ? o.people : []).slice(0, 60).map((p) => {
      const q = (p ?? {}) as Record<string, unknown>;
      return {
        displayName: String(q.displayName ?? "").slice(0, 80),
        kind: String(q.kind) === "business" ? ("business" as const) : ("person" as const),
      };
    }).filter((p) => p.displayName),
  };
}

export async function POST(req: Request) {
  let turns: string[] = [];
  let known: KnownContext;
  let source: CaptureSource;

  try {
    const body = (await req.json()) as { turns?: unknown; known?: unknown; source?: unknown };
    turns = (Array.isArray(body.turns) ? body.turns : []).map((t) => String(t).slice(0, 4_000)).slice(-8);
    known = coerceKnown(body.known);
    const s = (body.source ?? {}) as Record<string, unknown>;
    source = {
      kind: String(s.kind) === "claude-code" ? "claude-code" : "jarvis-chat",
      label: String(s.label ?? "this conversation").slice(0, 80),
      ref: s.ref ? String(s.ref).slice(0, 120) : undefined,
    };
  } catch {
    return done("failed", null, "Could not read the request.");
  }

  // The free heuristic first. Most turns stop here and cost nothing.
  const scrubbed = scrubTurns(turns);
  const gated = gateTurns(scrubbed);
  if (!gated.pass) return done("quiet");

  if (!aiKey()) return done("no-key", null, "No AI key set, so nothing was read from the conversation.");

  try {
    const { facts, knownCount } = await detect(gated.text, known);
    const batch: CaptureBatch = {
      id: `cb-${Date.now().toString(36)}`,
      at: new Date().toISOString(),
      source,
      // Provisional verdicts; the browser re-judges against the real record.
      facts: facts.map((f) => ({ ...f, verdict: "new" as const, chosen: true })),
      knownCount,
    };
    return done("ok", batch);
  } catch (err) {
    console.error("Capture detect failed:", err);
    return done("failed", null, "The model could not read that turn.");
  }
}
