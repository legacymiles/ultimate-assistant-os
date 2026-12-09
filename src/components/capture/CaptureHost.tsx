"use client";

// ---------------------------------------------------------------------------
// The capture loop, split in two on purpose.
//
//   useCaptureDetect()  lives where the conversation is (the chat). It reads
//                       the owner's turns and QUEUES what it finds.
//   <CaptureHost />     lives in the Jarvis shell. It drains the inbox, shows
//                       the one sheet, and does the writing.
//
// They are separate because the two jobs happen in different places. Facts are
// noticed in the chat; a Claude Code session's facts are noticed on the owner's
// PC and arrive hours later. If the sheet lived in the chat tab — as the first
// version of this did — a batch queued from a terminal would sit unseen unless
// the owner happened to open that one tab, which is exactly the failure the
// inbox exists to prevent.
//
// They stay in step through one window event: the store is localStorage, and
// localStorage does not tell a sibling component it changed.
//
// Writing is the part that must not be clever. `applyDrafts` and
// `executeAction` are the functions the Profile tree and the Folders board
// already use, with their own tests; this adds no third way to write, so a
// capture cannot produce a record shape the rest of the app has never seen.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { STORE_KEY as PROFILE_KEY, applyDrafts, emptyStore, pathOf } from "@/lib/profile/model";
import type { ProfileStore } from "@/lib/profile/types";
import { executeAction, getData } from "@/lib/recall/store";
import { planActions, planDrafts } from "@/lib/capture/apply";
import { judgeAll, type CurrentState } from "@/lib/capture/verdict";
import { closeBatch, loadCapture, mergeInbox, nextBatch, queueBatch, saveCapture } from "@/lib/capture/store";
import type { CaptureBatch, CapturedFact, CaptureStore } from "@/lib/capture/types";
import { CaptureSheet, type DestinationOption } from "./CaptureSheet";

/** Fired after anything queues a batch, so the shell's sheet re-reads. */
const CHANGED = "jarvis-capture-changed";

function loadProfile(): ProfileStore {
  return loadLocal<ProfileStore>(PROFILE_KEY, emptyStore());
}

/**
 * The live record, read fresh every time rather than held in state: the owner
 * may have edited their profile in another tab since, and judging against a
 * stale copy is how a fact they just fixed comes back as "new".
 */
function liveState(): CurrentState {
  const profile = loadProfile();
  const data = getData();
  return {
    nodes: profile.nodes,
    profiles: data.profiles,
    folderNames: data.folders.map((f) => f.name),
  };
}

// ---------------------------------------------------------------------------
// 1. Noticing
// ---------------------------------------------------------------------------

interface DetectOptions {
  /**
   * The owner's OWN recent turns, oldest first. Never the assistant's: reading
   * replies back in is how a profile fills up with things the model said.
   */
  turns: string[];
  /** Stable id for the conversation, so one turn is never captured twice. */
  conversationRef: string;
  label?: string;
  enabled?: boolean;
}

export function useCaptureDetect({ turns, conversationRef, label = "this conversation", enabled = true }: DetectOptions) {
  /** How many turns have been sent, so a re-render cannot re-send them. */
  const sentAt = useRef(0);

  useEffect(() => {
    if (!enabled || !turns.length || turns.length === sentAt.current) return;
    sentAt.current = turns.length;

    const state = liveState();
    const known = {
      profilePaths: state.nodes.slice(0, 80).map((n) => pathOf(state.nodes, n.id)),
      people: state.profiles.map((p) => ({ displayName: p.displayName, kind: p.kind })),
      folders: state.folderNames,
    };

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/jarvis/capture/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            turns,
            known,
            source: { kind: "jarvis-chat", label, ref: `${conversationRef}:${turns.length}` },
          }),
        });
        const { status, batch } = (await res.json()) as { status: string; batch: CaptureBatch | null };
        if (cancelled || status !== "ok" || !batch) return;

        // Judged here, in the browser, against the real record.
        const judged = judgeAll(batch.facts, liveState(), batch.knownCount);
        saveCapture(queueBatch(loadCapture(), { ...batch, facts: judged.facts, knownCount: judged.knownCount }));
        window.dispatchEvent(new Event(CHANGED));
      } catch {
        // A quiet feature fails quietly: nobody asked for this to run, so an
        // error toast would cost more than the missed fact.
      }
    })();
    return () => { cancelled = true; };
  }, [turns, enabled, label, conversationRef]);
}

