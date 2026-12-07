// ---------------------------------------------------------------------------
// The three agents this app switches between.
//
// Nothing here is new machinery. Each one is an existing surface in the hub:
//   3d          — the Three.js avatar (src/components/new-jarvis/avatar)
//   local-face  — LiveTalking on the owner's PC, port 8010, free
//   api-face    — Anam's API: a face over a web call, on their free plan
//
// `api-face` replaced the rented RunPod GPU on Dec 6 2026, at the owner's word:
// "i dont want my credits running out because i dont use them". A pod charged
// by the hour, took six to ten minutes to say anything, and went on charging
// for its drive whether or not it was ever used. Anam starts in seconds and its
// free plan has no overage at all.
//
// So nothing here can cost money any more, and `billed` is false everywhere.
// It is kept rather than deleted because it is what drives the confirm gate and
// the auto-stop, and the day an agent does cost something, setting it is the
// whole change.
// ---------------------------------------------------------------------------

export type AgentId = "3d" | "local-face" | "api-face";

/** How the agent's face is drawn. */
export type Surface = "three" | "livetalking" | "anam";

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
}

export const AGENTS: readonly AgentDef[] = [
  {
    id: "3d",
    name: "3D agent",
    tag: "The Three.js face. Always here, costs nothing, never waits for a GPU.",
    surface: "three",
    billed: false,
    needs: "Nothing — it runs in this tab.",
  },
  {
    id: "local-face",
    name: "Local agent",
    tag: "Alex, live on this PC. Free. He wakes up by himself, listens, and talks back.",
    surface: "livetalking",
    billed: false,
    needs: "Jarvis's PC helper on this PC, which starts him for you.",
  },
  {
    id: "api-face",
    name: "API agent",
    tag: "Alex over Anam's API: sharper, here in seconds, and free — 30 minutes a month that never bill you.",
    surface: "anam",
    billed: false,
    needs: "An Anam API key. It's free, and it stops rather than charging you.",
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
