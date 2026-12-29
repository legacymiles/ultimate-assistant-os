// ---------------------------------------------------------------------------
// The session's resale reads, shared by the flip finder and the flip sheet:
// an AI estimate (always shown as one, with its range) or, when there is none,
// the sold-listing links alone — plus a price the owner typed from real comps,
// which always beats the estimate. Kept in sessionStorage, never synced: an
// estimate is not a fact and is not saved as one.
// ---------------------------------------------------------------------------

import type { Resale } from "./resale";

export interface ResaleRead {
  title: string;
  resale: Resale | null;
  /** Sold-listing links (from the estimate, or alone when there is none). */
  checks: { name: string; url: string }[];
  /** Why there is no estimate, in plain words. */
  why: string | null;
  /** A sold price the owner typed. */
  typed: number | null;
  at: string;
}

export const RESALE_STORE_KEY = "deal-scout:resale:v1";

export function resaleKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
}

type Store = Pick<Storage, "getItem" | "setItem">;

const isRead = (v: unknown): v is ResaleRead => {
  const r = v as ResaleRead | null;
  return !!r && typeof r.title === "string" && Array.isArray(r.checks);
};

export function readResales(store: Store | null): Record<string, ResaleRead> {
  if (!store) return {};
  try {
    const raw = JSON.parse(store.getItem(RESALE_STORE_KEY) ?? "{}") as Record<string, unknown>;
    const out: Record<string, ResaleRead> = {};
    for (const [k, v] of Object.entries(raw ?? {})) if (isRead(v)) out[k] = v;
    return out;
  } catch {
    // A broken cache only means the estimates are asked for again.
    return {};
  }
}

/** Save one read; keeps the newest 200 so the session store never fills. */
export function writeResale(store: Store | null, all: Record<string, ResaleRead>, read: ResaleRead): Record<string, ResaleRead> {
  const next = { ...all, [resaleKey(read.title)]: read };
  const keys = Object.keys(next);
  if (keys.length > 200) {
    keys
      .sort((a, b) => next[a].at.localeCompare(next[b].at))
      .slice(0, keys.length - 200)
      .forEach((k) => delete next[k]);
  }
  try {
    store?.setItem(RESALE_STORE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the read still lives in memory for this page.
  }
  return next;
}

export function sessionStore(): Store | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}
