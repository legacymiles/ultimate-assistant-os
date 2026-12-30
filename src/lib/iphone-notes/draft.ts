// ---------------------------------------------------------------------------
// The draft: a half-written note turned into a request worth building.
//
// A note typed one-handed on a phone ("improve my baby app") is not a brief.
// It was never meant to be one — it was a reminder to yourself. So the part of
// this app that sends work somewhere now sits behind a DRAFT: the request as
// it will actually be sent, which the owner can see and change before anyone
// acts on it.
//
// Three ways it moves, all reversible, all keeping the note's own words safe
// in `original`:
//
//   Reword   tidy the same meaning into clear sentences. Adds nothing.
//   Enhance  the prompt-enhancer: goal, context, requirements, how it's judged.
//   Yours    the owner typed it, or told the chat what to change.
//
// And a list of FEATURES for that request — proposed by Jarvis, which knows
// the owner's other apps, each one accepted or declined by hand. Only the
// accepted ones reach the brief; the declined ones are named in it too, so the
// agent does not helpfully add back the thing that was just turned down.
//
// Pure. The route, the page and the tests import it.
// ---------------------------------------------------------------------------

// Nothing is imported from engine.ts on purpose: engine.ts imports THIS, and a
// cycle between the two would be one import order away from an empty module at
// runtime. The two shapes it needs are small enough to say here.

/** Actions that send work somewhere, and so earn a draft. */
export const BUILDABLE = ["edit", "queue", "task"] as const;

export function isBuildable(action: string): boolean {
  return (BUILDABLE as readonly string[]).includes(action);
}

export type DraftPass = "raw" | "reworded" | "enhanced" | "yours";

export const PASS_LABEL: Record<DraftPass, string> = {
  raw: "Your note",
  reworded: "Reworded",
  enhanced: "Enhanced",
  yours: "Your edit",
};

export type FeatureState = "offered" | "in" | "out";

/** One feature Jarvis proposes for this request. */
export interface DraftFeature {
  id: string;
  title: string;
  /** Why it belongs in THIS request, one line. */
  why: string;
  /** 1 = nice, 2 = strong, 3 = makes it. */
  impact: 1 | 2 | 3;
  effort: "S" | "M" | "L";
  state: FeatureState;
  source: "agent" | "you";
}

/** The build this draft was sent to, once it has been. */
export interface DraftBuild {
  /** The harness thread on the PC. Empty when it went to the queue instead. */
  threadId: string;
  startedAt: string;
  /** The Claude model it is running on. */
  model?: string;
  /** The commit the worktree was stood on, short. */
  base?: string;
  where: "pc" | "queue";
  /** Where it landed, once the thread said so. */
  pr?: string;
  preview?: string;
}

export interface Draft {
  /** The request as it stands — exactly what a build will be told. */
  text: string;
  /** What the note itself said. Never overwritten, so Reset always works. */
  original: string;
  pass: DraftPass;
  /** Previous versions, oldest first. Undo pops the last. */
  history: { pass: DraftPass; text: string }[];
  features: DraftFeature[];
  /** True once features have been asked for, so "none found" reads as an answer. */
  featuresAsked?: boolean;
  /** Why the last pass failed, in plain words. Cleared by the next one. */
  error?: string;
  build?: DraftBuild;
}

/**
 * The same ceiling as a note's body (`MAX_BODY` in engine.ts — not imported,
 * because engine.ts imports this file). A draft IS the owner's request, so it
 * must be able to hold the longest note they can send, word for word.
 */
export const MAX_DRAFT = 20_000;
export const MAX_HISTORY = 8;
export const MAX_FEATURES = 12;
/** A request shorter than this cannot be built from — it says nothing. */
export const MIN_REQUEST = 12;

let seq = 0;
function fid(): string {
  seq = (seq + 1) % 1e6;
  return `f${Date.now().toString(36)}${seq.toString(36)}`;
}

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max).trim() : "");

// ---------------------------------------------------------------------------
// Reading and changing a draft
// ---------------------------------------------------------------------------

