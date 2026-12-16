// ---------------------------------------------------------------------------
// Bills — reading the list.
//
// Pure functions over the two sources (typed here, read from Profiles) so the
// tab, the month grid and the tests all see the same bills in the same order.
//
// Recurrence is NOT re-implemented here: a bill is handed to the finance
// engine's occurrences(), which already knows that "the 31st" means the 28th
// in February and that stepping must never compound a clamp. One bill model,
// one place that expands it.
// ---------------------------------------------------------------------------

import { diffDays, parts } from "@/lib/finance/dates";
import { occurrences } from "@/lib/finance/occurrences";
import type { Bill as FinanceBill } from "@/lib/finance/types";
import { dedupeBills } from "./dedupe";
import {
  CADENCE_LABEL,
  paidKey,
  type Bill,
  type BillOverride,
  type BillPayment,
  type DueBill,
  type Day,
  type SortMode,
} from "./types";

/** "all" = everything · "none" = bills in no profile · otherwise a profile id. */
export type OwnerFilter = "all" | "none" | (string & {});

/**
 * The owner's corrections, laid over what Profiles says. Profiles stays the
 * truth for the name and the amount; the due day and "not actually a bill"
 * are the two things it usually cannot know.
 */
export function applyOverride(bill: Bill, override: BillOverride | undefined): Bill | null {
  if (!override) return bill;
  if (override.dropped) return null;
  return {
    ...bill,
    cadence: override.cadence ?? bill.cadence,
    dayOfMonth: override.dayOfMonth !== undefined ? override.dayOfMonth : bill.dayOfMonth,
    amount: override.amount ?? bill.amount,
    paused: override.paused ?? bill.paused,
    // The owner's address wins over the profile's (which never has one).
    payeeUrl: override.payeeUrl ?? bill.payeeUrl,
    dayGuessed: override.dayOfMonth !== undefined ? undefined : bill.dayGuessed,
  };
}

/**
 * Everything Jarvis knows about, from both sources, as one list — and ONE
 * entry per bill.
 *
 * The dedupe is here rather than in either store because this is the only
 * place both sources meet, and the duplicate the owner saw on the calendar
 * came from exactly that meeting: a bill typed here and also filed in a
 * profile has two different ids, so nothing upstream could see it was one
 * bill. See ./dedupe for the three ways it happens.
 *
 * Overrides are applied BEFORE the dedupe, so a bill the owner corrected or
 * dropped is judged on what it is now, not on what Profiles said it was.
 */
export function allBills(
  typed: Bill[],
  fromProfiles: Bill[],
  overrides: Record<string, BillOverride> = {},
): Bill[] {
  const corrected = (list: Bill[]) =>
    list.map((b) => applyOverride(b, overrides[b.id])).filter((b): b is Bill => b !== null);
  return dedupeBills(corrected(fromProfiles), corrected(typed)).bills;
}

/** The shape the finance engine expands. The reconciliation fields are unused. */
function toFinanceBill(b: Bill): FinanceBill {
  return {
    id: b.id,
    name: b.name,
    matchers: [b.name],
    amountExpected: b.amount,
    amountTolerance: 1,
    amountTolerancePct: 5,
    currency: b.currency,
    accountId: null,
    autopay: b.autopay,
    cadence: b.cadence,
    dayOfMonth: b.dayOfMonth,
    weekday: b.weekday,
    monthOfYear: b.monthOfYear,
    firstDue: b.firstDue,
    endDate: b.endDate,
    graceDays: 3,
    reminders: [],
    paused: b.paused,
    origin: b.source === "typed" ? "typed" : "detected",
  };
}

/**
 * Every time a bill falls due between `from` and `to`, paid marks attached.
 *
 * Two sources of "paid", and they are not rivals. `paid` is the local map of
 * ticks, which is what works with no server and no bank. `payments` is the
 * server's rows, each one carrying the reason it exists — a matched charge, or
 * the owner's own confirmation. A payment row wins when both exist, because
 * only it can say why.
 *
 * Nothing here consults the due date to decide paid. A day that has gone makes
 * a bill OVERDUE, never paid — the one inference this feature must not make.
 */
export function dueBills(
  bills: Bill[],
  from: Day,
  to: Day,
  paid: Record<string, string>,
  today: Day,
  payments: Record<string, BillPayment> = {},
): DueBill[] {
  const out: DueBill[] = [];
  for (const bill of bills) {
    for (const o of occurrences(toFinanceBill(bill), from, to)) {
      const k = paidKey(bill.id, o.due);
      const payment = payments[k];
      const at = payment?.paidAt ?? paid[k];
      out.push({
        bill,
        due: o.due,
        amount: o.amountExpected,
        paid: Boolean(at),
        paidAt: at,
        payment,
        overdue: !at && o.due < today,
        dueIn: diffDays(today, o.due),
      });
    }
  }
  return sortDueBills(out, "due");
}

