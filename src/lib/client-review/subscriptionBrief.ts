// ---------------------------------------------------------------------------
// A build brief written by the owner's OWN Claude plan.
//
// Every other pick in the menu is a cloud model, and the server in brief.ts can
// reach it. The Claude plan cannot be reached from there: it is Claude Code
// running on the owner's PC, behind the local bridge at 127.0.0.1:42020. So
// this path runs in the browser — the same tab that can already pair with the
// bridge — and posts the finished brief back through saveBrief.
//
// A versioned model name is tried first, then the family alias: Claude Code's
// list of ids moves faster than a menu can, and "opus" always means "the Opus
// your plan has". Whichever answers is what the badge shows, so the screen
// never claims a model that did not write the words.
//
// Below BOTH of those sits the cloud, through the shared brain ladder
// (src/lib/jarvis-brain). This used to refuse outright when the PC helper was
// off, and throw whatever the bridge said when it was on but Claude was not
// signed in — so the Improve button did nothing and the owner had to work out
// which of five things to go and fix. The brief is the same brief whoever
// writes it; the badge and the note say who did.
// ---------------------------------------------------------------------------

import { planBrainReady, probe } from "@/lib/new-jarvis/bridge";
import { askBrain, cloudBrain, planBrain, type RungRunner, type WireMessage } from "@/lib/jarvis-brain";
import { briefPrompt, BRIEF_SYSTEM } from "./briefPrompt";
import { SUBSCRIPTION_PREFIX } from "./models";
import type { ClientProject, RequestBatch } from "./types";

/** The alias to fall back to when the plan has never heard of the versioned id. */
const FAMILY_ALIAS: Record<string, string> = {
  "claude-opus-5-5": "opus",
  "claude-opus-5": "opus",
  "claude-sonnet-5-5": "sonnet",
  "claude-sonnet-5": "sonnet",
};

export interface PlanBrief {
  brief: string;
  /** What actually answered ("Claude plan · …", or the cloud model's id). */
  model: string;
  /** Set when the brief was not written the way the menu said it would be. */
  note?: string;
}

/** "No such model" — the one failure worth retrying with the alias. */
function isUnknownModel(message: string): boolean {
  return /model/i.test(message) && /(not found|unknown|invalid|does not exist|unsupported|no such)/i.test(message);
}

export async function writeBriefOnPlan(p: ClientProject, batch: RequestBatch, value: string): Promise<PlanBrief> {
  const asked = value.slice(SUBSCRIPTION_PREFIX.length);
  const messages: WireMessage[] = [{ role: "user", content: briefPrompt(p, batch) }];
  const health = await probe();

  /** Set when the plan answered, but not as the exact model the menu named. */
  let aliasNote = "";

  // The alias retry lives INSIDE the plan rung, because "ask my plan by a name
  // it knows" is still the plan answering — not a step down the ladder.
  const plan: RungRunner = async (rung) => {
    const ask = (model: string) => planBrain({ system: BRIEF_SYSTEM, messages, raw: true })({ ...rung, model });
    try {
      return await ask(rung.model);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const alias = FAMILY_ALIAS[rung.model];
      if (!alias || !isUnknownModel(message)) throw err;
      const out = await ask(alias);
      aliasNote = `Your Claude plan didn't offer “${rung.model}”, so Claude used its default ${alias}.`;
      return out;
    }
  };

  const answer = await askBrain({
    model: value,
    planReachable: planBrainReady(health),
    plan,
    // The same prompt, written by a cloud Claude. Not the server's brief
    // action: that one re-routes refusals and applies the project's lane, and
    // a fallback quietly changing those rules is worse than changing machine.
    cloud: cloudBrain({ body: { system: BRIEF_SYSTEM, raw: true }, messages }),
  });

  const brief = String(answer.text ?? "").trim();
  if (!brief) throw new Error("Claude answered with nothing. Try again, or pick another model.");

  const reported = String(answer.model ?? "") || value;
  return {
    brief,
    // The bridge reports "claude-subscription:claude-opus-5-5-20260…", which is
    // true but unreadable as a badge. Keep the fact, drop the id prefix.
    model: reported.startsWith(SUBSCRIPTION_PREFIX)
      ? `Claude plan · ${reported.slice(SUBSCRIPTION_PREFIX.length)}`
      : reported,
    note: [answer.note, aliasNote].filter(Boolean).join(" ") || undefined,
  };
}
