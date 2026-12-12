// ---------------------------------------------------------------------------
// The interview's own state, in the browser.
//
// One key in `app_state`, so an interview started on the laptop can be
// continued on the phone — which is the whole point of a thing you come back
// to. What is NOT in here is anything the interview learned: facts live in
// the record, and keeping a second copy next to the conversation is how two
// truths appear.
//
// The transcript is capped. It exists so a returning conversation reads as a
// conversation rather than starting cold, and so the model can see what it
// already asked; it is not an archive, and an unbounded one would grow the
// synced blob every app in the hub shares.
// ---------------------------------------------------------------------------

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { isTopic } from "./topics";
import { INTERVIEW_KEY, emptyInterview, type InterviewState, type InterviewTurn, type TopicProgress } from "./types";

/** Turns kept. Enough for the model to see the thread, not enough to bloat sync. */
export const MAX_TURNS = 40;

/** Turns handed to the model — the recent thread, not the whole history. */
export const PROMPT_TURNS = 14;

function coerceTurn(raw: unknown): InterviewTurn | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const text = String(o.text ?? "").trim();
  if (!text) return null;
  const role = o.role === "owner" ? "owner" : "jarvis";
  const topic = typeof o.topic === "string" && isTopic(o.topic) ? o.topic : undefined;
  return { role, text: text.slice(0, 2_000), at: String(o.at ?? ""), topic };
}

function coerceTopics(raw: unknown): Record<string, TopicProgress> {
  const out: Record<string, TopicProgress> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isTopic(id) || !value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    const state = String(v.state ?? "");
    if (!["untouched", "asked", "answered", "skipped", "na"].includes(state)) continue;
    out[id] = {
      id,
      state: state as TopicProgress["state"],
      facts: Number.isFinite(Number(v.facts)) ? Math.max(0, Math.round(Number(v.facts))) : 0,
      at: typeof v.at === "string" ? v.at : undefined,
    };
  }
  return out;
}

/**
 * Everything that arrives from storage goes through here.
 *
 * `app_state` is a synced blob shared with every other app in the hub and
 * edited by hand on occasion, so what comes back is untrusted input, not a
 * typed object. Pure and exported so the dropping rules are tested rather
 * than assumed — in particular that a topic id which is not a topic (or is
 * `__proto__`) never reaches the progress rail.
 */
export function coerceInterview(raw: unknown): InterviewState {
  const o = (raw ?? {}) as Partial<InterviewState>;
  return {
    version: 1,
    greeted: Boolean(o.greeted),
    dismissed: Boolean(o.dismissed),
    turns: (Array.isArray(o.turns) ? o.turns : []).map(coerceTurn).filter((t): t is InterviewTurn => Boolean(t)),
    topics: coerceTopics(o.topics),
    pending: typeof o.pending === "string" && isTopic(o.pending) ? o.pending : undefined,
    updatedAt: String(o.updatedAt ?? ""),
  };
}

export function loadInterview(): InterviewState {
  return coerceInterview(loadLocal<InterviewState>(INTERVIEW_KEY, emptyInterview()));
}

export function saveInterview(state: InterviewState): void {
  saveSynced(INTERVIEW_KEY, { ...state, updatedAt: new Date().toISOString() });
}

export function addTurn(state: InterviewState, turn: InterviewTurn): InterviewState {
  return { ...state, turns: [...state.turns, turn].slice(-MAX_TURNS) };
}

/** The recent thread, for the model. */
export function promptTurns(state: InterviewState): InterviewTurn[] {
  return state.turns.slice(-PROMPT_TURNS);
}

/**
 * The owner's own words only, for the fact detector.
 *
 * The same rule as everywhere else in this app: reading Jarvis's questions
 * back in as if the owner had said them is how a record fills up with the
 * model's own prose. A question containing the words "your van" is not
 * evidence that a van exists.
 */
export function ownerTurns(state: InterviewState): string[] {
  return state.turns.filter((t) => t.role === "owner").map((t) => t.text);
}

/** Has this person ever answered anything? Decides first-run wording. */
export function hasAnswered(state: InterviewState): boolean {
  return state.turns.some((t) => t.role === "owner");
}
