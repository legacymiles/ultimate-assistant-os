// ---------------------------------------------------------------------------
// What the chat was told, waiting for the owner's yes.
//
// Forms has a chat now, and the point of it is the thing a form filler needs
// most and has no other way of getting: the owner typing a detail that is not
// on file yet. "My EIN is 88-1234567." "The shop's mailing address is …". Those
// are the boxes that come back blank, and the fastest fix for a blank box is a
// sentence.
//
// But a chat must not WRITE a profile. Two reasons, and the second is the one
// that matters:
//
//   · a model mishears, and a wrong EIN filed silently is worse than a blank
//     one, because the next form carries it without being asked.
//   · the owner's record is theirs. One doorway in, with their hand on it —
//     the same rule the browser extension's captures already follow
//     (components/jarvis/RecordCaptures), and the same rule the memory
//     proposals follow.
//
// So the chat proposes, here, and the Forms page shows each one with Keep it /
// Not that. A kept fact becomes a real `add_item` on the Profiles board, in the
// profile the chat named — the owner's own, or one of their businesses — and
// from that moment every form fills from it.
//
// NOTHING HERE IS FILED HIDDEN, and that is a decision rather than an omission.
// Profiles marks a row `secret` to hide it until tapped — and `resolve.ts` skips
// a secret row when it answers a form, deliberately, because a proposal is what
// the review panel renders and a screenshot of that panel would carry it. So a
// detail filed hidden is a detail that can never fill the form it was given for,
// which is the opposite of why the owner typed it. An EIN the chat is told lands
// as a plain row they can hide themselves in Profiles, with the trade-off in
// front of them. Anything that must never be typed at all does not come through
// this door: it goes through `record_capture`, which never sees the value.
//
// Pure: the shape, the de-duplication, and the board changes a yes turns into.
// The store lives in the owner's own browser (lib/sync/appState), like the rest
// of Profiles.
// ---------------------------------------------------------------------------

import { normalise } from "./synonyms";
import type { ScopeKind } from "./scope";
import type { Change, ProfilesData } from "@/lib/profiles/types";
import { ROOT } from "@/lib/profiles/seed";

export const INTAKE_KEY = "forms-intake:v1";

/** One detail the chat was told, and where it thinks it belongs. */
export interface IntakeFact {
  id: string;
  /**
   * What the owner is being asked.
   *
   * "add" is a detail the chat was told. "remove" is a row already on a profile
   * that they asked to take off it (owner, 2026-12-24) — the same card, the same
   * yes, because a deletion needs that confirmation more than an entry does, not
   * less. Absent means "add": every card written before removals existed.
   */
  op?: "add" | "remove" | "rename";

  /**
   * For a rename: the profile's name BEFORE the change.
   *
   * Kept on the card so it can say "My Son \u2192 Leonard" rather than only the
   * new name, and so the card still reads correctly after the rename has
   * happened \u2014 re-deriving it from the board afterwards says
   * "Leonard \u2192 Leonard" (measured in Profiles, 2026-12-27).
   */
  was?: string;
  /**
   * For a removal: the Profiles item id the yes acts on.
   *
   * The id, not the label, because by the time the card is answered the owner
   * may have edited the row in Profiles — and removing "whatever is labelled
   * Mailing address now" is not what they agreed to.
   */
  itemId?: string;
  /** The profile it is for, when the chat matched one on the board. */
  profileId?: string;
  /**
   * The profile it NAMED, always. Kept even when `profileId` is set, so the
   * card can say "Northside Prints" without a lookup, and so a fact whose
   * profile is later archived still says where it was meant to go.
   */
  profileName: string;
  /** Whether that profile is the owner or a business. Decides the card it sits under. */
  kind: ScopeKind;
  /** The section it goes in: "Details", "Tax", "Equipment". */
  section: string;
  /** The row's label, as a form would ask it: "EIN", "Mailing address". */
  k: string;
  /** The value, in the owner's own words. */
  v: string;
  /** Where it came from, shown under the row: "you told Jarvis on 23 Dec". */
  why: string;
  /**
   * The profile this card was aimed at before the owner corrected it.
   *
   * "No, that's for Northside Prints" has to MOVE the card that is waiting, not
   * leave the wrong one up beside a new one (owner, 2026-12-24). The card says
   * where it moved from, so a correction is visible rather than silent.
   */
  movedFrom?: string;
  at: string;
  state: "pending" | "kept" | "dropped";
}

