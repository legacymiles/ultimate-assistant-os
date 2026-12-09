// ---------------------------------------------------------------------------
// Personal Finance — SimpleFIN payloads into our shapes. Pure, tested offline
// against a fixture captured from the live demo org.
//
// Three things here are not obvious, and each is a bug if you get it wrong:
//
//   1. THE SIGN IS INVERTED. SimpleFIN sends money leaving the account as a
//      NEGATIVE amount ("-40.00" for buying bait). `Txn.amount` in this app is
//      documented "Positive = money out", and Plaid already matches that, so
//      every amount is negated here. Pass them through and no bill ever matches
//      its payment, because the matcher compares against a positive expected
//      amount — and deposits would start looking like bill payments.
//   2. AMOUNTS ARE DECIMAL STRINGS. They are parsed and rounded to cents once,
//      here, rather than being handed to arithmetic as floats elsewhere.
//   3. THE ERROR KEY IS `errlist`, NOT `errors`. The Bridge's own developer
//      guide says "errors array"; the live API sends `errlist`. Reading the
//      documented name silently swallows every partial failure, which is the
//      case that matters most: one bank of four failing to refresh.
//
// What SimpleFIN does NOT give us, stated rather than guessed: no account type,
// no account mask, and no credit-card statement dates. So `cardStatements` is
// false for this provider and `datesSource` stays "typed" on every account.
// Holdings (it can return investment positions) are out of this feature's
// scope and are ignored.
// ---------------------------------------------------------------------------

import { normalizeMerchant } from "@/lib/finance/merchant";
import type { Day } from "@/lib/finance/types";
import type { ProviderAccount, ProviderTxn } from "../types";

const FALLBACK_CURRENCY = "USD";

export interface SimpleFinTxn {
  id: string;
  posted?: number | null;
  transacted_at?: number | null;
  amount: string | number;
  description?: string | null;
  payee?: string | null;
  memo?: string | null;
  pending?: boolean | null;
}

export interface SimpleFinAccount {
  id: string;
  name?: string | null;
  currency?: string | null;
  balance?: string | number | null;
  "available-balance"?: string | number | null;
  "balance-date"?: number | null;
  org?: { domain?: string | null; name?: string | null; id?: string | null } | null;
  transactions?: SimpleFinTxn[] | null;
  conn_id?: string | null;
}

export interface SimpleFinSet {
  accounts?: SimpleFinAccount[] | null;
  /** The live API's name for the partial-failure list. NOT `errors`. */
  errlist?: unknown;
  errors?: unknown;
  "x-api-message"?: unknown;
}

/**
 * A decimal string to a number of currency units, rounded to cents.
 *
 * Returns null rather than NaN for anything unparseable, so a single malformed
 * row cannot poison a balance or a total with NaN.
 */
