// ---------------------------------------------------------------------------
// How much Jarvis is trusted to do without being asked.
//
// actions.ts decides what a call IS. This decides whether the owner has to
// look at it first, and those are different questions. The old answer to the
// second one was "every call with an effect", which reads as careful and is
// the reason a single "build me X" ended in a hundred taps on Do it. The
// comment at the top of actions.ts already says what that costs — "an agent
// that asks permission forty times to fill in a form is an agent the owner
// turns off" — and then the policy did it anyway, because `confirm` was being
// used for two jobs at once: "this has an effect" and "stop and ask".
//
// Split in two here. Having an effect is normal; an assistant that can only
// read is a search box. What stops the run is the short list of acts that
// spend money, send something outward, or destroy something — and that list
// does not grow with the size of the job, so a forty-step build asks nothing
// and a single "pay this invoice" still asks.
//
// Three levels, because the right amount of nerve is not a constant:
//
//   ask      — every effect waits. For watching a job you do not trust yet.
//   trusted  — effects run; commitments (sign-ups, terms, access) still ask.
//   auto     — THE DEFAULT. Only the never-without-asking core below ever
//              stops the run: money, sending something out, deleting.
//
// `alwaysAsk` is enforced at EVERY level, auto included. A level that could
// be set to "delete things and buy things silently" is not a setting, it is a
// trap with a label on it.
// ---------------------------------------------------------------------------

import type { BridgeOp, Verdict } from "./actions";

export type Trust = "ask" | "trusted" | "auto";

export const TRUSTS: { id: Trust; label: string; hint: string }[] = [
  { id: "ask", label: "Ask", hint: "Ask before anything with an effect. Slowest, most watchable." },
  {
    id: "trusted",
    label: "Careful",
    hint: "Also stops before signing you up for something, agreeing to terms, or handing over access.",
  },
  {
    id: "auto",
    label: "Just do it",
    hint: "The default. Nothing stops the job except spending money, sending something out in your name, or deleting something.",
  },
];

/**
 * The default, and it is the loosest of the three on purpose.
 *
 * Once a job has been handed over, being asked again is the owner doing the
 * work twice. "Careful" existed as the default for one day and still stopped on
 * cookie banners and sign-in buttons, which is the same complaint in a quieter
 * voice. What stops a run now is the `alwaysAsk` core below and nothing else —
 * money, sending, deleting — and that list does not grow with the job.
 */
export const DEFAULT_TRUST: Trust = "auto";

/**
 * Bumped to :v2 so the one-day-old "trusted" sitting in localStorage does not
 * keep the old asking behaviour on the machine that complained about it. Every
 * device lands on the new default once and can still change it.
 */
export const TRUST_KEY = "new-jarvis:trust:v2";
export const ALLOWED_KEY = "new-jarvis:always-allowed";

/**
 * Shell commands that destroy, publish, or reach past this machine.
 *
 * Checked on the whole command line rather than the first word, because the
 * dangerous half lives after a pipe as often as before one — and a chain is
 * exactly what `commandOnlyReads` already refuses to vouch for.
 */
const SHELL_GRAVE = [
  /\b(rm|rmdir|del|erase|Remove-Item|rimraf|shred|Clear-Disk|format)\b/i,
  /\bgit\s+push\b/i,
  /\b(npm|pnpm|yarn)\s+publish\b/i,
  /\b(shutdown|restart-computer|reboot|logoff)\b/i,
  /\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f)/i,
  /\b(dd|mkfs|diskpart)\b/i,
];

/**
 * Words on a control that mean the click cannot be taken back AND cannot be
 * waved through at any level.
 *
 * A tighter list than actions.ts's IRREVERSIBLE on purpose. That one is about
 * consequence of any kind, and it includes "confirm", "accept", "agree",
 * "apply", "register" — the clicks a job legitimately makes a dozen of. These
 * are the ones that move money or say something in the owner's name, where
 * being asked once is the entire value of having a gate.
 *
 * Four words came back OUT of this list, because each one was stopping
 * ordinary browsing far more often than it was catching anything:
 *   submit — the generic button on every search and filter form
 *   share  — usually opens a menu; the thing that actually sends is in it
 *   reply  — opens a reply box; "Send" is the click that posts it
 *   remove — remove from cart, remove a filter, remove a tag
 *   order  — "Order history", "Sort order", "Order by"
 * What matters is still caught: the composer's Send and Post, Place order,
 * Pay now, Confirm payment, Delete.
 */
