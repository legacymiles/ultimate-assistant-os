// ---------------------------------------------------------------------------
// Personal Finance — SimpleFIN, assembled.
//
// Unlike Plaid, SimpleFIN serves accounts AND their transactions from a single
// GET /accounts. That shapes this file in two ways:
//
//   · ONE SNAPSHOT PER SYNC. `syncConnection` calls fetchAccounts() and then
//     fetchTransactions(). Done naively that is two HTTP calls out of a daily
//     budget of 24, and — the real problem — two different snapshots, so a
//     transaction could arrive referring to an account the first call never
//     mentioned. A short-lived memo makes one sync read one payload.
//   · THERE IS NO CURSOR. The Bridge pages by DATE, not by cursor, so the
//     stored cursor here is "the unix second I last read up to". Each sync
//     re-reads the last few days on top of that (see OVERLAP_DAYS), because a
//     charge can post with a date earlier than the day it appears, and a charge
//     never seen is a bill wrongly reported missed.
//
// `cardStatements: false` is the honest answer: SimpleFIN publishes no
// statement or due dates, so `fetchCardTerms` is deliberately absent and every
// card keeps the dates the owner typed.
// ---------------------------------------------------------------------------

import {
  MAX_CALLS_PER_DAY,
  MAX_WINDOW_DAYS,
  OVERLAP_DAYS,
  REQUEST_WINDOW_DAYS,
  configured,
  fetchAccountSet,
} from "./client";
import { errorsOf, mapAccounts, mapTransactions } from "./map";
import type { SimpleFinAccount, SimpleFinSet } from "./map";
import type {
  BankProvider,
  Connection,
  ProviderAccount,
  ProviderCapabilities,
  TxnPage,
} from "../types";

export const SIMPLEFIN_CAPABILITIES: ProviderCapabilities = {
  // SimpleFIN publishes no statement or due dates. See the note above.
  cardStatements: false,
  sync: "poll",
  // The access URL does not expire on a timer; it is revoked at the Bridge.
  consentDays: null,
  maxCallsPerDay: MAX_CALLS_PER_DAY,
  regions: ["US", "CA"],
};

/**
 * One payload per sync, briefly.
 *
 * Keyed by the access URL so two connections never share a snapshot. The TTL is
 * far shorter than the Bridge's own daily refresh, so this can only ever serve
 * the second half of one sync — it is not a data cache and must not become one.
 */
const SNAPSHOT_TTL_MS = 60_000;
const snapshots = new Map<string, { at: number; set: SimpleFinSet; plan: WindowPlan }>();

/** Drop a connection's snapshot — call after re-linking, or in a test. */
export function clearSnapshot(accessUrl?: string): void {
  if (!accessUrl) {
    snapshots.clear();
    return;
  }
  for (const key of [...snapshots.keys()]) {
    if (key.startsWith(`${accessUrl}|`)) snapshots.delete(key);
  }
}

/**
 * What to ask for next, from the stored cursor.
 *
 * The Bridge pages by DATE, so this stands in for a cursor, and it has to do
 * two different jobs with one string:
 *
 *   · CATCH UP. Read from where we left off to now, starting a few days early
 *     (OVERLAP_DAYS) because a charge can post with a date earlier than the day
 *     it appears. A charge never seen is a bill wrongly reported missed.
 *   · BACK-FILL. On a new connection, walk backwards to MAX_WINDOW_DAYS so the
 *     owner sees last month's payments on day one rather than day thirty.
 *
 * Hence the cursor is "upTo:backTo" in unix seconds — how far forward we have
 * read, and how far back. A bare number from an older build still parses, and
 * is read as "forward only, back-fill already done".
 *
 * Every window is clamped to REQUEST_WINDOW_DAYS, so a connection left unsynced
 * for months pages forward in allowed steps instead of making one request the
 * Bridge warns about.
 */
export interface WindowPlan {
  startDate: number;
  endDate: number;
  cursor: string;
  hasMore: boolean;
}

