// ---------------------------------------------------------------------------
// Which app lights up while you type, on the public front page.
//
// The page's whole argument is that the box in the middle reaches finished
// apps rather than answering in a text box, and the way it argues it is this:
// before you press anything, the panel of the app that would answer you lifts
// out of the haze. So the match has to happen on every keystroke, offline, in
// the browser, with no model call — a model round-trip would land after the
// sentence is finished and the point would be lost.
//
// How it scores. Every app carries terms from two places:
//
//   the catalog     its title, slug and tag, which is language written for a
//                   stranger already and is therefore worth matching against.
//   SAYS            what a person actually types, where that differs from what
//                   the catalog calls it. Nobody types "audio-driven video
//                   engine"; they type "music video for this song". These are
//                   hand-written, and only for apps where the gap is real.
//
// A phrase of two or more words outscores a single word, and a hit in the
// title outscores one in the tag, so "music video" finds Music Video Studio
// rather than every app whose overview mentions video. Below FLOOR nothing
// lights: a half-typed word should leave the haze alone instead of flickering
// through five apps on the way to the one you meant.
// ---------------------------------------------------------------------------

import type { FrontPageApp } from "./apps";
import { frontPageApps } from "./apps";

/** Words that carry no intent and would otherwise match everything. */
const STOP = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "built",
  "but",
  "by",
  "can",
  "could",
  "do",
  "does",
  "for",
  "from",
  "get",
  "give",
  "got",
  "has",
  "have",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "like",
  "make",
  "me",
  "my",
  "need",
  "of",
  "on",
  "one",
  "or",
  "our",
  "out",
  "please",
  "show",
  "so",
  "some",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "to",
  "up",
  "us",
  "want",
  "was",
  "we",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

/**
 * What people type, per app, where the catalog's own words would miss it.
 * Terms are matched whole: a multi-word term only counts as a phrase.
 *
 * Exported so a test can hold every key against the catalog: slugs here are
 * renamed in the catalog without the route changing, and a key left behind by
 * a rename would silently stop lighting its app.
 */
export const SAYS: Record<string, string[]> = {
  "seedance-studio": [
    "music video",
    "song",
    "track",
    "lyrics",
    "album",
    "beat",
    "audio",
  ],
  "cook-connect": [
    "dinner",
    "cook",
    "cooking",
    "recipe",
    "recipes",
    "meal",
    "eat",
    "food",
    "kitchen",
  ],
  "website-studio": [
    "website",
    "web site",
    "site",
    "landing page",
    "homepage",
    "web page",
    "barber",
    "shop site",
  ],
  "website-redesigner": [
    "redesign",
    "restyle",
    "refresh the look",
    "make it look better",
  ],
  "ea-lab": [
    "backtest",
    "back test",
    "trading idea",
    "strategy",
    "forex",
    "trading bot",
    "expert advisor",
  ],
  "trading-studio": ["trading", "trade", "charts", "market", "broker"],
  "app-builder": ["app", "build an app", "mobile app", "tool", "prototype"],
  "game-studio": ["game", "play", "level", "arcade"],
  "game-creator": ["unreal", "3d game", "game engine"],
  "image-studio": [
    "image",
    "picture",
    "photo",
    "logo",
    "poster",
    "artwork",
    "draw",
  ],
  "3d-assets": ["3d model", "3d asset", "mesh", "render a model"],
  jarvis: ["assistant", "remember", "my notes", "my calendar", "computer"],
  "personas-studio": [
    "post",
    "posting",
    "instagram",
    "tiktok",
    "social",
    "creator",
    "channel",
  ],
  "money-agent-studio": ["clips", "shorts", "monetize", "earnings", "faceless"],
  "viral-studio-content": ["viral", "save a clip", "keep this clip"],
  "custom-video-swap": ["face swap", "swap the character", "deepfake"],
  "motion-lab": ["visualizer", "music visual", "3d world from a song"],
  "youtube-videos": ["watch later", "youtube link", "save a video"],
  "find-my-life": ["lost", "find my", "keys", "wallet", "where is"],
  "dump-finder": ["dump", "landfill", "haul", "load"],
  "vendor-sourcing": ["supplier", "wholesale", "factory", "sourcing"],
  "buildflip-2": ["flip", "renovation", "rehab", "profit on a build"],
  "dtf-studio": ["shirt", "t shirt", "garment", "print"],
  "financial-bible": ["money", "finances", "budget", "invest"],
  "gods-eye-view": ["satellite", "map", "earth", "live planet"],
  "friends-night-out": [
    "night out",
    "bar",
    "club",
    "going out",
    "plans tonight",
  ],
  "baby-no-scroll": ["baby", "toddler", "kid", "child"],
  "client-review": ["client", "approve", "feedback", "send it to"],
  "projects-timeline": [
    "what changed",
    "history of my apps",
    "what should i build next",
  ],
  "queue-247": ["queue", "overnight", "while i sleep", "autonomous"],
  "search-infrastructure": ["search", "look it up"],
  "text-inbox": ["text", "sms", "reply to a text"],
  "iphone-notes": ["note", "notes app"],
  "prompt-architect": ["prompt", "better prompt"],
  "ai-rankings": ["best model", "which model", "leaderboard"],
};

