// ---------------------------------------------------------------------------
// Websites ← Trading Studio.
//
// The outside trading tools Trading Studio runs. They ship with the hub rather
// than being typed in, but the owner asked for them in the library. Only the
// project pages: the localhost addresses answer on the PC alone, so a link to
// one from the phone would open nothing.
// ---------------------------------------------------------------------------

import { TERMINALS } from "@/lib/ea-replay/terminals";
import type { TradingSourceItem } from "./collect";

export function tradingSources(): TradingSourceItem[] {
  return TERMINALS.map((t) => ({ id: t.id, url: t.repo, name: t.name }));
}
