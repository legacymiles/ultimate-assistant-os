// ---------------------------------------------------------------------------
// Accept, deny, and what the board shows.
//
// Pure. The hook calls these, and so does the route, so the optimistic copy
// on screen and the stored copy can never disagree about what a decision did.
//
// A denial is permanent on purpose. The scanner reruns on every load, so
// without a memory of "no" the same idea would come back every time the page
// opened — which is exactly how a proposal widget turns into noise.
// ---------------------------------------------------------------------------

import {
  coerceDoc,
  improvementId,
  type Decision,
  type ImproveDoc,
  type ImproveKind,
  type Improvement,
} from "./types";
import { sortImprovements } from "./scan";

export class DecideError extends Error {}

// --- decisions ---------------------------------------------------------------

/**
 * Accept it. The queue id is filled in by the route once the row is really
 * filed, so a card never claims to be queued when the filing failed.
 */
export function accept(doc: ImproveDoc, id: string, at: Date, queueId?: string): ImproveDoc {
  return {
    ...doc,
    decisions: { ...doc.decisions, [id]: { status: "accepted", at: at.toISOString(), queueId } },
  };
}

export function deny(doc: ImproveDoc, id: string, at: Date, note?: string): ImproveDoc {
  return {
    ...doc,
    decisions: {
      ...doc.decisions,
      [id]: { status: "denied", at: at.toISOString(), note: note?.slice(0, 400) },
    },
  };
}

export function markShipped(doc: ImproveDoc, id: string, at: Date): ImproveDoc {
  const was = doc.decisions[id];
  return {
    ...doc,
    decisions: { ...doc.decisions, [id]: { ...was, status: "shipped", at: at.toISOString() } },
  };
}

/** Put a decided idea back on the open board. */
export function undecide(doc: ImproveDoc, id: string): ImproveDoc {
  if (!doc.decisions[id]) return doc;
  const decisions = { ...doc.decisions };
  delete decisions[id];
  return { ...doc, decisions };
}

/** The owner's own idea, from the chat on this page. */
export function addOwnIdea(doc: ImproveDoc, idea: Improvement): ImproveDoc {
  const own = doc.own.filter((o) => o.id !== idea.id);
  return { ...doc, own: [...own, idea] };
}

export function addOwnIdeas(doc: ImproveDoc, ideas: Improvement[]): ImproveDoc {
  let next = doc;
  for (const idea of ideas) next = addOwnIdea(next, idea);
  return next;
}

