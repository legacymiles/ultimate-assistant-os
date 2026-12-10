import { NextResponse } from "next/server";
import { fishConfigured, fishTts } from "@/lib/music-creator/fish";
import { libraryUid, putPersonaAsset } from "@/lib/music-creator/library";
import { probeAudio } from "@/lib/music-creator/vocalAudio";

// POST /api/music-creator/voice/adlibs
// Body: { personaId, modelId, items: [{ id, text }] }
//
// Speaks each ad-lib with the persona's trained voice and stores the result as
// an account asset. These are the clips the lab can preview and the delivery
// planner can place in a song. The endpoint is intentionally explicit: no
// audio is invented for an artist whose voice model has not been trained.

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (!fishConfigured()) {
    return NextResponse.json(
      { error: "No trained-voice provider is configured. Add FISH_API_KEY and train a Studio voice first." },
      { status: 503 },
    );
  }
  const uid = await libraryUid();
  if (!uid) return NextResponse.json({ error: "Sign in to generate ad-lib audio." }, { status: 401 });
  const personaId = String(body.personaId ?? "");
  const modelId = String(body.modelId ?? "");
  if (!/^[A-Za-z0-9_-]{1,48}$/.test(personaId)) return NextResponse.json({ error: "Bad persona id." }, { status: 400 });
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(modelId)) {
    return NextResponse.json({ error: "Train a voice model before generating ad-libs." }, { status: 400 });
  }
  const items = Array.isArray(body.items) ? (body.items as unknown[]).slice(0, 12) : [];
  if (!items.length) return NextResponse.json({ error: "No ad-libs to generate." }, { status: 400 });

  const out: { id: string; audioPath?: string; durationS?: number; error?: string }[] = [];
  for (const raw of items) {
    const item = raw as Record<string, unknown>;
    const id = String(item.id ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);
    const text = String(item.text ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!id || !text) continue;
    try {
      const audio = await fishTts({ text, referenceId: modelId, format: "mp3" });
      const probe = await probeAudio(audio.bytes);
      const audioPath = `personas/${personaId}/adlibs/${id}.mp3`;
      await putPersonaAsset(uid, audioPath, audio.bytes, "audio/mpeg");
      out.push({ id, audioPath, durationS: Math.round(probe.durationS * 10) / 10 });
    } catch (err) {
      out.push({ id, error: (err as Error).message });
    }
  }
  return NextResponse.json({ adlibs: out });
}
