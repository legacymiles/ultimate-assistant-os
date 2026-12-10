// ---------------------------------------------------------------------------
// Who the conversation is about.
//
// The owner has a personal profile, two businesses, family members and any
// number of their own profiles, and one conversation can carry facts for
// several of them: "the van needs tax, and Northside's registered address
// changed" is two destinations in one breath. The detector guesses the
// destination from the words, which works when a name is said and does not
// when it is not — and the thing nobody says out loud is the thing they have
// been talking about for ten minutes.
//
// So the composer carries a focus: the profile this conversation is about.
// What it does is deliberately narrow, because the alternative is dangerous:
//
//   * it NEVER overrides a fact the detector attached to a named person. If
//     you are focused on a business and mention your son's school, the school
//     goes to your son. Silently filing a child's school under a company is
//     the kind of mistake that makes somebody stop trusting the whole feature.
//   * it fills in the blank only: a fact aimed at a person with no profile
//     picked out, which is otherwise a new profile or a guess.
//   * it moves that profile to the top of the destination list, so the common
//     case is one tap rather than a scroll through forty folders.
//   * it is told to the detector as context, which is the cheap half: a model
//     that knows the subject is Northside Prints resolves "our address" by
//     itself.
//
// Per device, not synced: it is about the conversation in front of you, and
// the phone in your pocket is having a different one.
// ---------------------------------------------------------------------------

import type { CapturedFact } from "./types";
import type { ProfileKind } from "@/lib/recall/types";

export const FOCUS_KEY = "jarvis-capture-focus:v1";

/** The profile a conversation is about. */
export interface Focus {
  id: string;
  name: string;
  kind: ProfileKind;
}

/** One line for the composer's control. */
export function focusLabel(focus: Focus | null): string {
  return focus ? focus.name : "Anyone";
}

/** What the control says it does, in the owner's words. */
export function focusHint(focus: Focus | null): string {
  if (!focus) return "Jarvis works out who each fact is about from what you say.";
  return `Facts with no name on them go to ${focus.name}. Anything you name goes to that person instead.`;
}

/**
 * Point a fact at the focused profile — but only when it has nobody.
 *
 * Returns the fact unchanged in every other case, which is most of them.
 */
export function focusFact(fact: CapturedFact, focus: Focus | null): CapturedFact {
  if (!focus) return fact;
  const t = fact.target;
  // A named person wins. So does the owner's own tree and a plain folder:
  // "Me › Vehicles" is already a real destination and not a blank.
  if (t.surface !== "person") return fact;
  if (t.profileId) return fact;
  // A display name the detector actually produced is a name, even without an
  // id — it means "a person called this", not "somebody, unspecified".
  if (t.displayName && t.displayName.trim() && !isUnnamed(t.displayName)) return fact;
  return { ...fact, target: { ...t, profileId: focus.id, displayName: focus.name, kind: focus.kind } };
}

/** The placeholders a model reaches for when it has no name. */
function isUnnamed(name: string): boolean {
  return /^(me|myself|i|you|us|we|them|they|someone|somebody|unknown|unnamed|n\/?a|person|the owner)$/i.test(name.trim());
}

/**
 * Put the focused profile's destinations first.
 *
 * Matched on the label rather than on an id because the destination list is
 * built from labels the sheet shows; the focus name appears at the start of
 * its own rows ("Northside Prints — business") and nowhere else.
 */
export function orderByFocus<T extends { label: string }>(options: T[], focus: Focus | null): T[] {
  if (!focus) return options;
  const mine: T[] = [];
  const rest: T[] = [];
  for (const o of options) (o.label.startsWith(focus.name) ? mine : rest).push(o);
  return [...mine, ...rest];
}

// ----- storage (per device) -------------------------------------------------

/** Read the focus, tolerating anything that is not one. */
export function coerceFocus(raw: unknown): Focus | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : "";
  const name = typeof r.name === "string" ? r.name.trim() : "";
  if (!id || !name) return null;
  return { id, name, kind: r.kind === "business" ? "business" : "person" };
}

export function loadFocus(): Focus | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(FOCUS_KEY);
    return raw ? coerceFocus(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveFocus(focus: Focus | null): void {
  if (typeof window === "undefined") return;
  try {
    if (focus) window.localStorage.setItem(FOCUS_KEY, JSON.stringify(focus));
    else window.localStorage.removeItem(FOCUS_KEY);
  } catch {
    // A device that will not store it still works; the focus just resets.
  }
}
