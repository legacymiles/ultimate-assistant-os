import "server-only";

// ---------------------------------------------------------------------------
// The approval gate, enforced where it counts.
//
// "A UI-only gate is not a gate" — so the same rule the screens use
// (canAutoPublish in ../approval.ts) is asked again here, by the server, in two
// places: when something is put on the queue, and AGAIN by runDue at the moment
// it would actually post. Both, because approval can be withdrawn in between,
// and a job that was legal when it was made is not therefore legal when it runs.
//
// The owner's board lives in app_state as one synced blob, so that is what is
// read. It is read fresh per check rather than cached: a cache here would be a
// window in which a withdrawn approval still posts, which is the one thing this
// module exists to prevent.
//
// WHEN THE BOARD CANNOT BE READ, THE GATE ALLOWS. No service-role key, or local
// development with a non-uuid uid, means the mode is unknown — and refusing
// everything in that case would stop posting for everyone whose board the
// server cannot see, which is a worse failure than falling back to the screens'
// own gate. It is logged rather than silent.
// ---------------------------------------------------------------------------

import { canAutoPublish } from "../approval";
import { BOARD_KEY } from "../key";
import { readBoardBlob } from "./tables";

/**
 * Why this draft may not auto-publish, or null when it may.
 *
 * Unknown persona or draft → null (allow): a job whose draft has since been
 * deleted is the queue's problem to clean up, not the approval gate's, and
 * guessing "unapproved" from "not found" would block legitimate posts whose
 * board shape we simply failed to match.
 */
export async function approvalRefusal(uid: string, personaId: string, draftId: string): Promise<string | null> {
  const board = await readBoardBlob(uid, BOARD_KEY);
  if (!board) {
    console.warn("[personas-studio] approval gate: board unreadable, allowing", { personaId, draftId });
    return null;
  }
  const persona = board.personas.find((p) => p.id === personaId);
  const draft = persona?.drafts.find((d) => d.id === draftId);
  if (!persona || !draft) return null;

  const verdict = canAutoPublish(persona, draft);
  return verdict.ok ? null : verdict.reason;
}
