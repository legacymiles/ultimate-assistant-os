// ---------------------------------------------------------------------------
// "How do I set up the Notes Shortcut?" → the tutorial that answers it.
//
// Jarvis asks this before writing a paragraph. If a tutorial matches well
// enough it launches instead, because showing someone the button beats
// describing it. Deliberately keyword-based and pure: a model is not needed to
// decide this, and when the key is missing it still works.
// ---------------------------------------------------------------------------

import { PROJECTS } from "@/lib/catalog";
import type { Tutorial } from "./types";

const STOP = new Set([
  "how", "do", "does", "the", "and", "for", "with", "this", "that", "what", "where", "when", "can",
  "you", "your", "from", "into", "about", "use", "using", "set", "please", "show", "tell", "walk",
  "help", "there", "then", "they", "have", "need", "want", "would", "could", "should", "again",
]);

export function terms(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2 && !STOP.has(w)),
    ),
  ];
}

export interface Match {
  tutorial: Tutorial;
  score: number;
  /** The words that made it match, so Jarvis can say why. */
  hit: string[];
}

/** How many of a question's words this tutorial is about, and how strongly. */
export function scoreTutorial(t: Tutorial, question: string): Match {
  const asked = terms(question);
  if (!asked.length) return { tutorial: t, score: 0, hit: [] };
  const app = PROJECTS.find((p) => p.slug === t.slug);
  const slugWords = new Set(terms(`${t.slug} ${app?.title ?? ""}`));
  const keywords = new Set(t.keywords);
  const titleWords = new Set(terms(t.title));
  const summaryWords = new Set(terms(t.summary));
  const stepWords = new Set(terms(t.steps.map((s) => s.title).join(" ")));

  let score = 0;
  const hit: string[] = [];
  for (const word of asked) {
    // Naming the app is the strongest signal there is: "my Notes app".
    let points = 0;
    if (slugWords.has(word)) points = 5;
    else if (keywords.has(word)) points = 3;
    else if (titleWords.has(word)) points = 3;
    else if (stepWords.has(word)) points = 2;
    else if (summaryWords.has(word)) points = 1;
    if (points) {
      score += points;
      hit.push(word);
    }
  }
  return { tutorial: t, score, hit };
}

/** Enough overlap to open a tour rather than answer in words. */
export const LAUNCH_FLOOR = 6;

/**
 * Best first. Only approved tutorials are ever considered — a draft is not
 * something a reader may be shown, whoever asks for it.
 */
export function matchTutorials(tutorials: Tutorial[], question: string): Match[] {
  return tutorials
    .filter((t) => t.status === "approved")
    .map((t) => scoreTutorial(t, question))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.tutorial.title.localeCompare(b.tutorial.title));
}

/** The one to launch, or nothing — in which case Jarvis answers in words. */
export function pickTutorial(tutorials: Tutorial[], question: string): Match | null {
  const best = matchTutorials(tutorials, question)[0];
  return best && best.score >= LAUNCH_FLOOR ? best : null;
}

/** The URL that opens an app with a tutorial already running. */
export function tourUrl(t: Tutorial, route?: string): string {
  const app = route ?? PROJECTS.find((p) => p.slug === t.slug)?.appUrl ?? `/apps/${t.slug}`;
  const join = app.includes("?") ? "&" : "?";
  return `${app}${join}tutorial=${encodeURIComponent(t.id)}`;
}
