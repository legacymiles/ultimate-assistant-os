// ---------------------------------------------------------------------------
// Bills, server side — payment rows ↔ the domain type.
//
// Pure translation so it is unit tested, same reasoning as
// lib/finance/server/rows.ts. The rule that file states is the one that bites
// here too: PostgREST serialises numeric columns as STRINGS, so `"89.99" > 50`
// is false and an amount that never goes through num() will one day be
// compared against a number and quietly disagree.
//
// The join shape matters as well. The query asks for `finance_bills!inner(
// source_ref)`, and PostgREST returns that either as an object or, when it
// decides the relationship is to-many, as a single-element array. Both are
// handled, because the difference depends on indexes it can see and not on
// anything this code controls.
// ---------------------------------------------------------------------------

import type { BillPayment } from "../types";

export type PaymentRow = Record<string, unknown>;

function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);
const strOrNull = (v: unknown): string | null =>
  typeof v === "string" && v !== "" ? v : null;

/** The joined bill's source_ref, whichever shape PostgREST chose. */
export function refOf(joined: unknown): string {
  if (Array.isArray(joined)) return refOf(joined[0]);
  if (joined && typeof joined === "object") {
    return str((joined as Record<string, unknown>).source_ref);
  }
  return "";
}

export function toBillPayment(r: PaymentRow): BillPayment {
  // Anything that is not the one evidence-bearing value is a person's tick.
  // Defaulting the other way would let a corrupt row claim bank proof.
  const source = r.source === "transaction" ? "transaction" : "user";
  return {
    id: str(r.id),
    billRef: str(r.bill_ref) || refOf(r.finance_bills),
    due: str(r.due),
    source,
    txnId: strOrNull(r.txn_id),
    amount: num(r.amount),
    currency: str(r.currency, "USD"),
    paidOn: strOrNull(r.paid_on),
    paidAt: str(r.paid_at),
    note: str(r.note),
  };
}
