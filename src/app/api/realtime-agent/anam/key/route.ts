import { NextResponse } from "next/server";

import { checkKey, keyLine } from "@/lib/realtime-agent/key";
import { clearKey, keyState, saveKey } from "@/lib/realtime-agent/server/keyStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET    /api/realtime-agent/anam/key  — is there one, and which
// POST   /api/realtime-agent/anam/key  — { key } pasted in the page
// DELETE /api/realtime-agent/anam/key  — forget it
//
// The key goes IN here and never comes back out: GET answers with its last
// four characters and nothing more. That is deliberate — a page that can read
// the key back is a page that leaks it to anything reading the page.
//
// Access: none of its own, on purpose. `routeAccess` in lib/hubAccess.ts
// defaults every unlisted path to "owner", so a stranger gets 401 and a
// signed-in non-owner 403 before any of this runs.

const noStore = { headers: { "Cache-Control": "no-store" } };

async function view() {
  const s = await keyState();
  return { ...s, line: keyLine(s.source, s.tail) };
}

export async function GET() {
  return NextResponse.json(await view(), noStore);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { key?: unknown };
  const raw = typeof body.key === "string" ? body.key : "";
  const wrong = checkKey(raw);
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400, ...noStore });
  if (!(await saveKey(raw))) {
    // The one honest failure: no service role key, so there is nowhere on this
    // host to keep it. Say what to do instead of "something went wrong".
    return NextResponse.json(
      { error: "This host can't save a key. Set ANAM_API_KEY in the project's environment variables instead." },
      { status: 503, ...noStore },
    );
  }
  return NextResponse.json(await view(), noStore);
}

export async function DELETE() {
  await clearKey();
  return NextResponse.json(await view(), noStore);
}
