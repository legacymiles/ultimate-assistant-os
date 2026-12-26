// ---------------------------------------------------------------------------
// "Take my old address off Northside Prints."
//
// The owner, 2026-12-24: *"i should be able to talk to my jarvis and tell it to
// remove things from my profile and it shows the pop up with the info asking to
// confirm the deletion from that profile."*
//
// Adding a detail already went through a card he answers. Removing one had no
// door at all — the chat could only tell him to go and do it in Profiles, which
// is the "go and search for it" he has now complained about twice. So a removal
// takes the SAME road as an entry: the chat finds the row, the card comes up in
// front of him naming the profile and showing what would go, and his yes is what
// deletes it. Nothing is removed by a model, ever.
//
// This file is the finding half, and it is pure so the test can hold it to the
// one rule that matters: a vague word must not match half the board. "Remove my
// address" with an address on four profiles returns four candidates, and the
// caller asks which — it never guesses one and deletes it.
//
// A secret row is findable, because "delete my SSN" is exactly the request that
// must work. Its value is NOT carried: the candidate says `secret`, the card
// shows the label and says the value is kept back, and no model ever sees it.
// ---------------------------------------------------------------------------

import { normalise, ALIAS_NORMALISED } from "./synonyms";
import { isOwner, scopeKindOf, type ScopeKind } from "./scope";
import { descendants } from "@/lib/profiles/tree";
import { ROOT } from "@/lib/profiles/seed";
import type { ProfileNode, ProfilesData } from "@/lib/profiles/types";

/** One row that could be the one the owner means. */
export interface Removable {
  /** The profile the row sits on. */
  profileId: string;
  profileName: string;
  kind: ScopeKind;
  /** The section it sits in, for "Northside Prints › Details". */
  section: string;
  /** The Profiles item id — what the removal actually acts on. */
  itemId: string;
  k: string;
  /** The value, or "" when the row is kept back. */
  v: string;
  /** True when the row is secret or keep-from-AI: the value is not carried. */
  secret?: boolean;
  /** How sure this is the row: an exact label beats a word found inside one. */
  how: "exact" | "alias" | "value" | "partial";
}

function alive(n: ProfileNode | undefined): n is ProfileNode {
  return Boolean(n && !n.archived && !n.hidden);
}

/** The canonical form of a label, with Forms' own synonym table applied. */
function canon(label: string): string {
  const n = normalise(label);
  return ALIAS_NORMALISED.get(n) ?? n;
}

/**
 * How well a row's label answers what the owner asked to remove.
 *
 * Deliberately three grades rather than a boolean. "EIN" is an exact hit;
 * "mailing address" asked for as "address" is a partial one; and the caller
 * treats the two differently — one exact hit is actionable, a pile of partials
 * is a question.
 */
/**
 * Words that say nothing on their own. "Delete my old address" asked against a
 * VALUE must not match the first row with a number in it, so these are dropped
 * before a value is compared, and what is left has to be specific.
 */
const VAGUE = new Set([
  "my", "mine", "the", "that", "this", "a", "an", "and", "old", "new", "previous", "former",
  "address", "number", "no", "phone", "email", "street", "st", "apt", "unit", "line",
  "please", "off", "from", "on", "it", "one",
]);

/**
 * Does what the owner said match the row's VALUE rather than its label?
 *
 * This is the half that was missing, and it is the half he used. Asked to take
 * "418 alder and that apt number" off his profile, the chat looked for rows
 * LABELLED "address", "street address", "mailing address" — found none it was
 * sure of, and gave up, on a board that was carrying the address the whole
 * time. People say the thing, not the field name.
 *
 * Kept deliberately strict: every content word must be in the value, and at
 * least one of them must carry a digit or be four letters long, so "my old
 * address" alone can never match a value.
 */
function gradeValue(value: string, asked: string): "value" | null {
  const v = normalise(value);
  const b = normalise(asked);
  if (!v || !b) return null;
  if (v === b) return "value";
  const words = new Set(v.split(" ").filter(Boolean));
  const content = b.split(" ").filter((w) => w && !VAGUE.has(w));
  if (!content.length) return null;
  if (!content.some((w) => /\d/.test(w) || w.length >= 4)) return null;
  return content.every((w) => words.has(w)) ? "value" : null;
}

function grade(rowLabel: string, asked: string): Removable["how"] | null {
  const a = normalise(rowLabel);
  const b = normalise(asked);
  if (!a || !b) return null;
  if (a === b) return "exact";
  if (canon(rowLabel) === canon(asked)) return "alias";
  // Whole words only: "fax" must not match "fax" inside "faxed on", and "ein"
  // must never match "being". Word-boundary containment both ways, because the
  // owner says less than the label ("address" for "Mailing address") as often
  // as more ("my shop's EIN number" for "EIN").
  const inA = new Set(a.split(" ").filter(Boolean));
  const inB = new Set(b.split(" ").filter(Boolean));
  if (!inA.size || !inB.size) return null;
  const every = (small: Set<string>, big: Set<string>) => [...small].every((w) => big.has(w));
  if (every(inB, inA) || every(inA, inB)) return "partial";
  return null;
}

