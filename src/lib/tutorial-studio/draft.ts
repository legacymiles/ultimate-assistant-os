// ---------------------------------------------------------------------------
// Writing the first draft of a tutorial.
//
// The important idea in this file: the model is NOT allowed to invent a
// selector. It is handed the list of elements that were just read off the live
// page, each with the words printed on it, and a target it returns is kept
// only if it is one of those. Anything else is dropped and counted.
//
// That is what stops the failure this whole app exists to prevent — a
// confident walk-through pointing at a button that is not there. A model
// asked for CSS selectors will happily write `.settings-button`, which looks
// right, passes review, and highlights nothing.
//
// The same facts drive the offline draft, so a hub with no AI key still
// produces a tutorial whose buttons are real.
// ---------------------------------------------------------------------------

import { MAX_BODY, MAX_STEPS, MAX_TITLE, type NewTutorial } from "./engine";
import type { Device, Side, TutorialStep } from "./types";

/** One element read off the live page, with the words a person sees on it. */
export interface PageHook {
  /** A selector that matched on the page when it was read. */
  selector: string;
  /** The visible text, aria-label or placeholder — what a reader would call it. */
  label: string;
  kind: "hook" | "id" | "testid" | "label" | "text";
}

/** Everything known about an app when drafting: its record, plus the live page. */
export interface AppFacts {
  slug: string;
  title: string;
  route: string;
  whatItDoes: string;
  features: string[];
  /** Other pages of this app, from its record. */
  pages: string[];
  /** Read off the live page. Empty when the page could not be read. */
  hooks: PageHook[];
}

export const MAX_HOOKS = 60;

/** First sentence, so a 300-word overview becomes one line a reader will read. */
export function firstSentence(text: string, max = 200): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const cut = /(?<=[.!?])\s/.exec(clean);
  // `cut.index` is the space AFTER the full stop, so slicing to it keeps the
  // punctuation and leaves no trailing space for `featureTitle` to trip on.
  const one = cut ? clean.slice(0, cut.index) : clean;
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
}

/** A feature bullet's bold lead-in: "Shopping goes to To-Buy, as one card." */
export function featureTitle(feature: string): string {
  return firstSentence(feature, MAX_TITLE).replace(/[.]$/, "");
}

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3);

/**
 * The feature bullet that best explains this button, or nothing.
 *
 * Only a real word overlap counts. A body invented to fill the gap would read
 * like a tutorial and mean nothing, which is worse than saying less.
 */
export function featureFor(hook: PageHook, features: string[]): string | null {
  const label = new Set(words(hook.label));
  if (!label.size) return null;
  let best: { feature: string; score: number } | null = null;
  for (const feature of features) {
    const score = words(featureTitle(feature)).filter((w) => label.has(w)).length;
    if (score > 0 && (!best || score > best.score)) best = { feature, score };
  }
  return best ? best.feature : null;
}

const step = (id: string, title: string, body: string, extra: Partial<TutorialStep> = {}): TutorialStep => ({
  id,
  title: title.slice(0, MAX_TITLE),
  body: body.slice(0, MAX_BODY),
  targets: [],
  side: "bottom",
  device: "any",
  ...extra,
});

export const OFFLINE_NOTE =
  "Drafted without AI, from this app's own record and the buttons actually on its screen. The words are plain — read each step before you approve it.";

/**
 * The no-key draft.
 *
 * It is not a placeholder: the steps that point at a button point at one that
 * was read off the live page a moment ago, so previewing it works and the
 * owner is editing words rather than hunting selectors.
 */
export function draftOffline(facts: AppFacts, ask = ""): NewTutorial {
  const steps: TutorialStep[] = [];
  const title = ask.trim() ? firstSentence(ask, MAX_TITLE) : `How to use ${facts.title}`;

  steps.push(
    step("s1", `Welcome to ${facts.title}`, firstSentence(facts.whatItDoes) || `This is ${facts.title}.`, {
      path: facts.route,
    }),
  );

  const hooks = facts.hooks.slice(0, 8);
  for (const hook of hooks) {
    if (steps.length >= MAX_STEPS - 1) break;
    const feature = featureFor(hook, facts.features);
    const body = feature
      ? firstSentence(feature, MAX_BODY)
      : `This is ${hook.label}. Give it a try — nothing here saves until you say so.`;
    steps.push(step(`s${steps.length + 1}`, hook.label.slice(0, MAX_TITLE), body, { targets: [hook.selector] }));
  }

  // No buttons could be read (the page would not load, or it has no hooks):
  // fall back to the record's features as notes about the screen. Honest, and
  // still a real starting point for the owner to point at things himself.
  if (!hooks.length) {
    for (const feature of facts.features.slice(0, 6)) {
      if (steps.length >= MAX_STEPS - 1) break;
      steps.push(step(`s${steps.length + 1}`, featureTitle(feature), firstSentence(feature, MAX_BODY)));
    }
  }

  steps.push(
    step(`s${steps.length + 1}`, "That is it", `You have seen the main parts of ${facts.title}. Start this tutorial again any time.`),
  );

  return {
    slug: facts.slug,
    title,
    summary: `A walk-through of ${facts.title}, ${hooks.length ? "pointing at the buttons on the screen" : "from its record"}.`,
    steps,
    source: "offline",
    note: OFFLINE_NOTE,
    keywords: keywordsFor(facts, ask),
  };
}

