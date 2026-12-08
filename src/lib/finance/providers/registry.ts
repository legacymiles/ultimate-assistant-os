// ---------------------------------------------------------------------------
// Personal Finance — which provider drives a stored connection.
//
// This exists because the sync route used to name Plaid directly, which meant
// a SimpleFIN connection was saved, listed in the UI, and then silently SKIPPED
// every sync: `c.provider !== "plaid"` simply walked past it. A connection that
// looks linked and never updates is the worst of the available failures,
// because the ledger just stays empty and nothing says why.
//
// Adding a provider is now one entry here. A connection naming a provider that
// is not in this map is reported, not ignored.
// ---------------------------------------------------------------------------

import { plaidProvider } from "./plaid";
import { simplefinProvider } from "./simplefin";
import type { BankProvider } from "./types";

export const PROVIDERS: Record<string, BankProvider> = {
  plaid: plaidProvider,
  simplefin: simplefinProvider,
};

/** The provider for a stored connection's `provider` column, or null. */
export function providerFor(id: string): BankProvider | null {
  return PROVIDERS[id] ?? null;
}

/** Every provider that could be offered, with why it can or cannot be used. */
export function providerStatuses(): {
  id: string;
  label: string;
  ok: boolean;
  reason: string;
}[] {
  return Object.values(PROVIDERS).map((p) => {
    const c = p.configured();
    return { id: p.id, label: p.label, ok: c.ok, reason: c.reason };
  });
}
