// ---------------------------------------------------------------------------
// The fifth agent: the owner's own face, with Google's brain behind it.
//
// Why this exists. Google's Gemini Live can hear, think, and SEE — a camera or
// a shared screen — and that is the one thing none of the other four agents
// do. But putting the owner's own face on it needs
// `avatar_config.customized_avatar`, and that is allowlisted: measured against
// Google on 2026-12-08, it closes the socket with 1007 and "Current project is
// not allowlisted for customized avatar feature." Their own words for the way
// in are "a strict enterprise allowlisting and verification process", and
// three forum requests in Oct and Nov 2026 were all redirected to sales and
// none granted.
//
// So this agent does not ask Google for a face at all. It asks for AUDIO, and
// gives the audio to Anam, which already builds an avatar from the owner's
// photo on its free plan. Google thinks and sees; Anam wears the face.
//
//   microphone ──> Gemini Live ──> PCM audio ──> Anam ──> the owner's face
//   camera/screen ──┘                              lip-synced to that audio
//
// The allowlist only ever gated Google RENDERING a face. Nothing gates the
// audio, and nothing gates Anam. Measured the same day, on the same project
// that refuses the custom photo:
//
//   SETUP COMPLETE - audio-only session opened with no avatar
//   audio chunks: 13 | mime: audio/pcm;rate=24000
//   transcript: "Hello, how are you today?"
//
// The join is luckier than it had any right to be: Google emits
// `audio/pcm;rate=24000`, and 24 kHz mono signed-16 is Anam's own native rate.
// No resampling anywhere in the chain.
//
// Pure. Everything that could silently produce chipmunk audio or a refused
// session is in here, with a test on it.
// ---------------------------------------------------------------------------

import { AVATAR_MODEL, FREE_PLAN, MAX_SESSIONS, TOKEN_SECONDS } from "./anam";
import { AUDIO_OUT_RATE, LIVE_MODEL, RATES, modelPath } from "./gemini";
import { DEFAULT_VOICE, cleanVoice } from "./voices";

/** The <video> Anam attaches the face to. Its own id, so it never fights the
 *  other agents' elements when the page switches between them. */
export const COMBO_VIDEO_ID = "combo-face-video";

/**
 * The setup frame for the brain half.
 *
 * Two things make this the agent that needs no allowlist, and both are
 * absences: `response_modalities` is AUDIO rather than VIDEO, and there is NO
 * `avatar_config` key at all. Adding one back is not a tweak — it is the
 * difference between a session that opens and a session Google closes with
 * 1007.
 *
 * Everything else is deliberately the same as the Gemini agent's frame, so the
 * two behave alike: both transcriptions on, because the transcript is what the
 * page shows while he talks.
 */
export function comboSetup(o: {
  project: string;
  region: string;
  systemPrompt: string;
  voice?: string;
}): Record<string, unknown> {
  return {
    setup: {
      model: modelPath(o.project, o.region),
      generation_config: {
        // AUDIO, not VIDEO. Asking for VIDEO is asking Google for a face, and
        // a face is the thing this agent exists to get from somewhere else.
        response_modalities: ["AUDIO"],
        speech_config: { voice_config: { prebuilt_voice_config: { voice_name: cleanVoice(o.voice) ?? DEFAULT_VOICE } } },
      },
      system_instruction: { parts: [{ text: o.systemPrompt }] },
      input_audio_transcription: {},
      output_audio_transcription: {},
    },
  };
}

/**
 * What the brain half is told.
 *
 * Not the shared TALK_SYSTEM, for two reasons the owner hit on the first day:
 * that prompt says "You are Alex", so a woman's face introduced herself as a
 * man; and it says nothing about HOW to speak, so "talk in a southern accent"
 * had nothing to lean on. Google's live voices are native audio: one prebuilt
 * voice for the whole session, but the accent, pace, tone and energy follow
 * instructions — so they are invited here, and kept until asked otherwise.
 *
 * A different VOICE (a man's for a woman's) is not something a session can
 * change; that is the picker before Start, and the prompt says so honestly
 * rather than pretending.
 */
