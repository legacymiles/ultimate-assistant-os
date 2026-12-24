// ---------------------------------------------------------------------------
// The improvement chat — where the owner types an idea of their own.
//
// It works with no model and no keys. Typing "cook connect should remember my
// last bid" makes a real card against Cook Connect, with the owner's own
// sentence kept word for word, before any AI is involved. A model, when one
// answers, only sharpens the wording and may add related ideas — it is never
// the thing that makes the feature work.
//
// Pure, so every bit of it is tested without a browser.
// ---------------------------------------------------------------------------

import { improvementId, type Improvement } from "./types";

export interface AppRef {
  slug: string;
  title: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Which app the owner is talking about.
 *
 * Longest title first, so "Music Video Studio" is not swallowed by "Music".
 * An explicit "@slug" always wins, and the app the page has open is the
 * fallback — if they are looking at Cook Connect and type "add a rematch
 * button", they mean Cook Connect.
 */
export function appFromText(text: string, apps: AppRef[], open?: string): AppRef | null {
  const at = text.match(/@([a-z0-9][a-z0-9-]{1,60})/i);
  if (at) {
    const hit = apps.find((a) => a.slug === at[1].toLowerCase());
    if (hit) return hit;
  }
  const hay = ` ${norm(text)} `;
  const ranked = [...apps].sort((a, b) => b.title.length - a.title.length);
  for (const app of ranked) {
    const title = norm(app.title);
    if (title.length >= 4 && hay.includes(` ${title} `)) return app;
    const slug = norm(app.slug);
    if (slug.length >= 4 && hay.includes(` ${slug} `)) return app;
  }
  if (open) {
    const hit = apps.find((a) => a.slug === open);
    if (hit) return hit;
  }
  return null;
}

/** The first sentence, trimmed to a card title. */
export function titleFrom(text: string): string {
  const clean = text.replace(/@[a-z0-9-]+/gi, " ").replace(/\s+/g, " ").trim();
  const sentence = clean.split(/(?<=[.!?])\s+/)[0] ?? clean;
  const line = (sentence.length < 12 ? clean : sentence).trim().replace(/[.,;:]+$/, "");
  if (!line) return "";
  const capped = line.length > 110 ? `${line.slice(0, 107)}…` : line;
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

/** Shorter than this and it is not an idea, it is a typo. */
export const MIN_IDEA_CHARS = 8;

export interface DraftInput {
  text: string;
  apps: AppRef[];
  /** The app whose page the chat was typed on, if any. */
  open?: string;
  now: Date;
}

/**
 * The owner's words as a card, with no model involved.
 *
 * Confidence is 100 and never anything else: they asked for it, so there is
 * nothing to be unsure about. The evidence line is the fact that they said
 * it, which is the strongest evidence this page can hold.
 */
export function draftFromChat(input: DraftInput): Improvement | null {
  const text = input.text.replace(/\s+/g, " ").trim();
  if (text.length < MIN_IDEA_CHARS) return null;
  const title = titleFrom(text);
  if (!title) return null;
  const app = appFromText(text, input.apps, input.open);
  const slug = app?.slug ?? "";
  const day = input.now.toISOString().slice(0, 10);
  return {
    id: improvementId("owner", slug, title),
    slug,
    app: app?.title ?? "The hub",
    kind: "owner",
    title,
    why: app
      ? `You asked for this on ${day}. It is yours, so it sits above everything the scanner found.`
      : `You asked for this on ${day}. No app was named, so it is filed against the hub — say the app's name and it moves.`,
    firstStep: app
      ? `Open docs/apps/${app.slug}.md, add this to Requested, then build it.`
      : "Name the app it belongs to, so it can be filed in that app's queue.",
    effort: text.length > 160 ? "a session" : "hours",
    confidence: 100,
    evidence: [`You typed it here on ${day}: "${text.slice(0, 200)}"`],
    prompt: app ? `${app.title}: ${text}` : text,
    source: "you",
    at: input.now.toISOString(),
  };
}

/** What the page says back when no model answered. Plain, and never a lie. */
export function offlineReply(idea: Improvement | null, text: string): string {
  if (!idea) {
    return text.trim().length
      ? "That was too short to file as an idea — give me a sentence and I'll make a card for it."
      : "Type what you want changed and I'll make a card you can accept.";
  }
  return idea.slug
    ? `Filed against ${idea.app}. It's at the top of To decide — accept it and it goes into ${idea.app}'s build queue.`
    : "Filed, but I couldn't tell which app you meant — say its name and I'll move it.";
}

// --- the deeper look ------------------------------------------------------------

export interface DeepenInput {
  /** The app being examined. */
  app: { slug: string; title: string; whatItDoes: string; features: string[]; mustKeep: string[]; requested: string[] };
  /** Recent shipped changes to it, newest first, one line each. */
  edits: string[];
  /** Improvements already on the board for it, so the model does not repeat them. */
  known: string[];
  /** Ones the owner denied, so it avoids that direction. */
  denied: string[];
}

const DIGEST_CHARS = 9_000;

/**
 * What the model reads when the owner asks for a deeper look at one app.
 *
 * Only facts go in — what the app does, what shipped, what is already on the
 * board. Never the owner's chat history: ideas about an app should come from
 * the app, not from a conversation the model can pattern-match on.
 */
export function buildDeepenDigest(input: DeepenInput): string {
  const lines: string[] = [];
  lines.push(`## The app: ${input.app.title} (${input.app.slug})`);
  if (input.app.whatItDoes) lines.push(input.app.whatItDoes.slice(0, 1200));
  if (input.app.features.length) {
    lines.push("", "## What it already does (do not propose these again)");
    for (const f of input.app.features.slice(0, 40)) lines.push(`- ${f.slice(0, 200)}`);
  }
  if (input.app.mustKeep.length) {
    lines.push("", "## Must keep working (never propose removing these)");
    for (const m of input.app.mustKeep.slice(0, 25)) lines.push(`- ${m.slice(0, 200)}`);
  }
  if (input.app.requested.length) {
    lines.push("", "## Already written down as wanted (already on the board, do not repeat)");
    for (const r of input.app.requested.slice(0, 20)) lines.push(`- ${r.slice(0, 200)}`);
  }
  if (input.edits.length) {
    lines.push("", "## Recently shipped to it, newest first");
    for (const e of input.edits.slice(0, 25)) lines.push(`- ${e.slice(0, 200)}`);
  }
  if (input.known.length) {
    lines.push("", "## Already on the board (do not repeat)");
    for (const k of input.known.slice(0, 40)) lines.push(`- ${k.slice(0, 160)}`);
  }
  if (input.denied.length) {
    lines.push("", "## The owner said no to these (avoid this direction)");
    for (const d of input.denied.slice(0, 30)) lines.push(`- ${d.slice(0, 160)}`);
  }
  const text = lines.join("\n");
  return text.length > DIGEST_CHARS ? `${text.slice(0, DIGEST_CHARS)}\n…(cut for length)` : text;
}

/** Ideas a model returns are tagged "jarvis" and capped, however many it sent. */
export const MAX_DEEPEN_IDEAS = 6;
