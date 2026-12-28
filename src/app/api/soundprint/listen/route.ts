import { NextResponse } from "next/server";
import { aiEndpoint } from "@/lib/ai/provider";
import { LISTEN_MODEL, aiReady, chatJson } from "@/lib/music-classified/ai";
import { LISTEN_SYSTEM, listenPrompt } from "@/lib/soundprint/brain";
import { readHearing } from "@/lib/soundprint/hearing";
import { namesFromFiles } from "@/lib/soundprint/spec";
import { failure, requireOwner } from "@/lib/soundprint/server/access";
import { StoreError } from "@/lib/soundprint/server/store";

export const runtime = "nodejs";
export const maxDuration = 300;

/** ~5 minutes of 16 kHz mono WAV, base64. The browser caps what it sends to this. */
const MAX_CLIP_CHARS = 13_500_000;

// POST /api/soundprint/listen
// Body: { clip: base64, format: "wav"|"mp3", durationSec, clipFrom, clipTo,
//         sections: [{label,startSec,endSec}], bpm?, key?, question?, fileName? }
// → { hearing: HearingNotes }  or  { hearing: null, reason }
//
// The one place Soundprint sends a song to a model. A model that takes audio
// (LISTEN_MODEL, Gemini on OpenRouter) is SENT the recording and reports what
// it hears; nothing downstream may describe a song this route did not hear.
// With no way to hear, it says so — it never answers with a guess.
export async function POST(req: Request) {
  try {
    await requireOwner();
    // A body that is not JSON is answered with a plain 400 just below, not ignored.
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) throw new StoreError(400, "The audio didn't arrive — it may be too large to send.");
    const clip = typeof b.clip === "string" ? b.clip : "";
    if (!clip) throw new StoreError(400, "There was no audio to listen to.");
    if (clip.length > MAX_CLIP_CHARS) throw new StoreError(413, "That stretch of audio is too long to send in one go.");
    const format = b.format === "mp3" ? "mp3" : "wav";
    const durationSec = Number(b.durationSec) || 0;
    const clipFrom = Math.max(0, Number(b.clipFrom) || 0);
    const clipTo = Math.min(durationSec || Infinity, Number(b.clipTo) || durationSec);
    const question = typeof b.question === "string" ? b.question.trim().slice(0, 600) : undefined;
    const sections = (Array.isArray(b.sections) ? b.sections : [])
      .slice(0, 40)
      .map((x) => x as { label?: unknown; startSec?: unknown; endSec?: unknown })
      .map((x) => ({ label: String(x.label ?? "").slice(0, 30), startSec: Number(x.startSec) || 0, endSec: Number(x.endSec) || 0 }));
    const names = namesFromFiles([String(b.fileName ?? "")]);

    if (!aiReady() || aiEndpoint()?.provider !== "openrouter") {
      return NextResponse.json({
        hearing: null,
        reason: "Hearing a song needs an OpenRouter key (Setup › Keys). Everything measured from the audio is still here — tempo, sections, drops — but nothing has listened to the vocals or instruments yet.",
      });
    }

    const prompt = listenPrompt({
      durationSec,
      clipFrom,
      clipTo,
      sections,
      bpm: Number(b.bpm) || undefined,
      key: typeof b.key === "string" ? b.key : undefined,
      question,
    });
    try {
      const raw = await chatJson(
        LISTEN_SYSTEM,
        [
          { type: "text", text: prompt },
          { type: "input_audio", input_audio: { data: clip, format } },
        ],
        { model: LISTEN_MODEL, maxTokens: 9000, timeoutMs: 240_000, temperature: 0.2 },
      );
      return NextResponse.json({ hearing: readHearing(raw, { model: LISTEN_MODEL, clipFrom, clipTo, question, names }) });
    } catch (err) {
      console.error("[soundprint/listen] the listener failed:", err);
      return NextResponse.json({
        hearing: null,
        reason: `The listening model didn't answer (${(err as Error).message.slice(0, 140)}). The measured analysis stands — press Listen again to retry.`,
      });
    }
  } catch (err) {
    return failure(err, "listen");
  }
}
