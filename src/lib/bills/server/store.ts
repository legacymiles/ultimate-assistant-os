import "server-only";

// ---------------------------------------------------------------------------
// Bills, server side — the mirror and the payments.
//
// The Bills tab's own home is a JSON blob in the browser, and that stays true:
// it is what makes the tab work on a plane, and most of the owner's bills are
// DERIVED from rows in the Profiles app, which also live there. But two things
// cannot be done from a browser blob:
//
//   · MATCHING. The bank sync runs on a server, on a schedule, possibly while
//     every tab is closed. It needs the bills.
//   · PAYMENTS WITH EVIDENCE. A payment has to point at the transaction that
//     proves it, which is a foreign key, which is a row.
//
// So the blob is mirrored up, keyed by the browser's own bill id
// (`source_ref`), and payments are real rows pointing at real bills. The
// mirror is a copy and never the truth: a mirror row the blob no longer names
// is deleted, so a bill the owner removed stops being matched.
//
// Everything here goes through the SIGNED-IN user's client, never the service
// role, exactly as lib/finance/server/context.ts argues. RLS is the whole
// protection for this data.
// ---------------------------------------------------------------------------

import type { FinanceContext } from "@/lib/finance/server/context";
import { normalizeMerchant } from "@/lib/finance/merchant";
import type { Bill, BillPayment, Day, PaymentSource } from "../types";
import { toBillPayment, type PaymentRow } from "./rows";

/** The columns a payment read needs, named once. */
const PAYMENT_COLUMNS =
  "id,due,source,txn_id,amount,currency,paid_on,paid_at,note,finance_bills!inner(source_ref)";

/**
 * What a bill is matched against.
 *
 * The payee is tried first and the name second, because "Duke Energy" is what
 * lands on the statement and "Electric" is what the owner called it. Both are
 * kept: a bill named after its payee still matches, and a bill with no payee
 * yet is not left unmatchable.
 */
export function matchersFor(b: Bill): string[] {
  const out: string[] = [];
  for (const candidate of [b.payee, b.name]) {
    const s = (candidate ?? "").trim();
    // An empty matcher substring-matches every charge, which would mark
    // unrelated spending as paying this bill. merchant.ts refuses them too;
    // this is the same rule applied before anything is stored.
    if (s && normalizeMerchant(s).length > 0 && !out.includes(s)) out.push(s);
  }
  return out;
}

function billToMirrorRow(b: Bill, userId: string): Record<string, unknown> {
  return {
    user_id: userId,
    source_ref: b.id,
    bill_source: b.source,
    name: b.name,
    payee: b.payee ?? "",
    payee_kind: b.payeeKind ?? null,
    merchant_matchers: matchersFor(b),
    amount_expected: b.amount,
    currency: b.currency || "USD",
    autopay: b.autopay === true,
    cadence: b.cadence,
    day_of_month: b.dayOfMonth,
    weekday: b.weekday,
    month_of_year: b.monthOfYear,
    first_due: b.firstDue,
    end_date: b.endDate,
    paused: b.paused === true,
    // `origin` is about who noticed the bill; `bill_source` is where it lives.
    origin: b.source === "typed" ? "typed" : "detected",
    notes: b.notes ?? "",
    profile_id: b.profileId,
    profile_name: b.profileName,
    owner_profile_id: b.ownerId,
    owner_profile_name: b.ownerName,
    where_path: b.where ?? null,
    provider_connection_id: b.providerConnectionId ?? null,
    auto_paid_allowed: b.autoPaidAllowed === true,
  };
}

export interface MirrorResult {
  upserted: number;
  removed: number;
}

/**
 * Push the browser's bill list up, and take away what it no longer names.
 *
 * Idempotent: the unique index on (user_id, source_ref) turns a repeat into an
 * update, so a tab that pushes on every change costs one round trip and never
 * grows the table.
 *
 * A bill with no amount is skipped rather than mirrored. Matching an expected
 * amount of zero would pair the bill with any charge inside its tolerance,
 * which is every tiny charge the owner makes.
 */
