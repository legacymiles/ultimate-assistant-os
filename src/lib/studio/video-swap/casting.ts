// ---------------------------------------------------------------------------
// One door, four chats.
//
// The owner, 2026-12-28: "in my main chat tab or on video studio chat or my
// main chat — I need this to be more flexible with workflows I am calling on to
// u for … I could call the workflow by name. Like gflow, or custom video swap
// app. It would take my idea create understand which skill or workflow needed."
//
// `intent.ts` reads the sentence. THIS file decides, once, whether that reading
// is strong enough to open the casting popup — so the main chat, the Video
// Studio chat, Content Creator Studio and Custom Video Swap itself all open it
// on exactly the same evidence. A second copy of this rule in a component is
// how two doors end up disagreeing about the same sentence.
//
// Pure: no React, no fetch, no DOM. Every rule below is tested.
// ---------------------------------------------------------------------------

import { routeWorkflow, seedFromSentence, swapIntent, type Seeded } from "./intent";

/** Under this, a sentence that merely sounds like a swap is left to the model. */
export const OPEN_AT = 0.8;

export interface CastingPersona {
  id: string;
  name: string;
  username?: string;
  avatar?: string | null;
}

export interface CastingAsk {
  seed: Seeded;
  /** What the chat says back in one line, before the sheet is on screen. */
  said: string;
  /** The words that decided it, for the sheet's "recognised from what you said". */
  because: string;
  /** "named" = they called the workflow. "intent" = we worked it out. */
  /**
   * How the line-up was opened. "named" and "intent" come from a sentence in a
   * chat; "app" is the owner simply opening Custom Video Swap, where there is
   * no sentence to have recognised anything from.
   */
  how: "named" | "intent" | "app";
  /** 0-1, from intent.ts. */
  confidence: number;
}

/**
 * Another workflow the owner named outright. The swap popup must NOT open over
 * "draw me a poster with gflow" — naming a different door is a decision, and
 * hijacking it is the thing that makes a chat feel like it isn't listening.
 */
export function namedElsewhere(text: string): string {
  const r = routeWorkflow(text);
  return r.how === "named" && r.id !== "custom-video-swap" ? r.id : "";
}

/**
 * The sentence → the popup's opening state, or null to leave the turn alone.
 *
 * Opens when they named this workflow clearly enough, or when the sentence
 * plainly describes recasting a clip. Everything else returns null and goes to
 * the brain as usual: a chat that opens a sheet on a maybe is worse than one
 * that asks.
 */
/**
 * Plain instructions to run a CHANNEL, which this sheet must never answer.
 *
 * Measured 2026-12-30 in Content Creator Studio, where this reader runs on
 * every turn: "start a channel called Clip Test — a test channel, talks blunt"
 * opened the casting sheet, because one word of it ("clip") reads as video
 * work to the workflow router. The owner asked for a channel and got a line-up
 * of actors, which is the same "it isn't listening" failure namedElsewhere was
 * written to prevent — so the studio's own verbs win here too.
 */
const CHANNEL_WORK = /\b(start|make|create|add|set up)\b[^.]{0,60}\b(channel|persona)\b|\bplan\b[^.]{0,40}\b(week|month|posts?|calendar)\b|\bpillars?\b|\bpost(ing)? schedule\b/i;

export function castingAsk(text: string, personas: CastingPersona[] = []): CastingAsk | null {
  const words = (text ?? "").trim();
  if (!words) return null;
  if (namedElsewhere(words)) return null;
  if (CHANNEL_WORK.test(words)) return null;

  const routed = routeWorkflow(words);
  if (routed.id !== "custom-video-swap") return null;
  // Narrowing for the compiler's benefit: routeWorkflow only ever returns this
  // id down the "named" or "intent" branch, never "none".
  const how: "named" | "intent" = routed.how === "named" ? "named" : "intent";

  // Two different bars, because the two paths measure different things.
  //
  // "named" confidence is how much of the NAME they said — "the swap" is one
  // word of evidence and should ask, not take over the screen.
  // "intent" confidence is how plainly the sentence describes the job, and
  // routeWorkflow has already held it to 0.6; a second bar here would shut the
  // door on "change the background of this clip", which is this workflow.
  if (how === "named" && routed.confidence < OPEN_AT) return null;

  // Named clearly, but about nothing this workflow does ("what is custom video
  // swap?"). The test has to be the sentence MINUS the name: the name contains
  // the word "swap", which otherwise reads as evidence of a swap being asked for
  // and let a plain question open the sheet.
  const intent = swapIntent(words);
  const rest = how === "named" ? withoutName(words, routed.because) : words;
  if (how === "named" && ASKING.test(words) && swapIntent(rest).score === 0) return null;

  const seed = seedFromSentence({ text: words, personas });
  const because = routed.because || intent.because;
  return {
    seed,
    said: sayOpening(seed, how),
    because,
    how,
    confidence: routed.confidence,
  };
}

/** "what is / how does / can it" — a question about the tool, not a job for it. */
const ASKING = /\b(?:what(?:'s| is| does)|how (?:do|does|can)|can (?:i|it|you)|is there|tell me about|explain)\b/i;

/** The sentence with the workflow's own name taken out of it. */
export function withoutName(text: string, phrase: string): string {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const loose = words.map((w) => w.replace(/[^\w]/g, "")).join("\\W+");
  return text.replace(new RegExp(loose, "gi"), " ");
}

/**
 * The one line the chat says as the sheet comes up. Names who is already in it,
 * because "opening the casting sheet" tells the owner nothing they can check.
 */
export function sayOpening(seed: Seeded, how: "named" | "intent"): string {
  const inAlready = seed.cast.filter((c) => c.asName).map((c) => c.asName);
  const lead = how === "named" ? "Custom Video Swap" : "That's Custom Video Swap";
  if (!inAlready.length) return `${lead}. Opening the casting sheet.`;
  const who = inAlready.length === 1 ? `${inAlready[0]}'s already in` : `${list(inAlready)} are already in`;
  return `${lead}. Opening the casting sheet — ${who}.`;
}

/** "Brandy, Kiara and Deen" */
export function list(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What the sheet prints under the workflow name: the owner's own words turned
 * into the reason a particular person is standing under a particular number.
 */
export function heardLine(seed: Seeded): string {
  const first = seed.cast.find((c) => c.asName);
  if (!first) return seed.said ? `You said “${trim(seed.said)}”.` : "";
  const described = first.nameWasMadeUp ? "" : first.name.toLowerCase();
  if (!described) return `You named ${first.asName}, so they stand under ①.`;
  return `You said “${described}”, so ${first.asName} stands under ①.`;
}

const trim = (s: string, max = 90): string => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);
