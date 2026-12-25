// ---------------------------------------------------------------------------
// Everything in Jarvis that is waiting for the owner to say yes, in one list.
//
// Owner, 2026-12-15: "if i have to approve anything i should see it there in a
// pop up. i should never go looking for a approval button lol idk if this
// stuff is even saving correctly now".
//
// He was right to doubt it. A harness gate drew its card inside its own block,
// so a gate on a turn you had scrolled past was invisible; and a proposed
// memory wrote a row into the store and told him to go and find it on "the
// Memory tab" — a tab that has not shown proposals since the shell was
// rebuilt, so every one of them sat there unanswerable.
//
// This module is the single, pure answer to "what is waiting for me?". The
// popup (components/new-jarvis/ApprovalPopup.tsx) draws whatever it returns,
// over the conversation, until the list is empty.
// ---------------------------------------------------------------------------

import type { Block } from "./types";
import type { IntakeFact } from "./forms/intake";
import type { JarvisStore, MemoryProposal } from "@/lib/jarvis/types";
import type { NewMemory } from "@/lib/jarvis/memoryClient";
import type { ChimeTone } from "./chime";

export interface GateApproval {
  id: string;
  kind: "gate";
  /** The block whose run is paused on this answer. */
  blockId: string;
  /** What it wants to do, in its own words. */
  title: string;
  /** Why it wants to. */
  why: string;
  risk: "read" | "act" | "grave";
  /**
   * The shape an "always allow these" answer is filed under. Empty for the
   * acts that can never be remembered — money, sending, deleting — and the
   * popup then shows no "always" button rather than a promise it would break.
   */
  gateKind: string;
  /** What is being answered, for the line above the buttons. */
  context: string;
}

export interface MemoryApproval {
  id: string;
  kind: "memory";
  proposalId: string;
  title: string;
  why: string;
  context: string;
}

/**
 * A detail the Forms chat wants to put on a profile, or take off one.
 *
 * Owner, 2026-12-24: *"the accept or deny for entries and deletions should be
 * only 1 and it should be a popup in the chat. i had to go search to find it
 * before."* He was right: the cards were drawn in a "Waiting for you" section
 * further down the Forms page, so a detail he had just dictated was answered
 * somewhere he had to scroll to. It belongs in the one popup that already comes
 * to him — the same place a harness gate and a proposed memory arrive.
 */
export interface ProfileApproval {
  id: string;
  kind: "profile";
  /** The intake card this answers. */
  factId: string;
  /** Add it, or take it off. */
  op: "add" | "remove";
  title: string;
  why: string;
  context: string;
  /** The profile it lands on or comes off, so the popup can offer to open it. */
  profileId?: string;
  profileName: string;
}

export type Approval = GateApproval | MemoryApproval | ProfileApproval;

/** One intake card as the popup's question. */
export function profileApproval(f: IntakeFact): ProfileApproval {
  const remove = f.op === "remove";
  return {
    id: `profile:${f.id}`,
    kind: "profile",
    factId: f.id,
    op: remove ? "remove" : "add",
    // The label and the value, because a card that says only "Mailing address"
    // is a card he has to open something else to answer.
    title: f.v ? `${f.k} — ${f.v}` : f.k,
    why: remove
      ? f.v
        ? `Takes it off ${f.profileName} › ${f.section}. Forms stop filling from it.`
        : `Takes it off ${f.profileName} › ${f.section}. The value is kept back on your profile, so it is not shown here.`
      : `Goes on ${f.profileName} › ${f.section}. Nothing is saved until you say yes.`,
    context: f.movedFrom ? `Moved here from ${f.movedFrom}, because you said so.` : f.why,
    ...(f.profileId ? { profileId: f.profileId } : {}),
    profileName: f.profileName,
  };
}

/**
 * What is waiting, most urgent first.
 *
 * Gates come before proposals, always: a gate has a run stopped behind it,
 * while a proposed memory costs nothing to leave for a minute. Within each
 * kind the newest is first, because that is the one he is looking at.
 */
