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
import { pathOf } from "@/lib/profile/model";
// The live record and the write both live in lib/capture/live, because the
// interview writes confirmed facts too and two write paths would eventually
// disagree about how a fact becomes a folder.
import { knownContext, liveState, writeFacts } from "@/lib/capture/live";
import { judgeAll } from "@/lib/capture/verdict";
import { focusFact, loadFocus, orderByFocus } from "@/lib/capture/focus";
import { closeBatch, loadCapture, mergeInbox, nextBatch, queueBatch, saveCapture } from "@/lib/capture/store";
import type { CaptureBatch, CapturedFact, CaptureStore } from "@/lib/capture/types";
import { CaptureSheet, type DestinationOption } from "./CaptureSheet";

/** Fired after anything queues a batch, so the shell's sheet re-reads. */
const CHANGED = "jarvis-capture-changed";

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

    const known = knownContext();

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

        // Judged here, in the browser, against the real record. The focus is
        // applied FIRST, so a fact aimed at nobody has a destination before it
        // is judged against what the record already holds — otherwise the same
        // fact reads as new on every turn.
        const focus = loadFocus();
        const aimed = focus ? batch.facts.map((f) => focusFact(f, focus)) : batch.facts;
        const judged = judgeAll(aimed, liveState(), batch.knownCount);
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
  /** The last save and how to take it back. Shown once the sheet has closed. */
  const [lastSave, setLastSave] = useState<{ count: number; undo?: () => number; keeps: string[] } | null>(null);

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
    const focus = loadFocus();

    const profilePaths = state.nodes
      .map((n) => ({ id: n.id, path: pathOf(state.nodes, n.id) }))
      .filter((p) => p.path.split(" › ").length <= 3)
      .slice(0, 40);

    // The profile the conversation is about goes to the top of the list, so
    // the usual destination is one tap and not a scroll past forty folders.
    return orderByFocus([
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
    ], focus);
  }, [batch]);

  const save = useCallback(
    (facts: CapturedFact[]) => {
      if (!batch || !facts.length) return;
      setBusy(true);
      try {
        // Provenance: months later the record can say this value came from a
        // conversation on a given day rather than from a document or a guess.
        const { written, undo, keeps } = writeFacts(facts, `Noticed in ${batch.source.label}`);
        // The sheet is about to close, so the undo has to outlive it. It is a
        // bar, not a toast: realising you kept the wrong fact takes longer
        // than a toast lasts.
        if (written) setLastSave({ count: written, keeps, ...(undo ? { undo } : {}) });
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

  if (!batch) {
    if (!lastSave) return null;
    return (
      <div className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-[min(92vw,540px)] flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line-soft bg-panel/95 px-4 py-3 text-[15px] text-ink shadow-xl backdrop-blur" role="status" aria-live="polite">
        <span className="min-w-0 flex-1">
          Kept {lastSave.count} to your record.
          {lastSave.keeps.length > 0 && <span className="text-ink-muted"> Undo leaves {lastSave.keeps.join(" and ")} in place.</span>}
        </span>
        {lastSave.undo && (
          <button
            type="button"
            className="min-h-[44px] shrink-0 rounded-full border border-line-soft px-5 text-[15px] font-medium text-ink transition hover:bg-elevated"
            onClick={() => {
              lastSave.undo?.();
              setLastSave(null);
            }}
          >
            Undo
          </button>
        )}
        <button
          type="button"
          aria-label="Hide this"
          className="min-h-[44px] min-w-[44px] shrink-0 rounded-full text-[15px] text-ink-muted transition hover:bg-elevated"
          onClick={() => setLastSave(null)}
        >
          Done
        </button>
      </div>
    );
  }
  return <CaptureSheet batch={batch} destinations={destinations} busy={busy} onSave={save} onDismiss={dismiss} />;
}
