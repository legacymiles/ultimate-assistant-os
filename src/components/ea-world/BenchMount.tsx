"use client";

// The Bench, wired to the same store the Vault writes.
//
// It loads the vault itself rather than being handed it. Two studios reading
// one localStorage key is not a duplication problem — the read is synchronous
// and costs nothing — and it keeps the shell free of the data model, which is
// what lets the next studio be added without touching anything here.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { reconcile } from "@/lib/sync/appState";
import { EA_WORLD_KEY, loadRaw, resolve, save, setDraft, toggleDraft } from "@/lib/ea-world/store";
import { emptyDraft, type EaWorldStore } from "@/lib/ea-world/types";
import type { StudioId } from "@/lib/ea-world/studios";
import { BenchStudio } from "./Bench";

export function BenchMount({ onGo }: { onGo: (s: StudioId) => void }) {
  const [raw, setRaw] = useState<EaWorldStore | null>(null);
  // Declared here, above the loader that seeds it: the write path below
  // reads it, and so does the effect that fills it.
  const rawRef = useRef<EaWorldStore | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      await reconcile(EA_WORLD_KEY);
      if (!alive) return;
      const loaded = loadRaw();
      rawRef.current = loaded;
      setRaw(loaded);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const vault = useMemo(() => (raw ? resolve(raw) : null), [raw]);

  // A function of the current store, not a finished one — see VaultStudio for
  // why. Removing two drafted rows quickly is the same hazard.
  const write = useCallback((update: (prev: EaWorldStore) => EaWorldStore) => {
    const current = rawRef.current;
    if (!current) return;
    const next = update(current);
    rawRef.current = next;
    setRaw(next);
    save(next);
  }, []);

  if (!raw || !vault) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center text-[12px] text-ink-faint">
        Opening the bench…
      </div>
    );
  }

  return (
    <BenchStudio
      draft={raw.draft}
      features={vault.features}
      bots={vault.bots}
      ideas={vault.ideas}
      onGoal={(goal) => write((s0) => setDraft(s0, { ...s0.draft, goal }))}
      onDrop={(kind, id) => write((s0) => toggleDraft(s0, kind, id))}
      onClear={() => write((s0) => setDraft(s0, { ...emptyDraft(), goal: s0.draft.goal }))}
      onGoVault={() => onGo("vault")}
    />
  );
}
