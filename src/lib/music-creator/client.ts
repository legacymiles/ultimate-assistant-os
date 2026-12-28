"use client";

// ---------------------------------------------------------------------------
// Music Creator — talking to the GPU server.
//
// Everything goes through this site's own `/api/music-creator/*` proxy rather
// than the browser calling the GPU box directly. Realtime Lucy does the
// opposite because WebRTC needs a direct peer connection anyway; here the
// payloads are ordinary JSON and audio files, so proxying is simply better: the
// server's address and token stay server-side, and a plain-http box on a LAN or
// at a rented host is reachable from an https page without a mixed-content
// error.
//
// Nothing in here fabricates a result. When the server is missing, every call
// fails with the reason, and the tools show that reason.
// ---------------------------------------------------------------------------

import { personaForSong } from "./persona";
import type { Job, PodInfo, Render, ServerHealth, ServerState, VoiceProfile } from "./types";

const BASE = "/api/music-creator";

/** How often a running job is asked for progress. */
const POLL_MS = 1500;

async function parse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text.slice(0, 300) };
  }
  if (!res.ok) throw new Error(String(body.error ?? `Server returned ${res.status}`));
  return body;
}

async function post(path: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return parse(res);
}

/**
 * Ask the server how it is.
 *
 * Never throws: an unreachable server is an ordinary state of this app, not an
 * error condition, and every tool renders differently rather than breaking.
 */
export async function checkServer(): Promise<ServerState> {
  const [health, pod] = await Promise.all([checkHealth(), gpuState()]);
  return pod.managed ? { ...health, pod } : health;
}