export interface IntakeStore {
  version: 1;
  facts: IntakeFact[];
}

/** What a proposer hands in. No id and no state — those are this file's job. */
export type NewFact = Omit<IntakeFact, "id" | "state" | "at" | "movedFrom"> & {
  at?: string;
  /**
   * The profile this detail was proposed for last time, when the owner is
   * correcting where it belongs. Set ONLY for a correction: without it the same
   * detail on two profiles stays two cards, because a home address really can
   * be both the owner's and their shop's.
   */
  insteadOf?: string;
};

export function emptyIntake(): IntakeStore {
  return { version: 1, facts: [] };
}

/** Read whatever is in storage, however old or broken, as a store. */
export function readIntake(raw: unknown): IntakeStore {
  const r = (raw ?? {}) as Partial<IntakeStore>;
  if (!Array.isArray(r.facts)) return emptyIntake();
  const facts: IntakeFact[] = [];
  for (const f of r.facts) {
    const k = String(f?.k ?? "").trim();
    const v = String(f?.v ?? "").trim();
    const op = f?.op === "remove" ? "remove" : f?.op === "rename" ? "rename" : "add";
    const itemId = String(f?.itemId ?? "").trim();
    // A removal needs no value (a secret row carries none) but it is nothing
    // without the row it acts on. An entry is nothing without its value. A
    // rename is nothing without the profile it renames - read back as a plain
    // "add", it would write a ROW called "Profile name" after a reload.
    if (!k) continue;
    if (op === "remove" ? !itemId : !v) continue;
    if (op === "rename" && !f?.profileId) continue;
    facts.push({
      id: String(f.id ?? `f-${facts.length}`),
      ...(op === "remove" ? { op: "remove" as const, itemId } : {}),
      ...(op === "rename" ? { op: "rename" as const, ...(f?.was ? { was: String(f.was) } : {}) } : {}),
      ...(f.profileId ? { profileId: String(f.profileId) } : {}),
      profileName: String(f.profileName ?? "You").trim() || "You",
      kind: f.kind === "business" ? "business" : "person",
      section: String(f.section ?? "Details").trim() || "Details",
      k,
      v,
      why: String(f.why ?? "").trim(),
      ...(f.movedFrom ? { movedFrom: String(f.movedFrom).trim() } : {}),
      at: String(f.at ?? new Date().toISOString()),
      state: f.state === "kept" ? "kept" : f.state === "dropped" ? "dropped" : "pending",
    });
  }
  return { version: 1, facts };
}

/**
 * Two facts are the same when they target the same profile with the same label.
 *
 * Two REMOVALS are the same when they act on the same row, whatever it is
 * called — and a removal is never the same card as an entry, because "add my
 * new address" and "take the old one off" are two questions and answering one
 * must not be read as answering the other.
 */
function sameTarget(a: Pick<IntakeFact, "profileId" | "profileName" | "k" | "op" | "itemId">, b: Pick<IntakeFact, "profileId" | "profileName" | "k" | "op" | "itemId">): boolean {
  // The three kinds never collapse into each other: renaming a profile and
  // writing a row on it are different asks even when both mention a name.
  if ((a.op ?? "add") !== (b.op ?? "add")) return false;
  const aRemove = a.op === "remove";
  if (aRemove) return Boolean(a.itemId) && a.itemId === b.itemId;
  if (a.op === "rename") {
    // One rename per profile. A second one with a different new name is a
    // correction of the first, which addFacts replaces rather than stacks.
    return a.profileId && b.profileId ? a.profileId === b.profileId : normalise(a.profileName) === normalise(b.profileName);
  }
  const target = a.profileId && b.profileId ? a.profileId === b.profileId : normalise(a.profileName) === normalise(b.profileName);
  return target && normalise(a.k) === normalise(b.k);
}

/** True when this card asks to take a row off a profile rather than add one. */
export function isRemoval(fact: Pick<IntakeFact, "op">): boolean {
  return fact.op === "remove";
}

/** True when this card asks to rename the PROFILE, not to write a row on it. */
export function isRename(fact: Pick<IntakeFact, "op">): boolean {
  return fact.op === "rename";
}

