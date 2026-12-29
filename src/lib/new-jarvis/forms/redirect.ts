// ---------------------------------------------------------------------------
// "No, that one's for the shop" — moving the card that is already waiting.
//
// Owner, 2026-12-29, looking at the Keep it card in the chat: *"how will users
// respond and say what they want to change i keep saying that"*. The card now
// says you can type the correction. This is the half that makes that true
// WITHOUT a model: the offline reader already understands a detail being
// stated, so it has to understand the detail being re-aimed, or the invitation
// on the card is a promise the chat only keeps when the brain is up.
//
// Only a card that is already waiting can be moved. Nothing here invents a
// detail, and nothing here writes: it returns the re-aim for the caller to put
// through `proposeToProfiles`, which puts the same Keep it card back up with
// the new profile on it.
// ---------------------------------------------------------------------------

import type { IntakeFact, NewFact } from "./intake";
import { whoIs } from "./who";
import type { ProfilesData } from "@/lib/profiles/types";

/** Phrases that mean "the card you just showed me is aimed at the wrong one". */
const REDIRECT = [
  // "no, that's for the shop" · "thats for Harbor Prints"
  /^(?:no[,.!\s]+)?(?:that(?:'|’)?s|that is|it(?:'|’)?s|it is)\s+(?:for|on)\s+(.+)$/i,
  // "no, that one is for my son"
  /^(?:no[,.!\s]+)?that\s+one(?:'|’)?s?\s+(?:is\s+)?(?:for|on)\s+(.+)$/i,
  // "put it on the shop" · "put that on my son"
  /^put\s+(?:it|that|this)\s+on\s+(.+)$/i,
  // "that goes on the shop" · "it goes under my son"
  /^(?:that|it|this)\s+goes\s+(?:on|under|to)\s+(.+)$/i,
  // "move it to the shop"
  /^move\s+(?:it|that|this)\s+to\s+(.+)$/i,
  // "use the shop instead" · "my son instead"
  /^(?:use\s+)?(.+?)\s+instead$/i,
];

/** Trailing words that are not part of a profile's name. */
function tidy(name: string): string {
  return name
    .replace(/\s+(?:profile|instead|please|thanks|thank you)\b/gi, " ")
    .replace(/^(?:the|my)\s+/i, (m) => m) // "my son" and "the shop" are real names here
    .replace(/[.!?,;:]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Redirect {
  /** The re-aimed card, ready for `proposeToProfiles`. */
  fact: NewFact;
  /** What Jarvis says back. */
  said: string;
}

/**
 * Read a correction against the card that is waiting.
 *
 * `pending` is what is on screen; the newest is the one being corrected,
 * because that is the one he is looking at. Returns null when the line is not
 * a correction, when nothing is waiting, or when the name does not land on a
 * profile — all three hand the turn on untouched rather than guessing at
 * where someone's details should go.
 */
export function readRedirect(
  data: ProfilesData | null | undefined,
  pending: IntakeFact[],
  text: string,
): Redirect | null {
  const t = text.trim();
  if (!t || !pending.length) return null;

  let named = "";
  for (const re of REDIRECT) {
    const m = re.exec(t);
    if (m) {
      named = tidy(m[1] ?? "");
      break;
    }
  }
  if (!named) return null;

  // One word of filler on its own ("it", "that") names nobody.
  if (/^(?:it|that|this|one|there)$/i.test(named)) return null;

  const who = whoIs(data, named);
  // A name that matched no profile on the board is not a redirect: it could
  // be anything, and silently filing a detail under a profile invented from a
  // half-read word is exactly the quiet wrongness the card exists to prevent.
  if (!who.card) return null;

  // The newest waiting card is the one on screen under the reply.
  const top = [...pending].sort((a, z) => (z.at ?? "").localeCompare(a.at ?? ""))[0];
  if (!top) return null;
  if (who.name === top.profileName) {
    return { fact: redirectFact(top, who.name, who.kind, who.card.id), said: `That one is already going on ${who.name}.` };
  }

  return {
    fact: redirectFact(top, who.name, who.kind, who.card.id),
    said: `Moved it. ${top.k} — ${top.v} now goes on ${who.name}. Nothing is saved until you tap Keep it.`,
  };
}

function redirectFact(top: IntakeFact, name: string, kind: IntakeFact["kind"], profileId: string): NewFact {
  return {
    op: top.op,
    ...(top.was ? { was: top.was } : {}),
    ...(top.itemId ? { itemId: top.itemId } : {}),
    profileId,
    profileName: name,
    kind,
    section: top.section,
    k: top.k,
    v: top.v,
    why: top.why,
    // This is what makes it MOVE the waiting card instead of standing a second
    // one beside it.
    insteadOf: top.profileName,
  };
}
