// ---------------------------------------------------------------------------
// The fourth agent: Google's Gemini Live, with a Live Avatar.
//
// Everything in this file comes from Google's own pages, read Dec 7 2026, and
// the three facts that shaped the design are all restrictions rather than
// features:
//
//   1. Live Avatars are a VERTEX AI feature (the Gemini Enterprise Agent
//      Platform), not the Gemini Developer API. So this needs a Google Cloud
//      project and a service account, not an AI Studio key. The Developer
//      API's ephemeral-token route — the browser-friendly one — has no avatar.
//   2. A CUSTOM avatar, which is what the owner asked for, is allowlisted:
//      "Custom avatars are only available to select customers." Without it a
//      session closes with WebSocket 1007 or 1008. That is detected and said,
//      never worked around by quietly using a stock face instead.
//   3. Vertex authenticates the socket with an OAuth bearer token in a header,
//      and a browser cannot set headers on `new WebSocket()`. So the token is
//      minted on the server and passed in the query string, which is the only
//      shape a browser can open.
//
// Unlike Anam, Gemini Live DOES think: it hears the audio itself and answers.
// So this agent does not go through the hub's brain at all, and that is the
// real difference between it and the other three.
//
// Pure. The cost arithmetic and the setup message are the parts most likely to
// be wrong, so they are the parts with tests.
// ---------------------------------------------------------------------------

/** The only model Google documents with Live Avatar support. */
export const LIVE_MODEL = "gemini-3.8-live";

/** Regions Google lists for it. us-central1 is what their own sample defaults to. */
export const REGIONS = ["us-central1", "us", "eu", "asia-south1"] as const;
export const DEFAULT_REGION = "us-central1";

/**
 * The socket. Vertex only — the Developer API has no documented avatar, and
 * guessing an endpoint for it would be inventing an API.
 */
export function socketUrl(region: string, accessToken: string): string {
  const r = (REGIONS as readonly string[]).includes(region) ? region : DEFAULT_REGION;
  // Browsers cannot set an Authorization header on a WebSocket, so the token
  // rides in the query string. It is minted per session and lives an hour.
  return `wss://${r}-aiplatform.googleapis.com/ws/google.cloud.aiplatform.v1.LlmBidiService/BidiGenerateContent?access_token=${encodeURIComponent(accessToken)}`;
}

export function modelPath(project: string, region: string): string {
  const r = (REGIONS as readonly string[]).includes(region) ? region : DEFAULT_REGION;
  return `projects/${project}/locations/${r}/publishers/google/models/${LIVE_MODEL}`;
}

// --- audio ------------------------------------------------------------------
// Their numbers, not ours. Getting either rate wrong is the difference between
// a conversation and a chipmunk.

export const AUDIO_IN = { rate: 16_000, mime: "audio/pcm;rate=16000" } as const;
export const AUDIO_OUT_RATE = 24_000;
/** Video in is one frame a second, as JPEG. More is refused, not merely wasteful. */
export const VIDEO_IN = { fps: 1, mime: "image/jpeg", width: 768, height: 768 } as const;

// --- the custom face --------------------------------------------------------

/** What Google asks of an avatar photo. Portrait; their minimum, verbatim. */
export const FACE_RULES = {
  minWidth: 704,
  minHeight: 1280,
  maxBytes: 5_000_000,
  /** Their sample sends "png", not "image/png" — a real trap. */
  mimeShort: "png",
  types: ["image/png", "image/jpeg"] as const,
} as const;

export function faceRulesLine(): string {
  return "A PNG at least 704 × 1280 and under 5 MB. Head and shoulders filling most of the frame, facing the camera, plain background.";
}

/** Why this photo won't do. Null when it will. Size is checked in the browser, where it is known. */
export function checkFace(file: { type?: string; size?: number }, px?: { w: number; h: number }): string | null {
  const type = (file.type || "").toLowerCase();
  if (!(FACE_RULES.types as readonly string[]).includes(type)) {
    return "Google takes a PNG here (a JPEG sometimes works, a PNG always does). Save it as one and try again.";
  }
  if ((file.size ?? 0) > FACE_RULES.maxBytes) {
    return `That photo is ${((file.size ?? 0) / 1_000_000).toFixed(1)} MB and Google's limit is 5 MB.`;
  }
  // Orientation BEFORE size: a 1920x1080 photo is not small, it is sideways,
  // and telling someone their 1920px photo is "too small" sends them to find
  // a bigger one that fails the same way.
  if (px && px.w > px.h) {
    return `Google wants a portrait photo here — taller than it is wide. That one is ${px.w} × ${px.h}.`;
  }
  if (px && (px.w < FACE_RULES.minWidth || px.h < FACE_RULES.minHeight)) {
    return `Google needs at least ${FACE_RULES.minWidth} × ${FACE_RULES.minHeight}. That one is ${px.w} × ${px.h} — too small for it to build a face.`;
  }
  return null;
}

