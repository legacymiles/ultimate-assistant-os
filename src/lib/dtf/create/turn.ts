// ---------------------------------------------------------------------------
// DTF Studio › Create — what ONE chat turn does.
//
// The owner, 29 Dec 2026: *"users can talk to the agent and confirm there idea
// before generation."* So nothing is drawn by a message alone. The agent reads
// the idea, asks what it must, and puts a confirm card on the table; only a
// YES to that card — the Draw it button, or saying "yes", "draw it", "go" —
// spends GPU minutes.
//
// The trap this file exists to avoid: "yes but make it red", "perfect, now
// bigger text", "go darker" are CHANGES. Taking one of them as a yes would
// draw the idea the person was still correcting. So a yes is the WHOLE
// message, clause by clause — the same discipline as Styleprint's acceptIntent.
//
// Pure and tested.
// ---------------------------------------------------------------------------

import type { CreateMode } from "./types";

export type TurnAction = "talk" | "draw" | "refine" | "save-style" | "nothing";

export interface TurnState {
  text: string;
  /** Pictures attached to THIS turn. */
  pictures: number;
  mode: CreateMode;
  /** A confirm card is on the table, waiting for yes. */
  awaitingConfirm: boolean;
  /** Something has been drawn already in this conversation. */
  drawn: boolean;
  /** Style mode: the style profile is complete enough to save. */
  styleUsable?: boolean;
  busy?: boolean;
}

const YES = new Set([
  "yes", "yeah", "yep", "yup", "ya", "ok", "okay", "sure", "perfect", "great", "love it", "i love it", "looks good", "looks great",
  "that's it", "thats it", "that's the one", "do it", "go", "go for it", "go ahead", "let's go", "lets go", "send it", "make it",
  "draw it", "draw", "draw that", "draw this", "generate", "generate it", "create it", "print it", "sounds good", "sounds great", "nailed it", "exactly",
]);

const SAVE_STYLE = new Set(["save", "save it", "save this", "save the style", "save style", "approve", "approve it", "accept", "accept it", "keep it", "keep this"]);

function clauses(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[!?.;:—–]+/g, ",")
    .split(/,|\band\b|\bthen\b/)
    .map((c) => c.trim().replace(/^please\s+|\s+please$/g, "").replace(/\s+/g, " "))
    .filter(Boolean);
}

/** Is the whole message a yes to the confirm card? */
export function isDrawYes(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 80) return false;
  const cs = clauses(t);
  return cs.length > 0 && cs.every((c) => YES.has(c) || /^(yes|yeah|ok|okay|sure|perfect)\s+(draw|go|do|make|generate)( it| that| this)?$/.test(c));
}

/** Is the whole message "save this style"? */
export function isSaveStyle(text: string): boolean {
  const cs = clauses(text.trim());
  return cs.length > 0 && cs.every((c) => SAVE_STYLE.has(c) || YES.has(c)) && cs.some((c) => SAVE_STYLE.has(c));
}

/** What this turn does. */
export function actionFor(s: TurnState): TurnAction {
  if (s.busy) return "nothing";
  const said = s.text.trim();
  if (!said && !s.pictures) return "nothing";
  if (s.mode === "style") {
    if (!s.pictures && s.styleUsable && isSaveStyle(said)) return "save-style";
    return "talk";
  }
  if (s.awaitingConfirm && !s.pictures && isDrawYes(said)) return "draw";
  if (s.drawn && !s.awaitingConfirm) return "refine";
  return "talk";
}

/** The line under the composer while a turn runs. Present tense, never "processing". */
export function busyLine(action: TurnAction | "read-style" | "drawing" | "cutting"): string {
  switch (action) {
    case "talk":
      return "The artist is thinking…";
    case "refine":
      return "Working out the change…";
    case "read-style":
      return "Reading the style out of your picture…";
    case "draw":
    case "drawing":
      return "Drawing on your PC…";
    case "cutting":
      return "Cutting out the background…";
    case "save-style":
      return "Saving the style…";
    default:
      return "";
  }
}

/** The composer's placeholder per mode — the fastest way to say what the mode does. */
export function placeholderFor(mode: CreateMode, drawn: boolean): string {
  if (drawn) return "Say what to change — “bigger text”, “keep the raccoon, make it gold”…";
  switch (mode) {
    case "portrait":
      return "Add a photo, then say the look — “make us a streetwear graphic”…";
    case "meme":
      return "Type your joke, or ask for ideas — “something for my dad who grills”…";
    case "style":
      return "Drop a shirt design you love — I'll read its style out of it…";
    default:
      return "Tell the artist what goes on the shirt — “a raccoon stealing money, for a black tee”…";
  }
}

/** The agent's first line per mode. */
export function openingFor(mode: CreateMode): string {
  switch (mode) {
    case "portrait":
      return "Add a photo of the person, couple, family or pet, and tell me the look. I'll keep their faces recognisable and turn them into real shirt art — never a photo in a box. I'll show you the plan before I draw.";
    case "meme":
      return "Give me your joke or saying — or tell me who it's for and I'll pitch you some. The lettering is part of the artwork, not a sentence in the middle. You'll confirm the joke before I draw it.";
    case "style":
      return "Drop a shirt design or artwork whose LOOK you love. I'll read how it was made — linework, inks, lettering, texture — into a style you can reuse on new designs. Tell me what to change, then say “save it”.";
    default:
      return "Tell me what you want on the shirt — a character, a logo, a scene, words. Add reference pictures if you have them. I'll ask anything I need, then show you exactly what I'll draw before I draw it.";
  }
}
