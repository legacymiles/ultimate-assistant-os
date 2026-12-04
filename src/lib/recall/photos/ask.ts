// ---------------------------------------------------------------------------
// "Show me Thanksgiving pictures with my son."
//
// The retrieval half of the tags. Two rules decide everything here:
//
//   IT READS THE QUESTION WITH NO MODEL FIRST. The words that matter are a
//   closed set — the people in Profiles and the occasion vocabulary — so
//   matching them is a loop, not an inference. That makes the common question
//   instant, free, and identical on a device with no keys set, which is the
//   bar every app in this hub is held to. A model is only worth calling for a
//   question these words cannot explain.
//
//   IT SAYS WHY EACH PHOTO IS THERE. A list of pictures with no reasoning is
//   indistinguishable from a list of the wrong pictures — and these answers
//   are the ones Jarvis repeats out loud. Every result carries the terms that
//   matched it, so a wrong answer is visibly wrong instead of quietly wrong,
//   and a word nobody knows is reported rather than ignored.
//
// Terms are AND, because that is what the sentence means: "Thanksgiving with
// my son" is not "Thanksgiving, or my son". When nothing satisfies all of
// them the near misses are returned separately, labelled as near misses.
// ---------------------------------------------------------------------------

import type { Item } from "@/lib/recall/types";
import { asTag, asOccasion, type Occasion } from "./occasions";

export interface AskPerson {
  /** Profiles identity id, when they are a profile. */
  id?: string;
  name: string;
  /** "son", "partner" — so "my son" finds them without their name. */
  role?: string;
}

export interface Term {
  kind: "person" | "occasion";
  /** Canonical id, so the same term is never added twice. */
  key: string;
  /** How it is shown back: "Isaiah", "Thanksgiving". */
  label: string;
  /**
   * Everyone (or the one tag) this term is satisfied by. A name is one
   * person; "my son" is EVERY child, and the term is met by any of them —
   * otherwise asking about your son in a house with two would quietly mean
   * "both of them in the same photo".
   */
  keys: string[];
}

export interface Question {
  terms: Term[];
  /** Words in the question that mean nothing here, so we can say so. */
  unknown: string[];
}

export interface Answer {
  item: Item;
  /** The terms this photo satisfied — the "because". */
  because: Term[];
}

export interface AskResult {
  question: Question;
  /** Photos that satisfied every term. */
  hits: Answer[];
  /** Photos that satisfied some but not all — only when there are no hits. */
  near: Answer[];
}

/**
 * What people actually say, mapped to the roles Profiles stores. Nobody asks
 * for "photos of my child" — they ask for their son, their wife, their mum.
 *
 * `me`, `i` and `us` are deliberately NOT here. They are also the grammar of
 * asking ("show me…"), and a question that quietly became "photos of the
 * owner" would be wrong in a way nothing on screen could explain.
 */
const ROLE_WORDS: Record<string, string> = {
  son: "child",
  daughter: "child",
  kid: "child",
  kids: "child",
  child: "child",
  children: "child",
  wife: "partner",
  husband: "partner",
  partner: "partner",
  girlfriend: "partner",
  boyfriend: "partner",
  mum: "relative",
  mom: "relative",
  dad: "relative",
  brother: "relative",
  sister: "relative",
  gran: "relative",
  grandma: "relative",
  grandpa: "relative",
  cousin: "relative",
  aunt: "relative",
  uncle: "relative",
  friend: "friend",
  friends: "friend",
};

/** Words that carry no meaning on their own; "my son" must not match "my". */
const NOISE = new Set([
  "a", "all", "and", "any", "are", "at", "be", "can", "find", "for", "from", "get", "give",
  "has", "have", "i", "in", "is", "it", "me", "my", "of", "on", "or", "our", "photo", "photos",
  "picture", "pictures", "pic", "pics", "please", "see", "show", "some", "the", "them", "there",
  "to", "us", "was", "we", "were", "what", "when", "where", "which", "who", "with", "you", "your",
]);

/** Longest first, so "family dinner" wins over "dinner". */
function phrases(q: string): string[] {
  const words = q
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out: string[] = [];
  for (let size = 3; size >= 1; size--)
    for (let i = 0; i + size <= words.length; i++) out.push(words.slice(i, i + size).join(" "));
  return out;
}

/**
 * Turn a plain question into the terms it is really asking about. Anything
 * that is not a known person or occasion is reported as unknown rather than
 * dropped, so the answer can admit what it did not understand.
 */
