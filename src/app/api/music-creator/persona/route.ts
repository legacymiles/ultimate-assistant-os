import { DEFAULT_MODEL, aiConfigured, aiFetch } from "@/lib/ai/provider";
import { addAdlibs, adlibsFromStrings, mergeAdlibs } from "@/lib/music-creator/adlibs";
import { lookupArtist } from "@/lib/music-creator/catalogue";
import {
  type ArtistCatalogue,
  type ArtistPersona,
  type PersonaModels,
  offlinePersona,
  personaSystem,
  personaUser,
  resolveModels,
  sanitizePersona,
} from "@/lib/music-creator/persona";
import { performanceProfileFor } from "@/lib/music-creator/performance";
import { researchToPrompt } from "@/lib/music-creator/research";
import { researchArtist } from "@/lib/music-creator/researchWeb";
import { modelCaps } from "@/lib/music-creator/serverCaps";

// POST /api/music-creator/persona
// Body: { artist, reference?: {...}, models?: {...} }
//
// Answers NDJSON, one event per line, so the studio can show the build move:
//   {"type":"stage","stage":"catalogue","label":"...","pct":10}
//   {"type":"result","persona":ArtistPersona,"catalogue":...,"engine":"ai"|"local","warning"?:...}
//
// Two things are deliberately separate here:
//   • the CATALOGUE lookup (Deezer + iTunes) always runs, and is what the
//     persona is grounded on;
//   • the RESEARCH model writes the profile and may fail or be absent.
// When it is absent the route still returns a usable, honestly-labelled
// catalogue-only persona instead of an error the UI has to invent around.

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_ARTIST = 80;

type Send = (event: Record<string, unknown>) => void;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }
  const artist = String(body.artist ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_ARTIST);
  if (!artist) return Response.json({ error: "Type an artist to research." }, { status: 400 });

  const reference = body.reference && typeof body.reference === "object" ? (body.reference as Record<string, unknown>) : null;
  const wantedModels = body.models && typeof body.models === "object" ? (body.models as Partial<PersonaModels>) : undefined;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send: Send = (event) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        send({ type: "result", ...(await build(artist, reference, wantedModels, send)) });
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

