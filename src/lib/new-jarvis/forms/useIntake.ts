"use client";

// ---------------------------------------------------------------------------
// The intake queue, as the page and the chat tool both see it.
//
// One store, two writers, which is why this is a module and not component
// state: the chat's `profile_propose` runs in NewJarvis (that is where the hub
// tools are dispatched) and the cards are drawn in the Forms tab. Passing a
// setter down through the shell would work and would also be a second place
// where "is there anything waiting?" is decided. A tiny subscriber list keeps
// one answer.
//
// Writes go through `saveSynced`, so a detail proposed on the laptop is waiting
// on the phone too. Keeping is a Profiles write, and Profiles owns that — the
// hook is handed `apply` rather than reaching for the store itself, so there is
// still exactly one writer of the owner's record.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { loadLocal, saveSynced } from "@/lib/sync/appState";
import {
  INTAKE_KEY,
  addFacts,
  changesFor,
  emptyIntake,
  forget,
  keptLine,
  pendingFacts,
  readIntake,
  settle,
  type IntakeFact,
  type IntakeStore,
  type NewFact,
} from "./intake";
import { applyChanges, newId } from "@/lib/profiles/changes";
import { clearFromRecord } from "@/lib/profiles/recordLink";
import { getRecord, saveRecord } from "@/lib/jarvis/record/store";
import { seedProfiles } from "@/lib/profiles/seed";
import { hueOf, whereLabel } from "@/lib/profiles/tree";
import { STORE_KEY as PROFILES_KEY } from "@/lib/profiles/useProfiles";
import { PROFILES_EXTERNAL_CHANGE } from "@/lib/identity/sync";
import type { LogEntry, ProfilesData, RecordUndo } from "@/lib/profiles/types";

const listeners = new Set<(s: IntakeStore) => void>();

/**
 * Write a kept detail onto the Profiles board.
 *
 * Not through `useProfiles` on purpose: that hook carries the whole Profiles
 * page with it — a Recall mirror, an identity sync and a Dashboard write on a
 * timer after every change — and mounting all of that to add one row to a card
 * is a side effect nobody asked for. Instead this follows the contract
 * `lib/identity/sync` already established for writing the board from outside:
 * apply, save, and dispatch `profiles:external-change` so an open Profiles page
 * reloads instead of saving over it.
 *
 * The log entry is not optional. It is what puts the row in "Changed today" and
 * makes Undo work there — a detail saved with no way back is the one the owner
 * would not have kept.
 */
export function keepOnBoard(fact: IntakeFact): { ok: boolean; created: boolean; said: string } {
  const current = readBoard();
  const changes = changesFor(fact, current);
  const created = changes.some((c) => c.op === "add_node");
  const r = applyChanges(current, changes);
  if (!r.done.length) {
    return {
      ok: false,
      created,
      said:
        r.skipped[0] ??
        (fact.op === "remove"
          ? `That ${fact.k} is not on ${fact.profileName} any more \u2014 nothing to take off.`
          : fact.op === "rename"
            ? `${fact.profileName} is not on the board any more, so there is nothing to rename.`
            : `Profiles would not take ${fact.k}.`),
    };
  }
  const focus = r.focus ?? "root";
  // The row is only half of it. A detail the Life record holds is re-imported
  // into My Profile every time Profiles loads, so a removal that stops at the
  // board is undone a minute later by the app itself — which is exactly what
  // the owner saw. Take it out of the record too, and remember what it was.
  const record: RecordUndo | undefined = r.recordKeys.length ? dropFromRecord(r.recordKeys) : undefined;
  const entry: LogEntry = {
    id: newId("log"),
    at: Date.now(),
    text:
      fact.op === "rename"
        ? `Renamed ${fact.was || fact.profileName} to ${fact.v}, from the Forms chat`
        : fact.op === "remove"
          ? `Took ${fact.k} off, from the Forms chat`
          : `Kept ${fact.k} from the Forms chat`,
    where: r.data.nodes[focus] ? whereLabel(r.data, focus) : "",
    hue: r.data.nodes[focus] ? hueOf(r.data, focus) : 208,
    undo: r.undo,
    ...(record ? { record } : {}),
  };
  saveSynced(PROFILES_KEY, { ...r.data, log: [entry, ...r.data.log].slice(0, 80) });
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PROFILES_EXTERNAL_CHANGE));
  return { ok: true, created, said: keptLine(fact, created) };
}