export function readQuestion(q: string, people: AskPerson[], vocab: Occasion[]): Question {
  const terms: Term[] = [];
  const taken: string[] = [];
  const add = (t: Term, phrase: string) => {
    if (!terms.some((x) => x.kind === t.kind && x.key === t.key)) terms.push(t);
    taken.push(phrase);
  };
  const spokenFor = (phrase: string) => taken.some((t) => t === phrase || t.includes(phrase));

  const keyOf = (p: AskPerson) => p.id ?? asTag(p.name);

  for (const phrase of phrases(q)) {
    if (spokenFor(phrase)) continue;

    // A real name is the most specific thing anyone can say, so it wins.
    const named = people.find((p) => p.name.toLowerCase() === phrase);
    if (named) {
      add({ kind: "person", key: keyOf(named), label: named.name, keys: [keyOf(named)] }, phrase);
      continue;
    }

    // Both the role Profiles stores and the word itself: "son" maps to the
    // `child` role, but a person may simply be filed as "son", and matching
    // only the mapped one would find nobody in exactly that case.
    const roles = [ROLE_WORDS[phrase], phrase].filter(Boolean);
    if (roles.length) {
      const them = people.filter((p) => p.role && roles.includes(p.role.toLowerCase()));
      if (them.length) {
        const role = ROLE_WORDS[phrase] ?? phrase;
        add(
          {
            kind: "person",
            key: `role:${role}`,
            // One of them: say who. Several: the word they were asked for,
            // because naming only the first would be a lie about the answer.
            label: them.length === 1 ? them[0].name : phrase,
            keys: them.map(keyOf),
          },
          phrase,
        );
        continue;
      }
    }
    // An everyday word is never an occasion on its own. "Show me Thanksgiving"
    // asked for Thanksgiving, and matched Concert as well, because `show` is
    // one of its spoken forms. A person's real name still wins above, since a
    // name is specific in a way a verb is not.
    if (!phrase.includes(" ") && NOISE.has(phrase)) continue;
    const occasion = asOccasion(phrase, vocab);
    if (occasion) add({ kind: "occasion", key: occasion.id, label: occasion.label, keys: [occasion.id] }, phrase);
  }

  const unknown = phrases(q)
    .filter((p) => !p.includes(" "))
    .filter((p) => p.length > 2 && !NOISE.has(p) && !spokenFor(p));

  return { terms, unknown: [...new Set(unknown)] };
}

/** Does this photo satisfy that term? */
function satisfies(item: Item, t: Term, people: AskPerson[]): boolean {
  const tags = (item.tags ?? []).map(asTag);
  if (t.kind === "occasion") return tags.includes(t.key);
  // Any of them, not all of them: "my son" is one person, whichever he is.
  return t.keys.some((key) => {
    if (item.identityIds?.includes(key)) return true;
    // A person with no profile is only ever a word on the photo.
    const named = people.find((p) => (p.id ?? asTag(p.name)) === key);
    const word = named ? asTag(named.name) : key;
    return tags.includes(word) || (item.people ?? []).some((n) => asTag(n) === word);
  });
}

/**
 * Answer a question over the photos given. Pure: the caller decides which
 * items are in scope (everything under Photos, one album, one folder).
 */
export function ask(q: string, items: Item[], people: AskPerson[], vocab: Occasion[]): AskResult {
  const question = readQuestion(q, people, vocab);
  const hits: Answer[] = [];
  const near: Answer[] = [];
  if (!question.terms.length) return { question, hits, near };

  for (const item of items) {
    const because = question.terms.filter((t) => satisfies(item, t, people));
    if (!because.length) continue;
    if (because.length === question.terms.length) hits.push({ item, because });
    else near.push({ item, because });
  }

  const newest = (a: Answer, b: Answer) => b.item.createdAt.localeCompare(a.item.createdAt);
  hits.sort(newest);
  // Most of the question satisfied first, then newest.
  near.sort((a, b) => b.because.length - a.because.length || newest(a, b));
  return { question, hits, near: hits.length ? [] : near };
}

/** One plain sentence saying what was understood — the header of an answer. */
export function saidBack(r: AskResult): string {
  const people = r.question.terms.filter((t) => t.kind === "person").map((t) => t.label);
  const when = r.question.terms.filter((t) => t.kind === "occasion").map((t) => t.label);
  if (!r.question.terms.length) return "I don't know any of those words yet.";
  const n = r.hits.length;
  const subject = [when.join(" and "), people.length ? `with ${people.join(" and ")}` : ""]
    .filter(Boolean)
    .join(" ");
  if (n) return `${n} photo${n === 1 ? "" : "s"}: ${subject}.`;
  if (r.near.length) return `Nothing with all of that. Closest: ${subject}.`;
  return `No photos tagged ${subject} yet.`;
}
