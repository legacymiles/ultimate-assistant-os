// ---------------------------------------------------------------------------
// The conversation a chat pane shows.
//
// Every pane used to render ONE turn: the latest answer, and nothing else —
// not even the words that produced it. The owner's report, 2026-12-24:
// "it should be a chat harness that i can respond to". He was right, and the
// missing piece was not the sending, which worked: it was that nothing on
// screen said a conversation had happened. You could not see what you asked,
// could not read the answer before it, and so could not reply to either.
//
// Two sources have to become one list, because a pane can be in both states in
// one sitting:
//
//   · BLOCKS — turns the one agent ran (liveChat). The owner's words are on
//     the block as `command`, kept exactly as typed.
//   · ALONE  — turns a cloud brain answered directly, when no agent was
//     mounted to borrow. No block exists for those, so the pane keeps them.
//
// Sorted by when the turn STARTED, so the two interleave correctly if Jarvis
// is opened halfway through, and newest is last — the direction every chat in
// the world scrolls.
//
// Pure, so the pane can be dumb and this can be tested without a browser.
// ---------------------------------------------------------------------------

import type { Block } from "@/lib/new-jarvis/types";

/** A turn a cloud brain answered with no agent to borrow. */
export interface AloneTurn {
  /** Exactly what the owner typed. */
  you: string;
  at: number;
  /** "" while it is still thinking. */
  text: string;
  /** One line when the brain that answered was not the one picked. */
  note?: string;
  /** Set instead of `text` when every brain failed. */
  error?: string;
}

export interface Turn {
  id: string;
  /** Exactly what the owner typed, never cleaned up. */
  you: string;
  at: number;
  /** The answer, or "" while the turn is still going. */
  answer: string;
  /** The brain changed mid-turn, or the job was filed instead. */
  note?: string;
  error?: string;
  /** Running covers waiting-on-a-gate: from the reader's side it is still going. */
  status: "running" | "done" | "failed";
}

function statusOf(b: Block): Turn["status"] {
  if (b.status === "running" || b.status === "waiting") return "running";
  if (b.status === "failed") return "failed";
  // "stopped" is done as far as the reader is concerned: whatever was said is
  // all there will be, and calling it a failure would be a lie about a turn
  // the owner themself ended.
  return "done";
}

/**
 * The pane's conversation: agent turns and direct answers in one list.
 *
 * A turn with no words either way is dropped — an empty bubble is noise — but
 * a turn that is still running is kept even with no answer yet, because that
 * is exactly when the owner wants to see what they asked.
 */
export function transcript(blocks: Block[], alone: AloneTurn[] = []): Turn[] {
  const out: Turn[] = [];

  for (const b of blocks) {
    const you = b.command?.trim() ?? "";
    const answer = b.answer?.trim() ?? "";
    const status = statusOf(b);
    if (!you && !answer && status !== "running") continue;
    out.push({
      id: b.id,
      you,
      at: b.createdAt,
      answer,
      ...(b.note ? { note: b.note } : {}),
      ...(b.error ? { error: b.error } : {}),
      status,
    });
  }

  for (const a of alone) {
    const you = a.you?.trim() ?? "";
    const text = a.text?.trim() ?? "";
    if (!you && !text && !a.error) continue;
    out.push({
      id: `alone-${a.at}`,
      you,
      at: a.at,
      answer: text,
      ...(a.note ? { note: a.note } : {}),
      ...(a.error ? { error: a.error } : {}),
      // An alone turn is only ever written once it has finished, except the
      // placeholder the pane adds the moment it sends — that one has no text
      // and no error yet, and IS still running.
      status: a.error ? "failed" : text ? "done" : "running",
    });
  }

  return out.sort((x, y) => x.at - y.at);
}
