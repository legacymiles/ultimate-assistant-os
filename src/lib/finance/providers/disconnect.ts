// ---------------------------------------------------------------------------
// Personal Finance — letting go of a bank.
//
// The consent panel promises "you can disconnect it here at any time", and the
// privacy policy promises that disconnecting deletes what was read. This is
// the one place that keeps both promises.
//
// THE ORDER MATTERS, for the same reason it does in ./sync:
//
//   1. The provider first. Plaid bills for as long as an access token is
//      valid, and the stored token is the only way to cancel it. Deleting our
//      copy first and failing at Plaid would leave a live link nobody here can
//      end. So a provider that cannot be reached stops the whole thing, with
//      every row still in place and the same button ready to press again.
//   2. Bills the bank marked paid. They stay paid, but they stop pointing at a
//      charge that is about to be deleted (a 'transaction' payment without its
//      txn is refused by finance_bill_payments_evidence, so skipping this step
//      makes step 4 fail).
//   3. Alerts about those accounts, whose text quotes merchants and amounts.
//   4. The connection. Its accounts and transactions go with it (on delete
//      cascade).
//
// Every step is safe to repeat, so a failure part way is finished by a retry.
// ---------------------------------------------------------------------------

import type { BankProvider, Connection } from "./types";

export interface DisconnectStore {
  /** Keep bank-confirmed bills paid, without the charge that proved it. */
  releasePayments(connectionId: string): Promise<void>;
  /** Delete the alerts raised about this connection's accounts. */
  deleteAlerts(connectionId: string): Promise<void>;
  /** Delete the connection, and with it the token, accounts and transactions. */
  deleteConnection(connectionId: string): Promise<void>;
}

/**
 * Whether the link is over on the provider's side too.
 *   "ended"   — the provider confirmed it, or no longer knows the connection
 *   "by-hand" — only the owner can end it there; the message says where
 */
export type ProviderSide = "ended" | "by-hand";

/**
 * @param conn null when the stored token can no longer be read, so the
 *   provider cannot be asked. Our own copy is still deleted: refusing would
 *   trap bank data here for ever over a key that is gone.
 */
export async function disconnectBank(
  provider: BankProvider | null,
  conn: Connection | null,
  connectionId: string,
  store: DisconnectStore,
): Promise<ProviderSide> {
  let side: ProviderSide = "by-hand";
  if (provider?.endConnection && conn) {
    await provider.endConnection(conn);
    side = "ended";
  }
  await store.releasePayments(connectionId);
  await store.deleteAlerts(connectionId);
  await store.deleteConnection(connectionId);
  return side;
}

/** What to tell the owner afterwards, in their words. */
export function disconnectMessage(providerId: string, bank: string, side: ProviderSide): string {
  const name = bank.trim() || "Your bank";
  const done = `${name} is disconnected. Its saved access, accounts and transactions are deleted. Bills already marked paid stay paid.`;
  if (side === "ended") return done;
  if (providerId === "simplefin") {
    return `${done} SimpleFIN still has its own link to your bank, so remove it in your SimpleFIN account too.`;
  }
  return `${done} Plaid could not be told, so check my.plaid.com and remove it there too.`;
}