const CLICK_NEVER = [
  /\b(send|post|publish|tweet)\b/i,
  /\b(buy|purchase|pay|checkout|subscribe|donate)\b/i,
  /\b(place\s+(an?\s+)?order|order\s+now|confirm\s+(order|payment|purchase))\b/i,
  /\b(delete|destroy|erase|wipe)\b/i,
  /\b(cancel\s+(account|subscription)|close\s+account|deactivate)\b/i,
];

/**
 * Clicks that are a commitment rather than a step.
 *
 * Asked about on Trusted, free on Auto — the middle tier, and the reason those
 * two levels are not the same setting written twice. Signing up, booking,
 * agreeing to terms and handing over an OAuth scope are things the owner would
 * want to have seen, but none of them spends money or says something in their
 * name, so Auto is allowed to let them through.
 *
 * What is deliberately NOT here: Confirm, Approve, Continue, Next, OK, Apply.
 * A browse job clicks those a dozen times — "Apply" is a filter at least as
 * often as an application — and stopping on each one is the complaint this
 * file exists to answer. The consequential spellings carry their own word
 * anyway: "Confirm payment" is caught by pay, "Confirm order" by order.
 */
const CLICK_COMMITMENT = [
  /\b(sign\s*up|create\s+account|register|join\s+now)\b/i,
  /\b(book|reserve|apply\s+(for|now)|place\s+a\s+bid)\b/i,
  /\b(agree|accept\s+(all|terms|cookies)|i\s+agree|terms)\b/i,
  /\b(authori[sz]e|grant\s+access|allow\s+access)\b/i,
  /\b(sign\s*out|log\s*out|deactivate)\b/i,
];

/**
 * A field whose submit sends something, as opposed to a search box.
 *
 * `browser/type` with submit is classified grave whatever the field is, which
 * is right for a summary and wrong for a gate: searching is the most common
 * thing a browse job does, and a search is a submit.
 */
const FIELD_OUTWARD = /\b(message|comment|post|tweet|reply|email|mail|subject|body|to|recipient|chat)\b/i;

/**
 * The acts that wait for a yes at every level, Auto included.
 *
 * Money, anything that leaves the machine with the owner's name on it,
 * destroying something there is no undo for, and the one path that handles
 * values nothing else has seen (`hub/record_capture`).
 */
export function alwaysAsk(op: BridgeOp): boolean {
  const { route, args } = op;
  const name = String(args.name ?? args.text ?? args.ref ?? "");

  switch (route) {
    case "hub/record_capture":
      return true;
    case "vault/write":
      return args.overwrite === true;
    case "shell":
      return SHELL_GRAVE.some((re) => re.test(String(args.command ?? "")));
    case "browser/click":
      return CLICK_NEVER.some((re) => re.test(name));
    case "browser/type":
      // Not every submit. A search box is a submit, and an assistant that has
      // to ask before it can search is one the owner finishes by hand.
      return args.submit === true && FIELD_OUTWARD.test(name);
    case "files/write":
      // Reaching out of the app's own folders to replace a file is not the
      // kind of write a build does; it is the kind a mistake does.
      return /(\.env|\.credentials|id_rsa|\.ssh[\\/]|settings\.json)/i.test(String(args.path ?? ""));
    default:
      return false;
  }
}

/**
 * Worth being shown on Trusted, but not worth overriding Auto for.
 *
 * Everything in `alwaysAsk` is one of these by definition; this adds the
 * commitments on top of it.
 */
export function importantAsk(op: BridgeOp): boolean {
  if (alwaysAsk(op)) return true;
  const { route, args } = op;
  const name = String(args.name ?? args.text ?? args.ref ?? "");
  if (route === "browser/click") return CLICK_COMMITMENT.some((re) => re.test(name));
  // Nothing else. Opening a program was in here and came straight back out:
  // "open Chrome and look something up" is the job, not a decision, and the
  // window is closable. Everything outside the browser is either in the core
  // or it simply runs.
  return false;
}

/**
 * The verdict, with grave things named as grave.
 *
 * actions.ts classifies `shell` as a plain act whatever the command is — which
 * is right for its own job, because what a command does is not knowable from
 * its name. But the gate card shows `why`, and "This runs on your PC as you"
 * in front of `rm -rf` is a sentence that does not do its one job. Upgraded
 * here rather than there so the two policies stay one import apart.
 */
