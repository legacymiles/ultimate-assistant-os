// ---------------------------------------------------------------------------
// The gate — does this turn even contain a durable fact?
//
// Why this exists at all: the capture step runs on EVERY turn of every
// conversation, including Claude Code sessions where the owner is saying
// things like "make the hero dark" and "fix the build" all day. Sending each
// of those to a model would cost money on every keystroke-worth of chat and,
// far worse, would produce proposals — because a model asked "find the facts"
// always finds some. "The owner wants a popup" is not a fact about their life.
//
// So a pure, free, testable heuristic runs first and most turns never reach
// the model at all. It is deliberately a SCORE rather than a rule list: real
// sentences mix signals ("I paid $15 for simplefin so bills can confirm
// themselves" is a fact wearing build clothes), and a single veto keyword
// would throw those away.
//
// Being wrong in each direction costs differently, and the threshold reflects
// that: a missed fact costs one un-logged subscription, while a false positive
// costs a model call and an unwanted row in a popup the owner is learning to
// trust. So the bar sits where a sentence has to actually assert something
// about the world, not merely mention a noun.
// ---------------------------------------------------------------------------

export interface GateResult {
  /** Worth sending to the model? */
  pass: boolean;
  score: number;
  /** Which signals fired, so a surprising answer can be explained. */
  hits: string[];
}

/** Below this, nothing is sent. Tuned against the examples in gate.test.ts. */
export const GATE_THRESHOLD = 3;

/**
 * Stating that something is now true of the owner's life. The first person is
 * load-bearing: "they signed up" is somebody else's news, while "I signed up"
 * is a record change.
 */