/** True when the board already holds this exact row, so there is nothing to ask. */
export function alreadyOnBoard(data: ProfilesData | null | undefined, fact: Pick<IntakeFact, "profileId" | "k" | "v" | "op">): boolean {
  const node = fact.profileId ? data?.nodes?.[fact.profileId] : undefined;
  if (!node) return false;
  // Renaming a profile to the name it already carries changes nothing, so it
  // is not worth a card.
  if (fact.op === "rename") return normalise(node.name) === normalise(fact.v);
  const k = normalise(fact.k);
  const v = normalise(fact.v);
  for (const s of node.sections) {
    for (const i of s.items) {
      if (normalise(i.k) === k && normalise(i.v) === v) return true;
    }
  }
  return false;
}

/**
 * Add what the chat was told, skipping anything already asked or already filed.
 *
 * A repeat of a PENDING fact is dropped silently — the owner is looking at that
 * card right now and a second identical one is noise. A fact they already said
 * no to is different: saying it again is them changing their mind, so the card
 * comes back as a fresh question rather than being refused.
 *
 * A fact with the same label but a DIFFERENT value is not a repeat, it is a
 * correction, so it replaces the pending one and comes back as added.
 *
 * A fact carrying `insteadOf` is the owner RE-AIMING one: the card waiting for
 * that profile keeps its place in the list and changes which profile it is for.
 */
