// ---------------------------------------------------------------------------
// Personal Finance — Plaid, assembled.
//
// Thin on purpose: everything here is orchestration, and everything that could
// be a pure function lives in ./map (payload shapes) or ./webhook (signature
// checking), where it is tested offline against fixtures.
//
// One rule this file enforces and the caller must honour: `fetchTransactions`
// returns ONE page plus the new cursor, and the caller advances the stored
// cursor only after that page has been durably written. Advancing first means a
// crash loses transactions silently, and a ledger with a hole in it produces
// false "missed bill" alerts and a wrong spend figure.
// ---------------------------------------------------------------------------

import { configured, PlaidError, plaidFetch } from "./client";
import { mapAccounts, mapSync } from "./map";
import type { PlaidAccount, PlaidSyncResponse } from "./map";
import type {
  BankProvider,
  Connection,
  ProviderAccount,
  ProviderCapabilities,
  TxnPage,
} from "../types";

/**
 * What this app asks Plaid for: Transactions, in the US, and nothing else.
 *
 * `cardStatements: false` because card due dates come from Plaid's Liabilities
 * product, which this account does not ask for. Cards keep the dates the owner
 * typed. Turning it on again means requesting Liabilities from Plaid first,
 * then calling /liabilities/get here (`mapLiabilities` in ./map is ready).
 */
export const PLAID_CAPABILITIES: ProviderCapabilities = {
  cardStatements: false,
  sync: "webhook",
  consentDays: null,
  maxCallsPerDay: null,
  regions: ["US"],
};

/**
 * The Link request.
 *
 * Plaid refuses the WHOLE request (INVALID_PRODUCT) if any product in any
 * product list is not enabled for the account in every country named, optional
 * ones included. So this lists exactly what Production access was asked for.
 */
export function linkTokenRequest(userId: string, webhookUrl?: string) {
  return {
    user: { client_user_id: userId },
    client_name: "Jarvis — Personal Finance",
    // Read-only aggregation. There is no payment-initiation product here, and
    // that is a design line rather than an oversight: this app can tell you a
    // bill is due, it cannot pay it.
    products: ["transactions"],
    country_codes: ["US"],
    language: "en",
    ...(webhookUrl ? { webhook: webhookUrl } : {}),
  };
}

/** Create a Link token — the handoff that opens Plaid's own bank picker. */
export async function createLinkToken(userId: string, webhookUrl?: string): Promise<string> {
  const res = await plaidFetch("/link/token/create", linkTokenRequest(userId, webhookUrl));
  return String(res.link_token ?? "");
}

/** Swap the public token Link hands back for the long-lived access token. */
export async function exchangePublicToken(
  publicToken: string,
): Promise<{ accessToken: string; itemId: string }> {
  const res = await plaidFetch("/item/public_token/exchange", { public_token: publicToken });
  return {
    accessToken: String(res.access_token ?? ""),
    itemId: String(res.item_id ?? ""),
  };
}

export async function fetchAccounts(conn: Connection): Promise<ProviderAccount[]> {
  const res = await plaidFetch("/accounts/get", { access_token: conn.accessToken });
  return mapAccounts((res.accounts ?? []) as PlaidAccount[]);
}

export async function fetchTransactions(conn: Connection): Promise<TxnPage> {
  const res = await plaidFetch("/transactions/sync", {
    access_token: conn.accessToken,
    ...(conn.cursor ? { cursor: conn.cursor } : {}),
    count: 500,
  });
  return mapSync(res as PlaidSyncResponse);
}

/** Plaid's answers that mean the link is already over. */
const ALREADY_ENDED = new Set(["ITEM_NOT_FOUND", "INVALID_ACCESS_TOKEN"]);

/**
 * End the link at Plaid: the token stops working and the billing for it stops.
 * An item Plaid no longer knows is a success, so a retry can finish the job.
 */
export async function endConnection(conn: Connection): Promise<void> {
  try {
    await plaidFetch("/item/remove", { access_token: conn.accessToken });
  } catch (e) {
    if (e instanceof PlaidError && ALREADY_ENDED.has(e.code)) return;
    throw e;
  }
}

export const plaidProvider: BankProvider = {
  id: "plaid",
  label: "Plaid",
  capabilities: PLAID_CAPABILITIES,
  configured: () => configured(),
  fetchAccounts,
  fetchTransactions,
  endConnection,
};
