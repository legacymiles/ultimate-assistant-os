"use client";

// ---------------------------------------------------------------------------
// Reading the live record, and writing confirmed facts into it.
//
// This was inside `components/capture/CaptureHost.tsx` while the capture sheet
// was the only thing that wrote facts. The interview writes them too, and the
// one thing that must not happen is a second write path: two places deciding
// how a fact becomes a folder is how the two disagree, and the disagreement
// shows up as a duplicate in the owner's record weeks later.
//
// So the functions moved here and NEITHER caller has its own copy. What they
// do is still nothing clever — `applyDrafts`, `executeAction` and
// `applyChanges` are the functions the Profile tree, the Folders board and
// the Profiles board already use, with their own tests. This file routes to
// them and adds provenance; it never invents a shape.
//
// Everything here runs in the owner's own tab, by design. The record lives in
// `app_state` and localStorage, so judging a fact against it — and writing
// one — can only happen where the values are. Nothing on the server may
// import this.
// ---------------------------------------------------------------------------

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { STORE_KEY as PROFILE_KEY, applyDrafts, emptyStore, pathOf, undoWrite } from "@/lib/profile/model";
import type { ProfileStore, Source, WriteMark } from "@/lib/profile/types";
import { executeAction, getData } from "@/lib/recall/store";
import type { AgentAction } from "@/lib/recall/types";
import { planActions, planDrafts } from "./apply";
import type { CurrentState } from "./verdict";
import type { CapturedFact } from "./types";
import type { RecordNames } from "@/lib/interview/coverage";

export function loadProfileTree(): ProfileStore {
  return loadLocal<ProfileStore>(PROFILE_KEY, emptyStore());
}

/**
 * The record as it stands right now.
 *
 * Read fresh on every call rather than held in state: the owner may have
 * edited their profile in another tab since, and judging against a stale copy
 * is how a fact they just fixed comes back as "new".
 */
export function liveState(): CurrentState {
  const profile = loadProfileTree();
  const data = getData();
  return {
    nodes: profile.nodes,
    profiles: data.profiles,
    folderNames: data.folders.map((f) => f.name),
  };
}

/**
 * The NAMES the record holds — no values.
 *
 * This is what the interview's coverage check and the detector's prompt are
 * given. Deciding "have I asked about vehicles" does not need the plate, and
 * a function that cannot return a value cannot leak one.
 */
export function liveNames(): RecordNames {
  const state = liveState();
  return {
    fieldLabels: state.nodes.flatMap((n) => n.fields.map((f) => f.label)),
    folderNames: state.folderNames,
    profileNames: state.profiles.map((p) => ({ displayName: p.displayName, kind: p.kind })),
    paths: state.nodes.map((n) => pathOf(state.nodes, n.id)),
  };
}

/** What the interviewer is told the owner is called, when the record knows. */
export function knownOwnerName(): string | undefined {
  const { basics, nodes } = loadProfileTree();
  // Basics holds one `name`. First name only: being greeted by your full
  // legal name every turn is how a form talks, not a person.
  const fromBasics = (basics?.name ?? "").trim().split(/\s+/)[0];
  if (fromBasics) return fromBasics;

  for (const node of nodes) {
    for (const field of node.fields) {
      if (/\b(preferred name|goes by|first name|nickname)\b/i.test(field.label) && field.value.trim()) {
        return field.value.trim();
      }
    }
  }
  return undefined;
}

/** The context block the detector and the interviewer are both given. */
export function knownContext(): {
  profilePaths: string[];
  people: { displayName: string; kind: "person" | "business" }[];
  folders: string[];
} {
  const state = liveState();
  return {
    profilePaths: state.nodes.slice(0, 80).map((n) => pathOf(state.nodes, n.id)),
    people: state.profiles.map((p) => ({ displayName: p.displayName, kind: p.kind })),
    folders: state.folderNames,
  };
}

export interface WriteResult {
  /** Facts that reached a store. */
  written: number;
  /** Destinations that threw, by label, so the caller can say which. */
  failed: string[];
  /**
   * Take the Profile writes back out. Absent when there is nothing to undo.
   *
   * Built on the tree's own `undoWrite` marks rather than a snapshot of the
   * whole store: a snapshot would also throw away anything written between
   * the save and the undo, which is how an undo button becomes a data-loss
   * button. Marks are surgical — they put one field back the way it was, and
   * leave every other change alone.
   *
   * Returns how many fields it put back.
   */
  undo?: () => number;
  /**
   * What was written somewhere with no inverse (a person or a folder in the
   * Dashboard), in plain words. Undo cannot reach these, and the bar says so
   * rather than implying it took everything back.
   */
  keeps: string[];
}

/**
 * Write confirmed facts.
 *
 * `where` is the provenance: it is stamped on every field this call creates,
 * so months later the record can say that a value came from an interview on a
 * given day rather than from a document or a guess. The owner asked for that
 * explicitly, and it is the difference between a record you trust and one you
 * have to re-check.
 *
 * `source` is who the value came from, and it is load-bearing beyond
 * bookkeeping. A value written `"ai"` lands unconfirmed, which puts it in the
 * confirm queue AND makes AutoFill treat it as ungrounded, so it will not be
 * filled into a form without a second approval. That is right for a fact
 * noticed in passing and WRONG for an interview answer: the owner typed it
 * themselves and then ticked a card showing exactly what would be saved.
 * Making them approve it a third time, at the moment a form needs it, is the
 * friction this whole feature exists to remove.
 *
 * One bad destination never loses the rest of a confirmed batch. A person who
 * ticked six things and got none of them because the fourth was malformed
 * would reasonably never tick anything again.
 */
export function writeFacts(facts: CapturedFact[], where: string, source: Source = "ai"): WriteResult {
  if (!facts.length) return { written: 0, failed: [], keeps: [] };
  const failed: string[] = [];
  const keeps: string[] = [];
  let marks: WriteMark[] = [];
  let written = 0;

  const drafts = planDrafts(facts, source);
  if (drafts.length) {
    try {
      const out = applyDrafts(loadProfileTree(), drafts, where);
      saveSynced(PROFILE_KEY, out.store);
      marks = out.marks;
      written += drafts.reduce((n, d) => n + d.fields.length, 0);
    } catch (err) {
      console.error("Capture: profile write failed", err);
      failed.push("your Profile");
    }
  }

  const actions = planActions(facts, getData().profiles, new Date().toISOString().slice(0, 10));
  for (const action of actions) {
    try {
      executeAction(action);
      written += 1;
      keeps.push(describeAction(action));
    } catch (err) {
      console.error("Capture: action failed", action.type, err);
      failed.push(action.type);
    }
  }

  const undo = marks.length
    ? () => {
        let back = loadProfileTree();
        for (const m of marks) back = undoWrite(back, m.id);
        saveSynced(PROFILE_KEY, back);
        return marks.length;
      }
    : undefined;

  return { written, failed, keeps, ...(undo ? { undo } : {}) };
}

/** A Dashboard action in the owner's words, for the "this stays" line. */
function describeAction(action: AgentAction): string {
  if (action.type === "create_folder") return `the folder ${action.path.join(" \u203a ")}`;
  if (action.type === "create_note") return `the note \u201c${action.title}\u201d`;
  if (action.type === "create_profile") return `the profile for ${action.displayName}`;
  // Everything else: the action's own name, read as words. Deliberately not a
  // table of every kind — a new action type should degrade to "add tags"
  // rather than silently say nothing about itself.
  return action.type.replace(/_/g, " ");
}
