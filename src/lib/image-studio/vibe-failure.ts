// ---------------------------------------------------------------------------
// Image Studio — what to say when a read did not come back.
//
// Pure, and in its own module rather than in the route, for two reasons. A
// route file may not export anything but its handlers — `next build` fails on
// it, which is how this moved here — and these three decisions are the ones a
// person actually sees when something is wrong, so they are the ones that most
// need tests.
// ---------------------------------------------------------------------------

import type { VerdictProblem } from "./vibes";

/**
 * The `kind` aiFetch put in the failure body.
 *
 * Classified on the provider's own field rather than by matching words in the
 * message. aiFetch prefixes a multi-model failure with "All N models the router
 * tried refused", so a regex for "refus" turned a rate limit or an empty
 * balance into "the model wouldn't read that image" — an outage reported as a
 * content refusal, which sends the owner to look at their picture instead of
 * their credit.
 *
 * The status fallback matters because `chat()` truncates the body to 400
 * characters and the diagnosis sentence can run longer than that, cutting the
 * kind off before it is read. The mapping deliberately mirrors `kindOf` in
 * lib/ai/trouble.ts, which takes an Attempt this code does not have.
 */
export function kindFromError(message: string): string {
  const named = /"kind"\s*:\s*"([a-z-]+)"/.exec(message);
  if (named) return named[1];
  const status = Number(/^(\d{3}):/.exec(message)?.[1] ?? 0);
  if (status === 402) return "no-credit";
  if (status === 401 || status === 403) return "credit-or-key";
  if (status === 429) return "rate-limit";
  if (status === 413) return "too-big";
  if (status >= 500) return "provider-down";
  return "unknown";
}

/** What a transport failure is worth saying. Anything unlisted gets the generic line. */
const SPEAKABLE: Record<string, string> = {
  "no-credit": "The AI provider is out of credit, so nothing could read the image.",
  "credit-or-key": "The AI key was rejected, so nothing could read the image.",
  "rate-limit": "The AI provider is rate-limiting right now. Try again in a moment.",
  "too-big": "That image was too large for the model. Try a smaller one.",
  "provider-down": "The AI provider is down right now. Try again in a moment.",
  network: "The AI provider could not be reached.",
};

export function speakFailure(kind: string): string {
  return SPEAKABLE[kind] ?? "The model didn't answer. Try again in a moment.";
}

/**
 * Is the second read better than the first?
 *
 * The retry is asked for one specific improvement, but it re-emits the whole
 * verdict at temperature 0.4 and can drift — fixing the rung while inventing a
 * match, or coming back labelled again. Taking it unconditionally meant the
 * user could be shown something worse than what was already in hand, so the
 * problem count decides, and a tie goes to the retry as the more specific ask.
 */
export function keepRetry(
  first: { problems: VerdictProblem[] } | string,
  retry: { problems: VerdictProblem[] },
): boolean {
  return typeof first === "string" || retry.problems.length <= first.problems.length;
}
