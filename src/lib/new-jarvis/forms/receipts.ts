// ---------------------------------------------------------------------------
// Receipts — what you already answered, kept in the conversation.
//
// Owner, 2026-12-28, picking the "Dealt" direction: *"do it so the jarvis chat
// repsonses are those big grid cards that says keep it are in the chat. it
// should be a chat connected to ai jarvis that responds back to me and shows
// me the keep it cards in the chat"*.
//
// The card now lands in the thread. This is the other half of that direction:
// once it is answered, the card FOLDS into one green line that stays where it
// was. Scroll the chat and you are reading the record of everything you took
// and when — which is the real answer to "i already added my birthday before
// and its gone". A card that simply vanishes when you press Keep it leaves you
// exactly as unsure as a card that never appeared.
//
// Nothing here writes. It reads the intake store, which already keeps a settled
// fact rather than deleting it ("no" is a fact too), and says it in one line.
// ---------------------------------------------------------------------------

import type { IntakeFact, IntakeStore } from "./intake";

export interface Receipt {
  id: string;
  /** Kept and written to the board, or answered no. */
  state: "kept" | "dropped";
  /** The whole line, ready to read: "Date of birth — March 14, 1990". */
  line: string;
  /** The profile it landed on, so the receipt can open it. */
  profileName: string;
  profileId?: string;
  /** "kept 19:41" / "not saved 19:41". */
  when: string;
  at: string;
}

/** 24-hour clock, the way the rest of Jarvis writes a time. */
function clock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Same calendar day as `now`, in this device's own timezone. */
export function onSameDay(iso: string, now: Date): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  );
}

/**
 * One line for a settled card.
 *
 * Each op reads as what actually happened, not as a template: a removal says
 * what came off, a rename says both names, an entry says the value and where
 * it went. A "no" says plainly that nothing was saved, because a receipt that
 * only ever celebrates is a receipt you stop reading.
 */
export function receiptLine(fact: IntakeFact): string {
  const kept = fact.state === "kept";
  if (fact.op === "remove") {
    return kept ? `${fact.k} taken off ${fact.profileName}` : `${fact.k} left on ${fact.profileName}`;
  }
  if (fact.op === "rename") {
    const was = fact.was ?? "";
    if (!kept) return was ? `${was} kept its name` : `Name left as it was`;
    return was ? `${was} is now ${fact.v}` : `Renamed to ${fact.v}`;
  }
  return `${fact.k} — ${fact.v}`;
}

/**
 * Everything already answered, newest LAST so it reads as a conversation does:
 * oldest at the top, the card you are looking at underneath.
 *
 * `limit` keeps a long day from burying the live card; the full history is the
 * Profiles log, which this never replaces.
 */
export function receiptsOf(store: IntakeStore, limit = 6): Receipt[] {
  const settled = store.facts.filter((f) => f.state === "kept" || f.state === "dropped");
  // Newest first to take the slice, then flipped, so `limit` keeps the RECENT
  // ones rather than the first six of the day.
  const newestFirst = [...settled].sort((a, z) => (z.at ?? "").localeCompare(a.at ?? ""));
  return newestFirst
    .slice(0, Math.max(0, limit))
    .reverse()
    .map((f) => {
      const t = clock(f.at);
      const state = f.state === "kept" ? "kept" : "dropped";
      return {
        id: f.id,
        state: state as "kept" | "dropped",
        line: receiptLine(f),
        profileName: f.profileName,
        profileId: f.profileId,
        when: `${f.state === "kept" ? "kept" : "not saved"}${t ? ` ${t}` : ""}`,
        at: f.at,
      };
    });
}

/**
 * How many you kept today — the counter on the chat's header.
 *
 * Kept only. A refusal is worth a receipt but is not an achievement, and a
 * number that counts both would say "4 kept today" to someone who saved one
 * thing and said no three times.
 */
export function keptToday(store: IntakeStore, now: Date = new Date()): number {
  return store.facts.filter((f) => f.state === "kept" && onSameDay(f.at, now)).length;
}
