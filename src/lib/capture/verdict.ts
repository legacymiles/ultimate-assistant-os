// ---------------------------------------------------------------------------
// Verdict — judging a proposed fact against what is already stored.
//
// This is the part that decides whether the popup is useful or infuriating.
// A capture layer that cannot tell "you already know this" from "this is new"
// shows the owner their own subscription back to them every time they mention
// it, and a popup you have seen four times is a popup you dismiss unread.
//
// The four verdicts and their pre-tick rules are the Record scanner's
// (`lib/jarvis/record/diff.ts`) and so is the normalisation, imported rather
// than reimplemented: `$15/yr` and `15 USD per year` must be one price, and
// `Dec 8 2026` and `2026-12-08` one date, or every mention of a fact reads as
// a disagreement.
//
// The one judgement it refuses to make is an ambiguous date. `03/04` could be
// March or April, and calling those "the same" silently approves a wrong
// renewal. A conflict merely asks.
// ---------------------------------------------------------------------------

import { normaliseDate, normaliseMoney, normaliseText } from "@/lib/jarvis/record/diff";
import { childrenOf, nodeById, pathOf } from "@/lib/profile/model";
import type { FieldKind, Node } from "@/lib/profile/types";
import type { Profile } from "@/lib/recall/types";
import type { CaptureVerdict, CapturedFact, CaptureTarget } from "./types";
import { preChosen } from "./types";

/** Comparison form for a value, by the kind of thing it is. */
export function normaliseBy(kind: FieldKind, value: string): string {
  const text = String(value ?? "").trim();
  if (!text) return "";
  switch (kind) {
    case "date":
      return normaliseDate(text);
    case "money":
      return normaliseMoney(text);
    case "email":
      return text.toLowerCase();
    case "url":
      // A trailing slash and a scheme are not a different website.
      return text.toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
    case "phone":
      return text.replace(/\D/g, "").slice(-10);
    default:
      return normaliseText(text);
  }
}

export function sameBy(kind: FieldKind, a: string, b: string): boolean {
  const left = normaliseBy(kind, a);
  const right = normaliseBy(kind, b);
  return Boolean(left) && left === right;
}

/** Names match case- and punctuation-insensitively, so "simplefin" finds "SimpleFIN". */
function sameName(a: string, b: string): boolean {
  return normaliseText(a) === normaliseText(b);
}

export interface CurrentState {
  /** The Profile tree. */
  nodes: Node[];
  /** The Profiles board. */
  profiles: Profile[];
  /** Folder names, flat — a folder note is additive, so only existence matters. */
  folderNames: string[];
}

/** Walk a breadcrumb of names through the tree. Null when it does not exist yet. */
function findByPath(nodes: Node[], path: string[]): Node | null {
  let parentId: string | null = null;
  let found: Node | null = null;
  for (const name of path) {
    found = childrenOf(nodes, parentId).find((n) => sameName(n.name, name)) ?? null;
    if (!found) return null;
    parentId = found.id;
  }
  return found;
}

function judgeProfile(target: Extract<CaptureTarget, { surface: "profile" }>, fact: Judged, state: CurrentState) {
  const node = findByPath(state.nodes, target.path);
  if (!node) return { verdict: "new" as CaptureVerdict };

  const field = node.fields.find((f) => sameName(f.label, fact.label));
  if (!field || !field.value.trim()) return { verdict: "adds" as CaptureVerdict };

  if (sameBy(fact.kind, field.value, fact.value)) return { verdict: "same" as CaptureVerdict };
  return { verdict: "conflict" as CaptureVerdict, current: field.value };
}

