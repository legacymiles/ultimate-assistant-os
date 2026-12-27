// ---------------------------------------------------------------------------
// What a failed call says, in the person's words.
//
// 27 Dec 2026: a picture read died inside the server ("Worker exceeded memory
// limit" — a 5 MB phone photo, copied a few times over), Cloudflare answered
// with its own HTML error page, and the Create chat said "That didn't go
// through." and nothing else. The hook already knew the status; the screen
// threw it away. Every failure owes three things: a trace, plain words, a way
// out. This file is the plain words, kept pure so it is tested.
// ---------------------------------------------------------------------------

/** What to tell somebody when a call answered with no sentence of its own. */
export function wordsForStatus(status: number): string {
  if (status === 401 || status === 403) return "You're signed out or not allowed to do that. Sign in again and retry.";
  if (status === 413) return "That picture is too big to send. Try a smaller one, or a screenshot of it.";
  if (status === 429) return "Too many requests at once. Give it a minute and try again.";
  if (status >= 500) {
    // The server ran out of room or time while it was working. Nothing the
    // person did wrong, and nothing was lost.
    return "The server ran out of room or time while reading that. Nothing was lost — try again, and if it keeps happening a smaller picture helps.";
  }
  return `That didn't work (${status}).`;
}

/** The sentence for a request that never got an answer at all. */
export const NO_ANSWER =
  "I couldn't reach the server — check your connection, then try again. Nothing was lost.";

/**
 * The line the Create chat prints when something fails: what happened, in
 * words, and what the person's work is doing. Never a bare "didn't go through".
 */
export function failureLine(reason: string, what: "read" | "change" | "save" | "start"): string {
  const r = reason.trim().replace(/\s+/g, " ");
  const kept =
    what === "save"
      ? "The style is still here, nothing is lost."
      : what === "read"
        ? "Nothing changed."
        : "Your style is exactly as it was.";
  return r ? `${r} ${kept}` : `That didn't go through. ${kept}`;
}

/** Is this the server's own words (a sentence somebody wrote), not a code? */
export function isPlainReason(reason: string): boolean {
  return /\s/.test(reason.trim()) && !/^\d{3}\b/.test(reason.trim()) && !/<\/?[a-z]/i.test(reason);
}
