// ---------------------------------------------------------------------------
// What ONE box does, on the Create screen.
//
// The owner, 26 Dec 2026: *"change the 'create' tab i want it to have my
// universal jarvis chat. i also change it so i can talk to my website about
// the style that i want i can accept or keep talking to the ai in the chat and
// telling what i mean instead."*
//
// Create used to be seven numbered steps with a chat bolted on at step three.
// Now it is a conversation, and the one composer has to work out what a turn
// MEANS from what the turn carries — never from a step the person is "on":
//
//   pictures attached            → read them (analyse), the words are the hint
//   words, and a style exists    → change it (direct)
//   words, and nothing exists    → start one from the words alone, so a style
//                                  can be talked into being with no picture
//   words, and it asked for a name → that turn IS the name, and it saves
//   "save it", "perfect, make it public", "save it as Lunar Fable"
//                                → accept, right in the answer (27 Dec 2026)
//
// Pure on purpose: this is the part that decides what a person's sentence does
// to their work, and it is tested rather than clicked through. The component
// does the asking and the drawing.
// ---------------------------------------------------------------------------

export type CreateAction = "read" | "change" | "start" | "name" | "accept" | "nothing";

export interface CreateTurn {
  /** What they typed, as typed. */
  text: string;
  /** How many pictures are attached to THIS turn. */
  pictures: number;
  /** Is there a draft style already? */
  hasDraft: boolean;
  /** Did the last answer ask what to call it? */
  awaitingName: boolean;
  /** A turn is already in flight. */
  busy?: boolean;
  /** Is the draft described well enough to be saved? */
  usable?: boolean;
}

/** What this turn does. See the table above. */
export function actionFor(turn: CreateTurn): CreateAction {
  if (turn.busy) return "nothing";
  const said = turn.text.trim();
  // Pictures win over everything, a pending name included: a picture attached
  // is the one thing that cannot be re-typed, so it is never the turn that
  // gets dropped.
  if (turn.pictures > 0) return "read";
  if (turn.awaitingName && said) return "name";
  if (!said) return "nothing";
  if (turn.hasDraft && turn.usable && acceptIntent(said)) return "accept";
  return turn.hasDraft ? "change" : "start";
}

/**
 * The words that go with a picture when a style is read.
 *
 * The old screen had a separate "What do you like about it?" box below the
 * drop zone — a second place to type, which is exactly what the owner said to
 * get rid of ("there should only be 1 place to enter a prompt"). The sentence
 * in the chat box IS that hint now.
 */
export function hintFrom(text: string): string {
  return text.trim().slice(0, 400);
}

/**
 * Can this be accepted and saved?
 *
 * Accepting is the only thing on this screen that writes a style anybody else
 * could see, so it needs a usable spec AND a name. Everything else — proofs,
 * category, publishing — is optional and must never block it.
 */
export function canAccept(a: { usable: boolean; name: string; busy?: boolean }): boolean {
  return a.usable && a.name.trim().length > 0 && !a.busy;
}

/**
 * What the screen says it is doing, in the person's words rather than an id.
 *
 * One line, present tense, and it never says "processing": the owner reads
 * this while a free reader is taking its time, and "Reading your picture" is
 * the difference between waiting and wondering.
 */
export function busyLine(action: CreateAction): string {
  if (action === "read") return "Reading your picture…";
  if (action === "start") return "Writing the style…";
  if (action === "change") return "Changing it…";
  if (action === "name" || action === "accept") return "Saving it…";
  return "";
}

/**
 * Does this Director turn need to SEE the reference picture?
 *
 * Measured 26 Dec 2026: with the picture on every turn, "I love the lighting,
 * but make the colours more vibrant" waited 186 seconds on the free
 * picture-readers and then failed, though nothing in it needs eyes — the style
 * it edits is already written down. A turn without a picture reaches any free
 * text model, in seconds.
 *
 * So the picture rides only when it matters: the person is talking ABOUT the
 * picture ("what do you see", "you missed the grain", "it's colder than
 * that"), or the style has not really been read yet and there is little else
 * to go on.
 */
