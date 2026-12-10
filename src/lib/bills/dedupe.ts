// ---------------------------------------------------------------------------
// Bills — the same bill, twice.
//
// The owner had one bill on the calendar twice. There are three ways that
// happens, and they need three different answers, so each one is named here
// rather than papered over with a single "distinct()" at the end:
//
//   1. TYPED TWICE. Two rows in the bills blob with the same name, amount and
//      schedule. The add form had no guard, so a double-tap on "Add it" ran
//      createBill twice and wrote two rows. Answer: collapse them and keep the
//      FIRST one, because that is the one whose date the owner meant.
//
//   2. TYPED HERE AND FILED IN A PROFILE. The same bill reached the tab down
//      both roads with two different ids, so no id check could ever see it.
//      Answer: the Profiles row wins. It is the live source — edit the profile
//      and the bill changes — so keeping the typed copy would leave a stale
//      twin that no edit can reach.
//
//   3. ONE PROFILES ROW READ TWICE. billsFromProfiles walks every node, and a
//      duplicated section or a node holding the same item id twice emits two
//      bills with the SAME id. Answer: first one wins, and because the ids are
//      equal the paid marks already agree.
//
// Collapsing is only ever done on an EXACT match — same schedule AND same
// amount — so two genuinely different bills that happen to share a name are
// never merged, and two rows that disagree about the money are never merged
// quietly. The near misses are reported by `nearMatches` and offered to the
// owner instead, because a bill quietly deleted is a worse bug than a bill
// shown twice. There are two shapes of near miss and both must be offered:
// same name and amount on a different day, and same name on the same day for
// a different amount. Keying only on the first is what left the owner with
// "DTF payment" twice on the 1st, one of them negative, and no banner.
// ---------------------------------------------------------------------------

import { paidKey, type Bill, type BillsData, type Day } from "./types";
import { monthEndSafe, parts, todayKey } from "@/lib/finance/dates";

/** Case- and spacing-blind, so "Car  Insurance" and "car insurance" are one. */
function normName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * What makes two bills the same bill.
 *
 * The schedule is part of it on purpose: rent on the 1st and rent on the 15th
 * are two bills, and a fortnightly and a monthly of the same name are two
 * bills. Amount is compared to the cent, never as a float.
 */
export function billFingerprint(b: Bill): string {
  return [
    normName(b.name),
    b.amount.toFixed(2),
    b.currency.toUpperCase(),
    b.cadence,
    b.dayOfMonth ?? "-",
    b.weekday ?? "-",
    b.monthOfYear ?? "-",
    // A one-off is only itself on its own date; a repeat is identified by its
    // rhythm, so firstDue must NOT separate two copies of a monthly bill that
    // were typed in different months.
    b.cadence === "one_off" ? b.firstDue : "",
  ].join("|");
}

/**
 * Same name and amount, different schedule — a maybe, not a merge.
 *
 * Rent at $1,400 on the 1st and rent at $1,400 on the 15th: one of those is
 * almost certainly a mistake, and which one is not this file's call.
 */
export function looseByAmount(b: Bill): string {
  return `amount|${normName(b.name)}|${b.amount.toFixed(2)}|${b.currency.toUpperCase()}`;
}

/**
 * Same name and SAME schedule, different amount — the other near miss.
 *
 * This is the one that let a bill sit on the tab twice. The owner had "DTF
 * payment" on the 1st twice, one of the two with a minus sign in front of it.
 * billFingerprint would not collapse them, because merging two rows that
 * disagree about the money is the one merge that must never happen quietly —
 * and the old loose key keyed on the amount too, so the pair was not even
 * OFFERED. Two rows on one day, no banner, nothing to press.
 *
 * The profile is part of the key: two properties each with a "Rent" on the
 * 1st at different rents are two bills, not a mistake, and flagging those
 * would be the false alarm that teaches someone to dismiss the banner.
 */
export function looseBySchedule(b: Bill): string {
  return [
    "schedule",
    normName(b.name),
    b.currency.toUpperCase(),
    b.cadence,
    b.dayOfMonth ?? "-",
    b.weekday ?? "-",
    b.monthOfYear ?? "-",
    b.profileId ?? "-",
  ].join("|");
}

/** Oldest first, so "the first one the owner added" is a real answer. */
function byAge(a: Bill, b: Bill): number {
  const at = a.createdAt || "";
  const bt = b.createdAt || "";
  if (at && bt && at !== bt) return at < bt ? -1 : 1;
  // A bill with no timestamp predates the field being added, so it is older.
  if (at && !bt) return 1;
  if (!at && bt) return -1;
  return 0;
}

export interface DedupeResult {
  bills: Bill[];
  /** The ids that were dropped, mapped to the id that kept their place. */
  merged: Map<string, string>;
}

/**
 * One list, one entry per bill.
 *
 * `fromProfiles` is passed first because a Profiles row outranks a typed copy
 * of the same bill (reason 2 above). Within each source, the oldest wins.
 */
