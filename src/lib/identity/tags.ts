// ---------------------------------------------------------------------------
// The word a person's photos are tagged with, kept in step with their profile.
//
// A tagged photo carries two things: the identity id, which is permanent, and
// the person's name as a word, which is what makes "show me pictures of my
// son" findable by search and by the memory index. Rename the person and the
// id still points at them while the WORD is suddenly somebody who no longer
// exists — on every photo ever tagged, with nothing on screen to say so.
//
// So the word is treated as a copy that has to be maintained, not as data.
// This remembers which word was written for each identity and, when the
// profile name moves, rewrites it across the library in one pass. Only the
// tag this wrote is touched: a tag the owner typed themselves is theirs.
// ---------------------------------------------------------------------------

import type { Item } from "@/lib/recall/types";

export const NAME_TAGS_KEY = "identity-name-tags:v1";

export interface NameTagsAtRest {
  v: 1;
  /** identity id → the tag word last written for them. */
  by: Record<string, string>;
}

/** The tag word for a name: lower case, spaces hyphenated. */
export function personTag(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, "-");
}

export interface Rename {
  identityId: string;
  from: string;
  to: string;
}

/**
 * Whose tag word has moved since it was last written. An identity with no
 * record yet is not a rename — nothing was written for them to be wrong.
 */
export function renames(at: NameTagsAtRest | null, people: { id: string; name: string }[]): Rename[] {
  const by = at?.by ?? {};
  const out: Rename[] = [];
  for (const p of people) {
    const to = personTag(p.name);
    const from = by[p.id];
    if (!to || !from || from === to) continue;
    out.push({ identityId: p.id, from, to });
  }
  return out;
}

/** The items a rename touches, with the tags they should end up holding. */
export function retagPlan(items: Item[], r: Rename): { id: string; tags: string[] }[] {
  const out: { id: string; tags: string[] }[] = [];
  for (const it of items) {
    // Only this person's own photos. A picture of someone else that happens to
    // carry the word is not ours to rewrite.
    if (!it.identityIds?.includes(r.identityId)) continue;
    const tags = it.tags ?? [];
    if (!tags.includes(r.from)) continue;
    out.push({ id: it.id, tags: [...new Set(tags.map((t) => (t === r.from ? r.to : t)))] });
  }
  return out;
}

/** The record after a set of names has been written out. */
export function rememberTags(at: NameTagsAtRest | null, people: { id: string; name: string }[]): NameTagsAtRest {
  const by = { ...(at?.by ?? {}) };
  for (const p of people) {
    const tag = personTag(p.name);
    if (tag) by[p.id] = tag;
  }
  return { v: 1, by };
}
