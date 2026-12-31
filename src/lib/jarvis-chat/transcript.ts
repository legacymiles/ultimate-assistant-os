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

/** One thing the harness did, in a person's words. */
export interface TurnStep {
  id: string;
  label: string;
  detail?: string;
  state: "running" | "done" | "failed";
  /** Pages it looked at, shown as links. */
  sites?: { title: string; url: string }[];
}

/** What a turn really wrote, as rows a person can check and take back. */
export interface TurnCard {
  title: string;
  rows: { name: string; detail?: string; figure?: string; figureNote?: string; best?: boolean }[];
  /** Puts it back the way it was. Resolves to the sentence to show. */
  undo?: () => Promise<string>;
}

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
  /** Pictures that went with it, as data URLs. */
  pics?: string[];
  steps?: TurnStep[];
  card?: TurnCard;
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
  pics?: string[];
  steps?: TurnStep[];
  card?: TurnCard;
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

/** The agent's ledger, in the same shape the page's own steps use. */
function blockSteps(b: Block): TurnStep[] {
  return (b.steps ?? []).map((s) => ({
    id: s.id,
    label: s.summary || s.tool.replace(/_/g, " "),
    ...(s.status === "refused" ? { detail: "You said no" } : s.status === "waiting" ? { detail: "Waiting for your yes" } : s.error ? { detail: s.error } : {}),
    state: s.status === "ok" ? ("done" as const) : s.status === "failed" || s.status === "refused" ? ("failed" as const) : ("running" as const),
  }));
}

/** The conversation as the next turn's brain should hear it, oldest first. */
export function historyOf(turns: Turn[]): { role: "user" | "assistant"; content: string }[] {
  return turns
    .filter((t) => t.you && t.answer)
    .slice(-8)
    .flatMap((t) => [
      { role: "user" as const, content: t.you.slice(0, 4_000) },
      { role: "assistant" as const, content: t.answer.slice(0, 4_000) },
    ]);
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
      ...(b.steps?.length ? { steps: blockSteps(b) } : {}),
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
      ...(a.pics?.length ? { pics: a.pics } : {}),
      ...(a.steps?.length ? { steps: a.steps } : {}),
      ...(a.card ? { card: a.card } : {}),
      // An alone turn is only ever written once it has finished, except the
      // placeholder the pane adds the moment it sends — that one has no text
      // and no error yet, and IS still running.
      status: a.error ? "failed" : text ? "done" : "running",
    });
  }

  return out.sort((x, y) => x.at - y.at);
}