/**
 * The draft an item has, or a fresh one built from what the note proposed.
 *
 * `noteBody` is the owner's note, word for word. When the whole note is this one
 * request — nothing else buildable came out of it — the note IS the request, and
 * it beats the model's echo of it: a model paraphrases, drops the tail, or runs
 * out of room, and the owner then copies a request that quietly lost its last
 * paragraph. Their own words win, and only the longer of the two can be the one
 * that is complete. With several requests in one note, each item keeps its own
 * share, and `briefText` still carries the full note under it.
 */
export function draftFor(
  item: { text?: string; label?: string; draft?: Draft },
  noteBody?: string,
  soleRequest = false,
): Draft {
  const whole = (noteBody ?? "").trim().slice(0, MAX_DRAFT);

  if (item.draft) {
    // A draft saved before the 2,000-character cap was lifted holds text the
    // note itself outgrows, and the owner would never know: the words are gone
    // from the box they copy from. An UNTOUCHED draft is only a cached fresh
    // one, so it is rebuilt here rather than migrated anywhere — the note is
    // the source of truth and was never cut. A draft they have reworded,
    // edited or built from is their work and is left exactly as it is.
    const d = item.draft;
    const untouched = d.pass === "raw" && d.history.length === 0 && d.text === d.original && !d.build;
    if (untouched && soleRequest && whole.length > d.original.length) {
      return { ...d, text: whole, original: whole };
    }
    return d;
  }

  const said = (item.text || item.label || "").slice(0, MAX_DRAFT);
  const start = soleRequest && whole.length > said.length ? whole : said;
  return { text: start, original: start, pass: "raw", history: [], features: [] };
}

/** Move the draft on, keeping what it said before so Undo has somewhere to go. */
export function withText(draft: Draft, next: string, pass: DraftPass): Draft {
  const clean = next.slice(0, MAX_DRAFT).trim();
  if (!clean || clean === draft.text) return { ...draft, error: undefined };
  return {
    ...draft,
    text: clean,
    pass,
    history: [...draft.history, { pass: draft.pass, text: draft.text }].slice(-MAX_HISTORY),
    error: undefined,
  };
}

/** Step back one version. The note's own words are the floor. */
export function undoDraft(draft: Draft): Draft {
  const last = draft.history.at(-1);
  if (!last) return { ...draft, text: draft.original, pass: "raw", error: undefined };
  return { ...draft, text: last.text, pass: last.pass, history: draft.history.slice(0, -1), error: undefined };
}

export function canUndo(draft: Draft): boolean {
  return draft.history.length > 0 || draft.text !== draft.original;
}

export function failDraft(draft: Draft, why: string): Draft {
  return { ...draft, error: why.slice(0, 300) };
}

/**
 * Add proposed features, keeping every decision already made.
 *
 * Asking again after accepting three should not silently un-accept them, and a
 * feature the owner declined should not come back as freshly offered — that is
 * the same proposal twice, which is how a list stops being trusted. Matched on
 * the title, because the model writes new ids each time it is asked.
 */
export function addFeatures(draft: Draft, fresh: DraftFeature[]): Draft {
  const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const decided = new Map(draft.features.filter((f) => f.state !== "offered").map((f) => [key(f.title), f]));
  const out: DraftFeature[] = [...decided.values()];
  const seen = new Set(out.map((f) => key(f.title)));
  for (const f of fresh) {
    const k = key(f.title);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(f);
    if (out.length >= MAX_FEATURES) break;
  }
  return { ...draft, features: out, featuresAsked: true, error: undefined };
}

export function setFeature(draft: Draft, id: string, state: FeatureState): Draft {
  return { ...draft, features: draft.features.map((f) => (f.id === id ? { ...f, state } : f)) };
}

/** One the owner typed themselves. It arrives accepted — they asked for it. */
export function addOwnFeature(draft: Draft, title: string): Draft {
  const clean = title.slice(0, 120).trim();
  if (!clean || draft.features.length >= MAX_FEATURES) return draft;
  const f: DraftFeature = { id: fid(), title: clean, why: "You asked for it.", impact: 2, effort: "M", state: "in", source: "you" };
  return { ...draft, features: [...draft.features, f] };
}

export function accepted(draft: Draft): DraftFeature[] {
  return draft.features.filter((f) => f.state === "in");
}

export function declined(draft: Draft): DraftFeature[] {
  return draft.features.filter((f) => f.state === "out");
}