export async function mirrorBills(ctx: FinanceContext, bills: Bill[]): Promise<MirrorResult> {
  const usable = bills.filter((b) => b.id && b.firstDue && b.amount > 0);
  const rows = usable.map((b) => billToMirrorRow(b, ctx.userId));

  if (rows.length) {
    const { error } = await ctx.db
      .from("finance_bills")
      .upsert(rows, { onConflict: "user_id,source_ref" });
    if (error) throw new Error(error.message);
  }

  // Anything mirrored before and not named now is gone from the blob. Deleting
  // it is what stops a deleted bill still being matched and still raising a
  // "missed bill" months later.
  const keep = usable.map((b) => b.id);
  let del = ctx.db.from("finance_bills").delete().eq("user_id", ctx.userId).not("source_ref", "is", null);
  if (keep.length) del = del.not("source_ref", "in", `(${keep.map((k) => `"${k}"`).join(",")})`);
  const { data: removed, error: delError } = await del.select("id");
  if (delError) throw new Error(delError.message);

  return { upserted: rows.length, removed: (removed ?? []).length };
}

/** The mirror row ids, by the browser's bill id. */
export async function billIdsByRef(ctx: FinanceContext): Promise<Map<string, string>> {
  const { data, error } = await ctx.db
    .from("finance_bills")
    .select("id,source_ref")
    .eq("user_id", ctx.userId)
    .not("source_ref", "is", null);
  if (error) throw new Error(error.message);
  const out = new Map<string, string>();
  for (const r of data ?? []) {
    if (typeof r.source_ref === "string") out.set(r.source_ref, String(r.id));
  }
  return out;
}

/** Every payment, newest due first. `from` trims the history to one window. */
export async function listPayments(ctx: FinanceContext, from?: Day): Promise<BillPayment[]> {
  let q = ctx.db
    .from("finance_bill_payments")
    .select(PAYMENT_COLUMNS)
    .eq("user_id", ctx.userId)
    .order("due", { ascending: false });
  if (from) q = q.gte("due", from);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: PaymentRow) => toBillPayment(r)).filter((p: BillPayment) => p.billRef);
}

export interface PaymentInput {
  billRef: string;
  due: Day;
  source: PaymentSource;
  txnId?: string | null;
  amount?: number | null;
  currency?: string;
  paidOn?: Day | null;
  note?: string;
}

/**
 * Record one occurrence as paid.
 *
 * The unique index on (bill_id, due) makes this idempotent, which is what lets
 * the sync run again on the same window without writing a second payment.
 *
 * A 'transaction' payment with no txn id is refused here as well as by the
 * check constraint. Two guards because they fail differently: the constraint
 * stops bad data, this stops a confusing 500 and says which rule was broken.
 */
