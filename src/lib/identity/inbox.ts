"use client";

// ---------------------------------------------------------------------------
// The face inbox — the client side of auto-enrolment (rules in ./enroll).
//
// Two screens show the same queue: Profiles › Face recognition, where people
// and their references are edited, and the Photos tab, where the owner is when
// they wonder why a new picture was not filed under their son. Both run these
// functions, so a photo confirmed in one is gone from the other.
//
// Profiles has its own store (undo, the change log), so it passes
// `store.apply`. The Photos tab has no store and passes `writeProfiles`, which
// goes straight at the synced blob the way identity/sync does.
//
// Every confirmation ends in syncIdentity(): templates get built, Camera
// Autopilot's contact sheet is invalidated, the person's memory card is
// rewritten. That last step is what "auto-syncing" means here — there is no
// apply button and nothing to re-open.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import type { Change, ProfileNode, ProfilesData } from "@/lib/profiles/types";
import { confirmChanges, screenChanges, unread, type Screened } from "./enroll";
import { useProfilesLive } from "./live";

/** How a surface writes to Profiles. Profiles passes its store's `apply`. */
export type Apply = (changes: Change[], text?: string) => unknown;

/** Apply changes with no Profiles store around — the Photos tab's road in. */
export async function writeProfiles(changes: Change[], text?: string): Promise<ProfilesData | null> {
  if (!changes.length) return null;
  const { PROFILES_KEY, PROFILES_EXTERNAL_CHANGE, readProfiles } = await import("./sync");
  const data = await readProfiles();
  if (!data) return null;
  const { applyChanges, newId } = await import("@/lib/profiles/changes");
  const r = applyChanges(data, changes);
  const next: ProfilesData = {
    ...r.data,
    log: text && r.done.length ? [{ id: newId("log"), at: Date.now(), text, where: "", hue: 34, undo: r.undo }, ...r.data.log].slice(0, 80) : r.data.log,
  };
  const { saveSynced } = await import("@/lib/sync/appState");
  saveSynced(PROFILES_KEY, next);
  // An open Profiles page is holding the old blob; tell it to re-read.
  window.dispatchEvent(new Event(PROFILES_EXTERNAL_CHANGE));
  return next;
}

/** Push Profiles' people out to recognition, memory and Autopilot. */
export async function syncOut(): Promise<void> {
  const { syncIdentity, readProfiles } = await import("./sync");
  await syncIdentity(await readProfiles(false)).catch(() => undefined);
}

export interface ScreenResult {
  /** Verdicts written onto the photos. */
  reads: Screened[];
  /** False when no AI provider is configured — the card then asks plainly. */
  available: boolean;
  error?: string;
}

/**
 * Read the photos nobody has judged yet and remember what vision made of each.
 * Costs one call per person per round, and only for pictures never read before,
 * so re-opening the screen is free.
 */
export async function screenPerson(node: ProfileNode, apply: Apply): Promise<ScreenResult> {
  const todo = unread(node).filter((m) => m.src);
  if (!todo.length) return { reads: [], available: true };
  try {
    const res = await fetch("/api/identity/face-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: node.name, images: todo.map((m) => ({ id: m.id, url: m.src })) }),
    });
    const j = (await res.json().catch(() => ({}))) as { reads?: Screened[]; available?: boolean; error?: string };
    const reads = Array.isArray(j.reads) ? j.reads : [];
    if (reads.length) apply(screenChanges(node.id, reads));
    return { reads, available: j.available === true, error: j.error };
  } catch (err) {
    return { reads: [], available: false, error: err instanceof Error ? err.message : "The pictures could not be screened." };
  }
}

export interface ConfirmResult {
  enrolled: number;
  declined: number;
}

/**
 * The owner's answer, applied and pushed out. Accepted photos become face
 * references and switch the person's recognition on; declined ones are never
 * offered again.
 */
export async function confirmPerson(node: ProfileNode, accept: string[], decline: string[], apply: Apply): Promise<ConfirmResult> {
  const changes = confirmChanges(node, accept, decline);
  const enrolled = changes.filter((c) => c.op === "patch_media" && c.patch.ref === true).length;
  const declined = changes.filter((c) => c.op === "patch_media" && c.patch.faceAsk?.state === "declined").length;
  if (!changes.length) return { enrolled: 0, declined: 0 };
  const text = enrolled
    ? `${enrolled} photo${enrolled === 1 ? "" : "s"} of ${node.name} now used for face recognition`
    : `${declined} photo${declined === 1 ? "" : "s"} of ${node.name} not used for face recognition`;
  await apply(changes, text);
  await syncOut();
  return { enrolled, declined };
}

/**
 * The Profiles blob, for a surface that has no Profiles store — the Photos tab.
 * Re-reads whenever any screen writes people out, so a photo confirmed in
 * Profiles disappears from the Photos tab without a reload.
 */
export function useProfilesBlob(): [ProfilesData | null, () => void] {
  const [data, setData] = useState<ProfilesData | null>(null);
  // An edit made on another device or in another tab reaches this page by
  // itself; without it the names and faces here are whatever was true at load.
  useProfilesLive();
  // Local first, ALWAYS. readProfiles() settles against the account before it
  // answers, and a screen that cannot reach Supabase — a preview, a signed-out
  // device, a flaky connection — then shows nothing at all and reports that
  // nobody is enrolled, which is a lie about data sitting in this browser.
  // The settle still happens, just behind the first paint.
  const reload = useCallback(() => {
    void import("./sync").then((m) => m.readProfiles(false)).then(setData);
  }, []);
  useEffect(() => {
    reload();
    void import("./sync")
      .then((m) => m.readProfiles())
      .then((d) => d && setData(d))
      .catch(() => undefined);
    const on = () => reload();
    window.addEventListener("profiles:external-change", on);
    window.addEventListener("jarvis:identity-changed", on);
    return () => {
      window.removeEventListener("profiles:external-change", on);
      window.removeEventListener("jarvis:identity-changed", on);
    };
  }, [reload]);
  return [data, reload];
}