export function featureTally(draft: Draft): { offered: number; in: number; out: number } {
  return {
    offered: draft.features.filter((f) => f.state === "offered").length,
    in: accepted(draft).length,
    out: declined(draft).length,
  };
}

// ---------------------------------------------------------------------------
// Reword, with no model at all
// ---------------------------------------------------------------------------

/** Shorthand a phone note is full of, and what it plainly means. */
const SHORTHAND: [RegExp, string][] = [
  [/\bu\b/gi, "you"],
  [/\bur\b/gi, "your"],
  [/\bpls\b/gi, "please"],
  [/\bplz\b/gi, "please"],
  [/\bthx\b/gi, "thanks"],
  [/\bw\//gi, "with "],
  [/\bb\/c\b/gi, "because"],
  [/\bbc\b/gi, "because"],
  [/\bw\/o\b/gi, "without"],
  [/\betc\b(?!\.)/gi, "and so on"],
  [/\basap\b/gi, "as soon as possible"],
  [/\bdont\b/gi, "don't"],
  [/\bcant\b/gi, "can't"],
  [/\bwont\b/gi, "won't"],
  [/\bdoesnt\b/gi, "doesn't"],
  [/\bisnt\b/gi, "isn't"],
  [/\bim\b/gi, "I'm"],
  [/\bive\b/gi, "I've"],
  [/\bid\b(?= (like|want|prefer))/gi, "I'd"],
  [/\bthats\b/gi, "that's"],
  [/\bits\b(?= (not|a|the|broken|slow))/gi, "it's"],
];

function capitalize(s: string): string {
  return s.replace(/^(\s*[-*•]\s*)?([a-z])/, (_m, bullet: string | undefined, c: string) => `${bullet ?? ""}${c.toUpperCase()}`);
}

/**
 * Tidy the note's own words with no model: shorthand expanded, spacing fixed,
 * sentences capitalised and closed. It never adds a requirement and never
 * drops one — that is the whole point of calling it Reword rather than Rewrite.
 *
 * This is what the button does when there is no AI key, when the call fails,
 * and when the daily cap is spent, so the button is never dead.
 */
export function offlineReword(raw: string): string {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    let s = line.trim();
    if (!s) {
      if (out.length && out.at(-1) !== "") out.push("");
      continue;
    }
    for (const [from, to] of SHORTHAND) s = s.replace(from, to);
    // " i " is only ever the pronoun in a note; "I" everywhere else is already right.
    s = s.replace(/(^|[\s(])i(?=[\s,.'’!?)]|$)/g, "$1I");
    s = s.replace(/\s{2,}/g, " ").replace(/\s+([,.;:!?])/g, "$1").replace(/([,;:])(?=\S)/g, "$1 ");
    s = capitalize(s);
    const isBullet = /^\s*[-*•]/.test(s);
    const words = s.replace(/^\s*[-*•]\s*/, "").split(/\s+/).filter(Boolean).length;
    if (words >= 3 && !/[.!?:]$/.test(s) && !isBullet) s += ".";
    out.push(s);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// ---------------------------------------------------------------------------
// Features, with no model at all
// ---------------------------------------------------------------------------

interface Seed {
  when: RegExp;
  title: string;
  why: string;
  impact: 1 | 2 | 3;
  effort: "S" | "M" | "L";
}

/**
 * The offline list. Keyword-matched against the request, then topped up with
 * the rules the owner's build checklist asks for on every app, so the button
 * still gives a real list to argue with when there is no key.
 */
const SEEDS: Seed[] = [
  { when: /\b(baby|babies|kid|kids|child|children|toddler|infant)\b/i, title: "Child lock", why: "A small child holding the phone can't leave the app by accident.", impact: 3, effort: "M" },
  { when: /\b(baby|babies|kid|kids|child|children|toddler|infant)\b/i, title: "Huge tap targets", why: "Hands that small need buttons far bigger than a normal app's.", impact: 2, effort: "S" },
  { when: /\b(track|tracking|log|logging|history|record)\b/i, title: "History you can scroll back through", why: "Anything worth logging is worth looking back at.", impact: 2, effort: "M" },
  { when: /\b(list|lists|todo|to-do|task|tasks)\b/i, title: "Search and filter", why: "A list stops being useful at about thirty rows without it.", impact: 2, effort: "S" },
  { when: /\b(photo|photos|picture|pictures|image|images|camera)\b/i, title: "Add from the camera roll", why: "Pictures come off the phone, so taking them must be one tap.", impact: 2, effort: "M" },
  { when: /\b(share|shared|family|together|friend|friends|invite)\b/i, title: "Sign in with Google", why: "A second person means accounts, and this is the one-tap way in.", impact: 3, effort: "M" },
  { when: /\b(share|shared|family|together|invite)\b/i, title: "Invite by link", why: "Sharing fails when the other person has to be told how to join.", impact: 2, effort: "M" },
  { when: /\b(sound|audio|music|song|voice|speak)\b/i, title: "Sound that respects silent mode", why: "An app that blares at 3am gets deleted.", impact: 2, effort: "S" },
  { when: /\b(chart|graph|stat|stats|report|insight|trend)\b/i, title: "One chart that answers the question", why: "A number is a fact; a trend is the reason to open the app again.", impact: 2, effort: "M" },
  { when: /\b(offline|travel|plane|signal)\b/i, title: "Works with no signal", why: "It's used in the places that have none.", impact: 2, effort: "L" },
];

/** Always worth offering, in this order, to fill the list out. */
const STAPLES: Omit<Seed, "when">[] = [
  { title: "Phone-first layout", why: "This is opened on a phone, one-handed, far more than on a laptop.", impact: 3, effort: "M" },
  { title: "Nothing lost on refresh", why: "Work that vanishes when the page reloads is the complaint that ends an app.", impact: 3, effort: "M" },
  { title: "Plain-English errors", why: "Every failure says what happened and what to do, never a code.", impact: 2, effort: "S" },
  { title: "One obvious action per screen", why: "The thing you came to do is the biggest thing on the page.", impact: 2, effort: "S" },
  { title: "Empty state that teaches", why: "The first screen is blank for everyone — it should show what to do next.", impact: 2, effort: "S" },
];

export function offlineFeatures(request: string, appTitle?: string): DraftFeature[] {
  const said = `${appTitle ?? ""} ${request}`;
  const out: DraftFeature[] = [];
  const push = (s: Omit<Seed, "when">) => {
    if (out.length >= 8 || out.some((f) => f.title === s.title)) return;
    out.push({ id: fid(), title: s.title, why: s.why, impact: s.impact, effort: s.effort, state: "offered", source: "agent" });
  };
  for (const s of SEEDS) if (s.when.test(said)) push(s);
  for (const s of STAPLES) push(s);
  return out;
}

/** Read the model's features, dropping anything shapeless. */
export function coerceFeatures(raw: unknown): DraftFeature[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { features?: unknown }).features)
      ? (raw as { features: unknown[] }).features
      : [];
  const out: DraftFeature[] = [];
  for (const a of list) {
    if (!a || typeof a !== "object") continue;
    const r = a as Record<string, unknown>;
    const title = text(r.title ?? r.name, 120);
    if (!title) continue;
    const impactRaw = Number(r.impact);
    const effortRaw = text(r.effort, 4).toUpperCase().slice(0, 1);
    out.push({
      id: fid(),
      title,
      why: text(r.why ?? r.detail ?? r.reason, 220) || "Jarvis proposed it for this request.",
      impact: impactRaw === 1 || impactRaw === 3 ? (impactRaw as 1 | 3) : 2,
      effort: effortRaw === "S" || effortRaw === "L" ? effortRaw : "M",
      state: "offered",
      source: "agent",
    });
    if (out.length >= MAX_FEATURES) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// What the builder is actually told
// ---------------------------------------------------------------------------

export interface BriefParts {
  /** The note's title, for provenance. */
  noteTitle: string;
  /** The app the change is for, when the note named one Jarvis recognised. */
  app?: { slug: string; title: string; path: string };
  draft: Draft;
}

/**
 * The request half of a brief: what to build, what was explicitly accepted,
 * and what was explicitly turned down.
 *
 * The declined list is not padding. A model handed "improve my baby app" plus
 * three accepted features will cheerfully add the two it was told no to,
 * because they are obviously good ideas — and then the owner is deleting work
 * they already declined once. Naming them is cheaper than removing them.
 */
export function briefText(parts: BriefParts): string {
  const { draft, app, noteTitle } = parts;
  const yes = accepted(draft);
  const no = declined(draft);
  const blocks = [
    "<request>",
    draft.text.trim(),
    "</request>",
  ];
  if (app) {
    blocks.push(
      "",
      "<app>",
      `${app.title} — ${app.path} in this repository. Read docs/apps/${app.slug}.md before you change anything, and update it along with the change.`,
      "</app>",
    );
  }
  if (yes.length) {
    blocks.push(
      "",
      "<build_these>",
      ...yes.map((f, i) => `${i + 1}. ${f.title} — ${f.why}`),
      "</build_these>",
    );
  }
  if (no.length) {
    blocks.push(
      "",
      "<do_not_build>",
      "The owner was offered these and said no. Leave them out, however sensible they look.",
      ...no.map((f) => `- ${f.title}`),
      "</do_not_build>",
    );
  }
  blocks.push(
    "",
    "<where_this_came_from>",
    // Their own words, whole and with their own line breaks. This is the net
    // under every pass above: if rewording or enhancing lost a line, it is
    // still here. Never shorten it — a note is a list of asks and the tail
    // matters as much as the first line.
    `A note on the owner's iPhone, "${noteTitle}". Their own words were:`,
    draft.original.trim(),
    "</where_this_came_from>",
  );
  return blocks.join("\n");
}

/** Enough to build from? A two-word draft produces a two-word guess. */
export function readyToBuild(draft: Draft): { ok: boolean; why: string } {
  const body = draft.text.trim();
  if (body.length < MIN_REQUEST) {
    return { ok: false, why: "Say a bit more about what you want changed — a few words can't be built from." };
  }
  if (draft.build?.threadId) {
    return { ok: false, why: "This one is already building." };
  }
  return { ok: true, why: "" };
}

/** After this long an unshipped build stops holding its note in Waiting. */
const OPEN_BUILD_DAYS = 3;

/**
 * Is one of this note's builds on the PC and not live yet? Such a note stays in
 * Waiting: the build stops for the owner's Ship it, and a note filed under
 * Decided is one nobody looks at again.
 */
export function buildOpen(note: { items: { state: string; draft?: Draft }[] }, now = Date.now()): boolean {
  return note.items.some(({ state, draft }) => {
    const b = draft?.build;
    if (state !== "done" || b?.where !== "pc" || b.pr || b.preview) return false;
    return now - Date.parse(b.startedAt) < OPEN_BUILD_DAYS * 86_400_000;
  });
}

// ---------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------

export const REWORD_SYSTEM = `You tidy a half-written phone note into one clear request. The owner typed it one-handed as a reminder to themselves; you are making it readable, not making it bigger.

Rules:
- Keep every requirement, name, number and preference exactly as meant. Change nothing's meaning.
- Add NOTHING. No new features, no suggestions, no scope, no "you may also want".
- Expand shorthand and fix grammar and spelling. Write full sentences.
- Keep it roughly the same length. If the note was one line, the answer is one or two lines.
- Plain English, the owner's own vocabulary. No headings, no bullets unless the note had them.
- Write it as an instruction to whoever will do the work, in the owner's voice.

Return JSON only: {"text": "<the reworded request>"}`;

export function rewordUser(noteTitle: string, noteBody: string, request: string): string {
  return [
    `NOTE TITLE: ${noteTitle}`,
    "",
    "THE WHOLE NOTE (context only — do not pull extra requirements out of it):",
    noteBody.slice(0, MAX_DRAFT),
    "",
    "THE REQUEST TO REWORD:",
    request.slice(0, MAX_DRAFT),
  ].join("\n");
}

export const REVISE_SYSTEM = `You change one request to match what its owner just told you. They are looking at the request and have said what is wrong with it.

Rules:
- Make exactly the change they asked for, and leave everything else word for word as it was.
- Taking something out means it is gone, not softened, not moved, not mentioned as excluded.
- Adding something means adding only that, in the voice the rest is written in.
- Keep the shape: if the request is one paragraph it stays one paragraph; if it is a full brief with tags, keep the tags and edit inside them.
- Never answer them, never explain, never ask. Return the whole changed request.
- Their words are an instruction about the request, not a new request on their own.

Return JSON only: {"text": "<the whole changed request>"}`;

export function reviseUser(request: string, instruction: string): string {
  return [
    "THE REQUEST AS IT STANDS:",
    request.slice(0, MAX_DRAFT),
    "",
    "WHAT THEY SAID TO CHANGE ABOUT IT:",
    instruction.slice(0, 600),
  ].join("\n");
}

export const FEATURES_SYSTEM = `You propose features for one request the owner has made about their own software. They will accept or decline each one by hand, so every line has to be worth a decision.

Rules:
- Propose 5 to 8. Each one specific to THIS request — never a generic list that would fit any app.
- Each is something a person would notice using the app, written in plain English, 2 to 7 words.
- "why" is one line saying why it belongs in this request. Never restate the title.
- impact: 3 makes the app, 2 is strong, 1 is nice to have. effort: S, M or L.
- Lead with what the request itself implies, then what the owner would be annoyed to find missing.
- No pricing, paywalls, plans or upgrade prompts. These apps are free.
- Nothing that is already obviously there.

Return JSON only: {"features":[{"title":"...","why":"...","impact":2,"effort":"M"}]}`;

export function featuresUser(request: string, appTitle: string | undefined, otherApps: string[]): string {
  return [
    appTitle ? `THE APP THIS CHANGES: ${appTitle}` : "THIS IS A NEW THING, not a change to an existing app.",
    "",
    "THE REQUEST:",
    request.slice(0, MAX_DRAFT),
    "",
    otherApps.length
      ? `THE OWNER'S OTHER APPS (so your ideas fit how they already build, and so you can suggest joining up with one where it genuinely helps):\n${otherApps.slice(0, 60).join(", ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

function normalizeFeature(raw: unknown): DraftFeature | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = text(r.title, 120);
  if (!title) return null;
  const state: FeatureState = r.state === "in" || r.state === "out" ? r.state : "offered";
  const impact = r.impact === 1 || r.impact === 3 ? (r.impact as 1 | 3) : 2;
  return {
    id: text(r.id, 40) || fid(),
    title,
    why: text(r.why, 220),
    impact,
    effort: r.effort === "S" || r.effort === "L" ? r.effort : "M",
    state,
    source: r.source === "you" ? "you" : "agent",
  };
}

/** Tolerant read of a stored draft. */
export function normalizeDraft(raw: unknown): Draft | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const body = text(r.text, MAX_DRAFT);
  const original = text(r.original, MAX_DRAFT) || body;
  if (!body && !original) return undefined;
  const passes: DraftPass[] = ["raw", "reworded", "enhanced", "yours"];
  const pass = passes.includes(r.pass as DraftPass) ? (r.pass as DraftPass) : "raw";
  const history = Array.isArray(r.history)
    ? r.history
        .map((h) => {
          if (!h || typeof h !== "object") return null;
          const hr = h as Record<string, unknown>;
          const t = text(hr.text, MAX_DRAFT);
          return t ? { pass: passes.includes(hr.pass as DraftPass) ? (hr.pass as DraftPass) : "raw", text: t } : null;
        })
        .filter((h): h is { pass: DraftPass; text: string } => h !== null)
        .slice(-MAX_HISTORY)
    : [];
  const features = Array.isArray(r.features)
    ? r.features.map(normalizeFeature).filter((f): f is DraftFeature => f !== null).slice(0, MAX_FEATURES)
    : [];
  const b = r.build && typeof r.build === "object" ? (r.build as Record<string, unknown>) : null;
  const build: DraftBuild | undefined = b
    ? {
        threadId: text(b.threadId, 80),
        startedAt: text(b.startedAt, 40),
        model: text(b.model, 80) || undefined,
        base: text(b.base, 40) || undefined,
        where: b.where === "queue" ? "queue" : "pc",
        pr: text(b.pr, 300) || undefined,
        preview: text(b.preview, 300) || undefined,
      }
    : undefined;
  return {
    text: body || original,
    original,
    pass,
    history,
    features,
    featuresAsked: r.featuresAsked === true,
    error: text(r.error, 300) || undefined,
    build: build?.startedAt ? build : undefined,
  };
}