export async function recordPayment(
  ctx: FinanceContext,
  input: PaymentInput,
  billId?: string,
): Promise<BillPayment | null> {
  if (input.source === "transaction" && !input.txnId) {
    throw new Error("A payment from the bank must name the transaction that proves it.");
  }
  const id = billId ?? (await billIdsByRef(ctx)).get(input.billRef);
  if (!id) return null;

  const { data, error } = await ctx.db
    .from("finance_bill_payments")
    .upsert(
      {
        user_id: ctx.userId,
        bill_id: id,
        due: input.due,
        source: input.source,
        txn_id: input.txnId ?? null,
        amount: input.amount ?? null,
        currency: input.currency || "USD",
        paid_on: input.paidOn ?? null,
        note: input.note ?? "",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "bill_id,due" },
    )
    .select(PAYMENT_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return toBillPayment(data as PaymentRow);
}

export interface AutoPaidResult {
  marked: number;
  /** Bills a charge matched that are not allowed to close themselves yet. */
  awaitingConsent: string[];
}

/** The shape applyMatchedPayments needs out of the reconciliation. */
export interface MatchedPair {
  occurrence: { billId: string; due: Day; currency: string };
  txn: { id: string; date: Day; amount: number; merchantRaw: string } | null;
}

/**
 * Turn matched charges into payments.
 *
 * This is the only writer of a 'transaction' payment, and the only place in
 * the app where a bill becomes paid without a person tapping anything. Three
 * rules hold it in:
 *
 *   1. EVIDENCE OR NOTHING. A pair with no txn is skipped. The due date having
 *      passed is never a reason to mark anything — findings() reads that same
 *      case as a MISSED bill, which is the opposite conclusion, and the one
 *      the owner asked for.
 *   2. CONSENT PER BILL. `auto_paid_allowed` is off by default. Connecting a
 *      bank is permission to READ it, not permission to start closing bills,
 *      so a matched charge on a bill nobody opted in is reported back for the
 *      owner to confirm rather than acted on.
 *   3. NEVER OVERWRITE A PERSON. A 'user' payment already on the occurrence is
 *      left exactly as it is. The owner was there when they ticked it; the
 *      matcher was not.
 */
export async function applyMatchedPayments(
  ctx: FinanceContext,
  matched: MatchedPair[],
): Promise<AutoPaidResult> {
  const pairs = matched.filter((m) => m.txn !== null);
  if (!pairs.length) return { marked: 0, awaitingConsent: [] };

  const ids = [...new Set(pairs.map((m) => m.occurrence.billId))];
  const { data: billRows, error: billError } = await ctx.db
    .from("finance_bills")
    .select("id,name,auto_paid_allowed")
    .eq("user_id", ctx.userId)
    .in("id", ids);
  if (billError) throw new Error(billError.message);

  const allowed = new Map<string, boolean>();
  const names = new Map<string, string>();
  for (const r of billRows ?? []) {
    allowed.set(String(r.id), r.auto_paid_allowed === true);
    names.set(String(r.id), typeof r.name === "string" ? r.name : "a bill");
  }

  // One read of what is already settled, so a person's tick is never
  // overwritten and an unchanged match is not rewritten on every sync.
  const { data: existing, error: existingError } = await ctx.db
    .from("finance_bill_payments")
    .select("bill_id,due,source,txn_id")
    .eq("user_id", ctx.userId)
    .in("bill_id", ids);
  if (existingError) throw new Error(existingError.message);
  const settled = new Map<string, { source: string; txnId: string | null }>();
  for (const r of existing ?? []) {
    settled.set(`${r.bill_id}|${r.due}`, {
      source: String(r.source),
      txnId: typeof r.txn_id === "string" ? r.txn_id : null,
    });
  }

  const rows: Record<string, unknown>[] = [];
  const awaiting = new Set<string>();
  const now = new Date().toISOString();

  for (const m of pairs) {
    const txn = m.txn!;
    const billId = m.occurrence.billId;
    if (!allowed.has(billId)) continue;
    if (!allowed.get(billId)) {
      awaiting.add(names.get(billId) ?? "a bill");
      continue;
    }
    const was = settled.get(`${billId}|${m.occurrence.due}`);
    if (was && (was.source === "user" || was.txnId === txn.id)) continue;
    rows.push({
      user_id: ctx.userId,
      bill_id: billId,
      due: m.occurrence.due,
      source: "transaction",
      txn_id: txn.id,
      amount: txn.amount,
      currency: m.occurrence.currency,
      paid_on: txn.date,
      // The sentence the owner reads under the tick. It names the charge, so
      // the claim can be checked against a statement.
      note: `matched "${txn.merchantRaw}" — ${txn.amount.toFixed(2)} on ${txn.date}`,
      updated_at: now,
    });
  }

  if (rows.length) {
    const { error } = await ctx.db
      .from("finance_bill_payments")
      .upsert(rows, { onConflict: "bill_id,due" });
    if (error) throw new Error(error.message);
  }

  return { marked: rows.length, awaitingConsent: [...awaiting] };
}

/** Un-tick one occurrence. */
export async function removePayment(
  ctx: FinanceContext,
  billRef: string,
  due: Day,
): Promise<boolean> {
  const id = (await billIdsByRef(ctx)).get(billRef);
  if (!id) return false;
  const { error } = await ctx.db
    .from("finance_bill_payments")
    .delete()
    .eq("user_id", ctx.userId)
    .eq("bill_id", id)
    .eq("due", due);
  if (error) throw new Error(error.message);
  return true;
}