export function addFacts(
  store: IntakeStore,
  incoming: NewFact[],
  data?: ProfilesData | null,
): { store: IntakeStore; added: IntakeFact[]; skipped: string[]; moved: IntakeFact[] } {
  const facts = [...store.facts];
  const added: IntakeFact[] = [];
  const skipped: string[] = [];
  const moved: IntakeFact[] = [];

  for (const raw of incoming) {
    const k = raw.k?.trim();
    const v = raw.v?.trim();
    const removal = raw.op === "remove";
    const renaming = raw.op === "rename";
    const itemId = raw.itemId?.trim();
    if (renaming ? !raw.profileId || !v : !k || (removal ? !itemId : !v)) {
      skipped.push(
        renaming
          ? "A rename with no profile to act on, or no new name."
          : removal
            ? "A removal with no row to act on."
            : "A detail with no label or no value.",
      );
      continue;
    }
    const fact: IntakeFact = {
      id: `fact-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      ...(removal ? { op: "remove" as const, itemId: itemId as string } : {}),
      // Without this a rename card was stored as an ordinary detail and wrote
      // a row labelled "Profile name" - the very bug the rename exists to fix.
      ...(renaming ? { op: "rename" as const, ...(raw.was?.trim() ? { was: raw.was.trim() } : {}) } : {}),
      ...(raw.profileId ? { profileId: raw.profileId } : {}),
      profileName: raw.profileName?.trim() || "You",
      kind: raw.kind === "business" ? "business" : "person",
      section: raw.section?.trim() || "Details",
      k,
      v: v ?? "",
      why: raw.why?.trim() || "You told Jarvis in the Forms chat.",
      at: raw.at ?? new Date().toISOString(),
      state: "pending",
    };

    // The correction comes first: it is an instruction about a card that is
    // already on screen, so it must not be mistaken for a new detail.
    const was = raw.insteadOf?.trim();
    if (was) {
      const moveAt = facts.findIndex(
        (f) => f.state === "pending" && normalise(f.k) === normalise(fact.k) && normalise(f.profileName) === normalise(was),
      );
      if (moveAt >= 0) {
        const from = facts[moveAt].profileName;
        facts[moveAt] = { ...fact, id: facts[moveAt].id, at: facts[moveAt].at, ...(from ? { movedFrom: from } : {}) };
        moved.push(facts[moveAt]);
        continue;
      }
      // Nothing was waiting for that profile. Not an error — the owner may be
      // telling Jarvis where it goes before it ever proposed one — so it falls
      // through and lands as a normal card for the profile they just named.
    }

    if (!removal && alreadyOnBoard(data, fact)) {
      skipped.push(`${fact.profileName} already has that ${fact.k}.`);
      continue;
    }

    const at = facts.findIndex((f) => f.state !== "kept" && sameTarget(f, fact));
    if (at >= 0) {
      // SAYING IT AGAIN AFTER A NO IS A NEW INSTRUCTION, NOT A REPEAT.
      //
      // This used to answer "You already said no to that" and leave the detail
      // unsaved (owner, 2026-12-28, measured in the Forms chat: he typed his
      // birthday a second time and got told to "say it again in different
      // words"). Jarvis re-asking by itself would be nagging; the owner
      // raising it again is him changing his mind, and making him find
      // different words for a date is exactly the repeating-himself he keeps
      // objecting to. So the settled card comes back as a fresh question.
      if (facts[at].state === "dropped") {
        facts[at] = { ...fact, id: facts[at].id };
        added.push(facts[at]);
        continue;
      }
      if (removal) {
        skipped.push(`Taking off that ${fact.k} is already waiting for your yes.`);
        continue;
      }
      if (normalise(facts[at].v) === normalise(fact.v)) {
        skipped.push(`That ${fact.k} is already waiting for your yes.`);
        continue;
      }
      facts[at] = fact; // a correction
      added.push(fact);
      continue;
    }

    facts.unshift(fact);
    added.push(fact);
  }

  return { store: { version: 1, facts }, added, skipped, moved };
}

/** What is waiting, newest first. */
export function pendingFacts(store: IntakeStore): IntakeFact[] {
  return store.facts.filter((f) => f.state === "pending");
}

/** Mark one kept or dropped. A fact is never deleted — "no" is a fact too. */
export function settle(store: IntakeStore, id: string, state: "kept" | "dropped"): IntakeStore {
  return { version: 1, facts: store.facts.map((f) => (f.id === id ? { ...f, state } : f)) };
}

/** Forget a settled fact entirely, so the list does not grow forever. */
export function forget(store: IntakeStore, id: string): IntakeStore {
  return { version: 1, facts: store.facts.filter((f) => f.id !== id) };
}

/**
 * The board changes a "Keep it" turns into.
 *
 * An existing profile gets the row added to the named section. A profile the
 * chat named but the board does not have is CREATED — under the home screen,
 * with its kind — because a business the owner just described is a business they
 * have, and making them go and create it first is the kind of step that ends
 * with the detail never being saved at all.
 *
 * A row whose label is already on that profile is REPLACED rather than doubled:
 * "my new address is …" means the old one is wrong, and two addresses on one
 * profile is exactly the duplicate the owner's checklist forbids.
 */
export function changesFor(fact: IntakeFact, data: ProfilesData | null | undefined): Change[] {
  const node = fact.profileId ? data?.nodes?.[fact.profileId] : undefined;

  // A removal acts on the row itself, so it needs no profile lookup and never
  // creates anything. Profiles' own `remove_item` keeps the undo, which is why
  // a deletion answered here can still be taken back in "Changed today".
  if (fact.op === "remove") {
    return fact.itemId ? [{ op: "remove_item", item: fact.itemId }] : [];
  }

  // A rename acts on the CARD, never on a row inside it. Without this the
  // Forms chat could only write rows, so "change the name of my son's profile
  // to Leonard" became a row labelled "name" and the card kept its own name -
  // the owner's report on 2026-12-27: "it did not do it. idk what it did with
  // the info." A rename with no profile to act on writes nothing at all,
  // rather than inventing a second profile under the new name.
  if (fact.op === "rename") {
    return node ? [{ op: "rename_node", node: node.id, name: fact.v }] : [];
  }

  if (!node) {
    const ref = `new:${fact.id}`;
    return [
      {
        op: "add_node",
        ref,
        parent: ROOT,
        name: fact.profileName,
        kind: fact.kind === "business" ? "thing" : "person",
        label: fact.kind === "business" ? "Business" : "Person",
        ...(fact.kind === "business" ? { icon: "briefcase" } : {}),
      },
      { op: "add_item", node: ref, section: fact.section, k: fact.k, v: fact.v },
    ];
  }

  const k = normalise(fact.k);
  for (const s of node.sections) {
    for (const i of s.items) {
      if (normalise(i.k) === k) {
        return [{ op: "set_item", item: i.id, v: fact.v }];
      }
    }
  }
  return [{ op: "add_item", node: node.id, section: fact.section, k: fact.k, v: fact.v }];
}

/** The sentence the page shows when a fact is kept. */
export function keptLine(fact: IntakeFact, created: boolean): string {
  if (fact.op === "rename") {
    return `Renamed to ${fact.v}. Everything inside it stayed where it was. You can put the old name back in Profiles under \u201cChanged today\u201d.`;
  }
  if (fact.op === "remove") {
    return `Taken off ${fact.profileName} › ${fact.section}. Forms no longer fill from it. You can put it back in Profiles under "Changed today".`;
  }
  return created
    ? `Saved to a new ${fact.kind === "business" ? "business" : "person"} profile, ${fact.profileName}. Forms fill from it now.`
    : `Saved to ${fact.profileName} › ${fact.section}. Forms fill from it now.`;
}
