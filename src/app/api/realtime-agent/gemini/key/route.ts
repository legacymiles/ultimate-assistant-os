import { NextResponse } from "next/server";

import { REGIONS } from "@/lib/realtime-agent/gemini";
import { checkServiceAccount } from "@/lib/realtime-agent/server/googleAuth";
import { clearGemini, geminiState, saveGemini } from "@/lib/realtime-agent/server/geminiStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET    /api/realtime-agent/gemini/key — is Google set up, and as whom
// POST   /api/realtime-agent/gemini/key — { serviceAccount, project, region }
// DELETE /api/realtime-agent/gemini/key — forget it
//
// The service-account JSON holds a private key, so it goes ONE WAY. GET
// answers with the account's email address, the project and the region, and
// never the key. A route that can read the key back is a route that leaks it.
//
// Access: none of its own — `routeAccess` defaults unlisted /api paths to
// "owner", so a stranger is refused before any of this runs.

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET() {
  return NextResponse.json({ ...(await geminiState()), regions: REGIONS }, noStore);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    serviceAccount?: unknown;
    project?: unknown;
    region?: unknown;
  };
  const raw = typeof body.serviceAccount === "string" ? body.serviceAccount : "";
  const wrong = checkServiceAccount(raw);
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400, ...noStore });

  const ok = await saveGemini({
    serviceAccount: raw,
    project: typeof body.project === "string" ? body.project : undefined,
    region: typeof body.region === "string" ? body.region : undefined,
  });
  if (!ok) {
    return NextResponse.json(
      { error: "This host can't save credentials. Set GOOGLE_SERVICE_ACCOUNT_JSON in the project's environment variables instead." },
      { status: 503, ...noStore },
    );
  }
  const state = await geminiState();
  if (!state.project) {
    // A key with no project is half a setup: Vertex addresses are built from
    // the project id, so say it rather than failing at the socket.
    return NextResponse.json(
      { ...state, regions: REGIONS, warn: "That key has no project id in it. Type your Google Cloud project id so he knows where to connect." },
      noStore,
    );
  }
  return NextResponse.json({ ...state, regions: REGIONS }, noStore);
}

export async function DELETE() {
  await clearGemini();
  return NextResponse.json({ ...(await geminiState()), regions: REGIONS }, noStore);
}