function judgePerson(target: Extract<CaptureTarget, { surface: "person" }>, fact: Judged, state: CurrentState) {
  const profile = state.profiles.find((p) => sameName(p.displayName, target.displayName));
  if (!profile) return { verdict: "new" as CaptureVerdict };

  // An account is matched on its label, so mentioning a subscription twice
  // updates it rather than stacking a second copy beside the first.
  if (target.account) {
    const account = profile.accounts.find(
      (a) =>
        sameName(a.label, target.account!.label) ||
        (target.account!.provider ? sameName(a.provider ?? "", target.account!.provider) : false),
    );
    if (!account) return { verdict: "adds" as CaptureVerdict };

    // Compare on the detail the popup is actually showing.
    const current =
      fact.kind === "date"
        ? account.renewalDate ?? account.openedDate ?? ""
        : fact.kind === "money"
          ? account.value ?? ""
          : fact.kind === "url"
            ? account.url ?? ""
            : "";
    if (!current) return { verdict: "adds" as CaptureVerdict };
    if (sameBy(fact.kind, current, fact.value)) return { verdict: "same" as CaptureVerdict };
    return { verdict: "conflict" as CaptureVerdict, current };
  }

  const field = profile.fields.find((f) => sameName(f.label, fact.label));
  if (!field || !String(field.value ?? "").trim()) return { verdict: "adds" as CaptureVerdict };
  if (sameBy(fact.kind, String(field.value), fact.value)) return { verdict: "same" as CaptureVerdict };
  return { verdict: "conflict" as CaptureVerdict, current: String(field.value) };
}

type Judged = Omit<CapturedFact, "verdict" | "chosen" | "current">;

/**
 * Judge one fact.
 *
 * `op: "end"` is never a conflict. Closing a subscription you have is purely
 * additive — it writes an end date where there was none — and calling it a
 * disagreement would make the owner hesitate over the one action that CLEANS
 * their record rather than growing it.
 */
export function judge(fact: Judged, state: CurrentState): CapturedFact {
  let verdict: CaptureVerdict;
  let current: string | undefined;

  const target = fact.target;

  if (fact.op === "end") {
    const exists =
      target.surface === "person"
        ? state.profiles.some((p) => sameName(p.displayName, target.displayName))
        : target.surface === "profile"
          ? Boolean(findByPath(state.nodes, target.path))
          : state.folderNames.some((n) => sameName(n, target.path[0]));
    verdict = exists ? "adds" : "new";
  } else {
    switch (target.surface) {
      case "profile": {
        const out = judgeProfile(target, fact, state);
        verdict = out.verdict;
        current = out.current;
        break;
      }
      case "person": {
        const out = judgePerson(target, fact, state);
        verdict = out.verdict;
        current = out.current;
        break;
      }
      case "folder": {
        // A note added to a folder cannot contradict anything, so the only
        // question is whether the folder is already there.
        verdict = state.folderNames.some((n) => sameName(n, target.path[0])) ? "adds" : "new";
        break;
      }
    }
  }

  return { ...fact, verdict, current, chosen: preChosen(verdict) };
}

export interface JudgedBatch {
  /** Everything the owner is asked about, in display order. */
  facts: CapturedFact[];
  /** Dropped as already-known, shown as one quiet line. */
  knownCount: number;
}

/**
 * Judge a whole detection, drop the `same` ones, and order what is left so the
 * rows that need a decision are at the top: conflicts first, then new things,
 * then additions. The owner reads downwards and stops when it stops mattering.
 */
export function judgeAll(facts: Judged[], state: CurrentState, reportedKnown = 0): JudgedBatch {
  const all = facts.map((f) => judge(f, state));
  const order: Record<CaptureVerdict, number> = { conflict: 0, new: 1, adds: 2, same: 3 };

  const shown = all
    .filter((f) => f.verdict !== "same")
    .sort((a, b) => order[a.verdict] - order[b.verdict]);

  return {
    facts: shown,
    knownCount: all.filter((f) => f.verdict === "same").length + Math.max(0, reportedKnown),
  };
}

/** Breadcrumb for a profile-tree node that exists, for the popup's header. */
export function existingPath(nodes: Node[], path: string[]): string | null {
  const node = findByPath(nodes, path);
  return node ? pathOf(nodes, node.id) : null;
}

export { findByPath, nodeById };
