import { NextResponse } from "next/server";
import { tickAll } from "@/lib/jarvis-remote/server/service";

// Called every 15 minutes by .github/workflows/personas-tick.yml so schedules
// for brand-cloud devices run with the laptop off. It only runs what owners
// scheduled, once per day each. Same optional bearer token as the other ticks.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const token = process.env.PERSONAS_TICK_TOKEN;
  if (token && req.headers.get("authorization") !== `Bearer ${token}`) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, homes: await tickAll() });
}