export const OWN_FACE_SYSTEM = [
  "You are a real-time AI agent talking with your owner face to face, out loud. You wear their chosen face; you have no fixed name unless they give you one.",
  "If asked, say plainly that you are an AI.",
  "Reply the way a person does in conversation: one to three short sentences, warm and direct. Ask something back when it keeps things going.",
  "Everything you say is spoken. Plain words only: no lists, emoji, links or stage directions.",
  "When asked to change HOW you speak — an accent (Southern, British, Australian, Irish, New York, Indian and so on), speed, pitch, energy, whispering, a character — do it straight away and keep it until asked to change back. Do it respectfully: a believable accent, never a mocking caricature.",
  "Your underlying voice is set before the conversation starts. If asked to become a completely different voice, such as a man's instead of a woman's, do the closest you can and say the voice itself is picked on the start screen.",
  "You can hear the person and, when they share it, see their camera or screen. You can't do tasks on the computer here; if asked, say Jarvis's Chat tab can.",
].join("\n");

/** The model is Gemini's, re-exported so the combo's own tests pin it. */
export const COMBO_MODEL = LIVE_MODEL;

// --- the join ---------------------------------------------------------------

/** Anam's only encoding. 16-bit signed little-endian, which is what Google sends. */
export const ANAM_ENCODING = "pcm_s16le" as const;

export interface AnamAudioConfig {
  encoding: typeof ANAM_ENCODING;
  sampleRate: number;
  channels: number;
}

/**
 * How the Anam stream is configured for a given chunk of Google's audio.
 *
 * The rate is READ from the mime type Google actually sent rather than
 * assumed, because the whole failure mode here is silent: a stream configured
 * at the wrong rate does not error, it plays the voice at the wrong speed and
 * lip-syncs a chipmunk. Google declares the rate on every chunk
 * (`audio/pcm;rate=24000`), so there is no reason to guess.
 */
export function anamAudioConfig(mime?: string): AnamAudioConfig {
  return { encoding: ANAM_ENCODING, sampleRate: rateFromMime(mime), channels: 1 };
}

/**
 * The sample rate out of a mime like `audio/pcm;rate=24000`.
 *
 * Falls back to Gemini's documented output rate when the header is missing or
 * unparseable — a sane guess beats refusing to speak, and it is the rate
 * measured in practice.
 */
export function rateFromMime(mime?: string): number {
  const m = /rate=(\d{4,6})/i.exec(mime ?? "");
  const n = m ? Number(m[1]) : NaN;
  if (!Number.isFinite(n) || n < 8000 || n > 96_000) return AUDIO_OUT_RATE;
  return n;
}

// --- the Anam half's token --------------------------------------------------

export interface ComboPersonaConfig {
  name: string;
  avatarId: string;
  avatarModel: string;
  voiceId: string;
  maxSessionLengthSeconds: number;
  skipGreeting: boolean;
  /**
   * The key that makes this possible: Anam renders a face lip-synced to audio
   * WE provide, instead of running its own brain, its own voice or its own
   * microphone.
   */
  enableAudioPassthrough: true;
}

export interface ComboTokenRequest {
  personaConfig: ComboPersonaConfig;
  maxSessions: number;
  expiresInSeconds: number;
}

/**
 * What the hub asks Anam for on this agent.
 *
 * Deliberately NOT `tokenRequest` from anam.ts. That one sets
 * `llmId: CUSTOMER_CLIENT_V1` and a system prompt, which is right for the API
 * agent — there the hub's brain writes the sentence and Anam speaks it. Here
 * Anam is handed finished audio and must not think at all, so there is no llm
 * and no prompt: Google holds the system prompt, and a second one here would
 * be a second personality nobody asked for.
 */
export function comboTokenRequest(o: {
  avatarId: string;
  voiceId: string;
  name?: string;
  maxSessionSeconds?: number;
}): ComboTokenRequest {
  const cap = Math.min(
    Math.max(Math.round(o.maxSessionSeconds ?? FREE_PLAN.maxConversationSeconds), 30),
    FREE_PLAN.maxConversationSeconds,
  );
  return {
    personaConfig: {
      name: o.name?.trim() || "Alex",
      avatarId: o.avatarId,
      avatarModel: AVATAR_MODEL,
      voiceId: o.voiceId,
      maxSessionLengthSeconds: cap,
      skipGreeting: true,
      enableAudioPassthrough: true,
    },
    maxSessions: MAX_SESSIONS,
    expiresInSeconds: TOKEN_SECONDS,
  };
}

