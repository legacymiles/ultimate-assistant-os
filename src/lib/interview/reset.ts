// ---------------------------------------------------------------------------
// Starting the record again — clearing what nobody confirmed.
//
// The owner's record filled up with plausible invented detail: seeded example
// profiles that look real, and AI drafts that were never agreed to. Their
// instruction was "do not assume existing information is correct".
//
// The hard part is not deleting. It is deleting the right things, because
// three kinds of value sit side by side and only two of them are junk:
//
//   SEEDED EXAMPLES   `example: true` on the board. Never the owner's. Go.
//   UNCONFIRMED AI    drafted by a model, never ticked. Go, but they are the
//                     dangerous ones to get wrong, because an AI draft the
//                     owner DID confirm is now their own value and must stay.
//   THE OWNER'S OWN   typed, ticked, or read off their document. Never touched.
//
// So this file's whole job is the predicate, and it is deliberately
// conservative: anything it cannot prove is a guess, it keeps. Deleting one
// real fact costs more than leaving ten wrong ones, because the owner can see
// a wrong value and fix it, and cannot see one that is gone.
//
// Pure, and it returns a PLAN before it returns new stores — the surface
// shows exactly what will go, counted and named, before anything happens.
// ---------------------------------------------------------------------------

import type { ProfileStore } from "@/lib/profile/types";
import { pathOf } from "@/lib/profile/model";
import type { ProfilesData } from "@/lib/profiles/types";

/** One thing that would be removed, named the way the owner would read it. */
export interface Doomed {
  /** "Me › Vehicles · Vehicle", or "Lily (example profile)". */
  where: string;
  /** The value, so nothing disappears unseen. */
  value: string;
  why: "seeded example" | "never confirmed";
}

export interface ResetPlan {
  /** Fields in the Profile tree that were drafted and never agreed to. */
  fields: Doomed[];
  /** Whole profiles on the board that came from the seed. */
  profiles: Doomed[];
  /** Values that are staying, so the surface can say what survives. */
  keeping: number;
}

/**
 * Is this field a guess nobody stood behind?
 *
 * `source === "ai" && !confirmed` is the whole test, and both halves matter.
 * A field the AI drafted and the owner then confirmed has `confirmed: true`
 * and is now the owner's own answer — clearing it would delete a fact they
 * explicitly agreed to, which is the opposite of what was asked.
 */
export function isGuess(field: { source: string; confirmed: boolean }): boolean {
  return field.source === "ai" && !field.confirmed;
}

/** What a reset would remove, before it removes anything. */
export function planReset(tree: ProfileStore, board: ProfilesData): ResetPlan {
  const fields: Doomed[] = [];
  let keeping = 0;

  for (const node of tree.nodes) {
    for (const f of node.fields) {
      if (!f.value?.trim()) continue;
      if (isGuess(f)) {
        fields.push({
          where: `${pathOf(tree.nodes, node.id)} · ${f.label}`,
          value: f.value,
          why: "never confirmed",
        });
      } else {
        keeping += 1;
      }
    }
  }

  const profiles: Doomed[] = Object.values(board.nodes ?? {})
    .filter((n) => n.example && n.id !== "root")
    .map((n) => ({
      where: n.name,
      value: n.sub || n.label || "example profile",
      why: "seeded example" as const,
    }));

  return { fields, profiles, keeping };
}

/**
 * The tree with every unconfirmed guess removed.
 *
 * A node left with no fields is KEPT. An empty "Vehicles" folder is not
 * clutter — it is the prompt that gets the real vehicle filled in, and the
 * same reasoning that makes `packs.ts` create empty fields deliberately.
 */
export function clearGuesses(tree: ProfileStore): ProfileStore {
  const nodes = tree.nodes.map((n) => {
    const fields = n.fields.filter((f) => !isGuess(f));
    return fields.length === n.fields.length ? n : { ...n, fields };
  });

  return {
    ...tree,
    nodes,
    // The confirm queue is derived from the tree, so it cannot be left
    // pointing at fields that no longer exist.
    queue: [],
    // The undo marks refer to writes that are now gone. Keeping them would
    // offer an undo that restores a value this very action removed.
    writes: [],
    // Back to "never been through it", because that is now true.
    onboarded: false,
  };
}

/**
 * Does the owner actually have anything of their own yet?
 *
 * Used to word the surface honestly: "this clears 14 guesses and keeps your 3
 * real answers" reads very differently from "this clears everything", and the
 * second sentence on a record that holds something real would be a lie.
 */
export function hasOwnFacts(tree: ProfileStore): boolean {
  return tree.nodes.some((n) => n.fields.some((f) => f.value?.trim() && !isGuess(f)));
}

/** One line for the button, counted rather than vague. */
export function resetSummary(plan: ResetPlan): string {
  const bits: string[] = [];
  if (plan.fields.length) bits.push(`${plan.fields.length} unconfirmed ${plan.fields.length === 1 ? "answer" : "answers"}`);
  if (plan.profiles.length) bits.push(`${plan.profiles.length} example ${plan.profiles.length === 1 ? "profile" : "profiles"}`);
  if (!bits.length) return "Nothing to clear — everything on file is something you confirmed.";
  // With nothing confirmed yet, "keeps the 0 you confirmed" reads like a bug.
  if (!plan.keeping) return `Clears ${bits.join(" and ")}. Nothing you confirmed yourself is touched.`;
  return `Clears ${bits.join(" and ")}, and keeps the ${plan.keeping} ${plan.keeping === 1 ? "answer" : "answers"} you confirmed.`;
}