const ASSERTS: [RegExp, number, string][] = [
  [/\bi (just )?(paid|bought|purchased|ordered|subscribed|signed up|joined|renewed|upgraded)\b/i, 3, "bought"],
  [/\bi (just )?(cancelled|canceled|closed|stopped|quit|unsubscribed|ended|dropped|sold|returned)\b/i, 3, "ended"],
  [/\bi (now |just )?(use|have|own|moved to|switched to|started|got|added)\b/i, 2, "has"],
  [/\bi'?m (now )?(using|on|paying for|with)\b/i, 2, "has"],
  [/\bmy [a-z][a-z ]{2,24} (is|are|was|costs?|renews?|expires?|ends?)\b/i, 3, "my-x-is"],
  [/\b(we|i) (signed|agreed|booked|hired|registered)\b/i, 2, "committed"],
  [/\b(renews?|renewal|recurring|per (month|year)|\/(mo|yr|month|year)|monthly|annually|yearly|every month)\b/i, 2, "recurring"],
  [/\b(due|expires?|expiry|starts?) (on |at )?\d/i, 2, "dated"],
  [/\bsubscription\b/i, 1, "subscription"],
];

/**
 * A STANDING instruction — how they want to be worked with, from now on.
 *
 * This table was added when the owner asked for "preferences and recurring
 * instructions" to be remembered. It is the hardest thing on this list to get
 * right, because a preference and a task instruction are the same grammar:
 * "make it shorter" and "always make them shorter" differ by one word.
 *
 * That one word is the whole signal. What earns points here is the mark of
 * something meant to OUTLAST this task — always, never, from now on, by
 * default, I prefer, stop asking me. A bare instruction scores nothing here
 * and still takes the `BUILD` penalty below, so "from now on make the hero
 * dark" lands under the bar while "always keep your answers short" clears it.
 */
const STANDING: [RegExp, number, string][] = [
  [/\b(always|never|from now on|going forward|by default|in future|from here on)\b/i, 3, "standing"],
  [/\b(whenever|every time|each time) (you|i|we)\b/i, 3, "standing"],
  [/\bi (prefer|usually|generally|always|never|hate it when|don'?t like it when)\b/i, 3, "preference"],
  [/\bi (want|need|'?d like) you to (always|never|stop|keep)\b/i, 3, "preference"],
  [/\b(remember|keep in mind) (that|this|to|i|my)\b/i, 3, "remember"],
  [/\bstop (asking|telling|reminding|suggesting|offering)\b/i, 3, "stop-doing"],
  [/\bdon'?t (ask|tell|remind|offer|suggest) me\b/i, 3, "stop-doing"],
];

/** Shapes that carry a fact's payload. A date or a price is what makes it durable. */
const PAYLOAD: [RegExp, number, string][] = [
  [/(\$|usd|eur|£|€)\s?\d[\d,.]*\b/i, 2, "money"],
  [/\b\d{1,3}(\.\d{2})?\s?(dollars|bucks|a month|a year|per month|per year)\b/i, 2, "money"],
  [/\b(19|20)\d{2}-\d{2}-\d{2}\b/, 2, "iso-date"],
  [/\b\d{1,2}\/\d{1,2}\/(19|20)?\d{2}\b/, 2, "date"],
  [/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b/i, 1, "month-day"],
  [/https?:\/\/[^\s)]+/i, 1, "url"],
  [/\b[a-z0-9][a-z0-9-]*\.(com|org|net|io|co|app|dev|ai)\b/i, 1, "domain"],
];

/**
 * Talking ABOUT the work rather than about their life.
 *
 * These are negative, not vetoes. In a Claude Code session nearly every turn
 * is an instruction, and an instruction is exactly where a fact hides: the
 * owner explains WHY they want something ("I paid for SimpleFIN, so bills
 * should confirm themselves") and the reason is the fact. A veto would lose
 * every one of those; a penalty only makes the sentence work harder.
 */
const BUILD: [RegExp, number, string][] = [
  [/\b(make|build|create|add|fix|change|move|update|refactor|rename|delete|remove|install|deploy|commit|push|run|test) (it|this|that|the|a|an|my|me)\b/i, -2, "instruction"],
  [/\b(component|function|route|endpoint|prop|css|tailwind|typescript|repo|branch|commit|pull request|build fails?|stack trace|lint)\b/i, -2, "code-talk"],
  [/\b(looks? (basic|lame|bad|generic)|make it better|that'?s wrong|try again)\b/i, -2, "feedback"],
  [/```|\bsrc\/|\.tsx?\b|\.mjs\b|[A-Za-z]:\u005C/, -3, "code-block"],
  // "stop" was in this list and is not any more. A bare "stop" is under the
  // 12-character floor and never reaches the gate anyway, so all it ever did
  // was read "stop offering to open a pull request" — a standing instruction
  // about how to work — as somebody saying "stop talking".
  [/^\s*(ok|okay|yes|no|yep|nope|thanks|ty|cool|nice|great|sure|do it|go|wait)\b/i, -3, "ack"],
];

/** A question asks for something; it rarely states a durable fact. */
const QUESTION = /\?\s*$/;

/**
 * Score one turn of the owner's own words.
 *
 * Only the owner's turns are ever passed in. Reading the assistant's replies
 * back in is how a profile ends up full of things the model said rather than
 * things the owner did — the same trap `/api/profile/extract` avoids when it
 * reduces a chat export to user turns only.
 */
export function gate(text: string): GateResult {
  const t = (text ?? "").trim();
  if (t.length < 12) return { pass: false, score: 0, hits: [] };

  let score = 0;
  const hits: string[] = [];
  /** Returns how many patterns in the table fired, so a caller can branch. */
  const add = (table: [RegExp, number, string][]): number => {
    let fired = 0;
    for (const [re, weight, name] of table) {
      if (re.test(t)) {
        score += weight;
        hits.push(name);
        fired += 1;
      }
    }
    return fired;
  };

  add(ASSERTS);
  const standing = add(STANDING) > 0;
  add(PAYLOAD);

  /**
   * `code-talk` is dropped when a standing signal fired.
   *
   * That penalty exists to spot somebody talking about the work rather than
   * their life. But "from now on, ask before you commit anything" is a rule
   * about how to work with them FOREVER that merely happens to be about
   * committing — the code word describes the rule's subject, not its
   * durability, and subtracting for it threw away exactly the recurring
   * instructions the owner asked to stop repeating.
   *
   * The penalties that really do mean "this is about the task in front of us"
   * — a bare instruction, an acknowledgement, a pasted code block — all still
   * apply, which is what keeps "from now on make this hero dark" under the bar.
   */
  for (const [re, weight, name] of BUILD) {
    if (standing && name === "code-talk") continue;
    if (re.test(t)) {
      score += weight;
      hits.push(name);
    }
  }

  // A question that still asserts something ("I pay $15/yr for this, right?")
  // keeps its payload but loses its lead, rather than being discarded.
  if (QUESTION.test(t)) {
    score -= 1;
    hits.push("question");
  }

  return { pass: score >= GATE_THRESHOLD, score, hits };
}

/**
 * The owner's turns from a conversation, newest first, that are worth reading.
 *
 * Returned as the slice to send rather than one sentence: a fact is routinely
 * spread over two turns ("I subscribed to SimpleFIN" … "it's $15 a year"), and
 * sending only the turn that tripped the gate loses the half that carries the
 * price.
 */
export function gateTurns(turns: string[], window = 4): { pass: boolean; text: string; hits: string[] } {
  const recent = turns.filter(Boolean).slice(-window);
  if (!recent.length) return { pass: false, text: "", hits: [] };

  const results = recent.map(gate);
  const best = results.reduce((a, b) => (b.score > a.score ? b : a), results[0]);
  if (!best.pass) return { pass: false, text: "", hits: best.hits };

  return { pass: true, text: recent.join("\n\n"), hits: best.hits };
}