// ---------------------------------------------------------------------------
// 2. Asking, and writing
// ---------------------------------------------------------------------------

export function CaptureHost() {
  const [store, setStore] = useState<CaptureStore | null>(null);
  const [busy, setBusy] = useState(false);

  const persist = useCallback((next: CaptureStore) => {
    setStore(next);
    saveCapture(next);
  }, []);

  useEffect(() => {
    setStore(loadCapture());
    const reread = () => setStore(loadCapture());
    window.addEventListener(CHANGED, reread);
    // Another tab answering a batch should close it here too.
    window.addEventListener("storage", reread);
    return () => {
      window.removeEventListener(CHANGED, reread);
      window.removeEventListener("storage", reread);
    };
  }, []);

  // Drain whatever a Claude Code session queued while the owner was away.
  // Once per mount: the inbox is emptied on read, so polling would race itself.
  useEffect(() => {
    if (!store) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/jarvis/capture/inbox", { cache: "no-store" });
        if (!res.ok) return;
        const { batches } = (await res.json()) as { batches: CaptureBatch[] };
        if (cancelled || !batches?.length) return;

        // Judged on arrival: the hub could not see the owner's record, so
        // every fact it queued came in marked "new" provisionally.
        const judgedBatches = batches.map((b) => {
          const judged = judgeAll(b.facts, liveState(), b.knownCount);
          return { ...b, facts: judged.facts, knownCount: judged.knownCount };
        });
        persist(mergeInbox(loadCapture(), judgedBatches));
      } catch {
        // The batches stay in the inbox and arrive next time.
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(store)]);

  const batch = useMemo(() => (store ? nextBatch(store) : null), [store]);

  const destinations = useMemo<DestinationOption[]>(() => {
    if (!batch) return [];
    const state = liveState();

    const profilePaths = state.nodes
      .map((n) => ({ id: n.id, path: pathOf(state.nodes, n.id) }))
      .filter((p) => p.path.split(" › ").length <= 3)
      .slice(0, 40);

    return [
      ...state.profiles.map((p) => ({
        label: `${p.displayName} — ${p.kind === "business" ? "business" : "person"}`,
        apply: (fact: CapturedFact): CapturedFact => ({
          ...fact,
          target:
            fact.target.surface === "person"
              ? { ...fact.target, profileId: p.id, displayName: p.displayName, kind: p.kind }
              : { surface: "person", profileId: p.id, displayName: p.displayName, kind: p.kind },
        }),
      })),
      ...profilePaths.map((p) => ({
        label: `Profile › ${p.path}`,
        apply: (fact: CapturedFact): CapturedFact => ({
          ...fact,
          target: { surface: "profile", path: p.path.split(" › "), pack: "" },
        }),
      })),
      ...state.folderNames.slice(0, 30).map((name) => ({
        label: `Folders › ${name}`,
        apply: (fact: CapturedFact): CapturedFact => ({
          ...fact,
          target: { surface: "folder", path: [name] },
        }),
      })),
    ];
  }, [batch]);

  const save = useCallback(
    (facts: CapturedFact[]) => {
      if (!batch || !facts.length) return;
      setBusy(true);
      try {
        const drafts = planDrafts(facts);
        if (drafts.length) {
          const { store: nextProfile } = applyDrafts(loadProfile(), drafts);
          saveSynced(PROFILE_KEY, nextProfile);
        }

        const actions = planActions(facts, getData().profiles, new Date().toISOString().slice(0, 10));
        for (const action of actions) {
          try {
            executeAction(action);
          } catch (err) {
            // One bad action must not lose the rest of a confirmed batch.
            console.error("Capture action failed:", action.type, err);
          }
        }
      } finally {
        persist(closeBatch(loadCapture(), batch.id));
        setBusy(false);
      }
    },
    [batch, persist],
  );

  const dismiss = useCallback(() => {
    if (!batch) return;
    persist(closeBatch(loadCapture(), batch.id));
  }, [batch, persist]);

  if (!batch) return null;
  return <CaptureSheet batch={batch} destinations={destinations} busy={busy} onSave={save} onDismiss={dismiss} />;
}
