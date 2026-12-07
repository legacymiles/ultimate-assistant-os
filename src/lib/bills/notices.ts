// ---------------------------------------------------------------------------
// Bill nudges — "this is coming" and "this never got paid".
//
// These are rows for the Updates feed, which is DERIVED and never stored
// (src/lib/jarvis/updates.ts says why). So there is nothing to write here and
// nothing to keep in step: a bill that gets paid stops being news on the next
// tick, on every device, with no sync of its own.
//
// Four decisions, because each one is a way this could have become noise the
// owner learns to swipe away:
//
// 1. ONE LATE ROW PER BILL, NOT PER OCCURRENCE. A weekly bill nobody has
//    ticked for two months has eight unpaid occurrences. Eight rows is not a
//    notification, it is a wall. The oldest one is the row, and it counts the
//    rest: "4 unpaid · $358.00 in all".
//
// 2. A LATE BILL IS NEWS ON A LADDER, NOT EVERY DAY FOREVER. Days 1, 2 and 3,
//    then once a week. Daily-forever is how a feed teaches someone to ignore
//    it, and the Bills tab's "Late only" filter is always the complete view.
//    Each rung has its own id, so each pops once and dismissing one buys quiet
//    until the next rung rather than for good.
//
// 3. A GUESSED DAY NEVER ACCUSES. A bill read out of Profiles with no day
//    written down gets one invented (`dayGuessed`), which is right for showing
//    it on a calendar and quite wrong for telling someone they are late. Those
//    bills nudge on the way IN — where the row says the day is not set, which
//    is the thing worth fixing — and never on the way out.
//
// 4. AUTOPAY IS NOT REMINDED, ONLY AUDITED. Telling someone to go and pay
//    something that pays itself is noise. Telling them it did NOT pay itself
//    is the whole reason to look.
//
// Nothing here reads the due date as proof of payment. A day that has gone
// makes a bill late — never paid. That is this feature's one standing rule.
// ---------------------------------------------------------------------------

import { diffDays } from "@/lib/finance/dates";
import { money } from "./view";
import type { Day, DueBill } from "./types";

/** Nudges start this many days out, and not a day sooner. */
export const LEAD_DAYS = 3;

/**
 * How far back unpaid occurrences are gathered.
 *
 * Half a year. Past that a bill is not something a notification fixes, and the
 * Bills tab still shows every one of them under "Late only".
 */
export const LATE_HORIZON_DAYS = 180;

/**
 * Whether a bill that went unpaid says anything at all.
 *
 * OFF, on the owner's instruction (7 Dec 2026): *"you would have to set up
 * another structure for missed payments — do not do that now."* Chasing a
 * missed payment properly means knowing whether it was paid elsewhere, whether
 * a late fee landed, and what the owner wants done about it — a feature, not a
 * notification, and not this one.
 *
 * The ladder below is built and tested and stays that way, because the day
 * that feature is wanted this is the half that already works. Flip this to
 * true and the rungs come back. Nothing else needs changing.
 */
export const LATE_NOTICES = false;

export type BillNoticeKind = "soon" | "late";

export interface BillNotice {
  /** Deterministic, and it changes at each rung — so each rung pops once. */
  id: string;
  kind: BillNoticeKind;
  billId: string;
  due: Day;
  title: string;
  detail: string;
  /** ISO, local midnight of the day this became news. Sorting only. */
  at: string;
  /** ISO midnight of the due day, so it sorts with what is still to happen. */
  startsAt: string;
  /** The phrase on the right of the row. */
  when: string;
  /** Negative when late. Matches DueBill.dueIn. */
  dueIn: number;
}

/** Local midnight of a day string, as an ISO instant. */
function midnightOf(day: Day): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1).toISOString();
}

/**
 * Which rung of the ladder a late bill is on, or null for a quiet day.
 *
 * Days 1, 2 and 3, then every seventh day. The number returned IS the rung's
 * name, so the row's id changes only when the rung does.
 */
export function lateRung(daysLate: number): number | null {
  if (daysLate < 1) return null;
  if (daysLate <= 3) return daysLate;
  return daysLate % 7 === 0 ? daysLate : null;
}