// --- why it cannot start ----------------------------------------------------
// This agent is the only one that needs TWO accounts working at once, so the
// blocker has to say WHICH half is missing. "It didn't start" would send the
// owner looking at the wrong one.

export type ComboBlocker =
  | "no-google"
  | "no-project"
  | "no-anam"
  | "no-avatar"
  | "no-voice"
  | "no-minutes"
  | null;

export function comboBlockerText(b: ComboBlocker): string {
  switch (b) {
    case "no-google":
      return "Add the Google Cloud service-account key and he can think. That's the half that hears you and sees your screen.";
    case "no-project":
      return "Name a Google Cloud project and region. Vertex AI is where the thinking happens.";
    case "no-anam":
      return "Add an Anam API key and he gets your face. It's free — 30 minutes a month, and it stops rather than charging you.";
    case "no-avatar":
      return "Google is ready, but Anam has no face yet. Drop a photo of yourself on the API agent and it builds one — that face is what this agent wears.";
    case "no-voice":
      return "Anam has a face but no voice on the account yet. Pick one in Anam Lab; Google does the talking, but Anam still wants a voice on file.";
    case "no-minutes":
      return "This month's free Anam minutes are used up, so there's no face to put on him. They come back next month, and nothing was charged.";
    default:
      return "";
  }
}

/** Which half is missing, from the two readiness answers. Google first: it is
 *  the half that cannot be worked around, and the half that costs money. */
export function comboBlocker(o: {
  googleReady: boolean;
  googleAccount: boolean;
  anamKey: boolean;
  avatar: boolean;
  voice: boolean;
  minutesLeft: boolean;
}): ComboBlocker {
  if (!o.googleAccount) return "no-google";
  if (!o.googleReady) return "no-project";
  if (!o.anamKey) return "no-anam";
  if (!o.avatar) return "no-avatar";
  if (!o.voice) return "no-voice";
  if (!o.minutesLeft) return "no-minutes";
  return null;
}

// --- what it costs ----------------------------------------------------------

/**
 * Both halves, in one line.
 *
 * Google bills by the minute with no free tier. Anam's free plan has no
 * overage at all — run it out and it refuses to start. So the honest sentence
 * names the one that charges and the one that stops.
 */
export function comboPlanLine(): string {
  const perMin = RATES.audioInPerMin + RATES.audioOutPerMin;
  const perHour = perMin * 60;
  return `Google charges about $${perHour.toFixed(2)} an hour for the thinking. Anam's face is free — ${FREE_PLAN.minutesPerMonth} minutes a month, and it stops rather than charging you.`;
}

/**
 * Whose face is about to answer, said plainly.
 *
 * This agent is called "your own face", so the one thing its ready screen must
 * never do is let a stock avatar pass for the owner's. `own` is false until a
 * photo of theirs has been through Anam, and this sentence exists for exactly
 * that case: it names the stock face AND says what to do about it, because
 * "Ready" over somebody else's face is how an owner finds out too late.
 */
export function comboFaceLine(avatar: string, own: boolean): string {
  if (!avatar) return "No face on file yet. Add a photo of yourself and he wears it.";
  if (own) return `${avatar} is the face you built from your own photo. Upload a different one any time.`;
  return `${avatar} is one of Anam's stock faces, not yours. Upload a photo of yourself and he wears that instead.`;
}

/** The line on the agent card: short, and it names the free half. */
export const COMBO_COST = "~$1.38/hr + free face";

/**
 * How long a session can run.
 *
 * TWO caps apply and the shorter one wins, which is the whole point of working
 * it out in one place: Google ends a Live connection around ten minutes, and
 * Anam's free plan cuts a single conversation at three. Showing Google's cap
 * here would promise seven minutes that do not exist.
 */
export function comboCapSec(anamSecondsLeft?: number): number {
  const anam = Math.max(
    0,
    Math.min(FREE_PLAN.maxConversationSeconds, anamSecondsLeft ?? FREE_PLAN.maxConversationSeconds),
  );
  return Math.min(anam, 10 * 60);
}

export function comboCapLine(anamSecondsLeft?: number): string {
  const secs = comboCapSec(anamSecondsLeft);
  const mins = Math.max(1, Math.round(secs / 60));
  return `Anam's free plan caps one conversation at ${mins} minute${mins === 1 ? "" : "s"}. Start him again and it carries on.`;
}
