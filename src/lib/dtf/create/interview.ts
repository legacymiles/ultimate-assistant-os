// ---------------------------------------------------------------------------
// DTF Studio › Create — the two quick questions before a drawing.
//
// The owner, 31 Dec 2026: *"make sure yours can just click on the answers like
// multiple choice or just reply in the chat harness … it doesnt have to ask a lot
// of questions just simple ones … u can have 4 choices … then it should ask about
// the type of text it should always have a no text option and 3 other options …
// then it creates the image after u select the options."*
//
// The artist writes the idea AND all the answers in ONE call; the browser then
// walks through them with no more waiting. So picking is instant and works with
// a slow model. What a person already said is never asked again: a look picked in
// the Styles popup skips the first question, words in quotes (or "no words")
// skip the second.
//
// Pure and tested. No React, no fetch.
// ---------------------------------------------------------------------------
import { applyPatch, quotedText } from "./brief";
import type { DesignBrief, ShirtStyle } from "./types";

export interface Choice {
  id: string;
  label: string;
  /** A few words under the label: what it would look like. */
  line?: string;
  /** Style step: a saved style, when the look is one of Explore's. */
  styleId?: string;
  /** Style step: the look in words, when it is not. */
  direction?: string;
  /** Words step: exactly what is printed. Empty = no text. */
  words?: string[];
}

export interface Question {
  step: "style" | "words";
  ask: string;
  choices: Choice[];
}

export const NO_TEXT = "No text";
const MAX_LABEL = 40;
/** The owner's prompt: "Maximum 3-5 words for main text". */
const MAX_WORDS = 5;

const tidy = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const plain = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** "no text", "without words", "leave the text off" — a decision about lettering, not a title. */
export function saysNoText(text: string): boolean {
  return /\b(no|without|zero|skip( the)?|leave( the)?)\s+(text|words?|lettering|title|writing)\b/i.test(text) || /^(none|nothing|no|nope|blank)$/i.test(text.trim());
}

/** A saved style by its name, however it is capitalised, with or without "The". */
export function styleNamed(name: string, styles: ShirtStyle[]): ShirtStyle | null {
  const key = plain(name).replace(/^the /, "");
  if (key.length < 3) return null;
  return styles.find((s) => plain(s.name).replace(/^the /, "") === key) ?? null;
}

/** The looks offered when the artist gave none, or too few. A photo leads with film; words lead with what suits the kind. */
export function stockLooks(brief: DesignBrief, photo: boolean): Omit<Choice, "id">[] {
  const film = { label: "Movie poster", line: "Real photo look, dramatic light, big title", styleId: "starter-hollywood-blockbuster" };
  const pop = { label: "Pop art", line: "Bold flat colours and halftone dots", direction: "pop art: flat saturated colour blocks, thick clean outlines and visible halftone dots over a posterised photo" };
  const screen = { label: "Retro screen print", line: "Faded inks, 70s poster feel", direction: "retro screen print: four faded spot inks, visible grain and slight mis-registration, a 1970s poster feel" };
  const boot = { label: "90s bootleg tee", line: "Big photo collage, airbrushed glow", direction: "1990s bootleg rap tee: large photographic portrait with smaller photos collaged around it, airbrushed glow and bold chrome title, no frame" };
  const funny = { label: "Straight-faced comedy", line: "Serious photo of a silly idea", styleId: "starter-absurdist-comedy" };
  const badge = { label: "Vintage badge", line: "Arched title, few flat inks", styleId: "starter-vintage-expedition-badge" };
  const crest = { label: "Chrome emblem", line: "Polished metal badge", styleId: "starter-3d-chrome-emblem" };
  const mono = { label: "Clean monogram", line: "Two inks, quiet and sharp", styleId: "starter-luxury-monogram" };
  const mascot = { label: "Sports mascot", line: "Fierce character, thick outlines", styleId: "starter-mascot-dynasty" };
  if (brief.kind === "logo") return [badge, crest, mono, mascot];
  if (brief.kind === "meme" && !photo) return [funny, pop, screen, boot];
  return [film, pop, screen, boot];
}

/** Titles from the words alone, for a turn with no AI. Plain on purpose, and each fits the subject. */
export function stockWords(brief: DesignBrief): string[] {
  const noun = brief.subject
    .replace(/^(turn|make|put|create|design|draw|give me|i want)\b.*?\b(of|with|a|an|my|the)\s+/i, "")
    .replace(/^(a|an|the|my|some|two|three)\s+/i, "")
    .split(/[,.;:]|\b(?:in|on|with|for|and|who|that|holding|riding|wearing|stealing|into)\b/i)[0]
    .trim()
    .split(" ")
    .slice(-2)
    .join(" ")
    .toUpperCase();
  const good = noun.length >= 3 && noun.length <= 20 && !/\b(THIS|IT|SHIRT|TEE|PHOTO|PICTURE|DESIGN|IMAGE)\b/.test(noun);
  return good ? [`${noun} CLUB`, `THE LAST ${noun}`, `BORN ${noun}`] : ["ONE OF ONE", "THE MAIN CHARACTER", "COMING SOON"];
}

export interface AskInput {
  /** What the person said this turn. */
  message: string;
  brief: DesignBrief;
  /** A look picked in the Styles popup. */
  style: ShirtStyle | null;
  photo: boolean;
  styles: ShirtStyle[];
  /** The artist's own suggestions, straight from the model: untrusted. */
  styleChoices?: unknown;
  wordChoices?: unknown;
}

