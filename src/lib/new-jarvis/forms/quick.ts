// ---------------------------------------------------------------------------
// The Forms chat's first reader: the basic asks, answered before any model.
//
// The owner, 2026-12-27: "i cant even add my birthday to my chat its not smart
// enough ... it should be 1 universal jarvis chat idk why they all struggle with
// basic tasks." Measured the same day: the account's cloud brain answered 400
// to every turn, and the two write tools pointed a birthday at each other. So a
// basic ask can no longer depend on a model being up and reading the tools right.
//
// Order matters. A rename is checked first, because "change the name of my
// son's profile to Leonard" is also, word for word, "my son's ... is ...". Then
// a plain statement of one detail. Anything else is the model's, unchanged -
// this never takes a turn it is not sure of.
//
// It never writes. Each reading becomes the same Keep it / Not that card the
// model would have put up, on the profile named in it.
// ---------------------------------------------------------------------------

import { reportCaught } from "@/lib/site-errors/client";
import { boardNow, pendingNow, proposeToProfiles } from "./useIntake";
import { readRedirect } from "./redirect";
import { readFormsRename } from "./rename";
import { readStatement } from "./said";
import type { NewFact } from "./intake";
import type { ProfilesData } from "@/lib/profiles/types";

function orList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** Put one card up, and say what happened - including when it was already there. */
function offer(fact: NewFact, data: ProfilesData, said: string): string {
  const { added, skipped, moved } = proposeToProfiles([fact], data);
  if (added.length || moved.length) return said;
  const why = skipped[0] ?? "";
  if (/already has/i.test(why)) {
    return fact.op === "rename"
      ? `${fact.profileName} is already called ${fact.v} — nothing to change.`
      : `${fact.profileName} already has ${fact.k}: ${fact.v}. Nothing to change.`;
  }
  if (/waiting for your yes/i.test(why)) return `That card is already up, waiting for Keep it: ${fact.k} — ${fact.v}.`;
  return why || said;
}

/**
 * Read one line of the Forms chat. A string is Jarvis's answer and the turn is
 * done; null hands it to the model exactly as before.
 */
export function formsQuick(text: string, board?: ProfilesData): string | null {
  const t = text.trim();
  if (!t) return null;
  try {
    const data = board ?? boardNow();

    const rename = readFormsRename(data, t);
    if (rename) {
      if (rename.fact) return offer(rename.fact, data, rename.said);
      return rename.chips?.length ? `${rename.said} ${orList(rename.chips)}?` : rename.said;
    }

    // A correction comes before a statement: "no, that's for the shop" is an
    // instruction about the card already on screen, and the card itself now
    // invites it in those words (owner, 2026-12-29). Without this it reached
    // only the model, so the invitation went unanswered whenever the brain
    // was slow or down — the dead end this chat is not allowed to have.
    const moved = readRedirect(data, pendingNow(), t);
    if (moved) return offer(moved.fact, data, moved.said);

    const stated = readStatement(data, t);
    if (stated) {
      if (stated.fact) return offer(stated.fact, data, stated.said);
      return stated.said;
    }
    return null;
  } catch (e) {
    // The model still gets the turn, so the owner is never left with nothing -
    // but the failure is on the log, not swallowed.
    reportCaught(e, "forms/quick-read");
    return null;
  }
}