export function pendingApprovals(
  blocks: Block[],
  proposals: MemoryProposal[],
  /** What the Forms chat is waiting on, newest first. */
  facts: IntakeFact[] = [],
): Approval[] {
  const gates: GateApproval[] = [];
  for (const b of blocks) {
    if (!b.gate) continue;
    gates.push({
      id: `gate:${b.id}:${b.gate.stepId}`,
      kind: "gate",
      blockId: b.id,
      title: b.gate.summary,
      why: b.gate.why,
      risk: b.gate.risk,
      gateKind: b.gate.kind,
      context: b.command.slice(0, 120),
    });
  }
  gates.sort((a, z) => order(blocks, z.blockId) - order(blocks, a.blockId));

  const memories: MemoryApproval[] = [...proposals]
    .sort((a, z) => z.createdAt.localeCompare(a.createdAt))
    .map((p) => ({
      id: `memory:${p.id}`,
      kind: "memory" as const,
      proposalId: p.id,
      title: p.title,
      why: p.content,
      context: p.origin || "Jarvis wants to remember this",
    }));

  // Profile cards sit between the two: a gate has a run stopped behind it, but
  // a detail the owner dictated a second ago is what they are looking for right
  // now — and a memory proposal costs nothing to leave for a minute.
  const profiles = facts.filter((f) => f.state === "pending").map(profileApproval);

  return [...gates, ...profiles, ...memories];
}

/** Where a block sits in the list — newest first, so a later block wins. */
function order(blocks: Block[], id: string): number {
  const i = blocks.findIndex((b) => b.id === id);
  return i === -1 ? -1 : blocks.length - i;
}

/** How loudly the popup says it: a grave act is not a yes/no like any other. */
export function approvalTone(a: Approval): "ask" | "careful" | "grave" {
  if (a.kind === "memory") return "ask";
  // A removal is not grave — Profiles keeps the undo — but it is not a plain
  // yes either, so it wears the careful colour and the refusal keeps the focus.
  if (a.kind === "profile") return a.op === "remove" ? "careful" : "ask";
  return a.risk === "grave" ? "grave" : a.risk === "act" ? "careful" : "ask";
}

/** The heading over the card. Plain words, never a tool name. */
export function approvalHeading(a: Approval): string {
  if (a.kind === "memory") return "Remember this?";
  if (a.kind === "profile") {
    return a.op === "remove" ? `Take this off ${a.profileName}?` : `Add this to ${a.profileName}?`;
  }
  return a.risk === "grave" ? "This one cannot be undone" : "Jarvis needs your OK";
}

/** The two answers, worded for the question being asked. */
export function approvalAnswers(a: Approval): { yes: string; no: string } {
  if (a.kind === "memory") return { yes: "Save it", no: "Not that" };
  if (a.kind === "profile") {
    return a.op === "remove"
      ? { yes: "Yes, take it off", no: "No, keep it" }
      : { yes: "Keep it", no: "Not that" };
  }
  return { yes: approvalTone(a) === "grave" ? "Yes, do it" : "Do it", no: "No" };
}

/** The memory a proposal becomes once it is kept. */
export function memoryFromProposal(p: MemoryProposal): NewMemory {
  return {
    source: p.source,
    title: p.title,
    content: p.content,
    origin: p.origin || "Jarvis",
    capturedAt: p.createdAt,
  };
}

/** The store with that proposal answered — kept or not, it leaves the queue. */
export function withoutProposal(store: JarvisStore, id: string): JarvisStore {
  const proposals = store.proposals.filter((p) => p.id !== id);
  return proposals.length === store.proposals.length ? store : { ...store, proposals };
}

/**
 * The questions that peek out from behind the top one, so a queue of them looks like a queue
 * instead of a number. At most `max`, because a deck any deeper is a wall.
 */
export function stackBehind(approvals: Approval[], max = 2): Approval[] {
  if (max <= 0) return [];
  return approvals.slice(1, 1 + max);
}

/** Which of the chimes a question arrives on. */
export function chimeToneFor(a: Approval): ChimeTone {
  if (a.kind === "memory" || a.kind === "profile") return "memory";
  return approvalTone(a) === "grave" ? "grave" : "ask";
}