export function planWindow(cursor: string | null, now: Date = new Date()): WindowPlan {
  const nowS = Math.floor(now.getTime() / 1000);
  const floor = nowS - MAX_WINDOW_DAYS * 86400;
  const span = REQUEST_WINDOW_DAYS * 86400;

  const raw = (cursor ?? "").trim();
  const [upToRaw, backToRaw] = raw.split(":");
  const upTo = Number(upToRaw);
  const hasUpTo = Number.isFinite(upTo) && upTo > 0;
  // A bare number predates back-filling, so treat its back-fill as finished
  // rather than re-reading 90 days for every existing connection.
  const backTo = Number(backToRaw);
  const hasBackTo = Number.isFinite(backTo) && backTo > 0;

  if (!hasUpTo) {
    // First sync: the most recent window, newest data first so the tab is
    // useful immediately, then back-fill on later pages.
    const startDate = Math.max(nowS - span, floor);
    return {
      startDate,
      endDate: nowS,
      cursor: `${nowS}:${startDate}`,
      hasMore: startDate > floor,
    };
  }

  if (hasBackTo && backTo > floor) {
    // Still walking backwards. The one-second overlap at `backTo` is harmless:
    // every write is an upsert on the provider's own transaction id.
    const startDate = Math.max(backTo - span, floor);
    return {
      startDate,
      endDate: backTo,
      cursor: `${upTo}:${startDate}`,
      hasMore: startDate > floor,
    };
  }

  // Caught up on history; now read forward from where we stopped.
  const startDate = Math.max(upTo - OVERLAP_DAYS * 86400, floor);
  const endDate = Math.min(startDate + span, nowS);
  return {
    startDate,
    endDate,
    cursor: `${endDate}:${floor}`,
    hasMore: endDate < nowS,
  };
}

async function snapshotFor(
  conn: Connection,
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<{ set: SimpleFinSet; plan: WindowPlan }> {
  const plan = planWindow(conn.cursor, now);
  // Keyed by window as well as URL: paging asks for a DIFFERENT window with the
  // same access URL, and serving page two from page one's snapshot would loop
  // forever on the same rows.
  const key = `${conn.accessToken}|${plan.startDate}|${plan.endDate}`;
  const hit = snapshots.get(key);
  if (hit && now.getTime() - hit.at < SNAPSHOT_TTL_MS) {
    return { set: hit.set, plan: hit.plan };
  }
  const set = (await fetchAccountSet(
    { accessUrl: conn.accessToken },
    { startDate: plan.startDate, endDate: plan.endDate },
    fetchImpl,
  )) as SimpleFinSet;
  snapshots.set(key, { at: now.getTime(), set, plan });
  return { set, plan };
}

export async function fetchAccounts(
  conn: Connection,
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<ProviderAccount[]> {
  const { set } = await snapshotFor(conn, now, fetchImpl);
  return mapAccounts((set.accounts ?? []) as SimpleFinAccount[]);
}

/**
 * One window of transactions.
 *
 * `hasMore` is true while there is still history to back-fill or catching up
 * to do; `syncConnection` then calls again with the new cursor. `removed` is
 * always empty because SimpleFIN cannot tell us a transaction disappeared —
 * which is a real gap, and the reason a payment is only auto-matched off a
 * POSTED charge.
 */
export async function fetchTransactions(
  conn: Connection,
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<TxnPage> {
  const { set, plan } = await snapshotFor(conn, now, fetchImpl);
  return {
    added: mapTransactions(set),
    modified: [],
    removed: [],
    cursor: plan.cursor,
    hasMore: plan.hasMore,
  };
}

/** Partial failures the Bridge reported — one bank of several failing. */
export async function fetchProblems(
  conn: Connection,
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const { set } = await snapshotFor(conn, now, fetchImpl);
  return errorsOf(set);
}

export const simplefinProvider: BankProvider = {
  id: "simplefin",
  label: "SimpleFIN Bridge",
  capabilities: SIMPLEFIN_CAPABILITIES,
  configured: () => configured(),
  fetchAccounts,
  fetchTransactions,
  // fetchCardTerms is intentionally absent: see cardStatements above.
};
