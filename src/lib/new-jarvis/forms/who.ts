// ---------------------------------------------------------------------------
// Whose profile do these words mean? One answer for every door in Forms.
//
// The owner, 2026-12-27: "my" and his own first name "should be parallel".
// Before this, "my" found his profile and his first name looked for a profile
// NAMED that - his is called "My Profile" - found nothing, and the handler's
// default made it a BUSINESS, so keeping the card would have created a
// business named after him.
//
// His own log shows the other half: "my shop's mailing address is ..." landed
// on My Profile, and he had to correct it to his shop. "My shop" means his
// shop when he has one.
//
// So a person is found by what they are CALLED, not only by the card's title:
// "me", "my", the profile's name, and the name rows on it ("Full name: Sam
// Rivera", "Legal first name: sam"). That works for everyone on the board -
// "Theo's birthday" finds My Son when his Full name row says Theo Rivera.
// (Names here are made up; the owner's own are never written into the code.)
// ---------------------------------------------------------------------------

import { ROOT } from "@/lib/profiles/seed";
import type { ProfileNode, ProfilesData } from "@/lib/profiles/types";
import { scopeBoard, scopeChoices, type ProfileCard, type ScopeKind } from "./scope";

export interface Who {
  /** The profile, when the words pin one down. */
  card: ProfileCard | null;
  /** True when it is the owner's own profile. */
  owner: boolean;
  /** Person or business - for a card that will create a new profile. */
  kind: ScopeKind;
  /** The name to show: the card's, or the words as said for a new one. */
  name: string;
  /** Several fit: the owner picks. Their names, best first. */
  choices?: string[];
}

const ME = /^(me|my|myself|mine|i|personal|my profile|my own|own)$/i;
/** "My shop", "my business" - one of his businesses, whichever he has. */
const MY_BUSINESS = /^(?:my|our)\s+(shop|store|business|company|biz|brand|llc|studio|print shop|printing business)$/i;
/** A card's own label that says it is a business, not a machine or a folder. */
const BUSINESS_TITLE = /\b(business|company|shop|store|brand|studio|agency|llc|inc)\b/i;
const BUSINESSY = /\b(business|company|llc|inc|corp|shop|store|brand|studio|agency|prints?|printing|co\.?)\b/i;

/** Rows that say what a person is called. */
const NAME_ROW = /^(full name|name|legal name|legal first name|first name|given name|preferred name|nickname|goes by|legal last name|last name)$/i;
const FULL_ROW = /^(full name|name|legal name)$/i;
const FIRST_ROW = /^(legal first name|first name|given name|preferred name|nickname|goes by)$/i;

function clean(words: string): string {
  return words
    .trim()
    .replace(/[’`]/g, "'")
    .replace(/'s$|s'$|'$/i, "")
    .replace(/^the\s+/i, "")
    .replace(/[.,!?]+$/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** Everything a person on this card is called: "sam", "sam rivera". */
export function namesOf(node: ProfileNode | undefined): string[] {
  if (!node) return [];
  const out = new Set<string>();
  const add = (v?: string) => {
    const t = clean(v ?? "");
    if (t && t.length > 1) out.add(t);
  };
  add(node.name);
  for (const a of node.aliases ?? []) add(a);
  if (node.kind !== "person") return [...out];

  let first = "";
  let last = "";
  for (const s of node.sections ?? []) {
    for (const i of s.items ?? []) {
      if (i.secret || !NAME_ROW.test(i.k?.trim() ?? "")) continue;
      const v = i.v?.trim() ?? "";
      if (!v) continue;
      if (FULL_ROW.test(i.k.trim())) {
        add(v);
        add(v.split(/\s+/)[0]); // "Sam Rivera" is also "Sam"
      } else if (FIRST_ROW.test(i.k.trim())) {
        first = first || v;
        add(v);
      } else {
        last = last || v;
      }
    }
  }
  if (first && last) add(`${first} ${last}`);
  // A surname alone is never a name here: the owner and his son share one.
  return [...out];
}

function allPeopleAndBusinesses(data: ProfilesData): ProfileCard[] {
  return scopeChoices(scopeBoard(data));
}

/**
 * Read the words that name a profile - "me", "my", "Sam", "my son",
 * "Theo", "my shop", "Harbor Prints" - and say which one they mean.
 */
export function whoIs(data: ProfilesData | null | undefined, words: string): Who {
  const said = clean(words);
  const empty: Who = { card: null, owner: false, kind: "person", name: words.trim() || "You" };
  if (!data?.nodes) return said && !ME.test(said) ? empty : { ...empty, owner: true, name: "You" };

  const board = scopeBoard(data);
  const personal = board.personal;

  // 1. "me", "my", nothing at all.
  if (!said || ME.test(said)) {
    return personal
      ? { card: personal, owner: true, kind: "person", name: personal.name }
      : { card: null, owner: true, kind: "person", name: "You" };
  }

  const choices = allPeopleAndBusinesses(data);

  // 2. "my shop" -> his shop. Narrowed in steps, because the board counts any
  //    THING as a business card - his DTF printer included - and "my shop"
  //    offering a choice between his shop and his printer is not smart:
  //      a) a card he already calls that ("shop" is an alias on his shop);
  //      b) a card whose own label says it is a business;
  //      c) any business card.
  const mine = MY_BUSINESS.exec(said);
  if (mine) {
    const noun = mine[1].toLowerCase();
    const called = board.businesses.filter((b) => namesOf(data.nodes[b.id]).includes(noun));
    const labelled = board.businesses.filter((b) => BUSINESS_TITLE.test(b.label ?? ""));
    for (const pool of [called, labelled, board.businesses]) {
      if (pool.length === 1) return { card: pool[0], owner: false, kind: "business", name: pool[0].name };
      if (pool.length > 1) return { card: null, owner: false, kind: "business", name: words.trim(), choices: pool.map((b) => b.name) };
    }
    return { card: null, owner: false, kind: "business", name: words.trim() };
  }

  // 3. A card's own title, exactly: "my son", "northside prints".
  const exact = choices.filter((c) => clean(c.name) === said);
  if (exact.length === 1) return found(exact[0], personal);

  // 4. What a person is CALLED: "sam", "sam rivera", "theo".
  const byName = choices.filter((c) => namesOf(data.nodes[c.id]).includes(said));
  if (byName.length === 1) return found(byName[0], personal);
  if (byName.length > 1) {
    return { card: null, owner: false, kind: "person", name: words.trim(), choices: byName.map((c) => c.name) };
  }

  // 5. Part of a title: "northside" -> Northside Prints. Only when it is one.
  const partial = choices.filter((c) => clean(c.name).includes(said) || said.includes(clean(c.name)));
  if (partial.length === 1) return found(partial[0], personal);
  if (partial.length > 1) {
    return { card: null, owner: false, kind: BUSINESSY.test(said) ? "business" : "person", name: words.trim(), choices: partial.map((c) => c.name) };
  }

  // 6. Nobody yet. A new card, and a PERSON unless the words say business -
  //    the old default turned the owner's own first name into a company.
  return { card: null, owner: false, kind: BUSINESSY.test(said) ? "business" : "person", name: titleCase(words.trim().replace(/['’]s$/i, "")) };
}

function found(card: ProfileCard, personal: ProfileCard | null): Who {
  const owner = Boolean(personal && personal.id === card.id);
  return { card, owner, kind: card.kind, name: card.name };
}

function titleCase(s: string): string {
  return s.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

/** Exposed for tests: is this card the board's root? Never a profile. */
export function isRootCard(id: string): boolean {
  return id === ROOT;
}
