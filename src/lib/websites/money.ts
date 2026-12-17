// ---------------------------------------------------------------------------
// Websites ← Money Agent Studio.
//
// The addresses the owner typed into an agent: the campaign page it clips for,
// the content that campaign wants clipped, and the channels or long videos a
// clipper takes from. An item's own sourceUrl is left out on purpose — one per
// clip, it is the work, not a place the owner saved.
// ---------------------------------------------------------------------------

import { loadBoard } from "@/lib/money-agents/store";
import type { Board } from "@/lib/money-agents/types";
import type { MoneySourceItem } from "./collect";

/** Pure: every address saved on any money agent. */
export function moneySourcesFrom(board: Board | null | undefined): MoneySourceItem[] {
  const out: MoneySourceItem[] = [];
  for (const a of board?.agents ?? []) {
    const add = (url: string | undefined, what: string, key: string) => {
      if (!url) return;
      out.push({ id: `${a.id}:${key}`, url, agent: a.name || "A money agent", what, at: a.updatedAt });
    };
    add(a.campaign?.url, "Campaign", "campaign");
    (a.campaign?.contentUrls ?? []).forEach((u, i) => add(u, "Campaign content", `content-${i}`));
    (a.sources ?? []).forEach((u, i) => add(u, "Clips from", `source-${i}`));
  }
  return out;
}

/** The same, read off this browser's store. Safe before hydration. */
export function moneySources(): MoneySourceItem[] {
  if (typeof window === "undefined") return [];
  try {
    return moneySourcesFrom(loadBoard());
  } catch {
    return [];
  }
}
