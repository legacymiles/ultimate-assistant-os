// ---------------------------------------------------------------------------
// Waking up before the owner types.
//
// The owner's words (2026-12-04): "it should wake up when I first get on the
// website … this should never happen again." The thing that must never happen
// again is finding out there is no brain by being refused mid-sentence: the
// PC's Claude signed out, no cloud key, a first prompt that dies.
//
// So the probe happens on page load, once a tab, and the answer is already
// known by the time there is anything to answer. Two questions, asked of two
// different machines:
//
//   plan  — is the PC's local agent reachable and paired (bridge.probe, which
//           pairs itself) so the owner's Claude subscription can think?
//   cloud — does the hub have a provider key at all (GET /api/jarvis-brain)?
//
// Pure: no fetch, no React. Deciding what the two answers MEAN is the part
// worth testing, and it is the part that was wrong before.
// ---------------------------------------------------------------------------

import type { BrainId } from "@/lib/jarvis-brain/ladder";

export interface WakeState {
  /** False until both questions have been answered once. */
  probed: boolean;
  /** The owner's Claude, on their own PC, reachable and paired. */
  plan: boolean;
  /** A cloud provider key is configured. */
  cloud: boolean;
  /** Why the PC brain is not there, in the bridge's own words. */
  planProblem?: string;
}

export const ASLEEP: WakeState = { probed: false, plan: false, cloud: false };

/** The rungs that are actually live, in the order the ladder would try them. */
export function liveBrains(s: WakeState): BrainId[] {
  const out: BrainId[] = [];
  if (s.plan) out.push("plan");
  if (s.cloud) out.push("cloud");
  return out;
}

/** Whether a turn typed right now could be answered by anything at all. */
export function canAnswer(s: WakeState): boolean {
  return liveBrains(s).length > 0;
}

/**
 * What to tell the owner, before they type.
 *
 * Empty whenever a turn would work — which is almost always, and silence is
 * the right answer there. One brain being asleep is not news: the ladder says
 * so on the turn it steps down, and saying it twice trains them to ignore it.
 * The ONLY thing worth a line on arrival is that nothing would answer.
 */
export function wakeLine(s: WakeState): string {
  if (!s.probed || canAnswer(s)) return "";
  return [
    "No brain is awake yet.",
    s.planProblem?.trim()
      ? `Your PC: ${s.planProblem.trim()}`
      : "Your PC's Claude isn't reachable — open Claude Code and sign in with /login.",
    "There's no cloud key either, so add an OpenRouter key in Setup › Keys and I'll use that instead.",
  ].join(" ");
}

/** How long a wake answer is worth trusting before asking again. */
export const WAKE_TTL_MS = 60_000;

/** Whether a cached answer is too old to open a chat on. */
export function isStale(at: number, now = Date.now()): boolean {
  return now - at > WAKE_TTL_MS;
}
