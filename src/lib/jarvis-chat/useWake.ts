"use client";

// ---------------------------------------------------------------------------
// The wake itself: one probe a tab, on arrival.
//
// Deliberately a module singleton rather than a hook's own state. Five panes
// mounting five copies of this would be five probes of the owner's PC on every
// page load, and the whole reason the wake exists is that nobody should wait
// for that question to be answered twice.
//
// Nothing here decides what the answer MEANS — that is wake.ts, which is pure
// and tested. This file only asks, caches, and tells whoever is listening.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { planBrainReady, planBrainWhy, probe } from "@/lib/new-jarvis/bridge";
import { ASLEEP, isStale, type WakeState } from "./wake";

let state: WakeState = ASLEEP;
let answeredAt = 0;
let inFlight: Promise<WakeState> | null = null;
const listeners = new Set<(s: WakeState) => void>();

/** A probe that cannot hang the page it woke up on. */
const PROBE_MS = 7_000;

async function askCloud(): Promise<boolean | null> {
  try {
    const res = await fetch("/api/jarvis-brain", { cache: "no-store", signal: AbortSignal.timeout(PROBE_MS) });
    if (res.ok) return Boolean(((await res.json()) as { ready?: unknown }).ready);
    // 503 is the route's own "no provider configured". Anything else — a 401
    // on a page that is not the owner's, a proxy, an outage — means we cannot
    // tell, and guessing "no" would put a wrong warning on their screen.
    return res.status === 503 ? false : null;
  } catch {
    return null;
  }
}

async function ask(): Promise<WakeState> {
  const [health, cloud] = await Promise.all([
    probe(AbortSignal.timeout(PROBE_MS)).catch(() => null),
    askCloud(),
  ]);
  const next: WakeState = {
    // Only claim to know once both questions came back with a real answer.
    probed: cloud !== null,
    // The agent being up is not the same as its Claude being able to think — see
    // planBrainReady. Asking the looser question is what kept this wake silent
    // on the one turn it existed to warn about.
    plan: planBrainReady(health),
    cloud: cloud === true,
    ...(planBrainWhy(health) ? { planProblem: planBrainWhy(health) } : {}),
  };
  state = next;
  answeredAt = Date.now();
  for (const l of listeners) l(next);
  return next;
}

/** Wake now, or hand back the answer already in hand. */
export function wakeNow(force = false): Promise<WakeState> {
  if (!force && answeredAt && !isStale(answeredAt)) return Promise.resolve(state);
  if (!inFlight) inFlight = ask().finally(() => (inFlight = null));
  return inFlight;
}

/** What the wake found, for a pane that wants to say so. */
export function useWake(): WakeState & { refresh: () => void } {
  const [local, setLocal] = useState<WakeState>(state);
  useEffect(() => {
    listeners.add(setLocal);
    void wakeNow();
    return () => {
      listeners.delete(setLocal);
    };
  }, []);
  return { ...local, refresh: () => void wakeNow(true) };
}
