// ---------------------------------------------------------------------------
// Alex as an API call, instead of a GPU we rent by the hour.
//
// This replaced the RunPod agent on Dec 6 2026, at the owner's word: "i dont
// want my credits running out because i dont use them". That is the whole
// difference. A rented pod charges for every minute it is switched on, needs
// six to ten minutes of setup before it says a word, and keeps charging for a
// 90 GB drive whether or not anyone ever talks to it. Anam is a web call: it
// starts in seconds, bills by the second only while a session is open, and its
// free plan HAS NO OVERAGE - run the month's minutes out and it refuses to
// start, rather than reaching for a card.
//
// Anam does not think for him. The words are still the hub's own (talk.ts, the
// same brain the 3D and local faces use); Anam is given the finished sentence
// and speaks it with a face. That is what CLIENT_LLM below means.
// ---------------------------------------------------------------------------

/** Where a short-lived session token is minted. Server only: the key never
 *  reaches the browser, only the token it signs. */
export const TOKEN_URL = "https://api.anam.ai/v1/auth/session-token";
export const AVATARS_URL = "https://api.anam.ai/v1/avatars";
export const VOICES_URL = "https://api.anam.ai/v1/voices";

/** Anam's free plan, read from their pricing page on Dec 6 2026. */
export const FREE_PLAN = {
  minutesPerMonth: 30,
  /** One conversation at a time. */
  concurrent: 1,
  /** A single conversation is cut off here. */
  maxConversationSeconds: 180,
  /** The point of the whole change: nothing is charged past the free minutes. */
  overagePerMinute: 0,
} as const;

/** The avatar model Anam's own examples use. */
export const AVATAR_MODEL = "cara-4.1-express";

/** Anam's id for "the app sends the words"; we never ask Anam to think. */
export const CLIENT_LLM = "CUSTOMER_CLIENT_V1";

/** A token may start this many sessions. The SDK retries a failed start up to
 *  three times, and each retry spends one, so fewer than three strands a
 *  reconnect on a flaky line. */
export const MAX_SESSIONS = 3;

/** How long the minted token stays usable. Anam allows 120-3600; a session
 *  already running is unaffected when it lapses. Short, because a token is
 *  minted per Talk press and a stale one is only a way to start a session the
 *  owner no longer wants. */
export const TOKEN_SECONDS = 300;

export interface PersonaConfig {
  name: string;
  avatarId: string;
  avatarModel: string;
  voiceId: string;
  llmId: string;
  systemPrompt: string;
  maxSessionLengthSeconds: number;
  /** He waits to be spoken to, rather than opening with a greeting nobody asked for. */
  skipGreeting: boolean;
}

export interface TokenRequest {
  personaConfig: PersonaConfig;
  maxSessions: number;
  expiresInSeconds: number;
}

/**
 * What the hub asks Anam for. Pure, so the shape is tested without a key.
 *
 * `maxSessionLengthSeconds` is a hard cap Anam enforces on its own side: even
 * if every stop in this app failed at once - the page crashed, the tab was
 * killed, the network died mid-call - the session cannot outlive it. That is
 * the belt the rented pod never had.
 */
export function tokenRequest(o: {
  avatarId: string;
  voiceId: string;
  systemPrompt: string;
  name?: string;
  maxSessionSeconds?: number;
}): TokenRequest {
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
      llmId: CLIENT_LLM,
      systemPrompt: o.systemPrompt,
      maxSessionLengthSeconds: cap,
      skipGreeting: true,
    },
    maxSessions: MAX_SESSIONS,
    expiresInSeconds: TOKEN_SECONDS,
  };
}

/** Anything with an id and a name, as both galleries return. */
export interface Choice {
  id: string;
  name: string;
}

/**
 * The first usable entry of a gallery, whatever shape Anam wrapped it in - a
 * bare array, or `{ data: [...] }`. Used when the owner has not named an avatar
 * or a voice, so an API key on its own is enough to get him talking.
 */
export function firstChoice(raw: unknown): Choice | null {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { data?: unknown })?.data)
      ? ((raw as { data: unknown[] }).data)
      : null;
  if (!list) return null;
  for (const item of list) {
    const o = item as { id?: unknown; name?: unknown; displayName?: unknown };
    if (o && typeof o.id === "string" && o.id) {
      const name = typeof o.name === "string" ? o.name : typeof o.displayName === "string" ? o.displayName : o.id;
      return { id: o.id, name };
    }
  }
  return null;
}

/** Why he cannot talk yet, in words the owner can act on (R4). */
export type Blocker = "no-key" | "no-avatar" | "no-voice" | "no-minutes" | null;

export function blockerText(b: Blocker): string {
  if (b === "no-key") return "Add an Anam API key and he can talk. It's free: 30 minutes a month, and it stops rather than charging you.";
  if (b === "no-avatar") return "The Anam key works, but the account has no avatar yet. Upload a photo below, or pick one in Anam Lab.";
  // Anam refuses a session that has a face and no voice, so this is its own
  // state rather than a mystery failure at the moment of starting.
  if (b === "no-voice") return "He has a face but no voice yet. Pick a voice in Anam Lab and he can speak.";
  // Running out is the plan working, not a fault: say so without alarm.
  if (b === "no-minutes") return "This month's free minutes are used up. They come back at the start of next month, and nothing was charged.";
  return "";
}

/** Plain English for the free plan, so the cost is on the page and not in a doc. */
export function planLine(): string {
  return `Free: ${FREE_PLAN.minutesPerMonth} minutes a month, up to ${Math.round(
    FREE_PLAN.maxConversationSeconds / 60,
  )} minutes a conversation. It stops when they run out — it never charges you.`;
}
