"use client";

// ---------------------------------------------------------------------------
// The Deal Scout board as a hook: every change saves and syncs at once, and
// returns an undo for the toast. The live sources list (seed + the owner's
// edits) is derived here so every screen reads the same one.
// ---------------------------------------------------------------------------

import { useCallback, useMemo, useState } from "react";
import { useRemotePull } from "@/lib/sync/useSync";
import type { DealBoard } from "./board";
import { mergeSources } from "./sources";
import { SEED_SOURCES } from "./sourcesSeed";
import { KEY, loadDealBoard, saveDealBoard } from "./store";

export function useDealBoard() {
  const [board, setBoard] = useState<DealBoard>(() => loadDealBoard());
  useRemotePull(KEY, () => setBoard(loadDealBoard()));

  /** Apply a change, save it, and hand back a function that puts the old board back. */
  const change = useCallback((fn: (b: DealBoard) => DealBoard): (() => void) => {
    let before: DealBoard | null = null;
    setBoard((b) => {
      before = b;
      const next = fn(b);
      saveDealBoard(next);
      return next;
    });
    return () => {
      if (!before) return;
      const old = before;
      setBoard(() => {
        saveDealBoard(old);
        return old;
      });
    };
  }, []);

  const sources = useMemo(() => mergeSources(SEED_SOURCES, board.sources), [board.sources]);

  return { board, change, sources };
}
