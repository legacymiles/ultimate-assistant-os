// ---------------------------------------------------------------------------
// What is wrong with this post, before it is queued.
//
// One list, in plain English, with the fix in each line (R3) — and it is the
// SAME list the UI chip, the editor and the server read, so they cannot
// disagree. `blocker()` in components/social-personas/schedule.ts now asks this
// module for its one-word answer rather than keeping a second copy of the
// rules; that second copy is how "add a video" and "no media" end up meaning
// different things in two places.
//
// Two kinds of blocking, which is not the same as two severities:
//
//   problem   something is wrong and the owner can fix it (caption too long).
//   expected  nothing is wrong; this platform simply has no posting API, so it
//             becomes a reminder instead. Shown neutrally, never as an error.
//
// Pure: no React, no fetch, no clock except the one passed in.
// ---------------------------------------------------------------------------

import { canAutoPublish, modeOf } from "./approval";
import { PLATFORM_SPECS } from "./preview";
import { intended } from "./variants";
import { CAPTION_LIMIT, canAutoPost, type Draft, type Persona, type SocialPlatform } from "./types";

export type ProblemCode =
  | "account-removed"
  | "not-connected"
  | "reconnect"
  | "manual-platform"
  | "no-media"
  | "caption-too-long"
  | "no-caption"
  | "avoid-word"
  | "not-approved";

export interface Problem {
  code: ProblemCode;
  /** Two or three words, for a chip beside the account. */
  short: string;
  /** The whole sentence, with what to do about it. */
  message: string;
  platform?: SocialPlatform;
  /** True when this stops the post going out automatically. */
  blocking: boolean;
  kind: "problem" | "expected";
}

/**
 * Words from the persona's "never" list that appear in the post.
 *
 * `avoid` is prose the owner wrote ("no politics, nothing about the ex"), not a
 * word list, so this is deliberately conservative: only comma- or line-separated
 * items of four characters or more are treated as terms, and a hit is a WARNING,
 * never a block. Blocking a post because the sentence "no politics" contains the
 * word "no" would be worse than not checking at all.
 */
/**
 * The lead-in an owner writes before the thing they mean: "nothing about the
 * lawsuit" means "lawsuit". Stripping it is what makes the check find anything
 * at all — matching the whole phrase would only ever hit if the post quoted the
 * never-list back word for word.
 */
const LEAD_IN = /^(?:(?:no|not|never|avoid|don'?t|nothing|anything)\b\s*)+(?:(?:about|regarding|mentioning|mention|concerning|to do with)\b\s*)*(?:(?:the|a|an|my|our)\b\s*)*/i;

export function avoidHits(avoid: string, text: string): string[] {
  const terms = avoid
    .split(/[,\n;]+/)
    .map((t) => t.trim().toLowerCase().replace(LEAD_IN, "").trim())
    .filter((t) => t.length >= 4);
  const hay = text.toLowerCase();
  return [...new Set(terms.filter((t) => hay.includes(t)))];
}

/** Everything wrong with sending this draft to one of the persona's accounts. */
export function preflight(persona: Persona, draft: Draft, accountId: string, now = new Date()): Problem[] {
  const out: Problem[] = [];
  const account = persona.accounts.find((a) => a.id === accountId);

  if (!account) {
    return [{ code: "account-removed", short: "account removed", message: "That account is no longer on this persona.", blocking: true, kind: "problem" }];
  }

  const platform = account.platform;
  const label = PLATFORM_SPECS[platform].label;

  if (!canAutoPost(platform)) {
    out.push({
      code: "manual-platform",
      short: "reminder",
      message: `${label} has no posting API, so this becomes a reminder at the right time with the caption ready to paste.`,
      platform,
      blocking: true,
      kind: "expected",
    });
  } else if (!account.connectionId) {
    out.push({ code: "not-connected", short: "connect to auto-post", message: `Connect ${account.handle || label} in Accounts and this can post itself.`, platform, blocking: true, kind: "problem" });
  } else if (!account.canPost) {
    out.push({ code: "reconnect", short: "reconnect for auto-post", message: `${account.handle || label} needs reconnecting before it can post.`, platform, blocking: true, kind: "problem" });
  }

  // Facebook takes a text post; the others need something to show.
  if (!draft.media && platform !== "facebook") {
    out.push({ code: "no-media", short: "add a video", message: `${label} needs a video or picture — there is none on this post yet.`, platform, blocking: true, kind: "problem" });
  }

  // This account’s own version where it has one, AS WRITTEN. Checking the base
  // would pass a post whose X variant is 500 characters over; checking the cut
  // version would never find anything, because the cut always fits.
  const caption = intended(draft, accountId);
  const limit = CAPTION_LIMIT[platform];
  if (caption.length > limit) {
    out.push({
      code: "caption-too-long",
      short: "caption too long",
      message: `The caption is ${caption.length - limit} character${caption.length - limit === 1 ? "" : "s"} too long for ${label} (${caption.length} of ${limit}) — shorten it or drop a hashtag.`,
      platform,
      blocking: true,
      kind: "problem",
    });
  } else if (!caption.trim()) {
    out.push({ code: "no-caption", short: "no caption", message: "There is nothing written to post with this yet.", platform, blocking: false, kind: "problem" });
  }

  const hits = persona.avoid ? avoidHits(persona.avoid, `${draft.title} ${draft.hook} ${draft.caption}`) : [];
  if (hits.length) {
    out.push({
      code: "avoid-word",
      short: "check the wording",
      message: `This mentions ${hits.map((h) => `“${h}”`).join(", ")}, which ${persona.name}'s never-list warns off. Worth a read before it goes out.`,
      platform,
      blocking: false,
      kind: "problem",
    });
  }

  const gate = canAutoPublish(persona, draft);
  if (!gate.ok) {
    out.push({ code: "not-approved", short: "needs approval", message: gate.reason, platform, blocking: true, kind: "problem" });
  }

  void now;
  return out;
}

/** Every account's problems at once, for the editor's pre-flight list. */
export function preflightAll(persona: Persona, draft: Draft): Problem[] {
  return draft.accountIds.flatMap((id) => preflight(persona, draft, id));
}

/** The one-word reason an account cannot auto-post, or null. */
export function blockingReason(persona: Persona, draft: Draft, accountId: string): string | null {
  return preflight(persona, draft, accountId).find((p) => p.blocking)?.short ?? null;
}

/**
 * Can this draft be queued at all?
 *
 * True when at least one of its accounts has nothing blocking it. A draft whose
 * every account is blocked is not "scheduled", it is stuck, and saying so up
 * front beats a queue full of failures.
 */
export function canQueue(persona: Persona, draft: Draft): boolean {
  return draft.accountIds.some((id) => !preflight(persona, draft, id).some((p) => p.blocking));
}

/** For the editor's header: is this channel gating posts at all? */
export const gated = (persona: Persona) => modeOf(persona) !== "none";