export function money(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

/**
 * Unix seconds to a calendar day, in UTC.
 *
 * UTC on purpose: a posting date must not change depending on which machine
 * rendered it, and a server in one zone writing a different day from the
 * browser in another is how an occurrence gets matched to the wrong month.
 */
export function dayOf(unixSeconds: number | null | undefined): Day | null {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) return null;
  const d = new Date(unixSeconds * 1000);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/** Words that mean a card rather than a bank account, checked case-free. */
const CARD_WORDS = /\b(credit|card|visa|mastercard|amex|american express|discover)\b/i;

/**
 * Guess whether this is a card or a bank account.
 *
 * SimpleFIN publishes no type at all, so this IS a guess, and it is allowed to
 * be one only because nothing dangerous hangs off it here: this provider
 * publishes no statement dates either way, so a misread account still has the
 * owner type its due date in by hand. It only decides whether the balance is
 * shown as money held or money owed, and whether spend counts by default.
 */
export function guessType(name: string): "depository" | "credit" {
  return CARD_WORDS.test(name) ? "credit" : "depository";
}

export function mapAccount(a: SimpleFinAccount): ProviderAccount | null {
  if (!a?.id) return null;
  const name = (a.name ?? "").trim() || a.id;
  const type = guessType(name);
  return {
    providerAccountId: a.id,
    name,
    // SimpleFIN publishes no account number, so there is nothing to mask. The
    // UI shows the institution instead; inventing "••1234" would be a lie.
    mask: null,
    type,
    currency: (a.currency ?? FALLBACK_CURRENCY) || FALLBACK_CURRENCY,
    // Same rule as Plaid: card spending counts, current accounts are opt-in.
    countInSpend: type === "credit",
    balanceCurrent: money(a.balance),
    creditLimit: null,
    // SimpleFIN has no statement data. Saying "typed" is what makes the card
    // panel ask for the due date rather than invent one.
    datesSource: "typed",
    statementNextClosingEstimated: false,
  };
}

export function mapAccounts(accounts: SimpleFinAccount[]): ProviderAccount[] {
  return accounts.map(mapAccount).filter((a): a is ProviderAccount => a !== null);
}

export function mapTxn(
  t: SimpleFinTxn,
  accountId: string,
  currency: string,
): ProviderTxn | null {
  if (!t?.id) return null;
  const amount = money(t.amount);
  if (amount === null) return null;

  // A pending row can arrive with no `posted` date — the demo org sends
  // posted: 0 — so fall back to when it was transacted. A row with neither is
  // dropped: a transaction with no date cannot be matched to an occurrence,
  // and defaulting it to today would match it to the wrong month.
  const date = dayOf(t.posted) ?? dayOf(t.transacted_at);
  if (!date) return null;

  // `payee` is the clean name, `description` the raw one. Prefer the payee for
  // the same reason Plaid's mapper prefers merchant_name: "Duke Energy"
  // matches a bill, "DUKE ENERGY 800-555 OH" does not.
  const raw = (t.payee ?? "").trim() || (t.description ?? "").trim() || (t.memo ?? "").trim();

  return {
    providerTxnId: t.id,
    providerAccountId: accountId,
    date,
    // See rule 1 at the top of this file. This single minus sign is the
    // difference between bills matching and nothing ever matching.
    amount: -amount,
    currency,
    merchantRaw: raw,
    merchantNorm: normalizeMerchant(raw),
    pending: t.pending === true,
    // SimpleFIN does not link a posted row to the pending row it replaced, so
    // there is nothing honest to put here. `fold` collapses the pair on
    // (amount, merchant, date) instead.
    pendingTxnId: null,
    removedAt: null,
    // No category is published. Left null rather than guessed, because the
    // transfer rule reads this field and a wrong category hides real spending.
    category: null,
  };
}

/** Every transaction in the set, flattened, with its account's currency. */
export function mapTransactions(set: SimpleFinSet): ProviderTxn[] {
  const out: ProviderTxn[] = [];
  for (const a of set.accounts ?? []) {
    if (!a?.id) continue;
    const currency = (a.currency ?? FALLBACK_CURRENCY) || FALLBACK_CURRENCY;
    for (const t of a.transactions ?? []) {
      const mapped = mapTxn(t, a.id, currency);
      if (mapped) out.push(mapped);
    }
  }
  return out;
}

/**
 * The partial failures the Bridge reported, in words.
 *
 * Both key names are read because the guide and the live API disagree (rule 3).
 * These are NOT fatal — a set can carry three good banks and one that failed to
 * refresh — so they are surfaced for the owner to see rather than thrown.
 */
export function errorsOf(set: SimpleFinSet): string[] {
  const out: string[] = [];
  for (const source of [set.errlist, set.errors]) {
    if (Array.isArray(source)) {
      for (const e of source) {
        const s = typeof e === "string" ? e.trim() : JSON.stringify(e);
        if (s && !out.includes(s)) out.push(s);
      }
    }
  }
  return out;
}