export interface FacePhoto {
  /** base64, no data: prefix. */
  data: string;
  mime: string;
}

/**
 * The setup frame — the first thing sent on the socket.
 *
 * `avatar_config` is a TOP-LEVEL field inside `setup`, beside
 * `generation_config` and not inside it. Google's own sample is snake_case
 * throughout, and `response_modalities: ["VIDEO"]` is what asks for a face at
 * all — asking for TEXT on this model is an INVALID_ARGUMENT.
 */
export function setupMessage(o: {
  project: string;
  region: string;
  systemPrompt: string;
  voice?: string;
  /** A built-in face by name, or a photo. Google's documented built-in is "Ben". */
  avatarName?: string;
  face?: FacePhoto | null;
}): Record<string, unknown> {
  const avatar: Record<string, unknown> = o.face
    ? { customized_avatar: { image_data: o.face.data, image_mime_type: shortMime(o.face.mime) } }
    : { avatar_name: o.avatarName || "Ben" };
  return {
    setup: {
      model: modelPath(o.project, o.region),
      generation_config: {
        response_modalities: ["VIDEO"],
        speech_config: { voice_config: { prebuilt_voice_config: { voice_name: o.voice || "Puck" } } },
      },
      avatar_config: avatar,
      system_instruction: { parts: [{ text: o.systemPrompt }] },
      // Both on, because the transcript is a feature here rather than a debug aid.
      input_audio_transcription: {},
      output_audio_transcription: {},
    },
  };
}

// --- what goes UP the socket ------------------------------------------------
// Measured against Google on 2026-12-08, and the measurement corrected a real
// bug: camera and screen frames were being sent as
// `realtime_input.media_chunks`, and Vertex reads media_chunks as AUDIO. A
// JPEG in there closes the socket:
//
//   1007 "Unsupported realtime_input.audio mime_type 'image/jpeg';
//         use audio/pcm;rate=<hz>."
//
// So turning the camera on ended the session. Frames go in
// `realtime_input.video`, a single object and not a list (a list is refused:
// "Proto field is not repeating, cannot start list"). With that shape it
// genuinely sees — asked about a streamed photo it answered "I see a close-up
// portrait of a young man with a facial scar above his right eye."
//
// Audio was fine either way: media_chunks and `realtime_input.audio` were both
// accepted and both answered. These use the canonical field Google's own error
// message names.

/** One camera or screen frame, as a JPEG. */
export function videoFrame(dataB64: string): Record<string, unknown> {
  return { realtime_input: { video: { mime_type: VIDEO_IN.mime, data: dataB64 } } };
}

/** A slice of microphone audio, 16-bit PCM at 16 kHz. */
export function audioFrame(dataB64: string): Record<string, unknown> {
  return { realtime_input: { audio: { mime_type: AUDIO_IN.mime, data: dataB64 } } };
}

/** Google's sample sends "png", not "image/png". Sending the long form is a silent 1007. */
export function shortMime(mime: string): string {
  const m = (mime || "").toLowerCase();
  if (m.includes("jpeg") || m.includes("jpg")) return "jpeg";
  return "png";
}

// --- what a session costs ---------------------------------------------------
// From Google's published per-minute rates for gemini-3.8-live, USD, read
// Dec 7 2026. They are rates for the PAID tier; a project on the free tier is
// charged nothing, which is why `estimated` is always said out loud.

export const RATES = {
  /** What you say to him. */
  audioInPerMin: 0.005,
  /** What he says back. */
  audioOutPerMin: 0.018,
  /** Camera or screen, while either is on. */
  videoInPerMin: 0.002,
} as const;

export interface Usage {
  /** Seconds the microphone has actually been open. */
  audioInSec: number;
  /** Seconds of him talking. */
  audioOutSec: number;
  /** Seconds with a camera or a screen share running. */
  videoInSec: number;
}

export const NO_USAGE: Usage = { audioInSec: 0, audioOutSec: 0, videoInSec: 0 };

export function costOf(u: Usage): number {
  return (
    (u.audioInSec / 60) * RATES.audioInPerMin +
    (u.audioOutSec / 60) * RATES.audioOutPerMin +
    (u.videoInSec / 60) * RATES.videoInPerMin
  );
}