/** Words that should launch this tutorial when someone asks Jarvis a question. */
export function keywordsFor(facts: AppFacts, ask = ""): string[] {
  const base = [facts.slug, ...words(facts.title), ...words(ask)];
  return [...new Set(base.map((w) => w.toLowerCase()))].filter(Boolean).slice(0, 12);
}

// ---------------------------------------------------------------------------
// Asking the model
// ---------------------------------------------------------------------------

export function systemPrompt(facts: AppFacts): string {
  const list = facts.hooks.map((h, i) => `${i + 1}. selector: ${h.selector}  |  the words on it: ${h.label || "(no words)"}`).join("\n");
  return [
    "You write short, interactive tutorials for one app inside a personal website.",
    "The reader is not a developer. Write the way a patient person talks: plain words, no jargon, no marketing.",
    "",
    "HOW A TUTORIAL WORKS: each step highlights ONE element on the real page and shows a small popover next to it.",
    "",
    "THE RULE YOU MUST NOT BREAK: a step's `target` must be copied EXACTLY from the list of elements below.",
    "That list was read off the live page moments ago. Any selector you invent will highlight nothing,",
    "and the reader will think the app is broken. If no element in the list fits a step, use an empty",
    "target and write the step as a note about the whole screen. That is always better than a wrong target.",
    "",
    facts.hooks.length ? `ELEMENTS ON THE PAGE (${facts.hooks.length}):\n${list}` : "NO ELEMENTS COULD BE READ. Every step must have an empty target.",
    "",
    `THE APP: ${facts.title} at ${facts.route}.`,
    facts.whatItDoes ? `WHAT IT DOES: ${facts.whatItDoes}` : "",
    facts.features.length ? `ITS FEATURES:\n${facts.features.slice(0, 12).map((f) => `- ${f}`).join("\n")}` : "",
    "",
    "Answer with JSON only:",
    '{"title":"...","summary":"...","steps":[{"title":"...","body":"...","target":"","device":"any|phone|laptop","side":"top|right|bottom|left|over","missingNote":"..."}]}',
    "",
    `RULES: 4 to 10 steps. A title of at most ${MAX_TITLE} characters, no full stop. A body of one or two sentences.`,
    'Start with a step that says what the app is for. End with a short "That is it" step.',
    'Use device "phone" or "laptop" only for a step that genuinely only exists on that screen; otherwise "any".',
    "`missingNote` is the one sentence a reader sees if that element is not on their screen — write it in plain English.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function userPrompt(facts: AppFacts, ask: string): string {
  const want = ask.trim();
  return want
    ? `Write the tutorial for: ${want}`
    : `Write a tutorial that walks someone through ${facts.title} for the first time.`;
}

const asSide = (v: unknown): Side => {
  const s = typeof v === "string" ? v : "";
  return s === "top" || s === "right" || s === "left" || s === "over" ? s : "bottom";
};

const asDevice = (v: unknown): Device => (v === "phone" || v === "laptop" ? v : "any");

export interface ParsedDraft {
  draft: NewTutorial;
  /** Selectors the model invented, which were dropped. Shown to the owner. */
  invented: string[];
}

/**
 * The model's answer, with every made-up target removed.
 *
 * A step whose target is dropped is kept as a note about the screen rather
 * than thrown away: its words are usually fine, and a note is honest.
 */
export function parseDraft(raw: unknown, facts: AppFacts, ask = ""): ParsedDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const allowed = new Set(facts.hooks.map((h) => h.selector));
  const rows = Array.isArray(r.steps) ? r.steps : [];
  const invented: string[] = [];
  const steps: TutorialStep[] = [];

  for (const row of rows.slice(0, MAX_STEPS)) {
    if (!row || typeof row !== "object") continue;
    const s = row as Record<string, unknown>;
    const title = typeof s.title === "string" ? s.title.trim() : "";
    const body = typeof s.body === "string" ? s.body.trim() : "";
    if (!title && !body) continue;
    const wanted = typeof s.target === "string" ? s.target.trim() : "";
    let targets: string[] = [];
    if (wanted) {
      if (allowed.has(wanted)) targets = [wanted];
      else invented.push(wanted);
    }
    const missingNote = typeof s.missingNote === "string" ? s.missingNote.trim() : "";
    steps.push(
      step(`s${steps.length + 1}`, title || "This step", body, {
        targets,
        side: asSide(s.side),
        device: asDevice(s.device),
        ...(missingNote ? { missingNote: missingNote.slice(0, MAX_BODY) } : {}),
      }),
    );
  }

  if (!steps.length) return null;
  const title = typeof r.title === "string" && r.title.trim() ? r.title.trim() : `How to use ${facts.title}`;
  const summary = typeof r.summary === "string" ? r.summary.trim() : "";
  const note = invented.length
    ? `Jarvis wrote this. ${invented.length} step${invented.length === 1 ? "" : "s"} asked for a button that is not on the page, so ${invented.length === 1 ? "it" : "they"} became a note about the screen instead of pointing at nothing. Preview it before you approve it.`
    : "Jarvis wrote this. Preview it on the real screen before you approve it.";

  return {
    draft: { slug: facts.slug, title, summary, steps, source: "ai", note, keywords: keywordsFor(facts, ask) },
    invented,
  };
}
