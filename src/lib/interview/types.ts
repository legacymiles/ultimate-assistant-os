// ---------------------------------------------------------------------------
// The interview — Jarvis getting to know somebody, in conversation.
//
// This replaces the ten-step Setup wizard. The wizard's problem was not that
// it looked bad: it was that a form asks the questions the FORM thought of,
// in the order the form thought of them, and a person who has three
// businesses and no car has to walk past both facts to answer neither well.
//
// So this is a conversation with a plan behind it. The plan is `topics.ts` —
// the areas worth knowing about a person. The conversation decides the order,
// follows what they actually said, and stops asking about an area the moment
// it is covered or waved off.
//
// Three rules shape this file:
//
//   1. It writes nothing of its own. Everything the interview learns becomes
//      a `CapturedFact` and goes through the SAME confirm-and-write path as a
//      fact noticed mid-conversation (`lib/capture`). One vocabulary, one
//      write path, one set of tests — so the interview can never produce a
//      record shape the rest of the app has not seen.
//
//   2. Nothing is written unasked. The interview proposes; the owner ticks.
//      An interview that silently filed its guesses would be the mock data
//      this feature exists to clear out.
//
//   3. It is resumable and endless. There is no "done". A person acquires a
//      van in March and a second business in July, so the interview is a
//      thing you come back to, and the popup's job is to be pleasant to
//      come back to rather than to finish.
// ---------------------------------------------------------------------------

import type { CapturedFact } from "@/lib/capture/types";

/** One side of the conversation. */
export interface InterviewTurn {
  role: "jarvis" | "owner";
  text: string;
  /** ISO. */
  at: string;
  /** The topic this turn was about, when it was about one. */
  topic?: string;
}

/**
 * How an area of someone's life is doing.
 *
 *   untouched  never asked about.
 *   asked      asked, no usable answer yet.
 *   answered   something real landed and was saved.
 *   skipped    they waved it off. Never asked again unless they raise it.
 *   n/a        they said it does not apply ("I don't drive").
 */
export type TopicState = "untouched" | "asked" | "answered" | "skipped" | "na";

export interface TopicProgress {
  id: string;
  state: TopicState;
  /** How many facts the record holds for this area. */
  facts: number;
  /** ISO of the last time this area was touched. */
  at?: string;
}

export interface InterviewState {
  version: 1;
  /** Has the welcome ever been shown? Decides whether this is a first run. */
  greeted: boolean;
  /** The owner closed it and does not want it opening by itself again. */
  dismissed: boolean;
  turns: InterviewTurn[];
  topics: Record<string, TopicProgress>;
  /** The topic the last question was about, so an answer can be attributed. */
  pending?: string;
  updatedAt: string;
}

export const INTERVIEW_KEY = "jarvis-interview:v1";

export function emptyInterview(): InterviewState {
  return { version: 1, greeted: false, dismissed: false, turns: [], topics: {}, updatedAt: "" };
}

/**
 * What one turn of the interview hands back.
 *
 * `facts` are proposals, not writes — they go to the capture sheet. `say` is
 * the next thing Jarvis says, which is usually a question but is sometimes an
 * acknowledgement plus a question, and is occasionally just an
 * acknowledgement because the person asked to stop.
 */
export interface InterviewReply {
  say: string;
  /** The area the question is about, so the answer can be attributed. */
  topic?: string;
  /** Tap-to-answer options, when the question has obvious ones. */
  chips?: string[];
  facts: CapturedFact[];
  /** True when Jarvis has nothing left it wants to ask right now. */
  satisfied?: boolean;
}

/**
 * The owner said some form of "not that one".
 *
 * Anchored at BOTH ends, with only filler allowed after. A prefix match looks
 * safe and is not: "Later Gator LLC" is a business name, "Passaic" starts
 * with a refusal word, and reading either as "skip this area" throws away the
 * answer. A real refusal is a short sentence that says nothing else.
 */
const SKIP = /^(skip|pass|next|no thanks?|not (now|that|this|really)|rather not|n\/?a|none|nope|nah|later|move on|don'?t (want to|want|care)|prefer not|maybe later|another time)(\s+(it|that|this|one|please|thanks|thx|for now|now|too|again))*\s*[.!]*$/i;

export function isSkip(text: string): boolean {
  return SKIP.test(text.trim());
}

/** The owner said some form of "that does not apply to me". */
export function isNotApplicable(text: string): boolean {
  return /\b(i don'?t (have|own|drive|work|run)|not applicable|doesn'?t apply|no (car|vehicle|kids|children|business|job)|haven'?t got)\b/i.test(
    text,
  );
}

/** The owner wants out. Anchored for the same reason `isSkip` is. */
const STOP = /^(stop|enough|that'?s (it|enough|all)|that is (it|enough|all)|done|all done|finished|quit|exit|close|bye|goodbye|no more|i'?m done)(\s+(for now|please|thanks|thx|now|today))*\s*[.!]*$/i;

export function isStop(text: string): boolean {
  return STOP.test(text.trim());
}