/** Dollars, the way money is written — never "0.0034000000000000002". */
export function money(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "$0.00";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

/**
 * What an hour would cost at the rate this session is actually running at.
 * Measured, not assumed: a session where nobody has spoken projects nothing,
 * which is the honest answer.
 */
export function perHour(u: Usage, elapsedSec: number): number {
  if (elapsedSec <= 0) return 0;
  return (costOf(u) / elapsedSec) * 3600;
}

/** Where a spending limit stands. `over` is the only one that stops a session. */
export type LimitState = "off" | "fine" | "near" | "over";

export function limitState(spent: number, limit: number | null): LimitState {
  if (limit === null || !Number.isFinite(limit) || limit <= 0) return "off";
  if (spent >= limit) return "over";
  if (spent >= limit * 0.8) return "near";
  return "fine";
}

export function limitLine(state: LimitState, spent: number, limit: number | null): string {
  if (state === "off" || limit === null) return "";
  if (state === "over") return `Stopped at your ${money(limit)} limit. Raise it or start again and the counter resets.`;
  if (state === "near") return `${money(spent)} of your ${money(limit)} limit — it stops itself at the limit.`;
  return `${money(spent)} of your ${money(limit)} limit.`;
}

// --- how long a session can last --------------------------------------------
// Google's own numbers, and the reason a session ends on its own rather than
// dying mysteriously mid-sentence.

export const LIMITS = {
  /** Audio only, with no context compression. */
  audioOnlySec: 15 * 60,
  /** With a camera or a screen share: tokens run out far sooner. */
  withVideoSec: 2 * 60,
  /** Google closes a connection around here regardless. */
  connectionSec: 10 * 60,
} as const;

export function sessionCapSec(videoOn: boolean): number {
  return Math.min(videoOn ? LIMITS.withVideoSec : LIMITS.audioOnlySec, LIMITS.connectionSec);
}

export function capLine(videoOn: boolean): string {
  const cap = sessionCapSec(videoOn);
  const mins = Math.round(cap / 60);
  return videoOn
    ? `With the camera or screen on, Google caps a session at about ${mins} minutes. Turn them off and it runs longer.`
    : `Google caps a session at about ${mins} minutes. Start another one and it carries on.`;
}

// --- why it cannot start ----------------------------------------------------

export type GeminiBlocker = "no-project" | "no-credentials" | "no-allowlist" | "no-custom-avatar" | null;

export function geminiBlockerText(b: GeminiBlocker): string {
  switch (b) {
    case "no-project":
      return "Name a Google Cloud project and region, and he can connect. Live Avatars are a Vertex AI feature, so an AI Studio key isn't enough.";
    case "no-credentials":
      return "Add a Google Cloud service-account key. It's the only way to reach Vertex AI — the browser never sees it.";
    case "no-allowlist":
      return "Google closed the session: this project isn't allowed to use Live Avatars yet. Ask your Google Cloud account team for access to the VIDEO modality.";
    case "no-custom-avatar":
      return "Google refused the photo. Custom avatars are allowlisted separately — until your project has that access, the built-in faces work and your own doesn't.";
    default:
      return "";
  }
}

/**
 * Google's close, which is how an allowlist problem actually arrives — not as
 * a message in the stream, but as the socket shutting.
 *
 * The REASON is read first, and the code only as a fallback. Measured against
 * Google on 2026-12-08: a refused custom photo closes with **1007**, not 1008,
 * carrying `"Current project is not allowlisted for customized avatar
 * feature."` This file previously mapped 1008 to the photo and 1007 to Live
 * itself, which would have told the owner their whole project lacked Live
 * access at the exact moment Live was working and only the photo was refused —
 * sending them to ask for the wrong thing.
 *
 * So the code alone cannot tell the two apart, and anything that reads only
 * the code will eventually be wrong again. The code mapping below is kept for
 * a close that arrives with no reason at all, where a guess beats silence.
 */
export function blockerFromClose(code: number, reason = ""): GeminiBlocker {
  const r = reason.toLowerCase();
  if (r.includes("customized avatar") || r.includes("custom avatar")) return "no-custom-avatar";
  if (r.includes("allowlist") || r.includes("not allowed")) return "no-allowlist";
  // A 1007 is not always Google's permission — it is also what a MALFORMED
  // frame closes with, which is our bug and not theirs. Measured 2026-12-08: a
  // JPEG sent in `media_chunks` closes 1007 "Unsupported
  // realtime_input.audio mime_type 'image/jpeg'". Falling through to the code
  // below would report that as "this project isn't allowed to use Live
  // Avatars" — sending the owner to ask Google for access they already have,
  // which is the exact mistake this function was written to stop making.
  if (r.includes("mime_type") || r.includes("unsupported") || r.includes("invalid json")) return null;
  if (code === 1008) return "no-custom-avatar";
  if (code === 1007) return "no-allowlist";
  return null;
}

export function planLineGemini(): string {
  return `Billed by Google per minute — roughly ${money(RATES.audioInPerMin + RATES.audioOutPerMin)} a minute of real conversation. Set a limit and it stops itself.`;
}