/**
 * What the owner calls their OWN profile. Without this, "remove it off my
 * profile" found nothing: the model passes `profile: "me"`, the node is called
 * "My Profile", and the word-out-of-the-label path below drops anything under
 * three letters — so "me" matched nothing on a board that obviously had it.
 * Measured on the owner's own board, 2026-12-25.
 */
const SELF = new Set([
  "me", "my", "i", "mine", "myself", "self", "personal", "my own",
  "my profile", "my own profile", "personal profile", "my page", "my record", "my details",
]);

/** Does this profile answer to the name the owner used? */
function named(node: ProfileNode, profile: string): boolean {
  const want = normalise(profile);
  if (!want) return true;
  if (SELF.has(want)) return isOwner(node);
  if (normalise(node.name) === want) return true;
  if (node.aliases?.some((x) => normalise(x) === want)) return true;
  // "my shop" / "the business" — a word out of its own label is enough to tell
  // one business from another when the board holds only one of them.
  const words = new Set(normalise(`${node.name} ${node.label} ${node.sub ?? ""}`).split(" ").filter(Boolean));
  return normalise(profile)
    .split(" ")
    .filter((w) => w.length > 2 && w !== "the" && w !== "my")
    .some((w) => words.has(w));
}

/**
 * Every row on the board that could be what the owner asked to remove.
 *
 * Exact and alias hits come first, then partials, and within a grade the
 * owner's own profile comes before a business — because "remove my address"
 * said with no profile named means theirs far more often than their shop's.
 */
export function findRemovable(
  data: ProfilesData | null | undefined,
  what: string,
  profile?: string,
): Removable[] {
  const asked = (what ?? "").trim();
  if (!data || !asked) return [];

  const out: Removable[] = [];
  const root = data.nodes[ROOT];
  const all = [root, ...descendants(data, ROOT)].filter(alive);

  for (const node of all) {
    if (node.id === ROOT) continue; // the home screen holds no rows of its own
    if (profile && !named(node, profile)) continue;
    for (const section of node.sections) {
      for (const item of section.items) {
        const k = item.k?.trim();
        if (!k || !item.id) continue;
        const held = Boolean(item.secret || item.noAi);
        // Label first, then the value. A held row's value is matched here and
        // never carried out: the comparison happens on this device, against
        // words the owner just typed, and the candidate still ships `v: ""`.
        const how = grade(k, asked) ?? gradeValue(item.v ?? "", asked);
        if (!how) continue;
        out.push({
          profileId: node.id,
          profileName: node.name,
          kind: scopeKindOf(node),
          section: section.title,
          itemId: item.id,
          k,
          v: held ? "" : (item.v ?? "").trim(),
          ...(held ? { secret: true as const } : {}),
          how,
        });
      }
    }
  }

  const rank = (r: Removable) => (r.how === "exact" ? 0 : r.how === "value" ? 1 : r.how === "alias" ? 2 : 3);
  return out.sort((a, z) => rank(a) - rank(z) || (a.kind === "person" ? -1 : z.kind === "person" ? 1 : 0));
}

/**
 * What that profile actually holds, so "I couldn't find it" is never the whole
 * answer.
 *
 * The owner asked for an address to come off and was told, in effect, "tell me
 * what it is labelled" — by the thing that can read the board. A dead end with
 * a question attached is still a dead end. When nothing matches, the chat says
 * what IS there and he picks.
 */
export function whatIsThere(
  data: ProfilesData | null | undefined,
  profile?: string,
  limit = 14,
): { profileName: string; labels: string[] }[] {
  if (!data) return [];
  const root = data.nodes[ROOT];
  const out: { profileName: string; labels: string[] }[] = [];
  for (const node of [root, ...descendants(data, ROOT)].filter(alive)) {
    if (node.id === ROOT) continue;
    if (profile && !named(node, profile)) continue;
    const labels: string[] = [];
    for (const s of node.sections) {
      for (const i of s.items) {
        const k = i.k?.trim();
        if (k && i.id) labels.push(k);
      }
    }
    if (labels.length) out.push({ profileName: node.name, labels: labels.slice(0, limit) });
  }
  return out;
}

/** The line the chat says when a word matched nothing at all. */
export function nothingToRemove(what: string, profile?: string): string {
  return profile
    ? `Nothing on ${profile} is labelled or written anything like "${what}".`
    : `Nothing on your board is labelled or written anything like "${what}".`;
}

/**
 * The line the chat says when several rows could be the one.
 *
 * Named, so the owner answers in words ("the one on Northside") instead of
 * being shown four confirm cards and having to refuse three of them.
 */
export function whichOne(found: Removable[]): string {
  const where = found.map((r) => `${r.profileName} › ${r.k}`);
  return `That label is on ${found.length} profiles — ${where.join(", ")}. Say which one.`;
}
