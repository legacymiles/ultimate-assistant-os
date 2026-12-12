// ---------------------------------------------------------------------------
// Artist Persona Studio — the Fish Audio voice-model client.
//
// Fish is the one integration in this hub that creates a PERSISTENT, reusable
// trained voice model from audio: POST /model takes the samples, returns a
// model id and a training state, and /v1/tts speaks with that reference_id.
// That is a real hosted model, not a text profile. AuK remains the instant,
// local, reference-conditioned path when Fish is not configured.
//
// Everything here is server-only; the key never reaches the browser.
// ---------------------------------------------------------------------------

import "server-only";

const BASE = "https://api.fish.audio";

export function fishConfigured(): boolean {
  return !!process.env.FISH_API_KEY;
}

export function fishModel(): string {
  return process.env.FISH_MODEL || "s2.1-pro-free";
}

function auth(): Record<string, string> {
  return { authorization: `Bearer ${process.env.FISH_API_KEY ?? ""}` };
}

export interface FishSample {
  bytes: Buffer;
  name: string;
  type?: string;
  text?: string;
}

export interface FishModel {
  id: string;
  state: "created" | "training" | "trained" | "failed";
  title?: string;
  quality?: unknown;
  samples?: unknown[];
  error?: string;
}

function readModel(body: Record<string, unknown>): FishModel | null {
  const id = String(body._id ?? body.id ?? "");
  if (!id) return null;
  const state = String(body.state ?? "created") as FishModel["state"];
  return {
    id,
    state: ["created", "training", "trained", "failed"].includes(state) ? state : "training",
    title: typeof body.title === "string" ? body.title : undefined,
    quality: body.quality,
    samples: Array.isArray(body.samples) ? body.samples : undefined,
    error: typeof body.error === "string" ? body.error : undefined,
  };
}

/**
 * Create a persistent voice model.
 *
 * `train_mode=fast` is the mode Fish's public API accepts; the returned model
 * is still trained asynchronously (`created` → `training` → `trained`). The
 * caller polls. Samples are the prepared vocal clips, not raw mixes, wherever
 * the GPU could isolate them.
 */
export async function createFishModel(input: {
  title: string;
  description?: string;
  samples: FishSample[];
  enhanceAudio?: boolean;
}): Promise<FishModel> {
  if (!fishConfigured()) throw new Error("Fish Audio is not configured.");
  if (!input.samples.length) throw new Error("No voice samples to train.");
  const form = new FormData();
  form.set("type", "tts");
  form.set("title", input.title.slice(0, 120));
  form.set("description", (input.description ?? "Private artist persona voice model").slice(0, 500));
  form.set("visibility", "private");
  form.set("train_mode", "fast");
  form.set("enhance_audio_quality", String(input.enhanceAudio !== false));
  form.set("generate_sample", "false");
  for (const sample of input.samples.slice(0, 8)) {
    form.append("voices", new Blob([new Uint8Array(sample.bytes)], { type: sample.type ?? "audio/mpeg" }), sample.name);
    if (sample.text) form.append("texts", sample.text.slice(0, 2_000));
  }

  const res = await fetch(`${BASE}/model`, {
    method: "POST",
    headers: auth(),
    body: form,
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Fish model creation failed (${res.status}): ${text.slice(0, 300)}`);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error("Fish returned an unreadable model response.");
  }
  const model = readModel(body);
  if (!model) throw new Error("Fish created a model but returned no id.");
  return model;
}

export async function getFishModel(id: string): Promise<FishModel | null> {
  if (!fishConfigured() || !id) return null;
  try {
    const res = await fetch(`${BASE}/model/${encodeURIComponent(id)}`, {
      headers: auth(),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as Record<string, unknown>;
    return readModel(body);
  } catch {
    return null;
  }
}

export async function deleteFishModel(id: string): Promise<boolean> {
  if (!fishConfigured() || !id) return false;
  try {
    const res = await fetch(`${BASE}/model/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: auth(),
      signal: AbortSignal.timeout(20_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface FishTtsResult {
  bytes: Buffer;
  type: string;
}

/**
 * Transcribe a short test clip with Fish's ASR.
 *
 * The voice tests are only useful if the words came back intelligible. This is
 * a real intelligibility check, not a speaker-identity score; it catches a
 * model that mangles pronunciation even when the audio is loud and long.
 */
export async function fishAsr(bytes: Buffer, language = "en"): Promise<string | null> {
  // ASR is a paid Fish endpoint even when TTS is on the free tier. Off by
  // default; turning it on is an explicit owner decision.
  if (process.env.FISH_ASR_ENABLED !== "1") return null;
  if (!fishConfigured() || !bytes.length) return null;
  try {
    const form = new FormData();
    form.append("audio", new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" }), "test.mp3");
    form.append("language", language);
    form.append("ignore_timestamps", "true");
    form.append("tag_audio_events", "false");
    const res = await fetch(`${BASE}/v1/asr`, {
      method: "POST",
      headers: {
        ...auth(),
        model: "transcribe-2-pro",
      },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { text?: string };
    return typeof body.text === "string" ? body.text.replace(/<\|speaker:\d+\|>/g, " ").trim() : null;
  } catch {
    return null;
  }
}

/**
 * Speak text in a trained model.
 *
 * Fish speaks; it does not sing. The singing lead stays with YuE2. This is for
 * voice tests, spoken lines and ad-libs — the places where a real cloned voice
 * matters.
 */
export async function fishTts(input: {
  text: string;
  referenceId?: string;
  format?: "mp3" | "wav";
  speed?: number;
  model?: string;
}): Promise<FishTtsResult> {
  if (!fishConfigured()) throw new Error("Fish Audio is not configured.");
  const text = String(input.text ?? "").trim();
  if (!text) throw new Error("No text to speak.");
  const format = input.format ?? "mp3";
  const res = await fetch(`${BASE}/v1/tts`, {
    method: "POST",
    headers: {
      ...auth(),
      "content-type": "application/json",
      model: input.model ?? fishModel(),
    },
    body: JSON.stringify({
      text: text.slice(0, 4_000),
      format,
      ...(input.referenceId ? { reference_id: input.referenceId } : {}),
      ...(format === "mp3" ? { mp3_bitrate: 192 } : {}),
      prosody: { speed: Math.max(0.5, Math.min(2, input.speed ?? 1)) },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`Fish TTS failed (${res.status})${detail ? `: ${detail}` : ""}`);
  }
  return { bytes: Buffer.from(await res.arrayBuffer()), type: format === "wav" ? "audio/wav" : "audio/mpeg" };
}
