// ---------------------------------------------------------------------------
// Which brain answers, in what order, and what to say when it changes.
//
// Jarvis can think two ways: on the owner's own Claude plan, through the
// official Claude Code on their PC (no per-token cost, needs the PC awake and
// signed in), or in the cloud through OpenRouter (costs per token, works with
// the PC off). Every surface that thinks had its own idea of what to do when
// the chosen one failed, and they disagreed: Recall fell back and said so, the
// Chat threw the failure at the owner and stopped, the Client Review brief
// retried one model id and then gave up.
//
// So the order lives HERE, once, as a pure function. A rung failing is not the
// end of a turn — it is a step down the ladder, with one sentence saying so.
// The only failure a person should ever see is every rung failing, and that
// sentence names both.
//
// Pure on purpose: no fetch, no bridge, no React. The rungs are run by
// askBrain (./index.ts), which is what makes this testable without a PC.
// ---------------------------------------------------------------------------

import { isLocal, isSubscription, localModel, subscriptionModel } from "@/lib/new-jarvis/chatModels";

/**
 * "local" is a GGUF model on the owner's own GPU, served by Bionic on
 * 127.0.0.1:1235. Like "plan" it only exists on their PC, so it is reachable
 * from a tab on that machine and from nowhere else — never from the server.
 */
export type BrainId = "plan" | "cloud" | "local" | "free";

/**
 * The free rung's model.
 *
 * Pinned, and deliberately not "" — an empty model means "that brain's own
 * default", and the cloud's default is the Claude sentinel, which is the PAID
 * chain that just failed. Naming a free id is the only thing that guarantees
 * this rung is a different outcome rather than the same wall twice.
 *
 * This one because it is the strongest free model that also reads pictures and
 * calls tools (src/lib/ai/router.ts pins it as the free reader): a chat turn
 * carries tools, and a rung that cannot call them answers the wrong way.
 */
export const FREE_BRAIN_MODEL = "nvidia/nemotron-3.5-super-vl:free";

export interface Rung {
  brain: BrainId;
  /**
   * The model this rung is asked for.
   *
   * On the plan it is a Claude Code name ("claude-opus-5-5"); in the cloud it
   * is an OpenRouter id. Empty means "whatever that brain's default is", which
   * is the right answer in both places and never an error.
   */
  model: string;
}

export interface LadderOptions {
  /** The owner's pick, as chatModels ids it: "", "claude-subscription[:x]", or an OpenRouter id. */
  model?: string;
  /** Is the PC agent up and paired right now? */
  planReachable: boolean;
  /**
   * Is Bionic answering on 127.0.0.1:1235 right now?
   *
   * Defaults to false for the same reason the bridge does: everything here is
   * written assuming the owner's PC is NOT serving, so the ladder degrades by
   * default instead of offering a brain that cannot answer.
   */
  localReachable?: boolean;
  /**
   * Which brain to try FIRST, overriding the pick's own route.
   *
   * Alex and the TikTok Live agent are spoken, so a second of cloud latency
   * beats five of a local model: they prefer "cloud" and keep the plan as the
   * backstop. Nothing else needs this.
   */
  prefer?: BrainId;
  /**
   * Allow the ladder to step from a cloud pick DOWN to the owner's plan.
   *
   * On by default. Turned off by a surface where answering on a different
   * vendor would be wrong rather than merely different.
   */
  planBackstop?: boolean;
  /**
   * Keep the free rung at the bottom of the ladder.
   *
   * On by default, and the thing that stops a turn ending in an apology. Turn
   * it off only where a weaker answer would be worse than no answer — a client
   * deliverable, say — never to save money, because this rung is free.
   */
  freeBackstop?: boolean;
}

/**
 * The rungs to try, best first.
 *
 * A subscription pick never asks the cloud for `claude-subscription:…` — that
 * is not an OpenRouter id and would 404. It asks for the cloud's own default,
 * which is Claude, so "my plan" degrading to "the cloud" keeps the vendor the
 * owner chose and only changes who pays for it.
 */
