// ---------------------------------------------------------------------------
// One bar, four old boxes.
//
// The Photos tab used to have four places to type: the shell's "search
// everything", TELL THE AGENT (an instruction for the next import), "Ask your
// photos" (the free tag search) and the floating Ask Jarvis button. They did
// four different jobs, which is exactly why there were four of them — and why
// nobody could tell which one to use.
//
// This is the part that lets there be one. A typed line is read here and sent
// to the engine that can actually carry it out:
//
//   find  — the closed-vocabulary tag search. Instant, free, no model, and it
//           shows its working. Anything the vocabulary fully understands goes
//           here rather than to a model, because a loop cannot be wrong about
//           whose birthday it was.
//   batch — an instruction about photos that are not in the library yet
//           ("make these into a collage"). It is staged for the next import,
//           because that is the only moment it can be carried out.
//   move  — a change to the library. Handed to the Jarvis agent, which shows
//           the change and waits for a yes before touching anything.
//   help  — a question the vocabulary cannot answer. Also the agent, which has
//           the whole account to read, not just the photo tags.
//
// The routing is deliberately a word list and not a model call: the owner
// types in this bar constantly, and a bar that costs a round trip before it
// knows what kind of thing you said is a bar nobody uses twice.
// ---------------------------------------------------------------------------

import { readQuestion, type AskPerson } from "./photos/ask";
import type { Occasion } from "./photos/occasions";

export type BarIntent = "find" | "batch" | "move" | "help";

export interface BarRoute {
  intent: BarIntent;
  /** The line as typed, trimmed. */
  text: string;
  /** Why it went where it did, in the owner's words — shown on the card. */
  because: string;
}

/**
 * Words that change something. A line with one of these in it is an
 * instruction, not a question, however it is phrased.
 */
const DO_WORDS = [
  "move", "put", "file", "refile", "sort", "rename", "delete", "remove", "untag",
  "tag", "create", "make", "add", "merge", "combine", "copy", "empty", "clear out",
  "back up", "backup", "send", "set", "turn", "fix", "split", "name",
];

/** Openings that are asking for help rather than for photographs. */
const HELP_OPENERS = [
  "how", "how's", "hows", "why", "what", "what's", "whats", "which", "who can",
  "can you", "can i", "could you", "where do", "where does", "where's",
  "does", "do i", "is there", "are there", "help", "explain", "teach me",
  "remind me",
];

/**
 * Longer than anybody types into a search box, or more than one line: this is
 * something pasted in to be filed, which is what the old Ask bar offered and
 * the one thing a text search would do nothing useful with.
 */
const PASTED = 140;

/**
 * "These" cannot mean anything already filed — there is no selection on this
 * screen to point at. It means the pictures about to be added, which is the
 * one job the old TELL THE AGENT box did.
 */
const THESE =
  /\b(these|this batch|this lot|the next (?:ones|batch|photos|lot)|the ones i(?:'| a)?m (?:adding|importing|about to add))\b/;

function hasWord(text: string, word: string): boolean {
  return new RegExp(`(^|[^a-z])${word.replace(/ /g, "[ -]")}([^a-z]|$)`, "i").test(text);
}

export interface RouteOptions {
  /**
   * What a line made of words the tag vocabulary does not know should be.
   *
   * On Photos the only free find is a closed list of names and occasions, so
   * an unknown word is a dead end and the agent is the better answer. On every
   * other tab "find" is the account-wide text search, which can look for any
   * word at all — so there an unknown word IS a search, and sending it to a
   * model instead would be slower and worse.
   */
  fallback?: "help" | "find";
}

/**
 * Decide where a typed line goes. Returns null for an empty line.
 *
 * `people` and `vocab` are only consulted for the last question — is this
 * line made of words the tag search actually knows? — so a library with no
 * people and no tags yet routes everything to the agent, which is right: it
 * is the only one of the four that can answer anything at that point.
 */
export function route(
  raw: string,
  people: AskPerson[],
  vocab: Occasion[],
  opts: RouteOptions = {},
): BarRoute | null {
  const text = raw.trim().replace(/\s+/g, " ");
  if (!text) return null;
  const low = text.toLowerCase();

  if (THESE.test(low)) {
    return { intent: "batch", text, because: "about the photos you are adding" };
  }

  const verb = DO_WORDS.find((w) => hasWord(low, w));
  if (verb) {
    return { intent: "move", text, because: `“${verb}” changes something` };
  }

  const opener = HELP_OPENERS.find((w) => low === w || low.startsWith(w + " "));
  if (opener) {
    return { intent: "help", text, because: "a question about how things work" };
  }

  if (text.length > PASTED || raw.includes("\n") || raw.includes("\r")) {
    return { intent: "move", text, because: "pasted — Jarvis finds where it belongs" };
  }

  const question = readQuestion(text, people, vocab);
  if (question.terms.length > 0) {
    return {
      intent: "find",
      text,
      because: question.terms.map((t) => t.label).join(" + "),
    };
  }

  // Nothing here is a name, an occasion, an instruction or a question word.
  // Silence would be the worst answer, so either the text search takes it or
  // the agent does — it can read the whole account, and it can say what it did
  // not understand.
  return opts.fallback === "find"
    ? { intent: "find", text, because: `everything matching “${text}”` }
    : { intent: "help", text, because: "none of these words are tags yet" };
}