async function checkHealth(): Promise<ServerState> {
  try {
    const res = await fetch(`${BASE}/health`, { cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { reachable: false, reason: String(body?.error ?? `Server returned ${res.status}`), checkedAt: Date.now() };
    }
    if ((body as { code?: string })?.code === "no-server") {
      return { reachable: false, reason: String((body as { error?: string }).error ?? "No music GPU server is set up."), checkedAt: Date.now() };
    }
    // RunPod's proxy serves an HTML "waiting for service" page while the pod
    // boots; only the music server's own JSON counts as up.
    if ((body as ServerHealth)?.ok !== true) {
      return { reachable: false, reason: "The GPU is up but the music server is still starting.", checkedAt: Date.now() };
    }
    return { reachable: true, health: body as ServerHealth, checkedAt: Date.now() };
  } catch (err) {
    return { reachable: false, reason: (err as Error).message, checkedAt: Date.now() };
  }
}

// ----- waking the GPU ------------------------------------------------------
//
// The GPU is a RunPod pod that is stopped most of the time (it bills per
// second while running, and stops itself when idle). So "the server is not
// answering" is usually "the GPU is asleep", and the right response to a
// Render press is to wake it and wait, not to fail.

export async function gpuState(): Promise<PodInfo> {
  try {
    const res = await fetch(`${BASE}/gpu`, { cache: "no-store" });
    return (await res.json()) as PodInfo;
  } catch {
    return { managed: false };
  }
}

export async function wakeGpu(): Promise<PodInfo> {
  const res = await fetch(`${BASE}/gpu`, { method: "POST" });
  return (await res.json()) as PodInfo;
}

/** A cold start re-installs the Pythons (a few minutes) and loads YuE2. */
const WAKE_LIMIT_MS = 20 * 60_000;
const WAKE_POLL_MS = 10_000;

/**
 * Make sure the GPU server is answering, waking the pod if the site manages
 * one. Resolves when /health answers; throws with the reason otherwise.
 */
export async function ensureServer(opts: { onStage?: (stage: string) => void; signal?: AbortSignal } = {}): Promise<ServerState> {
  let state = await checkServer();
  if (state.reachable) return state;
  if (!state.pod?.managed) throw new Error(state.reason ?? "The music GPU server is not reachable.");
  if (state.pod.error) throw new Error(state.pod.error);

  if (state.pod.status !== "RUNNING") {
    opts.onStage?.("waking the GPU");
    const woke = await wakeGpu();
    if (woke.error) throw new Error(woke.error);
  }

  const started = Date.now();
  while (Date.now() - started < WAKE_LIMIT_MS) {
    if (opts.signal?.aborted) throw new DOMException("Stopped waiting for the GPU.", "AbortError");
    const mins = Math.floor((Date.now() - started) / 60_000);
    opts.onStage?.(
      state.pod?.status === "RUNNING"
        ? `GPU is up — starting the music server (${mins} min)`
        : `waking the GPU (${mins} min, usually 3-8)`,
    );
    await new Promise((r) => setTimeout(r, WAKE_POLL_MS));
    state = await checkServer();
    if (state.reachable) return state;
    if (state.pod?.error) throw new Error(state.pod.error);
    if (state.pod?.status === "EXITED" || state.pod?.status === "TERMINATED") {
      throw new Error(`The GPU pod went to ${state.pod.status} while starting. Check it on runpod.io.`);
    }
  }
  throw new Error(
    "The GPU pod is running but the music server never answered (20 min). Its log is /workspace/autostart.log on the pod.",
  );
}

/** True when the named engine is installed on the server this hub points at. */
export function hasEngine(state: ServerState | null, engine: "yue2" | "auk" | "sheetsage" | "demucs"): boolean {
  return !!state?.reachable && !!state.health?.engines?.[engine]?.available;
}

export async function getJob(jobId: string): Promise<Job> {
  const res = await fetch(`${BASE}/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
  return (await parse(res)) as unknown as Job;
}

/**
 * Submit a job and wait for it, reporting progress on the way.
 *
 * Generation takes minutes, so the caller gets `onProgress` for every poll and
 * an AbortSignal to give up with. Giving up stops the polling, not the job —
 * the GPU keeps working and the result is still collectable by id, which is
 * what makes a page refresh mid-render survivable.
 */
export async function runJob(
  path: "jobs/song" | "jobs/transcribe" | "jobs/speak" | "jobs/separate",
  body: unknown,
  opts: { onProgress?: (job: Job, jobId: string) => void; signal?: AbortSignal } = {},
): Promise<{ jobId: string; job: Job }> {
  const submitted = await post(path, body);
  const jobId = String(submitted.job_id ?? "");
  if (!jobId) throw new Error("The server accepted the request but returned no job id.");

  for (;;) {
    if (opts.signal?.aborted) throw new DOMException("Stopped watching this render.", "AbortError");
    const job = await getJob(jobId);
    opts.onProgress?.(job, jobId);
    if (job.status === "done") return { jobId, job };
    if (job.status === "error") throw new Error(job.error || "The render failed without a message.");
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

/** Where a produced file can be played from or downloaded. */
export function fileUrl(fileId: string): string {
  return `${BASE}/files/${encodeURIComponent(fileId)}`;
}

// ----- the account's song library ------------------------------------------
//
// The GPU pod sleeps, and a take that only lives there goes silent with it. So
// every take is copied into the account's library (see lib/music-creator/
// library.ts) and played from there. The GPU link is only the fallback for a
// take that has not been copied yet.

/** Copy a take off the GPU server into the account's library. Returns the saved name. */
export async function saveToLibrary(renderId: string, fileId: string): Promise<string> {
  const body = await post("library", { renderId, fileId });
  const saved = String(body.saved ?? "");
  if (!saved) throw new Error("The library did not say where it saved the song.");
  return saved;
}

/** The URL a take plays from: its library copy when it has one, else the GPU server. */
/** A take made by the music studio on the owner's PC (tools/music-local). */
function localTake(render: Render): string | null {
  const a = render.meta?.localAudio;
  return typeof a === "string" ? `http://127.0.0.1:3393${a}` : null;
}

export function playUrl(render: Render): string | null {
  const local = localTake(render);
  if (local) return local;
  if (render.saved) return `${BASE}/library/${encodeURIComponent(render.saved)}`;
  return render.fileId ? fileUrl(render.fileId) : null;
}

/** Like playUrl, but asking the browser to save the file. */
export function downloadUrl(render: Render): string | null {
  const local = localTake(render);
  if (local) return local;
  if (render.saved) return `${BASE}/library/${encodeURIComponent(render.saved)}?download=1`;
  return render.fileId ? fileUrl(render.fileId) : null;
}

// ----- the Voice Library's server side -------------------------------------
//
// The library itself lives in the browser (see store.ts). These calls only
// manage the server's copy of each reference clip, which is a cache: a voice
// whose `serverRefId` the server no longer knows is simply re-registered from
// the clip kept locally.

export async function registerVoice(input: {
  name: string;
  audioDataUrl: string;
  transcript?: string;
}): Promise<{ voiceRefId: string; durationS?: number }> {
  const body = await post("voices", {
    name: input.name,
    audio_b64: input.audioDataUrl,
    transcript: input.transcript ?? "",
  });
  return { voiceRefId: String(body.voice_ref_id ?? ""), durationS: Number(body.duration_s) || undefined };
}

export async function deleteServerVoice(voiceRefId: string): Promise<void> {
  await fetch(`${BASE}/voices/${encodeURIComponent(voiceRefId)}`, { method: "DELETE" });
}

/**
 * Make sure the server holds this voice's reference clip, and return its id.
 *
 * This is the one function that makes "never process the artist again" true
 * across a server rebuild: the clip is in the library, so a missing server-side
 * copy costs one upload rather than another trip through search and separation.
 */
export async function ensureVoiceOnServer(voice: VoiceProfile): Promise<string> {
  if (voice.serverRefId) {
    const res = await fetch(`${BASE}/voices`, { cache: "no-store" });
    if (res.ok) {
      // The server answers with a bare array; tolerate a wrapped object too so
      // a future server that wraps it does not silently re-upload every clip.
      const body = (await res.json().catch(() => null)) as { voices?: unknown } | unknown[] | null;
      const list = (Array.isArray(body) ? body : Array.isArray(body?.voices) ? body.voices : []) as {
        voice_ref_id?: string;
      }[];
      if (list.some((v) => v.voice_ref_id === voice.serverRefId)) return voice.serverRefId;
    }
  }
  if (!voice.clipDataUrl) {
    throw new Error(
      `"${voice.name}" has no reference clip stored on this device, and the server no longer has its copy. ` +
        "Re-clone the voice from its source clip.",
    );
  }
  const { voiceRefId } = await registerVoice({
    name: voice.name,
    audioDataUrl: voice.clipDataUrl,
    transcript: voice.transcript,
  });
  return voiceRefId;
}

/** Mix a vocal over music, server-side with ffmpeg. */
export async function mix(input: {
  musicFileId: string;
  vocalFileId: string;
  vocalGainDb?: number;
  musicGainDb?: number;
  offsetS?: number;
}): Promise<string> {
  const body = await post("mix", {
    music_file_id: input.musicFileId,
    vocal_file_id: input.vocalFileId,
    vocal_gain_db: input.vocalGainDb ?? 0,
    music_gain_db: input.musicGainDb ?? -3,
    offset_s: input.offsetS ?? 0,
  });
  return String(body.file_id ?? "");
}

// ----- artist personas -----------------------------------------------------
//
// The build is a streamed NDJSON request: the catalogue lookup and the
// research model take different amounts of time, and the UI shows each stage
// rather than one spinner that says nothing.

export interface PersonaBuildEvent {
  type: "stage" | "result" | "error";
  stage?: string;
  label?: string;
  pct?: number;
  error?: string;
  persona?: import("./persona").ArtistPersona;
  catalogue?: import("./persona").ArtistCatalogue | null;
  previewUrl?: string | null;
  caps?: import("./persona").ModelCaps;
  models?: import("./persona").PersonaModels;
  fellBack?: { slot: import("./persona").ModelSlot; from: string; to: string }[];
  ready?: { voice: boolean; music: boolean; mastering: boolean };
  engine?: "ai" | "local";
  warning?: string;
}

export interface PersonaBuildResult {
  persona: import("./persona").ArtistPersona;
  catalogue: import("./persona").ArtistCatalogue | null;
  previewUrl: string | null;
  caps: import("./persona").ModelCaps;
  models: import("./persona").PersonaModels;
  fellBack: { slot: import("./persona").ModelSlot; from: string; to: string }[];
  ready?: { voice: boolean; music: boolean; mastering: boolean };
  engine: "ai" | "local";
  warning?: string;
}

/**
 * Research an artist and build a persona, reporting each stage as it happens.
 *
 * The stream never rejects a stage: a researcher failure arrives as a result
 * with `engine: "local"` and a warning, which is what lets the UI keep the
 * catalogue-only persona instead of showing an empty screen.
 */
export async function buildPersona(
  artist: string,
  opts: {
    reference?: { note?: string; durationS?: number; transcript?: string; source?: string };
    models?: Partial<import("./persona").PersonaModels>;
    signal?: AbortSignal;
    onEvent?: (event: PersonaBuildEvent) => void;
  } = {},
): Promise<PersonaBuildResult> {
  const res = await fetch(`${BASE}/persona`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ artist, reference: opts.reference, models: opts.models }),
    signal: opts.signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(String((body as { error?: string }).error ?? `The persona builder returned ${res.status}.`));
  }
  if (!res.body) throw new Error("The persona builder answered without a stream.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: PersonaBuildResult | null = null;
  let failure: string | null = null;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const text = line.trim();
      if (!text) continue;
      let event: PersonaBuildEvent;
      try {
        event = JSON.parse(text) as PersonaBuildEvent;
      } catch {
        continue;
      }
      opts.onEvent?.(event);
      if (event.type === "error") failure = event.error ?? "The build failed without a reason.";
      if (event.type === "result" && event.persona) {
        result = event as PersonaBuildResult;
      }
    }
  }
  if (failure) throw new Error(failure);
  if (!result) throw new Error("The persona builder finished without a persona.");
  return result;
}

