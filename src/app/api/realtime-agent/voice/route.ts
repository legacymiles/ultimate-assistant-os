import { NextResponse } from "next/server";

import { cleanVoice, mayAutoPick, type VoiceChoice } from "@/lib/realtime-agent/voices";
import { saveVoice, storedVoice } from "@/lib/realtime-agent/server/voiceStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET  /api/realtime-agent/voice — the voice the "Your own face" agent speaks in
// POST /api/realtime-agent/voice — { voice, faceId, auto }
//
// `auto: true` is the photo's pick and is only taken when the face changed
// (`mayAutoPick`): re-checking the same photo never undoes a voice chosen by
// hand. `auto: false` is the owner's own choice and always wins.
//
// Access: none of its own — every unlisted /api path is owner-only in
// `routeAccess`, and the middleware runs before this.

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET() {
  return NextResponse.json({ choice: await storedVoice() }, noStore);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    voice?: unknown;
    faceId?: unknown;
    auto?: unknown;
    presents?: unknown;
  };
  const voice = cleanVoice(body.voice);
  if (!voice) return NextResponse.json({ error: "That isn't one of Google's voices." }, { status: 400, ...noStore });
  const faceId = typeof body.faceId === "string" ? body.faceId.slice(0, 120) : "";
  const auto = body.auto === true;

  const stored = await storedVoice();
  if (auto && !mayAutoPick(stored, faceId)) {
    // Not an error: the owner already chose for this face, and that stands.
    return NextResponse.json({ choice: stored, kept: true }, noStore);
  }
  const p = body.presents;
  const next: VoiceChoice = {
    voice,
    faceId,
    auto,
    ...(auto && (p === "female" || p === "male" || p === "unsure") ? { presents: p } : {}),
  };
  const ok = await saveVoice(next);
  if (!ok) {
    return NextResponse.json(
      { choice: next, saved: false, error: "Couldn't remember that voice on the server; it's used for this visit only." },
      noStore,
    );
  }
  return NextResponse.json({ choice: next, saved: true }, noStore);
}
