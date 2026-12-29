// ---------------------------------------------------------------------------
// "Change the name of my son's profile to Leonard", read in the Forms chat.
//
// The Forms lane's only write tool is `record_set`, and it writes ROWS. So a
// rename asked here used to land as a row labelled "name" on whichever profile
// the handler defaulted to, and the card the owner meant kept its own name.
// Their report, 2026-12-27: "i asked it to change the name of a profle to
// another name. it did not do it. idk what it did with the info."
//
// This runs BEFORE the model, through the pane's `onJob` hook, for two reasons:
//
//   • it is the same reader Profiles uses (renameRead.ts, which lives here in forms/), so the
//     two chats cannot disagree about what a sentence means; and
//   • it works when no model answers. On the day this was written the account's
//     cloud brain was returning 400 "No models provided", so a fix that only
//     taught the model would have left the owner with nothing working.
//
// It never writes. It puts a card up, naming the profile and both names, and
// waits for Keep it — the same yes every other Forms card asks for.
// ---------------------------------------------------------------------------

import { readRename } from "./renameRead";
import type { ProfilesData } from "@/lib/profiles/types";
import type { NewFact } from "./intake";

export interface FormsRename {
  /** The card to put up, or none when the profile could not be pinned down. */
  fact?: NewFact;
  /** What Jarvis says back, so the owner can see it understood. */
  said: string;
  /** Answers to tap: the candidate profiles, or a correction. */
  chips?: string[];
}

/** The profile a set of changes renames, if that is what they do. */
function renamedNode(changes: ReturnType<typeof readRename> extends null ? never : NonNullable<ReturnType<typeof readRename>>["changes"]): { node: string; name: string } | null {
  const c = changes[0];
  return c && c.op === "rename_node" && c.name ? { node: c.node, name: c.name } : null;
}

/**
 * Read one line of the Forms chat as a rename, or hand it back to the model.
 *
 * Returns null for anything that is not a rename — every other sentence is the
 * model's turn, exactly as before.
 */
export function readFormsRename(data: ProfilesData, input: string): FormsRename | null {
  const got = readRename(data, input);
  if (!got) return null;

  // A rename whose profile could not be pinned down still gets its question
  // asked here. Handing it to the model instead is how a rename got guessed
  // onto the wrong card - or onto "My Profile" by default.
  if (got.pick) {
    return { said: got.text, ...(got.chips?.length ? { chips: got.chips } : {}) };
  }

  // A row edit is already what the Forms chat does well: let the model file it
  // as an ordinary detail rather than taking the turn away from it.
  const hit = renamedNode(got.changes);
  if (!hit) return null;

  const node = data.nodes?.[hit.node];
  if (!node) {
    return { said: got.text, ...(got.chips?.length ? { chips: got.chips } : {}) };
  }

  return {
    fact: {
      op: "rename",
      profileId: node.id,
      profileName: node.name,
      was: node.name,
      kind: node.kind === "person" ? "person" : "business",
      section: "Details",
      k: "Profile name",
      v: hit.name,
      why: "You asked for it in the Forms chat.",
    },
    said: `${got.text} Say the word and I'll put it through — nothing is saved until you do.`,
    ...(got.chips?.length ? { chips: got.chips } : {}),
  };
}

/** The one line a card shows above itself: "RENAME · My Son → Leonard". */
export function renameLine(fact: Pick<NewFact, "was" | "profileName" | "v">): string {
  return `RENAME · ${fact.was || fact.profileName} → ${fact.v}`;
}

/** When nothing could be pinned down, what the owner is told. */
export function unpinnedSaid(got: FormsRename): string {
  return got.said;
}