/**
 * Clear the named keys out of the Life record and hand back what was there,
 * for the log entry's Undo. A device with no record is an ordinary state.
 */
function dropFromRecord(keys: string[]): RecordUndo | undefined {
  try {
    const r = clearFromRecord(getRecord(), keys);
    if (!r.undo) return undefined;
    saveRecord(r.record);
    return r.undo;
  } catch {
    return undefined;
  }
}

/** The board, read exactly as the Profiles page reads it — seed fallback and all. */
function readBoard(): ProfilesData {
  const got = loadLocal<ProfilesData | null>(PROFILES_KEY, null);
  return got && got.version === 1 && got.nodes?.root ? got : seedProfiles();
}

/** The board as it is right now, for a caller that only needs to read it. */
export function boardNow(): ProfilesData {
  return readBoard();
}

/**
 * The cards waiting right now, for a reader that has to answer about them.
 *
 * "No, that one's for the shop" is only meaningful against a card already on
 * screen, so the offline reader needs to see them without mounting the hook.
 */
export function pendingNow(): IntakeFact[] {
  return pendingFacts(read());
}

function read(): IntakeStore {
  return readIntake(loadLocal<unknown>(INTAKE_KEY, null));
}

function write(next: IntakeStore): IntakeStore {
  saveSynced(INTAKE_KEY, next);
  for (const fn of listeners) fn(next);
  return next;
}

/**
 * Put what the chat was told into the queue. Called by the hub tool.
 *
 * Returns what was added, what was re-aimed at another profile, and what was
 * skipped, in the owner's words, so the chat can say "two of those were already
 * on file" instead of claiming four.
 */
export function proposeToProfiles(
  facts: NewFact[],
  board?: ProfilesData | null,
): { added: IntakeFact[]; skipped: string[]; moved: IntakeFact[] } {
  const { store, added, skipped, moved } = addFacts(read(), facts, board);
  if (added.length || moved.length) write(store);
  return { added, skipped, moved };
}

export interface UseIntake {
  store: IntakeStore;
  pending: IntakeFact[];
  /** Keep it: write it onto the Profiles board, then mark the card kept. */
  keep: (fact: IntakeFact) => void;
  /** Not that. The no is remembered, so the chat does not ask again. */
  drop: (fact: IntakeFact) => void;
  /** Take a settled card off the list. */
  clear: (id: string) => void;
  /** What just happened, in plain words, under the list. */
  said: string;
}

export function useIntake(): UseIntake {
  const [store, setStore] = useState<IntakeStore>(() => (typeof window === "undefined" ? emptyIntake() : read()));
  const [said, setSaid] = useState("");

  useEffect(() => {
    const fn = (s: IntakeStore) => setStore(s);
    listeners.add(fn);
    // A fact may have arrived between the first render and this effect.
    setStore(read());
    return () => {
      listeners.delete(fn);
    };
  }, []);

  const keep = useCallback((fact: IntakeFact) => {
    const r = keepOnBoard(fact);
    setSaid(r.said);
    // A card that could not be written stays pending: clearing it would lose
    // the detail and leave the owner thinking it was saved.
    if (r.ok) setStore((current) => write(settle(current, fact.id, "kept")));
  }, []);

  const drop = useCallback((fact: IntakeFact) => {
    setStore((current) => write(settle(current, fact.id, "dropped")));
    setSaid(
      fact.op === "rename"
        ? `Left alone. That profile is still called ${fact.was || fact.profileName}.`
        : fact.op === "remove"
          ? `Left alone. Your ${fact.k} stays on ${fact.profileName}.`
          : `Dropped. Jarvis won't offer that ${fact.k} again.`,
    );
  }, []);

  const clear = useCallback((id: string) => {
    setStore((current) => write(forget(current, id)));
  }, []);

  return { store, pending: pendingFacts(store), keep, drop, clear, said };
}

export { INTAKE_KEY };
