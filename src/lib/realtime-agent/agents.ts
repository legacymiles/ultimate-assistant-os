// ---------------------------------------------------------------------------
// The five agents this app switches between.
//
// Nothing here is new machinery. Each one is an existing surface in the hub:
//   3d          — the Three.js avatar (src/components/new-jarvis/avatar)
//   local-face  — LiveTalking on the owner's PC, port 8010, free
//   api-face    — Anam's API: a face over a web call, on their free plan
//   gemini-live — Google Gemini Live with a Live Avatar (Vertex AI, billed)
//   own-face    — Google's brain and eyes, wearing the owner's Anam face
//
// `api-face` replaced the rented RunPod GPU on Dec 6 2026, at the owner's word:
// "i dont want my credits running out because i dont use them". A pod charged
// by the hour, took six to ten minutes to say anything, and went on charging
// for its drive whether or not it was ever used. Anam starts in seconds and its
// free plan has no overage at all.
//
// Three of the four cost nothing at all. The fourth, added Dec 7 2026, is
// Google's Gemini Live with a Live Avatar: it thinks for itself, which none of
// the others do, and it is billed by Vertex AI per minute with no free tier to
// fall back on. That is why `billed` was kept rather than deleted when the
// rented GPU went - it drives the confirm gate and the auto-stop, and this is
// the day it earned its keep.
// ---------------------------------------------------------------------------

import { COMBO_COST } from "./combo";

export type AgentId = "3d" | "local-face" | "api-face" | "gemini-live" | "own-face";

/** How the agent's face is drawn. */
export type Surface = "three" | "livetalking" | "anam" | "gemini" | "combo";

export interface AgentDef {
  id: AgentId;
  name: string;
  /** One line, shown under the name on the picker. */
  tag: string;
  surface: Surface;
  /** True when selecting this agent can spend the owner's money. */
  billed: boolean;
  /** What it needs before it can answer, in plain English (R4). */
  needs: string;
  /**
   * What it costs, in four or five words, on the card itself.
   *
   * Every agent has one, including the free ones. "One glance at what each
   * agent costs" was the ask, and a cost line that only appears on the agents
   * that charge teaches the reader nothing: silence on the other cards reads
   * as "unknown", not as "free". So each card answers the question.
   */
  cost: string;
  /** The shape of that cost, for the chip's colour. Never a colour alone. */
  costKind: "free" | "free-capped" | "billed";
}

export const AGENTS: readonly AgentDef[] = [
  {
    id: "3d",
    name: "3D agent",
    tag: "The Three.js face. Always here, costs nothing, never waits for a GPU.",
    surface: "three",
    billed: false,
    needs: "Nothing — it runs in this tab.",
    cost: "Free, always",
    costKind: "free",
  },
  {
    id: "local-face",
    name: "Local agent",
    tag: "Alex, live on this PC. Free. He wakes up by himself, listens, and talks back.",
    surface: "livetalking",
    billed: false,
    needs: "Jarvis's PC helper on this PC, which starts him for you.",
    cost: "Free — your own GPU",
    costKind: "free",
  },
  {
    id: "api-face",
    name: "API agent",
    tag: "Alex over Anam's API: sharper, here in seconds, and free — 30 minutes a month that never bill you.",
    surface: "anam",
    billed: false,
    needs: "An Anam API key. It's free, and it stops rather than charging you.",
    cost: "Free — 30 min a month",
    costKind: "free-capped",
  },
  {
    id: "gemini-live",
    name: "Gemini Live Avatar",
    tag: "Google's own. He hears you himself, sees your camera or your screen, and answers in his own voice.",
    surface: "gemini",
    // The first agent here that genuinely costs money, and the reason `billed`
    // was kept rather than deleted on Dec 6 2026. Google charges Vertex AI by
    // the minute with no free ceiling, so this one is gated and metered.
    billed: true,
    needs: "A Google Cloud project with Vertex AI, and Live Avatar access on it.",
    cost: "About $1.38 an hour",
    costKind: "billed",
  },
  {
    // The fifth, added Dec 8 2026, and the one the owner actually asked for:
    // their OWN face on an agent that can see. Google's custom-avatar
    // allowlist blocks the Gemini agent from wearing it — measured that day,
    // 1007 "Current project is not allowlisted for customized avatar
    // feature" — so this agent does not ask Google for a face at all. It asks
    // for audio, which nothing gates, and gives the audio to Anam, which built
    // the face from a photo on its free plan.
    //
    // Billed, because Google's half is: the thinking and the seeing are Vertex
    // AI by the minute. The face half is free. Both are said on the card.
    id: "own-face",
    name: "Your own face",
    tag: "Your face, Google's eyes. He hears you, sees your camera or your screen, and answers as you — no allowlist needed.",
    surface: "combo",
    billed: true,
    needs: "Both halves: a Google Cloud project with Vertex AI, and an Anam key with your face on it.",
    cost: COMBO_COST,
    costKind: "billed",
  },
] as const;

export function agentById(id: string): AgentDef | undefined {
  return AGENTS.find((a) => a.id === id);
}

/** A minute with nobody talking ends the session (the owner's rule, kept from
 *  the rented face). It is no longer about a bill - the free plan has no
 *  overage - but Anam counts a session's seconds whether or not anyone speaks,
 *  and an abandoned one is the only way to waste the month's free minutes. */
export const QUIET_MS = 60_000;

/** The one that opens with the page: the live face, which costs nothing. */
export const DEFAULT_AGENT: AgentId = "local-face";

/** Is this agent one we must ask about before touching? Money only. */
export function needsConfirm(id: string): boolean {
  return agentById(id)?.billed === true;
}

/**
 * What the picker shows for each agent.
 *
 *   ready      — answering now
 *   offline    — reachable in principle, not running
 *   starting   — asked to start, not up yet
 *   billing    — up AND costing money
 *   unset      — missing a key or an id; the app says which
 */
export type AgentHealth = "ready" | "offline" | "starting" | "billing" | "unset";

export const HEALTH_LABEL: Record<AgentHealth, string> = {
  ready: "Ready",
  offline: "Not running",
  starting: "Starting",
  billing: "Running — billing",
  unset: "Not set up",
};

/** Can the owner talk to it right now? */
export function isTalkable(health: AgentHealth): boolean {
  return health === "ready" || health === "billing";
}
