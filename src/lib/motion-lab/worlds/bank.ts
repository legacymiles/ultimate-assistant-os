// ---------------------------------------------------------------------------
// The idea bank — every concept Motion Lab has made, kept for reuse.
//
// The owner: "i do not want ideas repeated u can save them all so its easy to
// reuse when they finally are repeated." The bank is the memory that makes
// that true: `drawConcept` is handed every fingerprint in here and never draws
// one of them again until the grammar is spent, and every entry can be
// favourited and used again on a new song on purpose.
//
// Pure data + pure operations. Storage (device + account sync) is the hook's job.
// ---------------------------------------------------------------------------

import type { Concept } from "./grammar";
import { fingerprint } from "./grammar";

export interface BankEntry {
  fingerprint: string;
  concept: Concept;
  /** The song it was first made for. */
  song: string;
  firstAt: number;
  lastAt: number;
  uses: number;
  favourite?: boolean;
  /** A small JPEG data URL of a frame, for the wall. */
  thumb?: string;
}

export interface Bank {
  version: 1;
  entries: BankEntry[];
}

export const BANK_KEY = "motion-lab:bank:v1";
export const emptyBank = (): Bank => ({ version: 1, entries: [] });

export function usedSet(b: Bank): Set<string> {
  return new Set(b.entries.map((e) => e.fingerprint));
}

export function lastConcept(b: Bank): Concept | undefined {
  return [...b.entries].sort((x, y) => y.lastAt - x.lastAt)[0]?.concept;
}

/** Record that a concept was used. Adds it, or bumps its count and time. Newest first. */
export function remember(b: Bank, concept: Concept, song: string, now = Date.now(), thumb?: string): Bank {
  const fp = fingerprint(concept);
  const hit = b.entries.find((e) => e.fingerprint === fp);
  const entries = hit
    ? b.entries.map((e) => (e.fingerprint === fp ? { ...e, lastAt: now, uses: e.uses + 1, thumb: thumb ?? e.thumb } : e))
    : [{ fingerprint: fp, concept, song, firstAt: now, lastAt: now, uses: 1, thumb }, ...b.entries];
  return { version: 1, entries: entries.sort((x, y) => y.lastAt - x.lastAt) };
}

export function setThumb(b: Bank, fp: string, thumb: string): Bank {
  return { ...b, entries: b.entries.map((e) => (e.fingerprint === fp ? { ...e, thumb } : e)) };
}

export function toggleFavourite(b: Bank, fp: string): Bank {
  return { ...b, entries: b.entries.map((e) => (e.fingerprint === fp ? { ...e, favourite: !e.favourite } : e)) };
}

/** Favourites first, then newest. No duplicates by construction (keyed by fingerprint). */
export function wall(b: Bank): BankEntry[] {
  return [...b.entries].sort((x, y) => Number(!!y.favourite) - Number(!!x.favourite) || y.lastAt - x.lastAt);
}

/** Merge two copies (this device and the account), keeping the newest of each entry. */
export function mergeBanks(a: Bank, b: Bank): Bank {
  const m = new Map<string, BankEntry>();
  for (const e of [...a.entries, ...b.entries]) {
    const prev = m.get(e.fingerprint);
    if (!prev || e.lastAt > prev.lastAt) m.set(e.fingerprint, { ...e, favourite: e.favourite || prev?.favourite, thumb: e.thumb ?? prev?.thumb });
    else if (e.favourite && !prev.favourite) m.set(e.fingerprint, { ...prev, favourite: true });
  }
  return { version: 1, entries: [...m.values()].sort((x, y) => y.lastAt - x.lastAt) };
}
