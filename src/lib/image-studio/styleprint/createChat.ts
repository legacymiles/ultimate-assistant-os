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
//
// Pure on purpose: this is the part that decides what a person's sentence does
// to their work, and it is tested rather than clicked through. The component
// does the asking and the drawing.
// ---------------------------------------------------------------------------

export type CreateAction = "read" | "change" | "start" | "name" | "nothing";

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
  if (action === "name") return "Saving it…";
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