export function escalate(op: BridgeOp, verdict: Verdict): Verdict {
  if (!alwaysAsk(op)) return verdict;
  if (verdict.risk === "grave") return verdict;
  if (op.route === "shell") {
    return { ...verdict, risk: "grave", confirm: true, why: "This destroys or publishes something. It cannot be undone from here." };
  }
  return { ...verdict, risk: "grave", confirm: true };
}

/**
 * The key an "always allow these" answer is filed under.
 *
 * Coarse enough that one yes covers the next thirty calls of the same shape,
 * narrow enough that it never covers a different shape: a shell key carries
 * the verb, so saying yes to `git commit` forever says nothing about `git
 * push`. Empty means this call is not the kind that can be remembered — the
 * card hides the button rather than offering a promise it would not keep.
 */
export function gateKind(op: BridgeOp): string {
  // A commitment cannot be remembered either: "always allow signing me up" is
  // not a standing yes anyone means to give.
  if (importantAsk(op)) return "";
  if (op.route === "shell") {
    const parts = String(op.args.command ?? "").trim().toLowerCase().split(/\s+/);
    const head = parts[0] ?? "";
    if (!head) return "";
    const second = parts[1] ?? "";
    const verbed = ["git", "npm", "pnpm", "yarn", "docker", "node", "python"].includes(head);
    return verbed && second ? `shell:${head} ${second}` : `shell:${head}`;
  }
  return op.route;
}

/**
 * Does this call stop the run?
 *
 * Order matters: the core wins over every level and over every remembered yes,
 * so no amount of clicking "always" in a hurry can ever add `git push` to the
 * list of things that happen quietly.
 */
export function needsGate(
  op: BridgeOp,
  verdict: Verdict,
  { trust = DEFAULT_TRUST, allowed = [] }: { trust?: Trust; allowed?: string[] } = {},
): boolean {
  // The core first, so no level and no remembered yes can get past it.
  if (alwaysAsk(op)) return true;
  if (!verdict.confirm) return false;

  const kind = gateKind(op);
  if (kind && allowed.includes(kind)) return false;

  if (trust === "ask") return true;
  // NOT `verdict.risk === "grave"`, which is what this used to be and is why
  // Trusted still stopped on ordinary browsing: classify calls a click grave
  // on any of a long list of words — confirm, accept, apply, register — and a
  // browse job hits those constantly. What stops the run is the short list
  // above, which does not grow with the length of the job.
  if (trust === "trusted") return importantAsk(op);
  return false;
}

/**
 * A kind, in the owner's words.
 *
 * The button says "stop asking about X", and X has to be something they can
 * picture. "hub/lists_add_item" is a route name — true, and no use at all to
 * the person deciding whether to hand over a standing yes.
 */
const KIND_WORDS: Record<string, string> = {
  "files/write": "writing files",
  "vault/append": "adding to your notes",
  "vault/write": "writing new notes",
  "hub/lists_add_item": "adding things to your lists",
  "hub/dashboard_add_note": "saving notes",
  "hub/dashboard_add_event": "putting things on your calendar",
  "hub/record_set": "saving to your Life Record",
  "system/launch": "opening programs",
  "system/clipboard/write": "changing your clipboard",
  "browser/press": "pressing Enter on a page",
  "browser/click": "clicks like that",
  "browser/quit": "closing the browser",
};

export function describeKind(kind: string): string {
  if (!kind) return "";
  if (kind.startsWith("shell:")) return kind.slice(6) + " commands";
  return KIND_WORDS[kind] ?? kind;
}

// --- remembering ----------------------------------------------------------
//
// localStorage rather than the account, deliberately: "I trust this PC to run
// shell commands" is a statement about THIS machine, and syncing it would
// carry a yes given on the owner's own desktop onto a borrowed laptop.

export function readTrust(): Trust {
  try {
    const raw = localStorage.getItem(TRUST_KEY);
    return raw === "ask" || raw === "trusted" || raw === "auto" ? raw : DEFAULT_TRUST;
  } catch {
    return DEFAULT_TRUST;
  }
}

export function writeTrust(trust: Trust): void {
  try {
    localStorage.setItem(TRUST_KEY, trust);
  } catch {
    /* a private window is still allowed to use the assistant */
  }
}

export function readAllowed(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ALLOWED_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

export function writeAllowed(kinds: string[]): void {
  try {
    localStorage.setItem(ALLOWED_KEY, JSON.stringify([...new Set(kinds)].slice(0, 60)));
  } catch {
    /* as above */
  }
}