export function addChat(doc: ImproveDoc, role: "you" | "jarvis", text: string, made: string[], at: Date): ImproveDoc {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 4000);
  if (!clean) return doc;
  return {
    ...doc,
    chat: [
      ...doc.chat,
      { id: `t${at.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, role, text: clean, made, at: at.toISOString() },
    ].slice(-200),
  };
}

/** Deleting an idea the owner typed: only their own, never a scanned one. */
export function removeOwnIdea(doc: ImproveDoc, id: string): ImproveDoc {
  if (!doc.own.some((o) => o.id === id)) throw new DecideError("That idea came from the scan — deny it instead.");
  return { ...undecide(doc, id), own: doc.own.filter((o) => o.id !== id) };
}

// --- the board ----------------------------------------------------------------

export type BoardView = "open" | "accepted" | "denied" | "shipped";

export const BOARD_VIEWS: { id: BoardView; label: string }[] = [
  { id: "open", label: "To decide" },
  { id: "accepted", label: "Accepted" },
  { id: "shipped", label: "Shipped" },
  { id: "denied", label: "Denied" },
];

export interface Board {
  /** What to show, in order. */
  ideas: Improvement[];
  /** Every idea's decision, for the card. */
  decisions: Record<string, Decision>;
  counts: Record<BoardView, number>;
  /**
   * Ideas per kind IN THE CURRENT VIEW, so the chips filter what is on screen
   * rather than reporting the open pile while you are reading the accepted one.
   */
  byKind: Record<ImproveKind, number>;
  /** Open ideas per app slug, for the app tiles. */
  byApp: Record<string, number>;
  /** Open ideas first raised in the last two days. */
  fresh: number;
}

const ZERO_KINDS: Record<ImproveKind, number> = {
  requested: 0,
  crash: 0,
  security: 0,
  tests: 0,
  record: 0,
  quiet: 0,
  queue: 0,
  owner: 0,
  jarvis: 0,
};

export interface BoardQuery {
  view?: BoardView;
  /** "" = every app. */
  slug?: string;
  kind?: ImproveKind | "all";
  /** Free text over title, app and why. */
  search?: string;
}

/**
 * Everything the board needs, from the scan plus what is stored.
 *
 * The owner's own ideas and the model's are merged in by id: a scanned idea
 * the model also raised keeps the scan's wording, because the scan's evidence
 * is measured rather than written.
 */
export function board(scanned: Improvement[], stored: ImproveDoc, now: Date, query: BoardQuery = {}): Board {
  const doc = coerceDoc(stored);
  const byId = new Map<string, Improvement>();
  for (const i of doc.own) byId.set(i.id, i);
  for (const i of scanned) byId.set(i.id, i);
  const all = sortImprovements([...byId.values()]);

  const statusOf = (id: string): BoardView => {
    const d = doc.decisions[id];
    if (!d) return "open";
    return d.status === "accepted" ? "accepted" : d.status === "denied" ? "denied" : "shipped";
  };

  const counts: Record<BoardView, number> = { open: 0, accepted: 0, denied: 0, shipped: 0 };
  const byKind = { ...ZERO_KINDS };
  const byApp: Record<string, number> = {};
  const twoDays = 2 * 86_400_000;
  let fresh = 0;
  const view = query.view ?? "open";
  for (const i of all) {
    const s = statusOf(i.id);
    counts[s] += 1;
    if (s === view) byKind[i.kind] += 1;
    if (s !== "open") continue;
    byApp[i.slug] = (byApp[i.slug] ?? 0) + 1;
    if (now.getTime() - Date.parse(i.at) < twoDays) fresh += 1;
  }

  const needle = (query.search ?? "").trim().toLowerCase();
  const ideas = all.filter((i) => {
    if (statusOf(i.id) !== view) return false;
    if (query.slug && i.slug !== query.slug) return false;
    if (query.kind && query.kind !== "all" && i.kind !== query.kind) return false;
    if (needle && !`${i.title} ${i.app} ${i.why}`.toLowerCase().includes(needle)) return false;
    return true;
  });

  return { ideas, decisions: doc.decisions, counts, byKind, byApp, fresh };
}

// --- what gets filed when the owner says yes -------------------------------------

/**
 * The brief that lands in the app's In Queue folder.
 *
 * It carries the evidence with it, so the session that picks it up does not
 * have to come back here and guess why it was raised. The owner's own words,
 * when they typed the idea, are quoted verbatim and never rewritten.
 */
export function queueText(idea: Improvement): string {
  const lines: string[] = [];
  lines.push(idea.prompt.trim());
  lines.push("");
  lines.push(`Why: ${idea.why}`);
  lines.push(`First step: ${idea.firstStep}`);
  if (idea.evidence.length) {
    lines.push("");
    lines.push("What was noticed:");
    for (const e of idea.evidence) lines.push(`- ${e}`);
  }
  lines.push("");
  lines.push(
    `Raised by Self-Improving Apps (${idea.source === "you" ? "you typed this" : idea.source === "jarvis" ? "Jarvis's deeper look" : "the scanner"}, confidence ${idea.confidence}%). Accepted ${new Date().toISOString().slice(0, 10)}.`,
  );
  const text = lines.join("\n");
  return text.length > 3800 ? `${text.slice(0, 3790)}\n…(cut)` : text;
}

/** The In Queue folder an accepted idea belongs in. */
export function queueFolder(idea: Improvement): string {
  return idea.slug ? `app:${idea.slug}` : "app:ultimate-assistant-os";
}

// --- ids for ideas typed by hand ---------------------------------------------------

export function ownIdeaId(slug: string, title: string): string {
  return improvementId("owner", slug, title);
}