export function directorNeedsPicture(instruction: string, style: { hasOverview: boolean; filled: number }): boolean {
  if (!style.hasOverview || style.filled < 8) return true;
  return /\b(see|saw|look(?:s|ing)? at|picture|photo|image|reference|original|upload|missed|miss|wrong|actually|really|in it|off the|read it|re-?read|fill in|blank|empty)\b/i.test(instruction);
}

/** What a "save it" sentence asked for, beyond saving. */
export interface AcceptIntent {
  visibility?: "private" | "public";
  /** "save it as Lunar Fable" / "call it Lunar Fable". */
  name?: string;
}

// Each clause of an accepting sentence must be one of these, on its own.
const YES = new Set([
  "yes", "yeah", "yep", "yup", "ok", "okay", "sure", "great", "nice", "perfect", "love it", "i love it",
  "that's it", "thats it", "that is it", "this is it", "that's the one", "thats the one", "that's perfect", "thats perfect",
  "looks good", "looks great", "it's good", "its good", "it's perfect", "its perfect", "nailed it", "you nailed it", "done",
]);
const SAVE = /^(?:please\s+)?(?:accept|approve|save|keep|lock(?: it)? in|ship|publish|post|share)(?:\s+(?:it|this|that|this one|that one|this style|the style|it in))?(?:\s+please)?$/;
const PUBLIC = /^(?:make it |keep it |set it |save it |as )?(?:public|publicly|for everyone|for anyone)$|^publish(?: it)?$|^share(?: it)?$|^post(?: it)?$/;
const PRIVATE = /^(?:make it |keep it |set it |save it |as )?(?:private|privately|just for me|only me|for me)$/;
const NAMED = /^(?:(?:accept|save|keep)\s+(?:it|this|this one)\s+as|call it|name it|called)\s+(.+)$/;

/**
 * Is this whole message a yes — "save it", "perfect, keep it", "yes, make it
 * public", "save it as Lunar Fable"?
 *
 * The whole message, clause by clause, never a word inside it: "keep it
 * warmer", "save the grain" and "perfect, but colder" are changes, and taking
 * one of them as a yes would publish a style the person was still shaping.
 * So every clause has to be an acceptance on its own, at least one of them
 * has to actually say save (or a plain "yes" / "perfect" / "that's it"), and
 * anything else in the sentence makes it a change. Null = not a yes.
 */
export function acceptIntent(text: string): AcceptIntent | null {
  const raw = text.trim();
  if (!raw || raw.length > 120) return null;
  // The name is the one part that keeps its own spelling.
  const named = raw.replace(/[.!]+$/, "").match(/^(.*?)(?:,\s*|\s+and\s+|^)((?:accept|save|keep)\s+(?:it|this|this one)\s+as|call it|name it|called)\s+(.+)$/i);
  let name: string | undefined;
  let rest = raw;
  if (named) {
    const candidate = named[3].replace(/^["“']|["”']$/g, "").trim();
    // "save it as public" is a visibility, not a name.
    if (!PUBLIC.test(candidate.toLowerCase()) && !PRIVATE.test(candidate.toLowerCase())) {
      if (candidate.split(/\s+/).length > 6) return null;
      name = candidate;
      rest = `${named[1]}, save it`;
    } else rest = `${named[1]}, save it, ${candidate}`;
  }
  const clauses = rest
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[!?.;:—–-]+/g, ",")
    .split(/,|\band\b|\bthen\b/)
    .map((c) => c.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  if (!clauses.length) return null;
  let saidYes = false;
  let visibility: AcceptIntent["visibility"];
  for (const clause of clauses) {
    // "yes save it", "ok accept this": a yes in front of the clause.
    const lead = clause.match(/^(?:yes|yeah|yep|ok|okay|sure|great|nice|perfect|cool)\s+(.+)$/);
    if (lead) saidYes = true;
    const c = lead ? lead[1] : clause;
    if (PUBLIC.test(c)) {
      visibility = "public";
      if (/^(publish|share|post)/.test(c)) saidYes = true;
      continue;
    }
    if (PRIVATE.test(c)) {
      visibility = "private";
      continue;
    }
    if (SAVE.test(c) || YES.has(c)) {
      saidYes = true;
      continue;
    }
    if (NAMED.test(c)) continue;
    return null;
  }
  if (!saidYes) return null;
  return { ...(visibility ? { visibility } : {}), ...(name ? { name } : {}) };
}