export function dedupeBills(fromProfiles: Bill[], typed: Bill[]): DedupeResult {
  const bills: Bill[] = [];
  const merged = new Map<string, string>();
  const byId = new Map<string, string>();
  const byPrint = new Map<string, string>();

  const take = (list: Bill[]) => {
    for (const b of list) {
      // Reason 3: the same id arriving twice.
      const sameId = byId.get(b.id);
      if (sameId) {
        merged.set(b.id, sameId);
        continue;
      }
      // Reasons 1 and 2: a different id for the same bill.
      const print = billFingerprint(b);
      const keeper = byPrint.get(print);
      if (keeper) {
        merged.set(b.id, keeper);
        continue;
      }
      byId.set(b.id, b.id);
      byPrint.set(print, b.id);
      bills.push(b);
    }
  };

  take(fromProfiles.slice().sort(byAge));
  take(typed.slice().sort(byAge));
  return { bills, merged };
}

/**
 * Two bills that look like one but are not provably one.
 *
 * Returned for the tab to offer, never acted on here. Each group is oldest
 * first, so the head is the one to keep.
 */
export function nearMatches(bills: Bill[]): Bill[][] {
  // Two bills are a maybe if they agree on EITHER loose key, and the groups
  // are the connected clumps of that — so three rows of one bill, where the
  // first pair share an amount and the second pair share a day, come back as
  // one thing to decide rather than two overlapping banners about the same
  // rows.
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let cur = id;
    while (parent.get(cur) && parent.get(cur) !== cur) cur = parent.get(cur) as string;
    return cur;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const first = new Map<string, string>();
  for (const b of bills) {
    parent.set(b.id, parent.get(b.id) ?? b.id);
    for (const k of [looseByAmount(b), looseBySchedule(b)]) {
      const seen = first.get(k);
      if (seen) union(seen, b.id);
      else first.set(k, b.id);
    }
  }

  const clumps = new Map<string, Bill[]>();
  for (const b of bills) {
    const root = find(b.id);
    clumps.set(root, [...(clumps.get(root) ?? []), b]);
  }
  return [...clumps.values()]
    .filter((g) => g.length > 1)
    .map((g) => g.slice().sort(byAge));
}

/**
 * Move every paid mark off the ids that were dropped and onto their keeper.
 *
 * This is the half that matters: collapsing two rows while leaving October's
 * tick behind on the dead id would make a paid bill read as unpaid, which is
 * the one wrong answer this feature must never give.
 */
export function remapPaid(
  paid: Record<string, string>,
  merged: Map<string, string>,
): Record<string, string> {
  if (!merged.size) return paid;
  const out: Record<string, string> = {};
  for (const [k, at] of Object.entries(paid)) {
    const cut = k.lastIndexOf("|");
    if (cut < 0) {
      out[k] = at;
      continue;
    }
    const id = k.slice(0, cut);
    const due = k.slice(cut + 1) as Day;
    const keeper = merged.get(id) ?? id;
    const key = paidKey(keeper, due);
    // Two marks landing on one key: the earlier confirmation is the true one.
    if (!out[key] || at < out[key]) out[key] = at;
  }
  return out;
}

/**
 * The one-time repair of a blob that already holds duplicates.
 *
 * Runs on every load, which is what makes it reach the phone too: whichever
 * device opens Bills next cleans the blob and pushes the clean copy, instead
 * of the owner having to find and delete the twin on each device.
 */
/**
 * Bills already saved in NEXT month, pulled back to this one.
 *
 * `firstDueFrom` used to roll a bill whose day had already passed into the
 * following month, so a car payment added in December was stored as due in
 * January and was nowhere to be seen in December. Fixing the function only
 * helps bills added after the fix; the owner's existing ones stay wrong until
 * something repairs the blob, and they had already asked twice.
 *
 * Deliberately narrow, because a wrong repair is worse than none:
 *   - monthly only. Pulling a quarterly or annual bill back a month would
 *     change its rhythm, and those were never rolled by the old code path in
 *     the same way.
 *   - EXACTLY one month ahead, which is the old bug's whole fingerprint. A
 *     bill the owner deliberately set five months out is left alone.
 *   - the day is kept; only the month moves, month-end safe.
 *
 * Paid marks are keyed by bill and due date, so a mark made against next
 * month's date keeps pointing at next month's occurrence — which still exists,
 * because the bill repeats.
 */
function pullBackIntoThisMonth(bills: Bill[], today: Day): { bills: Bill[]; moved: number } {
  const [ty, tm] = parts(today);
  const thisZero = ty * 12 + (tm - 1);
  let moved = 0;
  const out = bills.map((b) => {
    if (b.cadence !== "monthly") return b;
    const [fy, fm, fd] = parts(b.firstDue);
    if (fy * 12 + (fm - 1) !== thisZero + 1) return b;
    moved += 1;
    return { ...b, firstDue: monthEndSafe(ty, tm, b.dayOfMonth ?? fd) };
  });
  return { bills: out, moved };
}

export function repairBills(
  data: BillsData,
  today: Day = todayKey(),
): { data: BillsData; changed: boolean } {
  const { bills: dedup, merged } = dedupeBills([], data.bills);
  const { bills, moved } = pullBackIntoThisMonth(dedup, today);
  if (!merged.size && !moved) return { data, changed: false };
  if (!merged.size) return { data: { ...data, bills }, changed: true };

  const paid = remapPaid(data.paid, merged);
  const overrides = { ...data.overrides };
  for (const [dropped, keeper] of merged) {
    // A correction made against the twin still belongs to the bill.
    const o = overrides[dropped];
    if (o) overrides[keeper] = { ...o, ...(overrides[keeper] ?? {}) };
    delete overrides[dropped];
  }
  return { data: { ...data, bills, paid, overrides }, changed: true };
}
