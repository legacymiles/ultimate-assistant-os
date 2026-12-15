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

export type Approval = GateApproval | MemoryApproval;

/**
 * What is waiting, most urgent first.
 *
 * Gates come before proposals, always: a gate has a run stopped behind it,
 * while a proposed memory costs nothing to leave for a minute. Within each
 * kind the newest is first, because that is the one he is looking at.
 */
export function pendingApprovals(blocks: Block[], proposals: MemoryProposal[]): Approval[] {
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

  return [...gates, ...memories];
}

/** Where a block sits in the list — newest first, so a later block wins. */
function order(blocks: Block[], id: string): number {
  const i = blocks.findIndex((b) => b.id === id);
  return i === -1 ? -1 : blocks.length - i;
}

/** How loudly the popup says it: a grave act is not a yes/no like any other. */
export function approvalTone(a: Approval): "ask" | "careful" | "grave" {
  if (a.kind === "memory") return "ask";
  return a.risk === "grave" ? "grave" : a.risk === "act" ? "careful" : "ask";
}

/** The heading over the card. Plain words, never a tool name. */
export function approvalHeading(a: Approval): string {
  if (a.kind === "memory") return "Remember this?";
  return a.risk === "grave" ? "This one cannot be undone" : "Jarvis needs your OK";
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
  if (a.kind === "memory") return "memory";
  return approvalTone(a) === "grave" ? "grave" : "ask";
}