/** Which integrations the server can reach right now (for the model rack). */
export async function modelCaps(): Promise<{
  caps: import("./persona").ModelCaps;
  auto: import("./persona").PersonaModels;
}> {
  const res = await fetch(`${BASE}/models`, { cache: "no-store" });
  return (await parse(res)) as unknown as {
    caps: import("./persona").ModelCaps;
    auto: import("./persona").PersonaModels;
  };
}

/** Fetch a public catalogue preview through the server (CORS-safe bytes). */
export async function fetchPreview(url: string): Promise<Blob> {
  const res = await fetch(`${BASE}/artist?preview=${encodeURIComponent(url)}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(String((body as { error?: string }).error ?? `The preview returned ${res.status}.`));
  }
  return res.blob();
}

// ----- deep research / voice training -------------------------------------

export interface TrainEvent {
  type: "stage" | "result" | "error";
  stage?: string;
  label?: string;
  pct?: number;
  voiceModel?: import("./persona").VoiceModelRecord;
  warnings?: string[];
  error?: string;
}

export interface TrainResult {
  voiceModel: import("./persona").VoiceModelRecord;
  warnings: string[];
}

/**
 * Train a persistent voice model, streaming the real pipeline stages.
 *
 * This is minutes, not seconds: multi-sample collection, GPU isolation, a
 * provider-side training job and three quality tests. The stream is what keeps
 * the UI honest while that happens.
 */
export async function trainVoice(
  input: { artist: string; personaId: string; sampleUrls?: string[]; title?: string },
  opts: { signal?: AbortSignal; onEvent?: (event: TrainEvent) => void } = {},
): Promise<TrainResult> {
  const res = await fetch(`${BASE}/voice/train`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    signal: opts.signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(String((body as { error?: string }).error ?? `Training returned ${res.status}.`));
  }
  if (!res.body) throw new Error("Training answered without a stream.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: TrainResult | null = null;
  let failure: string | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const text = line.trim();
      if (!text) continue;
      let event: TrainEvent;
      try {
        event = JSON.parse(text) as TrainEvent;
      } catch {
        continue;
      }
      opts.onEvent?.(event);
      if (event.type === "error") failure = event.error ?? "Training failed.";
      if (event.type === "result" && event.voiceModel) {
        result = { voiceModel: event.voiceModel, warnings: event.warnings ?? [] };
      }
    }
  }
  if (failure) throw new Error(failure);
  if (!result) throw new Error("Training finished without a voice model.");
  return result;
}

export async function getVoiceModel(id: string): Promise<{ id: string; state: string } | null> {
  const res = await fetch(`${BASE}/voice/model?id=${encodeURIComponent(id)}`, { cache: "no-store" });
  if (!res.ok) return null;
  const body = (await res.json()) as { model?: { id: string; state: string } };
  return body.model ?? null;
}

/** Re-run the deep research leg and return the fresh dossier. */
export async function rerunResearch(artist: string): Promise<{
  research: import("./persona").ResearchDossier;
  provider: string;
  sourcesRead: number;
  queries: string[];
}> {
  return (await post("research", { artist })) as unknown as {
    research: import("./persona").ResearchDossier;
    provider: string;
    sourcesRead: number;
    queries: string[];
  };
}

/** Generate real ad-lib clips in the trained voice and archive them. */
export async function generateAdlibAudio(input: {
  personaId: string;
  modelId: string;
  items: { id: string; text: string }[];
}): Promise<{ adlibs: { id: string; audioPath?: string; durationS?: number; error?: string }[] }> {
  return (await post("voice/adlibs", input)) as unknown as {
    adlibs: { id: string; audioPath?: string; durationS?: number; error?: string }[];
  };
}

// ----- songs from a persona ------------------------------------------------

export interface SongPlanEvent {
  type: "stage" | "result" | "error";
  stage?: string;
  label?: string;
  pct?: number;
  plan?: import("./song").SongPlan;
  engine?: "ai" | "local";
  warning?: string;
  error?: string;
}

/** Write a song plan (style, lyrics, ad-libs) for a persona, streaming stages. */
export async function planSong(
  persona: import("./persona").ArtistPersona,
  input: import("./song").SongInput,
  opts: { signal?: AbortSignal; onEvent?: (event: SongPlanEvent) => void } = {},
): Promise<{ plan: import("./song").SongPlan; engine: "ai" | "local"; warning?: string }> {
  const res = await fetch(`${BASE}/song`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ persona: personaForSong(persona), input }),
    signal: opts.signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(String((body as { error?: string }).error ?? `The writer returned ${res.status}.`));
  }
  if (!res.body) throw new Error("The writer answered without a stream.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: { plan: import("./song").SongPlan; engine: "ai" | "local"; warning?: string } | null = null;
  let failure: string | null = null;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const text = line.trim();
      if (!text) continue;
      let event: SongPlanEvent;
      try {
        event = JSON.parse(text) as SongPlanEvent;
      } catch {
        continue;
      }
      opts.onEvent?.(event);
      if (event.type === "error") failure = event.error ?? "The writer failed without a reason.";
      if (event.type === "result" && event.plan) {
        result = { plan: event.plan, engine: event.engine ?? "local", warning: event.warning };
      }
    }
  }
  if (failure) throw new Error(failure);
  if (!result) throw new Error("The writer finished without a song.");
  return result;
}

/** Master a finished mix into the account's library. Returns the saved file name. */
export async function masterTake(input: { saved?: string; fileId?: string; targetLufs?: number }): Promise<string> {
  const body = await post("master", input);
  const saved = String(body.saved ?? "");
  if (!saved) throw new Error("Mastering finished without returning a file.");
  return saved;
}

// ----- the writing layer ---------------------------------------------------
//
// This one does not touch the GPU at all. It runs on the hub's ordinary AI key,
// which is why the studio is useful on a laptop with no server configured.

export type WriteTask =
  | "lyrics"
  | "style"
  | "hooks"
  | "mashup"
  | "rewrite"
  | "vocal-direction"
  | "mashup-find"
  | "mashup-blend"
  | "mashup-revise"
  | "remix-plan"
  | "remix-revise";

export async function write(task: WriteTask, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  return post("write", { task, input });
}

/** Search the public music catalogue for an artist's recordings. */
export async function searchArtist(query: string): Promise<{ tracks: import("./types").ArtistTrack[] }> {
  const res = await fetch(`${BASE}/artist?q=${encodeURIComponent(query)}`, { cache: "no-store" });
  return (await parse(res)) as unknown as { tracks: import("./types").ArtistTrack[] };
}