export function ladder({
  model = "",
  planReachable,
  localReachable = false,
  prefer,
  planBackstop = true,
  freeBackstop = true,
}: LadderOptions): Rung[] {
  const pickedPlan = isSubscription(model);
  const pickedLocal = isLocal(model);
  const plan: Rung = { brain: "plan", model: pickedPlan ? subscriptionModel(model) : "" };
  // A subscription pick falls to the cloud's DEFAULT (Claude), not to its own id.
  // A local pick does the same: "local:huihui-…" is not an OpenRouter id either.
  const cloud: Rung = { brain: "cloud", model: pickedPlan || pickedLocal ? "" : model };
  const local: Rung = { brain: "local", model: pickedLocal ? localModel(model) : "" };

  const order: Rung[] = pickedLocal
    ? // A local pick is the owner saying "spend nothing and let nothing leave
      // this machine". The cloud is still behind it, because a dead end is
      // worse than a different brain — but it is never AHEAD of it.
      prefer === "cloud"
      ? [cloud, local]
      : [local, cloud]
    : prefer === "cloud"
      ? [cloud, plan]
      : prefer === "plan"
        ? [plan, cloud]
        : pickedPlan
          ? [plan, cloud]
          : [cloud, plan];

  const rungs = order.filter((r) => {
    if (r.brain === "plan" && !planReachable) return false;
    if (r.brain === "local" && !localReachable) return false;
    // A cloud pick only drops to the plan when the surface allows it.
    if (r.brain === "plan" && !pickedPlan && prefer !== "plan" && !planBackstop) return false;
    return true;
  });

  // The floor. Both rungs above cost something in their own way — the plan
  // spends the owner's limits, the cloud spends their credit — and on 7 Dec
  // 2026 both ran out at the same moment: an expired PC login and an OpenRouter
  // balance of -$0.20, which ended the turn with "neither brain could answer"
  // while a free model answered a test request in the same minute. A ladder
  // whose last rung still costs something is a ladder that can run out.
  if (!freeBackstop) return rungs;
  if (rungs.some((r) => r.brain === "free" || r.model === FREE_BRAIN_MODEL)) return rungs;
  return [...rungs, { brain: "free", model: FREE_BRAIN_MODEL }];
}

export const BRAIN_LABEL: Record<BrainId, string> = {
  plan: "your Claude plan",
  cloud: "the cloud model",
  local: "the model on your PC",
  free: "a free model",
};

/** The one sentence shown when the ladder steps down. Never a stack, never a status code. */
export function stepNote(from: Rung, to: Rung, why: string): string {
  const reason = why.trim().replace(/\s+/g, " ");
  const tail = reason ? ` (${reason.replace(/\.$/, "")})` : "";
  if (from.brain === "plan") return `Your PC's Claude couldn't take this step${tail} — ${BRAIN_LABEL.cloud} answered instead.`;
  if (from.brain === "local") return `Bionic on your PC couldn't take this step${tail} — ${BRAIN_LABEL.cloud} answered instead.`;
  if (to.brain === "local") return `${cap(BRAIN_LABEL[from.brain])} couldn't take this step${tail} — the model on your own PC answered instead.`;
  if (to.brain === "plan") return `${cap(BRAIN_LABEL.cloud)} couldn't take this step${tail} — your own Claude plan answered instead.`;
  return `${cap(BRAIN_LABEL[from.brain])} couldn't take this step${tail} — ${BRAIN_LABEL[to.brain]} answered instead.`;
}

/**
 * Every rung failed. The sentence names both, because "Jarvis couldn't answer"
 * sends the owner looking and "Claude isn't signed in" is only half the story
 * when the cloud was out of credit too.
 */
export function exhaustedMessage(failures: { rung: Rung; why: string }[]): string {
  if (!failures.length) return "No brain was available to answer. Start Jarvis's PC helper, or add an OpenRouter key in Setup › Keys.";
  if (failures.length === 1) return failures[0].why;
  // One cause, said once. Offline fails every rung the same way, and naming the
  // same reason per brain read as several different problems.
  const reasons = new Set(failures.map((f) => f.why.trim().replace(/\.$/, "")));
  if (reasons.size === 1) return `I couldn't get an answer: ${[...reasons][0]}. Your question is still here, so press Again to retry.`;
  const parts = failures.map((f) => `${cap(BRAIN_LABEL[f.rung.brain])}: ${f.why.replace(/\.$/, "")}.`);
  // "Neither" only when there were two of them. Three rungs failing and being
  // told "neither" is the kind of small wrongness that makes an error message
  // feel like it was not written for the thing that happened.
  const opener = failures.length === 2 ? "Neither brain could answer." : "No brain could answer.";
  return `${opener} ${parts.join(" ")}`;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * True when the OWNER stopped the run.
 *
 * The distinction matters more than it looks: a stop must end the turn, but a
 * timeout must step down the ladder. Both arrive as an aborted fetch, and they
 * are told apart by name — AbortController.abort() throws AbortError, while
 * AbortSignal.timeout() throws TimeoutError. Treating a timeout as a stop is
 * how "my plan is slow today" turns into "Jarvis does nothing".
 */
export function isAbort(e: unknown): boolean {
  if (!e) return false;
  const name = String((e as { name?: string }).name ?? "");
  if (name === "TimeoutError") return false;
  if (name === "AbortError") return true;
  // The PC brain renders its own abort as this one word (brain.mjs).
  return String((e as Error).message ?? "").trim() === "Stopped.";
}
