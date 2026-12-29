"use client";

// What this device remembers about each watch beyond the synced board: the
// trace of new rows per check and the rows the last check brought back, so the
// receiver can show them without searching again. The board (synced) keeps
// the seen list, the new count and when it was checked; this is only a view.

import { useCallback, useState } from "react";
import type { SweepRow } from "@/lib/money-deals/sweep";
import { pushTrace } from "@/lib/money-deals/watch";

const KEY = "money-deals:watch-cache:v1";
const MAX_ROWS = 25;

export interface WatchCacheEntry {
  trace: number[];
  rows: SweepRow[];
  /** Keys of the rows that were new at the last check (cleared by Mark all seen). */
  fresh: string[];
  searched: number;
  partial: boolean;
}

type Cache = Record<string, WatchCacheEntry>;

function read(): Cache {
  try {
    const raw = window.localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : {};
    return v && typeof v === "object" ? (v as Cache) : {};
  } catch {
    // A broken or blocked localStorage only loses the trace; the board is untouched.
    return {};
  }
}

function write(c: Cache): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // Storage full or blocked: the trace stays in memory for this visit, which is all it is for.
  }
}

export function useWatchCache() {
  const [cache, setCache] = useState<Cache>(() => (typeof window === "undefined" ? {} : read()));

  const record = useCallback((id: string, rows: SweepRow[], freshKeys: string[], searched: number, partial: boolean) => {
    setCache((c) => {
      const next: Cache = {
        ...c,
        [id]: { trace: pushTrace(c[id]?.trace, freshKeys.length), rows: rows.slice(0, MAX_ROWS), fresh: freshKeys, searched, partial },
      };
      write(next);
      return next;
    });
  }, []);

  const clearFresh = useCallback((id: string) => {
    setCache((c) => {
      if (!c[id]) return c;
      const next = { ...c, [id]: { ...c[id], fresh: [] } };
      write(next);
      return next;
    });
  }, []);

  return { cache, record, clearFresh };
}
