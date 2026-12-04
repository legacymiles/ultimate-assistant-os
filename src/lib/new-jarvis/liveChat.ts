"use client";

// ---------------------------------------------------------------------------
// A window onto the ONE Jarvis agent, for panes that are not Chat.
//
// The agent loop lives in NewJarvis.tsx and it has to: the tools run on the
// owner's PC through a bridge the page holds open, and the route only ever
// says what the next move is. So there is exactly one agent per tab, and any
// other surface that wants a chat — the iPhone Notes pane, say — must borrow
// it rather than grow a second one. A second loop would mean a second set of
// gates, a second bridge, and two agents racing for the same desk.
//
// Borrowing is two halves:
//   • to speak, askJarvis({ send: true }) — the same door Camera Autopilot
//     uses. It runs in Do mode without moving the person off the page.
//   • to listen, subscribe() here. NewJarvis publishes its blocks on every
//     change; a pane renders the ones it started and answers their gates.
//
// Nothing is stored. When Chat is not mounted (the standalone app page) there
// is simply no agent, live() says so, and the pane offers In Queue instead of
// pretending someone is listening.
// ---------------------------------------------------------------------------

import type { Block } from "./types";

export interface LiveChat {
  blocks: Block[];
  /** Answer a gate a borrowed block is waiting on. */
  answerGate: (stepId: string, yes: boolean | "always") => void;
  /** Stop a block that is still running. */
  stop: (blockId: string) => void;
}

const EMPTY: LiveChat = { blocks: [], answerGate: () => {}, stop: () => {} };

let current: LiveChat | null = null;
const listeners = new Set<(c: LiveChat | null) => void>();

/** Chat calls this whenever its blocks change. */
export function publishChat(next: LiveChat): void {
  current = next;
  for (const fn of listeners) fn(next);
}

/** Chat calls this when it unmounts — there is no agent any more. */
export function clearChat(): void {
  current = null;
  for (const fn of listeners) fn(null);
}

/** Is a Jarvis agent mounted on this page at all? */
export function live(): boolean {
  return current !== null;
}

export function snapshot(): LiveChat {
  return current ?? EMPTY;
}

/** Follow the agent. Called back at once with what there is now. */
export function subscribe(fn: (c: LiveChat | null) => void): () => void {
  listeners.add(fn);
  fn(current);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * The blocks a pane started, newest last.
 *
 * A pane cannot be handed an id — askJarvis fires an event and the block is
 * made inside Chat — so it remembers the exact words it sent and the moment it
 * sent them, and claims the block that matches both. Matching on the words
 * alone would steal an identical question typed in Chat yesterday; matching on
 * time alone would steal whatever the owner happened to ask next.
 */
export function mine(blocks: Block[], sent: { text: string; at: number }[]): Block[] {
  const left = sent.map((s) => ({ ...s, text: s.text.trim() }));
  const out: Block[] = [];
  // Oldest first, so two identical questions claim their own block each.
  for (const b of [...blocks].sort((a, z) => a.createdAt - z.createdAt)) {
    const k = left.findIndex((s) => s.text === b.command.trim() && b.createdAt >= s.at - 2_000);
    if (k < 0) continue;
    left.splice(k, 1);
    out.push(b);
  }
  return out;
}

/** What a step did, in one short line for a narrow pane. */
export function stepLine(tool: string, summary: string): { tool: string; text: string } {
  const name = tool.replace(/^(browser|shell|files|hub|app)_/, "").replace(/_/g, " ");
  const group = /^browser_/.test(tool) ? "browser" : /^shell_/.test(tool) ? "shell" : /^files_/.test(tool) ? "files" : /^(hub|app)_/.test(tool) ? "jarvis" : "";
  return { tool: group || name, text: summary || name };
}