/** The questions still worth asking, at most two, each with exactly four answers. */
export function questionsFor(input: AskInput): Question[] {
  const out: Question[] = [];
  if (!input.style && !input.brief.styleId) {
    const picks: Omit<Choice, "id">[] = [];
    const add = (c: Omit<Choice, "id">) => {
      if (picks.length < 4 && c.label && !picks.some((x) => plain(x.label) === plain(c.label) || (c.styleId && x.styleId === c.styleId))) picks.push(c);
    };
    for (const raw of Array.isArray(input.styleChoices) ? input.styleChoices : []) {
      const o = (raw && typeof raw === "object" ? raw : { label: raw }) as Record<string, unknown>;
      const label = tidy(o.label, MAX_LABEL);
      const saved = styleNamed(tidy(o.style, 60) || label, input.styles);
      const direction = tidy(o.direction, 280);
      if (!label || (!saved && !direction)) continue;
      add({ label, line: tidy(o.line, 70) || undefined, ...(saved ? { styleId: saved.id } : { direction }) });
    }
    for (const c of stockLooks(input.brief, input.photo)) if (!c.styleId || input.styles.some((s) => s.id === c.styleId)) add(c);
    out.push({ step: "style", ask: "Which look do you want?", choices: picks.map((c, i) => ({ ...c, id: `s${i + 1}` })) });
  }
  const told = quotedText(input.message).length > 0 || saysNoText(input.message);
  if (!told) {
    const titles: string[] = [];
    const add = (v: unknown) => {
      const t = tidy(Array.isArray(v) ? v.join(" ") : v, MAX_LABEL).replace(/^["“”]+|["“”]+$/g, "").trim();
      if (titles.length < 3 && t && t.split(" ").length <= MAX_WORDS && !saysNoText(t) && !titles.some((x) => plain(x) === plain(t))) titles.push(t);
    };
    for (const t of Array.isArray(input.wordChoices) ? input.wordChoices : []) add(t);
    if (input.brief.text.length) add(input.brief.text[0]);
    for (const t of stockWords(input.brief)) add(t);
    out.push({
      step: "words",
      ask: "Any words on it?",
      choices: [{ id: "w0", label: NO_TEXT, line: "Just the picture", words: [] }, ...titles.map((t, i) => ({ id: `w${i + 1}`, label: t, words: [t] }))],
    });
  }
  return out;
}

const ORDINALS = ["first", "second", "third", "fourth"];
/** The start of a request or a question, which must reach the artist and never be printed on a shirt. */
const REQUEST = /^(make|put|add|change|use|remove|take|move|turn|try|can|could|would|should|what|which|how|why|when|who|i|im|we|it|instead|give|show|more|less|bigger|smaller|different|something|another|please|go back|start over|cancel|stop|wait|help|surprise)\b/i;

/**
 * What a typed reply picks: the number, the letter, the ordinal, the label, a
 * saved style's name, or (for words) the exact words. Null means it was not an
 * answer, so the message goes to the artist as usual.
 */
export function matchAnswer(q: Question, said: string, styles: ShirtStyle[] = []): Choice | null {
  const text = said.replace(/\s+/g, " ").trim();
  if (!text || text.length > 80) return null;
  const quoted = quotedText(text);
  if (q.step === "words" && quoted.length) return { id: "said", label: quoted.join(" / "), words: quoted };
  const key = plain(text).replace(/^(ill take|lets do|lets go with|go with|i want|i like|pick|choose|give me|the|option|number|answer)\s+/, "").replace(/\s+(please|one|option)$/, "").replace(/^(the|option|number)\s+/, "");
  const n = /^[1-4]$/.test(key) ? Number(key) - 1 : /^[a-d]$/.test(key) ? key.charCodeAt(0) - 97 : ORDINALS.indexOf(key);
  if (n >= 0 && q.choices[n]) return q.choices[n];
  const exact = q.choices.find((c) => plain(c.label).replace(/^the /, "") === key);
  if (exact) return exact;
  if (q.step === "words" && saysNoText(text)) return q.choices.find((c) => !c.words?.length) ?? { id: "said", label: NO_TEXT, words: [] };
  if (q.step === "style") {
    const saved = styleNamed(key, styles);
    if (saved) return { id: "said", label: saved.name, styleId: saved.id };
  }
  const part = key.length >= 4 ? q.choices.filter((c) => plain(c.label).includes(key)) : [];
  if (part.length === 1) return part[0];
  if (/\?$/.test(text) || REQUEST.test(text)) return null;
  const words = text.split(" ").length;
  if (q.step === "words" && words <= MAX_WORDS) return { id: "said", label: text, words: [text] };
  if (q.step === "style" && words <= 4) return { id: "said", label: text, direction: text };
  return null;
}

/** The brief after an answer. A saved look brings its inks and finish and replaces the old direction; words replace the old words. */
export function applyAnswer(brief: DesignBrief, q: Question, c: Choice, styles: ShirtStyle[] = []): DesignBrief {
  if (q.step === "words") return applyPatch(brief, { text: c.words ?? [] });
  const saved = c.styleId ? styles.find((s) => s.id === c.styleId) : undefined;
  return { ...applyPatch(brief, { direction: c.direction ?? c.label, ...(saved?.finish ? { finish: saved.finish } : {}), ...(saved?.colors.length ? { palette: saved.colors.slice(0, 6) } : {}) }), styleId: c.styleId };
}
