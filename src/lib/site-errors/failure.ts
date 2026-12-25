// A failure a person can see, and get out of.
//
// AGENTS.md §9 has said "no dead ends — every failure has a button" since
// 2026-12-17, and nothing made it easy to obey: showing a message meant
// writing a message, a state for it and a place to put it, so most callers
// wrote `catch {}` instead. One call now does all three:
//
//   showFailure({ what: "The song didn't upload.", where: "motion-lab/upload", retry })
//
// → plain words on screen with a Try again button (`FailureToasts`), AND the
// failure in the error log with its stack, so the owner is not the monitoring.

import { reportCaught } from "./client";

export const FAILURE_EVENT = "site-errors:failure";

export interface FailureAction {
  label: string;
  run: () => void | Promise<void>;
}

export interface Failure {
  id: string;
  /** What broke, in the person's language. Never a status code, never a stack. */
  what: string;
  /** The feature, for the log: "motion-lab/upload". Not shown. */
  where: string;
  actions: FailureAction[];
  at: number;
}

/** Known technical messages, in words a person can act on. */
const PLAIN: [RegExp, string][] = [
  [/failed to fetch|networkerror|load failed/i, "The connection dropped before the server answered."],
  [/\b(timeout|timed out|etimedout)\b/i, "The server took too long to answer."],
  [/\b(401|unauthorized)\b|signed-out/i, "You've been signed out."],
  [/\b(403|forbidden)\b/i, "This account isn't allowed to do that."],
  [/\b(404|not found)\b|missing from/i, "That isn't there any more."],
  [/\b(413|too large|payload too large)\b/i, "That file is too big."],
  [/\b(429|rate.?limit)\b/i, "Too many tries at once — wait a moment."],
  [/\b5\d\d\b|server-error|internal server/i, "The server hit an error of its own."],
  [/quota|insufficient|credit/i, "The service this uses is out of credit."],
  [/json|unexpected token|parse/i, "The answer came back in a shape this page couldn't read."],
];

/**
 * Plain words for an error nobody wrote a message for. Falls back to a
 * sentence that says what little is known, never to the raw message, and never
 * to an empty string — a message with no words is a dead end too.
 */
export function failureWords(err: unknown, fallback = "That didn't work."): string {
  const raw = (err instanceof Error ? err.message : typeof err === "string" ? err : "").trim();
  if (!raw) return fallback;
  for (const [re, words] of PLAIN) if (re.test(raw)) return words;
  // A message someone wrote for a person already reads like one: a sentence,
  // no stack frames, no code identifiers.
  const looksWritten = /^[A-Z].{10,160}[.!?]$/.test(raw) && !/[{}();]|\bat \w+\./.test(raw);
  return looksWritten ? raw : fallback;
}

let seq = 0;

export function showFailure(opts: {
  what?: string;
  err?: unknown;
  where: string;
  retry?: () => void | Promise<void>;
  actions?: FailureAction[];
  /** Set false only when the caller has already logged it. */
  log?: boolean;
}): void {
  const what = opts.what ?? failureWords(opts.err);
  try {
    if (opts.log !== false) reportCaught(opts.err ?? new Error(what), opts.where);
  } catch {
    // Never let reporting stop the person seeing the message.
  }
  try {
    if (typeof window === "undefined") return;
    const actions = [...(opts.actions ?? [])];
    if (opts.retry) actions.unshift({ label: "Try again", run: opts.retry });
    const failure: Failure = { id: `f${++seq}-${Date.now()}`, what, where: opts.where, actions, at: Date.now() };
    window.dispatchEvent(new CustomEvent<Failure>(FAILURE_EVENT, { detail: failure }));
  } catch {
    // A toast that crashes would replace a handled failure with a real one.
  }
}
