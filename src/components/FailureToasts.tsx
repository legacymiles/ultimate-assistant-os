"use client";

// The way out of a failure, mounted once in the root layout.
//
// Anything that calls showFailure() gets a glass card in the bottom corner:
// what broke in plain words, and at least one real button. A failure with no
// button is a dead end, and dead ends are forbidden (AGENTS.md §9).
//
// It holds three at most, oldest first out, and a card with no action of its
// own clears itself after twelve seconds — long enough to read on a phone. A
// card WITH an action never clears itself, because closing someone's only way
// forward is the dead end this exists to prevent.

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { FAILURE_EVENT, type Failure } from "@/lib/site-errors/failure";

const HOLD_MS = 12_000;
const MAX = 3;

export function FailureToasts() {
  const [items, setItems] = useState<Failure[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const drop = useCallback((id: string) => setItems((list) => list.filter((f) => f.id !== id)), []);

  useEffect(() => {
    const onFailure = (e: Event) => {
      const failure = (e as CustomEvent<Failure>).detail;
      if (!failure?.what) return;
      setItems((list) => [...list.filter((f) => f.what !== failure.what), failure].slice(-MAX));
      if (failure.actions.length === 0) window.setTimeout(() => drop(failure.id), HOLD_MS);
    };
    window.addEventListener(FAILURE_EVENT, onFailure);
    return () => window.removeEventListener(FAILURE_EVENT, onFailure);
  }, [drop]);

  const run = useCallback(
    async (failure: Failure, index: number) => {
      const action = failure.actions[index];
      if (!action || busy) return;
      setBusy(failure.id);
      try {
        await action.run();
        drop(failure.id);
      } catch {
        // The retry failed too. Leave the card up: it is still the way out,
        // and whatever just threw reports itself through the fetch wrapper.
      } finally {
        setBusy(null);
      }
    },
    [busy, drop],
  );

  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-[9999] flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[22rem]"
    >
      <AnimatePresence initial={false}>
        {items.map((failure) => (
          <motion.div
            key={failure.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 340, damping: 34 }}
            className="pointer-events-auto overflow-hidden rounded-2xl border border-white/15 bg-black/70 text-white shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-start gap-3 p-4">
              <span aria-hidden className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-400 shadow-[0_0_12px_2px_rgba(251,113,133,0.7)]" />
              <p className="min-w-0 flex-1 text-[15px] leading-snug">{failure.what}</p>
              <button
                type="button"
                onClick={() => drop(failure.id)}
                aria-label="Close"
                className="-m-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl text-white/60 transition hover:bg-white/10 hover:text-white"
              >
                ×
              </button>
            </div>
            {failure.actions.length > 0 && (
              <div className="flex gap-2 border-t border-white/10 px-4 py-3">
                {failure.actions.map((action, i) => (
                  <button
                    key={action.label}
                    type="button"
                    disabled={busy === failure.id}
                    onClick={() => void run(failure, i)}
                    className="min-h-[44px] flex-1 rounded-xl bg-white/15 px-4 text-[15px] font-medium transition hover:bg-white/25 disabled:opacity-50"
                  >
                    {busy === failure.id ? "Working…" : action.label}
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