/** The four lines printed under the box, each wired to the app it opens. */
export interface StartLine {
  text: string;
  slug: string;
}

export const START_LINES: StartLine[] = [
  { text: "make me a music video for this song", slug: "seedance-studio" },
  { text: "find me a dinner I can cook tonight", slug: "cook-connect" },
  { text: "build me a website for my barber", slug: "website-studio" },
  { text: "backtest this trading idea", slug: "ea-lab" },
];

/** Below this nothing lights up. */
const FLOOR = 3;

const WEIGHT = { says: 4, title: 3, slug: 2, tag: 1 } as const;

export interface Match {
  app: FrontPageApp;
  score: number;
}

/**
 * The app that would answer this sentence, or null while it is too vague.
 * Ranked, so the caller can dim the runners-up rather than only lift one.
 */
export function rankApps(
  typed: string,
  apps: FrontPageApp[] = frontPageApps(),
): Match[] {
  const text = normalise(typed);
  if (text.length < 3) return [];
  const words = text.split(" ").filter((w) => w.length > 2 && !STOP.has(w));
  if (words.length === 0) return [];

  return apps
    .map((app) => ({ app, score: scoreApp(app, text, words) }))
    .filter((m) => m.score >= FLOOR)
    .sort(
      (a, b) => b.score - a.score || a.app.title.localeCompare(b.app.title),
    );
}

/** The one panel that lifts. */
export function matchApp(
  typed: string,
  apps: FrontPageApp[] = frontPageApps(),
): FrontPageApp | null {
  return rankApps(typed, apps)[0]?.app ?? null;
}

function scoreApp(app: FrontPageApp, text: string, words: string[]): number {
  let score = 0;

  for (const term of SAYS[app.slug] ?? []) {
    if (hasTerm(text, words, term)) score += WEIGHT.says * weightOfTerm(term);
  }
  score += fieldScore(app.title, text, words) * WEIGHT.title;
  score += fieldScore(app.slug.replace(/-/g, " "), text, words) * WEIGHT.slug;
  score += fieldScore(app.tag, text, words) * WEIGHT.tag;

  return score;
}

/**
 * How much of a field the typed words cover. A field's own stop words are
 * dropped too, so "The assistant that can actually reach your computer" is
 * matched on "assistant", "reach" and "computer" and not on "that" or "your".
 */
function fieldScore(field: string, text: string, words: string[]): number {
  const terms = normalise(field)
    .split(" ")
    .filter((w) => w.length > 2 && !STOP.has(w));
  if (terms.length === 0) return 0;
  let hits = 0;
  for (const term of new Set(terms)) if (words.includes(term)) hits += 1;
  // A two-word run of the field appearing verbatim is worth more than two
  // scattered words: "music video" in the title beats "video" plus "music".
  for (let i = 0; i < terms.length - 1; i += 1) {
    if (text.includes(`${terms[i]} ${terms[i + 1]}`)) hits += 1;
  }
  return hits;
}

/** A multi-word term must appear as a phrase; a single word as a whole word. */
function hasTerm(text: string, words: string[], term: string): boolean {
  const t = normalise(term);
  return t.includes(" ") ? text.includes(t) : words.includes(t);
}

/** Longer phrases are more certain than single words. */
function weightOfTerm(term: string): number {
  return term.trim().includes(" ") ? 2 : 1;
}

function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
