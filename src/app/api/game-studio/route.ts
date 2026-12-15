// Game Studio's browser API. GET lists projects; POST runs one operation from
// `src/lib/game-studio/server/ops.ts` — the same operations Jarvis's chat
// tool and Claude Code's connector tools run, so all three change a game the
// same way.

import { NextResponse } from "next/server";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { runOp, type GameOp } from "@/lib/game-studio/server/ops";

export const dynamic = "force-dynamic";

const OPS = new Set([
  "list",
  "get",
  "request",
  "set_section",
  "upsert_asset",
  "asset_status",
  "add_reference",
  "set_analysis",
  "record_run",
  "record_qa",
  "close_issue",
  "add_version",
  "set_mode",
  "pin_engine",
]);

export async function GET() {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in to see your games." }, { status: 401 });
  try {
    return NextResponse.json(await runOp(uid, "game-studio", { op: "list" }));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in to change your games." }, { status: 401 });
  let body: GameOp;
  try {
    body = (await req.json()) as GameOp;
  } catch {
    return NextResponse.json({ error: "Send JSON: { op, … }." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !OPS.has((body as { op?: string }).op ?? "")) {
    return NextResponse.json({ error: "Unknown operation." }, { status: 400 });
  }
  try {
    // Jarvis's chat posts here from the browser too; it says so, so the
    // project's history shows which door a change came through.
    const from = (body as { from?: string }).from === "jarvis" ? "jarvis" : "game-studio";
    return NextResponse.json(await runOp(uid, from, body));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: /No Game Studio project/.test(msg) ? 404 : 500 });
  }
}
