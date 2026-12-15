import { NextResponse } from "next/server";

import { fromBase64, pcmToWav } from "@/lib/realtime-agent/pcm";
import { rateFromMime } from "@/lib/realtime-agent/combo";
import { findVoice } from "@/lib/realtime-agent/voices";
import { accessToken } from "@/lib/realtime-agent/server/googleAuth";
import { geminiSetup } from "@/lib/realtime-agent/server/geminiStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/realtime-agent/voice/sample?v=Kore — a few seconds of that voice, as WAV
//
// So a voice can be heard BEFORE a billed session is opened on it. Spoken by
// Google's speech model with the same prebuilt voice names the live model
// uses, through the same service account as the "Your own face" agent.
//
// Cost: a sample is about four seconds of Google speech — a small fraction of
// a cent — and the browser keeps it for a month (`Cache-Control`), so playing
// it again costs nothing. Nothing is stored here.
//
// Access: owner-only through `routeAccess`, like every unlisted /api path.

const MODELS = ["gemini-2.5-flash-tts", "gemini-2.5-flash-preview-tts"];

function line(name: string): string {
  return `Hi, I'm ${name}. This is how I'll sound when we talk.`;
}

export async function GET(request: Request) {
  const voice = findVoice(new URL(request.url).searchParams.get("v"));
  if (!voice) return NextResponse.json({ error: "That isn't one of Google's voices." }, { status: 400 });

  const { sa, project } = await geminiSetup();
  if (!sa || !project) {
    return NextResponse.json(
      { error: "Samples use Google's half — add the Google key on this agent's setup screen first.", blocker: "no-google" },
      { status: 503 },
    );
  }
  const token = await accessToken(sa);
  if (!token) return NextResponse.json({ error: "Google refused the saved credentials." }, { status: 401 });

  for (const model of MODELS) {
    const url = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(project)}/locations/global/publishers/google/models/${model}:generateContent`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: line(voice.name) }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice.name } } },
          },
        }),
        signal: AbortSignal.timeout(25_000),
        cache: "no-store",
      });
      // A model this project can't reach: try the next name before giving up.
      if (res.status === 404 || res.status === 400) continue;
      if (!res.ok) break;
      const body = (await res.json()) as {
        candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[];
      };
      const part = body.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (!part?.data) continue;
      const wav = pcmToWav(fromBase64(part.data), rateFromMime(part.mimeType));
      return new NextResponse(Buffer.from(wav), {
        headers: {
          "Content-Type": "audio/wav",
          // Private: the route is owner-only. A month: a voice doesn't change.
          "Cache-Control": "private, max-age=2592000, immutable",
        },
      });
    } catch {
      /* a timeout on one model is worth one more try on the next */
    }
  }
  // Never pass Google's message through: it can name the project and caller.
  return NextResponse.json(
    { error: "Google couldn't speak a sample just now. The voice still works when you start him." },
    { status: 502 },
  );
}