/** The payments, keyed the way the tab and the calendar look them up. */
export function paymentIndex(payments: BillPayment[]): Record<string, BillPayment> {
  const out: Record<string, BillPayment> = {};
  for (const p of payments) out[paidKey(p.billRef, p.due)] = p;
  return out;
}

/**
 * The line under an auto-marked bill, naming the evidence.
 *
 * Written here rather than in the component because it is the sentence that
 * makes automatic marking trustworthy, and it is worth testing.
 */
export function paymentProof(p: BillPayment | undefined): string {
  if (!p) return "";
  if (p.source === "user") return p.note || "you marked this paid";
  const when = p.paidOn ? formatShortDay(p.paidOn) : "";
  const amount = p.amount === null ? "" : money(p.amount, p.currency);
  const bits = ["matched a charge", amount && `of ${amount}`, when && `on ${when}`];
  return bits.filter(Boolean).join(" ");
}

/** "Dec 3" — short enough to sit inside a bill row. */
function formatShortDay(day: Day): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * By date is the default and the reason the tab reads right: the 1st of the
 * month comes first because that is where it falls, not because of a rule.
 * Same-day bills break the tie on amount, biggest first.
 */
export function sortDueBills(list: DueBill[], mode: SortMode): DueBill[] {
  const next = list.slice();
  if (mode === "amount") {
    next.sort((a, b) => b.amount - a.amount || a.due.localeCompare(b.due) || a.bill.name.localeCompare(b.bill.name));
  } else if (mode === "name") {
    next.sort((a, b) => a.bill.name.localeCompare(b.bill.name) || a.due.localeCompare(b.due));
  } else {
    next.sort((a, b) => a.due.localeCompare(b.due) || b.amount - a.amount || a.bill.name.localeCompare(b.bill.name));
  }
  return next;
}

export function filterByOwner<T extends { bill: Bill }>(list: T[], owner: OwnerFilter): T[] {
  if (owner === "all") return list;
  if (owner === "none") return list.filter((d) => !d.bill.ownerId);
  return list.filter((d) => d.bill.ownerId === owner);
}

/** Unpaid only, for the "what is still owed" switch. */
export function filterUnpaid(list: DueBill[], unpaidOnly: boolean): DueBill[] {
  return unpaidOnly ? list.filter((d) => !d.paid) : list;
}

/**
 * The calendar's days.
 *
 * A bill appears on ONE day: the day it is actually due. Nothing else earns a
 * square. When the due day was never written down, `billsFromProfiles` anchors
 * the bill to the 1st so it is not lost — that anchor is a placeholder for the
 * list, NOT a date, and it must never reach the grid. It did, which is how the
 * owner got a "DTF printer payment" sitting on the 1st, in red because the
 * invented date had passed, and twice over when the same row reached the tab
 * down two roads. They asked three times for it to go; dedupe.ts kept trying
 * to merge the two copies when the real error was inventing the date at all.
 *
 * notices.ts already refuses to call a guessed date late — "a date nobody
 * wrote down is not evidence of anything". This is that same rule at the one
 * place bills become calendar days, so every calendar surface inherits it
 * instead of each one remembering to filter. The bill stays in the Bills list,
 * where the day can be set, and the moment a real day is set it appears on it.
 */
export function billsByDay(list: DueBill[]): Map<Day, DueBill[]> {
  const map = new Map<Day, DueBill[]>();
  for (const d of list) {
    if (d.bill.dayGuessed) continue;
    const at = map.get(d.due) ?? [];
    at.push(d);
    map.set(d.due, at);
  }
  for (const at of map.values()) at.sort((a, b) => b.amount - a.amount);
  return map;
}

export interface Totals {
  count: number;
  /** Everything due in the window. */
  total: number;
  paid: number;
  left: number;
  overdue: number;
  overdueCount: number;
}

export function totalsOf(list: DueBill[]): Totals {
  let total = 0;
  let paid = 0;
  let overdue = 0;
  let overdueCount = 0;
  for (const d of list) {
    total += d.amount;
    if (d.paid) paid += d.amount;
    if (d.overdue) {
      overdue += d.amount;
      overdueCount += 1;
    }
  }
  return {
    count: list.length,
    total: round(total),
    paid: round(paid),
    left: round(total - paid),
    overdue: round(overdue),
    overdueCount,
  };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * "$39.00" — the one place money is turned into words. Always two decimals:
 * a bill is an exact figure, and "$39" next to "$39.99" reads as a rounding.
 */
export function money(n: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `$${n.toFixed(2)}`;
  }
}