async function build(
  artist: string,
  reference: Record<string, unknown> | null,
  wantedModels: Partial<PersonaModels> | undefined,
  send: Send,
) {
  send({ type: "stage", stage: "catalogue", label: "Reading the public catalogue", pct: 10 });

  const [catalogue, caps] = await Promise.all([lookupArtist(artist).catch(() => null), modelCaps()]);
  const profile: ArtistCatalogue | null = catalogue
    ? {
        name: catalogue.name,
        image: catalogue.image,
        fans: catalogue.fans,
        albums: catalogue.albums,
        genres: catalogue.genres,
        topTracks: catalogue.topTracks,
        source: catalogue.source,
      }
    : null;

  const fallbackModels = resolveModels(wantedModels, caps);
  const base = {
    catalogue: profile,
    previewUrl: catalogue?.previewUrl ?? null,
    caps,
    models: fallbackModels.models,
    fellBack: fallbackModels.fellBack,
  };

  if (!aiConfigured()) {
    send({ type: "stage", stage: "voice", label: "No research model — catalogue-only persona", pct: 70 });
    const persona = offlinePersona(artist, profile, wantedModels, caps);
    appendReference(persona, reference);
    return {
      ...base,
      persona,
      engine: "local" as const,
      warning:
        "No AI key is configured, so this persona is built from the public catalogue only. Voice, delivery, writing and production are left blank rather than invented — add a key and rebuild to fill them in.",
    };
  }

  // 1. Deep research: public sources + web search + a research agent. This is
  // separate from the persona compiler so the evidence survives on the
  // persona and can be re-read later.
  send({ type: "stage", stage: "sources", label: `Collecting reference material for ${profile?.name ?? artist}`, pct: 18 });
  const deep = await researchArtist(profile?.name ?? artist, profile).catch(() => null);
  const deepWarning = deep
    ? undefined
    : "Deep research could not complete, so this persona is built from the catalogue and the model's own knowledge. The research dossier is empty.";

  send({
    type: "stage",
    stage: "research",
    label: deep
      ? `Researching voice, technique, ad-libs and delivery from ${deep.dossier.sources.length} sources`
      : "Researching the musical identity",
    pct: 38,
  });

  let raw: Record<string, unknown>;
  try {
    raw = await research(artist, profile, reference, researchToPrompt(deep?.dossier));
  } catch (err) {
    send({ type: "stage", stage: "profile", label: "The researcher failed — catalogue-only persona", pct: 70 });
    const persona = offlinePersona(artist, profile, wantedModels, caps);
    appendReference(persona, reference);
    return {
      ...base,
      persona,
      engine: "local" as const,
      warning: `The research model could not be reached (${(err as Error).message}), so this is the catalogue-only persona. Nothing here was invented.`,
    };
  }

  send({ type: "stage", stage: "profile", label: "Writing the voice, delivery and writing profile", pct: 68 });
  const persona = sanitizePersona(raw, profile?.name ?? artist, {
    image: catalogue?.image,
    catalogue: profile,
    models: wantedModels,
    caps,
    research: deep?.dossier,
    performance: deep?.dossier.performance as ArtistPersona["performance"],
  });
  persona.source = "researched";
  persona.models = resolveModels(wantedModels, caps).models;
  appendReference(persona, reference);

  // The structured library starts from the researched ad-libs and the voice
  // profile's stamps, then becomes the one thing the song planner reads.
  // Researched entries carry category, placement and a source, so they come
  // first; the profile's flat stamps only fill gaps.
  persona.adlibs = addAdlibs(
    mergeAdlibs([], deep?.dossier.adlibs ?? []),
    adlibsFromStrings(persona.voice.adlibs, "voice profile"),
  );
  persona.performance = {
    ...performanceProfileFor(persona),
    ...(deep?.dossier.performance ?? {}),
  };
  if (deep) {
    const read = deep.dossier.sources.filter((s) => s.read).length;
    // Weight the evidence-led dossier over the model's unaided confidence. A
    // well-read dossier should be able to raise a cautious profile; a thin one
    // should not inflate it.
    persona.confidence = Math.min(
      90,
      Math.max(
        persona.confidence,
        Math.round(persona.confidence * 0.25 + deep.dossier.confidence * 0.75) + (read >= 3 ? 4 : 0),
      ),
    );
  }

  // A persona built without catalogue grounding is a model's memory and
  // cannot be more than fairly sure; say so rather than showing 94%.
  if (!catalogue?.topTracks?.length) persona.confidence = Math.min(persona.confidence, 72);
  else if (!catalogue.genres?.length) persona.confidence = Math.min(persona.confidence, 86);

  send({ type: "stage", stage: "models", label: "Connecting voice and music models", pct: 88 });
  const ready = {
    voice: persona.models.voice !== "none" && caps.auk,
    music: persona.models.music !== "none" && caps.yue2,
    mastering: persona.models.mastering !== "none" && caps.ffmpeg,
  };

  send({
    type: "stage",
    stage: "done",
    label: ready.voice && ready.music ? "Persona ready" : "Persona ready — some models need the GPU",
    pct: 100,
  });

  return {
    ...base,
    persona,
    engine: "ai" as const,
    ready,
    warning: [deepWarning, ready.voice && ready.music ? undefined : missingWarning(caps)].filter(Boolean).join(" ") || undefined,
  };
}

function missingWarning(caps: { gpu: boolean; auk: boolean; yue2: boolean }): string {
  if (!caps.gpu) {
    return "The GPU is asleep or not configured, so the voice and music models are not connected yet. The persona saves and everything except rendering still works; pressing Generate wakes the GPU.";
  }
  const missing = [!caps.auk && "AuK (voice)", !caps.yue2 && "YuE2 (music)"].filter(Boolean).join(" and ");
  return `The GPU server is up but ${missing} is not installed, so that part of the pipeline is unavailable.`;
}

function appendReference(persona: ArtistPersona, reference: Record<string, unknown> | null) {
  if (!reference) return;
  const note = String(reference.note ?? "").slice(0, 300);
  const transcript = String(reference.transcript ?? "").slice(0, 2_000);
  const durationS = Number(reference.durationS);
  const source = String(reference.source ?? "");
  persona.reference = {
    note: note || undefined,
    transcript: transcript || undefined,
    durationS: Number.isFinite(durationS) ? durationS : undefined,
    source:
      source === "catalogue" || source === "upload" || source === "recording" || source === "link" ? source : undefined,
  };
}

async function research(
  artist: string,
  catalogue: ArtistCatalogue | null,
  reference: Record<string, unknown> | null,
  dossierText = "",
): Promise<Record<string, unknown>> {
  const model = process.env.MUSIC_MODEL || process.env.AI_MODEL || DEFAULT_MODEL;
  const referenceText = String(reference?.transcript ?? "").slice(0, 2_000);
  const user = [
    personaUser(artist, catalogue, dossierText),
    referenceText ? `Reference clip transcript (use it only to hear phrasing and vocabulary, never quote a lyric):\n${referenceText}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const res = await aiFetch({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      max_tokens: 6_000,
      reasoning: { max_tokens: 1_500 },
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: personaSystem() },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(95_000),
  });
  if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const text = String(data?.choices?.[0]?.message?.content ?? "");
  const parsed = readJson(text);
  if (!parsed) throw new Error("the researcher did not return usable JSON");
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
