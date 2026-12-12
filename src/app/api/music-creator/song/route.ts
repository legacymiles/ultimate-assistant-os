import { DEFAULT_MODEL, aiConfigured, aiFetch } from "@/lib/ai/provider";
import type { ArtistPersona } from "@/lib/music-creator/persona";
import {
  type SongInput,
  type SongMode,
  type SongPlan,
  offlineSongPlan,
  sanitizeSongPlan,
  songSystem,
  songUser,
} from "@/lib/music-creator/song";

// POST /api/music-creator/song
// Body: { persona, input: { mode, brief, lyrics?, language?, length? } }
//
// Streams NDJSON so the studio can show the song being written:
//   {"type":"stage","stage":"read","label":"...","pct":15}
//   {"type":"result","plan":SongPlan,"engine":"ai"|"local","warning"?:...}
//
// No GPU. The writing layer runs on the hub's text model and falls back to a
// local plan — which for lyrics mode is the user's own words plus the persona's
// style line, not a fabricated song.

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BRIEF = 4_000;
const MAX_LYRICS = 8_000;
const MODES = new Set<SongMode>(["idea", "lyrics", "instrumental"]);

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const rawPersona = body.persona as Partial<ArtistPersona> | undefined;
  if (!rawPersona || typeof rawPersona.artist !== "string" || !rawPersona.voice || !rawPersona.production) {
    return Response.json({ error: "Pick an artist persona first." }, { status: 400 });
  }
  if (JSON.stringify(rawPersona).length > 24_000) {
    return Response.json({ error: "That persona is too large to send." }, { status: 413 });
  }
  const persona = rawPersona as ArtistPersona;

  const raw = (body.input ?? {}) as Record<string, unknown>;
  const mode = MODES.has(raw.mode as SongMode) ? (raw.mode as SongMode) : "idea";
  const input: SongInput = {
    mode,
    brief: String(raw.brief ?? "").slice(0, MAX_BRIEF),
    lyrics: String(raw.lyrics ?? "").slice(0, MAX_LYRICS),
    language: String(raw.language ?? "").slice(0, 40),
    length: raw.length === "short" ? "short" : "full",
  };
  if (mode === "idea" && !input.brief.trim()) {
    return Response.json({ error: "Type an idea for the song first." }, { status: 400 });
  }
  if (mode === "lyrics" && !input.lyrics?.trim()) {
    return Response.json({ error: "Paste the lyrics the persona should perform." }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: Record<string, unknown>) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        send({ type: "result", ...(await writeSong(persona, input, send)) });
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

type Send = (event: Record<string, unknown>) => void;

async function writeSong(persona: ArtistPersona, input: SongInput, send: Send) {
  if (!aiConfigured()) {
    send({ type: "stage", stage: "read", label: "No AI key — using the persona's own direction", pct: 40 });
    return {
      plan: offlineSongPlan(persona, input),
      engine: "local" as const,
      warning:
        "No AI key is configured. This is a local plan: the persona's style line plus your own words or a blank scaffold — nothing was written for you.",
    };
  }

  send({ type: "stage", stage: "read", label: "Reading the persona", pct: 15 });
  send({ type: "stage", stage: "write", label: "Writing verses and chorus", pct: 40 });

  try {
    const raw = await chat(songSystem(), songUser(persona, input));
    send({ type: "stage", stage: "shape", label: "Structuring the song and ad-libs", pct: 78 });
    const plan: SongPlan = sanitizeSongPlan(raw, persona, input);
    if (!plan.lyrics && input.mode !== "instrumental") throw new Error("the writer returned no lyrics");
    send({ type: "stage", stage: "done", label: "Song plan ready", pct: 100 });
    return { plan, engine: "ai" as const };
  } catch (err) {
    send({ type: "stage", stage: "done", label: "The writer failed — local plan", pct: 100 });
    return {
      plan: offlineSongPlan(persona, input),
      engine: "local" as const,
      warning: `The writer could not be reached (${(err as Error).message}), so this is the local plan built from the persona and your words.`,
    };
  }
}

async function chat(system: string, user: string): Promise<Record<string, unknown>> {
  const model = process.env.MUSIC_MODEL || process.env.AI_MODEL || DEFAULT_MODEL;
  const res = await aiFetch({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.9,
      max_tokens: 5_000,
      reasoning: { max_tokens: 1_500 },
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(95_000),
  });
  if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const text = String(data?.choices?.[0]?.message?.content ?? "");
  const parsed = readJson(text);
  if (!parsed) throw new Error("the writer did not return usable JSON");
  return parsed;
}

function readJson(text: string): Record<string, unknown> | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1] : text).trim();
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}
