import { libraryUid } from "@/lib/music-creator/library";
import { personaId as personaSlug } from "@/lib/music-creator/persona";
import { trainStudioVoice } from "@/lib/music-creator/voiceTraining";

// POST /api/music-creator/voice/train
// Body: { artist, personaId?, sampleUrls?: string[], title? }
//
// Streams the real training pipeline as NDJSON:
//   collect → isolate → prepare → upload → train → test → quality → done
//
// This is a long request on purpose: it creates a persistent Fish Audio voice
// model and waits for it. The client shows every stage. Nothing is marked
// "trained" unless the provider says so and the test lines produce audio.

export const runtime = "nodejs";
export const maxDuration = 300;

const ID_RE = /^[A-Za-z0-9_-]{1,48}$/;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const uid = await libraryUid();
  if (!uid) return Response.json({ error: "Sign in to train and save a voice model." }, { status: 401 });

  const artist = String(body.artist ?? "").trim().slice(0, 80);
  if (!artist) return Response.json({ error: "Artist name is required." }, { status: 400 });
  const requested = String(body.personaId ?? "");
  const personaId = ID_RE.test(requested) ? requested : personaSlug(artist);
  const sampleUrls = Array.isArray(body.sampleUrls)
    ? (body.sampleUrls as unknown[]).map((u) => String(u)).filter((u) => /^https:\/\//.test(u)).slice(0, 4)
    : [];
  const title = String(body.title ?? "").trim().slice(0, 120) || undefined;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: Record<string, unknown>) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        const result = await trainStudioVoice({
          uid,
          artist,
          personaId,
          sampleUrls,
          title,
          onStage: (stage) => send({ type: "stage", ...stage }),
        });
        send({ type: "result", voiceModel: result.model, warnings: result.warnings });
      } catch (err) {
        send({ type: "error", error: (err as Error).message });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