/** "$1,400" — for a calendar day, where there is no room for the cents. */
export function moneyShort(n: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: n % 1 === 0 ? 0 : 2,
    }).format(n);
  } catch {
    return `$${Math.round(n)}`;
  }
}

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * "due in 3 days", "due today", "was due Dec 1".
 *
 * A day that has passed says the DATE, not a tally. It used to count up — "6
 * days late", "7 days late" — which is a different feature wearing this one's
 * clothes: chasing a missed payment, which the owner asked for separately and
 * asked not to be built yet. A number that grows every morning nags; a date
 * states the same fact once and stops. Nothing here turns red either. The row
 * is still listed, still tickable, and the month list drops it at the turn of
 * the month like every other line.
 */
export function whenLabel(d: DueBill): string {
  if (d.paid) return "paid";
  if (d.dueIn === 0) return "due today";
  if (d.dueIn === 1) return "due tomorrow";
  if (d.dueIn > 1) return `due in ${d.dueIn} days`;
  const [, m, day] = parts(d.due);
  return `was due ${MONTH_SHORT[m - 1] ?? "?"} ${day}`;
}

// ---------------------------------------------------------------------------
// Describing a near-duplicate, in the words of whatever is actually different.
//
// `nearMatches` offers two shapes of maybe (see dedupe.ts): the same amount on
// two different days, and the same day for two different amounts. The banner
// used to assume the first — "$120 on two different days — the 1st and the
// 15th" — so the second shape rendered as nonsense, and both of its buttons
// read "Remove the 1st one". Two identical buttons is not a choice.
// ---------------------------------------------------------------------------

/** "the 9th" · "the last day" · "weekly" · a date, for a one-off. */
export function dayPhrase(b: Bill): string {
  if (b.cadence === "one_off") return b.firstDue;
  if (b.dayOfMonth === 31) return "the last day";
  if (b.dayOfMonth) {
    const s = ["th", "st", "nd", "rd"];
    const v = b.dayOfMonth % 100;
    return `the ${b.dayOfMonth}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
  }
  return CADENCE_LABEL[b.cadence].toLowerCase();
}

export interface NearMatchCopy {
  /** The sentence under the heading. */
  why: string;
  /** What the remove button for this bill says, so no two buttons match. */
  labels: Map<string, string>;
}

/**
 * What to say about a clump, and how to label each row's remove button.
 *
 * The rule is simple: tell the owner the thing that differs. Where the days
 * differ, name the days; where the amounts differ, name the amounts; where
 * both differ, name both, because then neither alone identifies a row.
 */
export function describeNearMatch(group: Bill[]): NearMatchCopy {
  const days = new Set(group.map(dayPhrase));
  const amounts = new Set(group.map((b) => money(b.amount, b.currency)));
  const sameDay = days.size === 1;
  const sameAmount = amounts.size === 1;

  const labels = new Map<string, string>();
  for (const b of group) {
    const amount = money(b.amount, b.currency);
    const day = dayPhrase(b);
    labels.set(
      b.id,
      sameAmount ? `Remove ${day} one` : sameDay ? `Remove the ${amount} one` : `Remove ${amount} on ${day}`,
    );
  }

  const first = group[0];
  const tail = first
    ? ` Keeping the first one leaves ${money(first.amount, first.currency)} due on ${dayPhrase(first)}.`
    : "";

  if (sameAmount) {
    return {
      why: `${[...amounts][0]} on ${days.size} different days — ${[...days].join(" and ")}.${tail}`,
      labels,
    };
  }
  if (sameDay) {
    return {
      why: `Both on ${[...days][0]}, for ${[...amounts].join(" and ")} — so one of the two amounts is wrong.${tail}`,
      labels,
    };
  }
  return {
    why: `${group
      .map((b) => `${money(b.amount, b.currency)} on ${dayPhrase(b)}`)
      .join(", and ")}.${tail}`,
    labels,
  };
}

// ---------------------------------------------------------------------------
// Where you go to pay it.
// ---------------------------------------------------------------------------

/**
 * The host of a bill's saved address, or "" when it has none or it is junk.
 *
 * Lives here, not in a component, because two places now draw that link — the
 * Bills tab and the calendar's day panel — and the guard must be the same one
 * in both: http(s) only, so a `javascript:` or `data:` address saved on a bill
 * can never become something the owner taps without thinking.
 *
 * Returning the host, not a boolean, is deliberate: the link says WHERE it is
 * about to send you, so nobody has to trust a bare "Pay" button with their
 * rent.
 */
export function payeeHost(url?: string): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.host.replace(/^www\./, "");
  } catch {
    return "";
  }
}
