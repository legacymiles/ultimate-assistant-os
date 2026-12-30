import { NextResponse } from "next/server";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { readDesk, rememberTurn, undoTurn, updateDesk, wipeDesk } from "@/lib/vendor-sourcing/server/store";
import { applyTool, deskBrief, deskRow } from "@/lib/vendor-sourcing/agent";
import { reportServer } from "@/lib/site-errors/store";
import { comparison, rank, summary, type RankOptions, type SourcingDoc } from "@/lib/vendor-sourcing/engine";

// ---------------------------------------------------------------------------
// The sourcing desk, for the browser.
//
//   GET  ?lane=&category=&market=&q=…   -> the board, scored and ranked
//   POST { tool, args, turn? }          -> the same board, after the change
//   POST { undo: turn }                 -> the board as it was before that chat turn
//
// Every change goes through the SAME tools the chat harness uses
// (src/lib/vendor-sourcing/agent.ts), so a button and a sentence can never
// drift apart - pressing Rate 8/10 and typing "rate it 8" write the identical
// row, and there is one set of rules to test.
//
// Supplier prices and what the owner paid are their trade secrets: every read
// is scoped to the signed-in account and the table is never exposed.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_BODY = 200_000;

function signIn() {
  return NextResponse.json({ error: "Sign in to Jarvis to open your vendor database." }, { status: 401 });
}

function view(doc: SourcingDoc, opts: RankOptions, extra: Record<string, unknown> = {}) {
  return NextResponse.json({
    rows: rank(doc, opts),
    compare: comparison(doc),
    summary: summary(doc),
    vendors: doc.vendors,
    samples: doc.samples,
    purchases: doc.purchases,
    messages: doc.messages,
    costing: doc.costing,
    updatedAt: doc.updatedAt,
    // What the chat is told about the desk before it thinks.
    brief: deskBrief(doc),
    ...extra,
  });
}

function optsFrom(url: URL): RankOptions {
  const n = (k: string) => {
    const raw = url.searchParams.get(k);
    const parsed = raw === null ? NaN : Number(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  const lane = url.searchParams.get("lane");
  return {
    lane: lane === "cheapest" || lane === "quality" || lane === "value" ? lane : "value",
    category: (url.searchParams.get("category") as RankOptions["category"]) ?? "all",
    market: (url.searchParams.get("market") as RankOptions["market"]) ?? "all",
    maxMoq: n("maxMoq"),
    maxLandedCents: n("maxLanded"),
    minGsm: n("minGsm"),
    minReliability: n("minReliability"),
    minMyRating: n("minMyRating"),
    q: url.searchParams.get("q") ?? undefined,
  };
}

export async function GET(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();
  try {
    return view(await readDesk(uid), optsFrom(new URL(req.url)));
  } catch (err) {
    await reportServer(err, "vendor-sourcing/read");
    return NextResponse.json({ error: "Your vendor database didn't open. Reload the page and it will try again." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();

  const raw = await req.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "That was too much at once. Send it in smaller pieces." }, { status: 413 });

  let body: { tool?: string; args?: Record<string, unknown>; wipe?: boolean; turn?: string; undo?: string; view?: Record<string, string> };
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return NextResponse.json({ error: "That request didn't arrive in one piece. Try again." }, { status: 400 });
  }

  const url = new URL(req.url);
  for (const [k, v] of Object.entries(body.view ?? {})) if (v) url.searchParams.set(k, v);
  const opts = optsFrom(url);

  try {
    if (body.wipe) {
      if (!(await wipeDesk(uid))) throw new Error("wipe refused");
      return view(await readDesk(uid), opts, { said: "Your vendor database is empty again. That cannot be undone." });
    }

    if (body.undo) {
      const doc = await undoTurn(uid, String(body.undo).slice(0, 60));
      if (!doc) {
        return NextResponse.json({ error: "Your desk has changed since then, so I left it alone. Remove the row by hand if you don't want it." }, { status: 409 });
      }
      return view(doc, opts, { said: "Undone. Your desk is back the way it was.", changed: true });
    }

    const tool = String(body.tool ?? "");
    if (!tool) return NextResponse.json({ error: "Nothing to do - no action was named." }, { status: 400 });

    let before: SourcingDoc | null = null;
    const args = body.args ?? {};
    const { doc, out } = await updateDesk(uid, (d) => {
      before = d;
      const result = applyTool(d, tool, args);
      return { doc: result.doc, out: result };
    });
    if (body.turn && before && !out.readOnly) await rememberTurn(uid, String(body.turn).slice(0, 60), before, doc);
    return view(doc, { ...opts, ...(out.view ?? {}) }, {
      said: out.said,
      changed: !out.readOnly,
      moved: out.view ?? null,
      row: out.readOnly ? null : deskRow(doc, tool, args),
    });
  } catch (err) {
    await reportServer(err, `vendor-sourcing/${body.tool ?? "action"}`);
    const message = err instanceof Error && /SUPABASE_SERVICE_ROLE_KEY|couldn't be saved/.test(err.message)
      ? err.message
      : "That change didn't save. Nothing was lost - try it again.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
