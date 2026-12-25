import { NextResponse } from "next/server";

import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { readScan, saveScan } from "@/lib/new-jarvis/server/inventoryStore";

// ---------------------------------------------------------------------------
// The owner's PC inventory, so every device sees it.
//
//   GET   -> { scan, media, savedAt }   the last scan any of their machines posted
//   PUT   -> the same, after storing what this machine just measured
//
// The PC is the only thing that can SCAN. This route is only the memory of it,
// which is what makes the Router worth opening on a phone.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 640_000;

function signIn() {
  return NextResponse.json({ error: "Sign in to Jarvis to see your models." }, { status: 401 });
}

export async function GET() {
  const uid = await browserUid();
  if (!uid) return signIn();
  return NextResponse.json(await readScan(uid));
}

export async function PUT(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();

  const raw = await req.text();
  if (raw.length > MAX_BODY) {
    return NextResponse.json({ error: "That scan is too large to remember." }, { status: 413 });
  }
  let body: { scan?: unknown; media?: unknown };
  try {
    body = JSON.parse(raw || "{}") as { scan?: unknown; media?: unknown };
  } catch {
    return NextResponse.json({ error: "That was not a scan." }, { status: 400 });
  }

  try {
    return NextResponse.json(await saveScan(uid, body.scan, body.media));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "The scan could not be remembered." },
      { status: 500 },
    );
  }
}
