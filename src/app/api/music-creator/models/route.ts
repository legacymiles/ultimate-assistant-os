import { NextResponse } from "next/server";
import { defaultModels } from "@/lib/music-creator/persona";
import { modelCaps } from "@/lib/music-creator/serverCaps";

// GET /api/music-creator/models
// What the model rack should show as available right now, and what "Auto"
// resolves to. The client also receives the per-slot catalogue itself from
// lib/music-creator/persona, so only the capability snapshot is sent.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const caps = await modelCaps();
  return NextResponse.json({ caps, auto: defaultModels(caps) });
}
