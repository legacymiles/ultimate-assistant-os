// ---------------------------------------------------------------------------
// The approved schedule.
//
// "It will have an approved schedule for autoposts" — so a post can be planned,
// written and dated, and STILL not go out until the owner says it may.
//
// Three modes per channel, because one rule for every channel is wrong in both
// directions: a personal account the owner posts to all day does not want a
// gate, and a client-facing one must never post without one.
//
//   none      post as scheduled. What every persona does today.
//   optional  approval is tracked and shown, but does not block.
//   required  nothing auto-publishes until it is approved.
//
// THE DEFAULT MATTERS AND IS DELIBERATE. A persona with no mode set reads as
// `none` — exactly what it does today — because flipping existing channels to
// `required` would silently stop posts that are already queued and dated, and a
// feature that quietly freezes someone's posting schedule is a bug however
// well-meant. A channel made from now on starts at `required` instead: it has
// nothing queued to break, and safe-by-default is free there.
//
// Pure. The server enforces it by calling these same functions — a gate that
// only the UI knows about is not a gate (F10).
// ---------------------------------------------------------------------------

import type { ApprovalMode, Draft, Persona } from "./types";

/** The mode in force for a channel, including the default for one that has none. */
export function modeOf(persona: Pick<Persona, "approvalMode">): ApprovalMode {
  return persona.approvalMode ?? "none";
}

export type ApprovalState = "not-needed" | "waiting" | "approved";

export function approvalState(persona: Pick<Persona, "approvalMode">, draft: Pick<Draft, "approvedAt">): ApprovalState {
  if (draft.approvedAt) return "approved";
  return modeOf(persona) === "none" ? "not-needed" : "waiting";
}

/** What the slot on the calendar says. Short, because it sits in a small box. */
export function approvalLabel(state: ApprovalState): string {
  return state === "approved" ? "approved" : state === "waiting" ? "needs approval" : "";
}

export interface Refusal {
  ok: false;
  /** Plain English, with the fix in it (R3). */
  reason: string;
}

export type Allowed = { ok: true };

/**
 * May this draft be queued for automatic posting?
 *
 * This is THE gate, and it is asked twice on purpose: once when something is
 * scheduled, and again by the tick at publish time. Approval can be withdrawn
 * between the two, and a job that was legal when it was made is not therefore
 * legal when it runs.
 */
export function canAutoPublish(persona: Pick<Persona, "approvalMode" | "name">, draft: Pick<Draft, "approvedAt" | "title">): Allowed | Refusal {
  if (modeOf(persona) !== "required" || draft.approvedAt) return { ok: true };
  return {
    ok: false,
    reason: `“${draft.title || "This post"}” hasn't been approved yet, and ${persona.name} is set to need approval before anything posts. Open it and press Approve.`,
  };
}

/** Approve a draft. Idempotent: approving twice keeps the first time. */
export function approve(draft: Draft, at = new Date()): Draft {
  if (draft.approvedAt) return draft;
  return { ...draft, approvedAt: at.toISOString(), updatedAt: at.toISOString() };
}

/**
 * Take approval back.
 *
 * A post already queued stays queued in the draft's results — withdrawing
 * approval does not cancel jobs by itself, it makes the tick refuse them. That
 * is on purpose: one rule in one place, re-checked at publish, rather than two
 * halves that can disagree.
 */
export function unapprove(draft: Draft, at = new Date()): Draft {
  if (!draft.approvedAt) return draft;
  const next = { ...draft, updatedAt: at.toISOString() };
  delete next.approvedAt;
  return next;
}

/** The sentence shown before approving something that will then post by itself (S7). */
export function approvalQuestion(draft: Pick<Draft, "scheduledAt" | "title">, willAutoPost: boolean): string {
  const when = draft.scheduledAt
    ? new Date(draft.scheduledAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })
    : null;
  if (!willAutoPost) {
    return when
      ? `Approve “${draft.title || "this post"}”? It is planned for ${when}; you will still post it yourself.`
      : `Approve “${draft.title || "this post"}”?`;
  }
  return when
    ? `This goes out on its own at ${when}. Approve?`
    : `Once this has a time, it will go out on its own without asking again. Approve?`;
}

/** How many posts in a list are waiting on the owner. For the badge. */
export function waitingCount(persona: Persona): number {
  if (modeOf(persona) === "none") return 0;
  return persona.drafts.filter((d) => !d.approvedAt && d.stage !== "posted" && d.scheduledAt).length;
}