/** "in 3 days" · "tomorrow" · "today" · "6 days late". */
function whenPhrase(dueIn: number): string {
  if (dueIn === 0) return "today";
  if (dueIn === 1) return "tomorrow";
  if (dueIn > 1) return `in ${dueIn} days`;
  if (dueIn === -1) return "1 day late";
  return `${Math.abs(dueIn)} days late`;
}

/** The bill's name with its profile, where it has one worth saying. */
function nameOf(d: DueBill): string {
  const who = d.bill.profileName;
  return who ? `${d.bill.name} (${who})` : d.bill.name;
}

/**
 * The rows, from the occurrences the tab already computed.
 *
 * `list` is whatever `dueBills` returned over a window reaching back
 * LATE_HORIZON_DAYS and forward LEAD_DAYS — this does no date arithmetic of
 * its own beyond counting, so a bill's rhythm is worked out in exactly one
 * place.
 */
export function billNotices(
  list: DueBill[],
  today: Day,
  { late = LATE_NOTICES }: { late?: boolean } = {},
): BillNotice[] {
  const out: BillNotice[] = [];

  // ---- coming up -----------------------------------------------------------
  for (const d of list) {
    if (d.paid || d.bill.paused) continue;
    if (d.dueIn < 0 || d.dueIn > LEAD_DAYS) continue;
    // Something that pays itself does not need telling you to pay it. If it
    // does NOT pay itself, the late half below is what says so.
    if (d.bill.autopay) continue;

    const guessed = d.bill.dayGuessed === true;
    out.push({
      id: `bills:${d.bill.id}:${d.due}:soon-${d.dueIn}`,
      kind: "soon",
      billId: d.bill.id,
      due: d.due,
      title: `${nameOf(d)} — ${money(d.amount, d.bill.currency)} ${d.dueIn === 0 ? "due today" : `due ${whenPhrase(d.dueIn)}`}`,
      detail: guessed
        ? "the day was never written down — set it so this is right"
        : d.bill.payee
          ? `you pay ${d.bill.payee}`
          : "",
      at: midnightOf(today),
      startsAt: midnightOf(d.due),
      when: whenPhrase(d.dueIn),
      dueIn: d.dueIn,
    });
  }

  // ---- late ----------------------------------------------------------------
  // Grouped by bill, oldest unpaid first: one row that counts the rest.
  const lateByBill = new Map<string, DueBill[]>();
  for (const d of late ? list : []) {
    if (d.paid || d.bill.paused || d.dueIn >= 0) continue;
    // A date nobody wrote down is not evidence of anything. See note 3 above.
    if (d.bill.dayGuessed) continue;
    const got = lateByBill.get(d.bill.id);
    if (got) got.push(d);
    else lateByBill.set(d.bill.id, [d]);
  }

  for (const group of lateByBill.values()) {
    const sorted = [...group].sort((a, b) => a.due.localeCompare(b.due));
    const oldest = sorted[0];
    if (!oldest) continue;
    const daysLate = Math.abs(diffDays(today, oldest.due));
    const rung = lateRung(daysLate);
    if (rung === null) continue;

    const total = sorted.reduce((n, d) => n + d.amount, 0);
    const parts = [
      sorted.length > 1
        ? `${sorted.length} unpaid · ${money(total, oldest.bill.currency)} in all`
        : money(oldest.amount, oldest.bill.currency),
      oldest.bill.autopay ? "on autopay — check it went through" : "",
      oldest.bill.payee ? `you pay ${oldest.bill.payee}` : "",
    ].filter(Boolean);

    out.push({
      id: `bills:${oldest.bill.id}:${oldest.due}:late-${rung}`,
      kind: "late",
      billId: oldest.bill.id,
      due: oldest.due,
      title: `${nameOf(oldest)} is ${whenPhrase(-daysLate)}`,
      detail: parts.join(" · "),
      at: midnightOf(today),
      startsAt: midnightOf(oldest.due),
      when: whenPhrase(-daysLate),
      dueIn: -daysLate,
    });
  }

  // Late first, then soonest. A bill already late outranks one that is merely
  // coming, however close the second one is.
  return out.sort((a, b) => a.dueIn - b.dueIn || a.title.localeCompare(b.title));
}
