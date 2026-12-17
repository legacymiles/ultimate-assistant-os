// ---------------------------------------------------------------------------
// One draft, every platform.
//
// A post going to five accounts is ONE post with five ways of arriving, not
// five posts. So a variant is an OVERRIDE on the draft, never a copy of it:
// anything the owner has not changed per platform keeps following the base, and
// editing the base still reaches every platform that is not holding its own
// version. Copies would drift the moment the caption was fixed in one place.
//
// The hard rule, from the spec: AN EDITED VARIANT IS NEVER SILENTLY
// OVERWRITTEN. Regenerating rewrites only the ones nobody has touched. A
// generator that quietly replaced a hand-written caption would make the feature
// worse than not having it — the owner would stop trusting what they see.
//
// Variants live on the draft in the synced board, NOT in persona_draft_variants
// (which phase 0 created and nothing uses yet). The draft's own caption lives
// in the blob, and splitting one post's words across a blob and a table would
// be two homes for one thing. The table is still the right place if variants
// ever need to be read by the server; publishing reads the caption off the JOB,
// which is built here, so it does not need it today.
// ---------------------------------------------------------------------------

import { captionFor, composeCaption, cutCaption } from "./studio";
import { CAPTION_LIMIT, type Draft, type DraftVariant, type Persona, type SocialPlatform } from "./types";

/** How many hashtags read as native on each platform, rather than as spam. */
const TAG_BUDGET: Record<SocialPlatform, number> = {
  tiktok: 5,
  instagram: 10,
  youtube: 3,
  facebook: 3,
  x: 2,
};

export const variantsOf = (draft: Draft): DraftVariant[] => draft.variants ?? [];

/** This account's variant, if it has one. */
export function variantFor(draft: Draft, accountId: string): DraftVariant | undefined {
  return variantsOf(draft).find((v) => v.accountId === accountId);
}

/**
 * This account’s caption AS WRITTEN — its own version where it has one, the
 * base composed for this platform where it does not. Never cut.
 *
 * Pre-flight and the character count read this one. Reading the cut version
 * would make "too long" impossible to detect: the cut always fits.
 */
export function intended(draft: Draft, accountId: string): string {
  const v = variantFor(draft, accountId);
  if (typeof v?.caption === "string") return v.caption;
  return composeCaption({ ...draft, hashtags: v?.hashtags ?? draft.hashtags });
}

/**
 * What this account actually posts: the words above, trimmed to the platform’s
 * limit by the same rule `captionFor` uses. One function, so no screen and no
 * sender can disagree.
 */
export function effective(
  persona: Persona,
  draft: Draft,
  accountId: string,
): { caption: string; written: string; hashtags: string[]; firstComment?: string; platform: SocialPlatform | null } {
  const account = persona.accounts.find((a) => a.id === accountId);
  const platform = account?.platform ?? null;
  const v = variantFor(draft, accountId);
  const written = intended(draft, accountId);

  return {
    caption: platform ? cutCaption(written, CAPTION_LIMIT[platform]) : written,
    written,
    hashtags: v?.hashtags ?? draft.hashtags,
    firstComment: v?.firstComment,
    platform,
  };
}
/**
 * A variant written from the base for one account.
 *
 * Deliberately not a rewrite: it is the same words, trimmed to this platform's
 * limit by the same `captionFor` everything else uses, with the hashtags cut to
 * what reads as native there. Changing the WORDS per platform is the owner's
 * job or a model's; this is the starting point they edit.
 */
export function draftVariant(persona: Persona, draft: Draft, accountId: string): DraftVariant | null {
  const account = persona.accounts.find((a) => a.id === accountId);
  if (!account) return null;
  const hashtags = draft.hashtags.slice(0, TAG_BUDGET[account.platform]);
  return {
    accountId,
    caption: captionFor({ ...draft, hashtags }, account.platform),
    hashtags,
    edited: false,
  };
}

/**
 * Give every account on this post a variant to edit.
 *
 * Accounts that already have one are left exactly as they are, edited or not —
 * `regenerate` is the only thing that rewrites, and even that spares the edited
 * ones.
 */
export function fillVariants(persona: Persona, draft: Draft): Draft {
  const have = new Set(variantsOf(draft).map((v) => v.accountId));
  const added = draft.accountIds
    .filter((id) => !have.has(id))
    .map((id) => draftVariant(persona, draft, id))
    .filter((v): v is DraftVariant => v !== null);
  if (!added.length) return draft;
  return { ...draft, variants: [...variantsOf(draft), ...added] };
}

/**
 * Rewrite the variants nobody has edited, from the base as it stands now.
 *
 * Returns the draft unchanged when there is nothing to do, so a caller can tell
 * the owner "nothing to rewrite — every version is yours" instead of claiming
 * it did something.
 */
export function regenerate(persona: Persona, draft: Draft): Draft {
  const current = variantsOf(draft);
  if (!current.length) return draft;
  let changed = false;
  const next = current.map((v) => {
    if (v.edited) return v;
    const fresh = draftVariant(persona, draft, v.accountId);
    if (!fresh) return v;
    if (fresh.caption === v.caption && (fresh.hashtags ?? []).join(" ") === (v.hashtags ?? []).join(" ")) return v;
    changed = true;
    return fresh;
  });
  return changed ? { ...draft, variants: next } : draft;
}

/** The owner's own edit to one platform's version. Marks it theirs, for good. */
export function setVariant(persona: Persona, draft: Draft, accountId: string, patch: Partial<Omit<DraftVariant, "accountId" | "edited">>): Draft {
  const current = variantsOf(draft);
  const existing = current.find((v) => v.accountId === accountId) ?? draftVariant(persona, draft, accountId);
  if (!existing) return draft;
  const updated: DraftVariant = { ...existing, ...patch, edited: true };
  const next = current.some((v) => v.accountId === accountId)
    ? current.map((v) => (v.accountId === accountId ? updated : v))
    : [...current, updated];
  return { ...draft, variants: next };
}

/** Hand one platform's version back to following the base. */
export function clearVariant(draft: Draft, accountId: string): Draft {
  const next = variantsOf(draft).filter((v) => v.accountId !== accountId);
  return next.length === variantsOf(draft).length ? draft : { ...draft, variants: next };
}

/** How many versions the owner has written by hand, for a screen to say so. */
export const editedCount = (draft: Draft): number => variantsOf(draft).filter((v) => v.edited).length;

/**
 * Variants pointing at accounts this post no longer goes to.
 *
 * Kept rather than deleted when an account is unticked — unticking by accident
 * and losing a caption the owner wrote is not recoverable — but a screen should
 * be able to say they are not going anywhere.
 */
export function strandedVariants(draft: Draft): DraftVariant[] {
  const going = new Set(draft.accountIds);
  return variantsOf(draft).filter((v) => !going.has(v.accountId));
}

/** Whether this platform's version is over its own limit, and by how much. */
export function overBy(persona: Persona, draft: Draft, accountId: string): number {
  const { written, platform } = effective(persona, draft, accountId);
  if (!platform) return 0;
  return Math.max(0, written.length - CAPTION_LIMIT[platform]);
}
