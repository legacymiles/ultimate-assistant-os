// ---------------------------------------------------------------------------
// "Use Brandy my persona and this video, make her the lady dancing."
//
// One sentence, typed into ANY of the owner's chats, has to land as a filled-in
// casting sheet. This file is that reading, and nothing else: no browser, no
// network, no React — so every rule below is tested.
//
// It answers three questions, in order:
//
//   1. WHICH workflow?   `routeWorkflow` — called by name ("custom video swap",
//      "gflow", "@video-swap"), or worked out from what the sentence describes.
//   2. WHO is being recast?  `readCast` — "make a video of Brandy as the lady in
//      this video dancing" is one pair: the lady dancing BECOMES Brandy.
//   3. What is missing?  Every role the sentence named but gave no face to comes
//      back as a waiting slot with a name the owner can change.
//
// The sentence is never the last word. It fills the popup in; the owner edits it.
// ---------------------------------------------------------------------------

import { MAX_PEOPLE, blankDraft, blankPerson, isMarked, leftToRight, readPrompt, type SwapDraft, type SwapPerson } from "./plan";

/** The most faces the casting popup shows. The owner asked for four. */
export const MAX_CAST = 4;

export interface RoutedWorkflow {
  /** The workflow id, e.g. "custom-video-swap". "" when nothing matched. */
  id: string;
  /** "named" = they called it by name. "intent" = we worked it out. "none" = neither. */
  how: "named" | "intent" | "none";
  /** 0–1. Anything under 0.5 should ask rather than open. */
  confidence: number;
  /** The words that decided it, so the popup can say "recognised from: …". */
  because: string;
}

export interface WorkflowName {
  id: string;
  /** Everything the owner might call it, lower case. The id and name are added for you. */
  aliases?: string[];
  name?: string;
}

/**
 * The names that are NOT in the workflow catalogue — tools the owner calls by
 * their own nickname. `gflow` is the image engine; the rest are app doors.
 */
export const EXTRA_NAMES: WorkflowName[] = [
  { id: "gflow", name: "gflow", aliases: ["google flow", "nano banana", "nb3", "draw with flow", "flow image"] },
  { id: "custom-video-swap", name: "Custom Video Swap", aliases: ["video swap", "swap app", "character swap", "face swap app", "custom swap", "the swap"] },
  { id: "seedance-studio", name: "Music Video Studio", aliases: ["music video studio", "music video"] },
  { id: "workflow-maker", name: "Workflow Maker", aliases: ["workflow maker", "rea to workflow"] },
];

/**
 * "replace A with B" — the second half stops at the next instruction, or this reads
 * "swap her with Kiara and replace him with Deen" as one pair becoming
 * "Kiara and replace him with Deen". Every new pair starts with a verb.
 */
const NEXT_INSTRUCTION =
  /\b(?:replace|swap(?:\s+out)?|switch(?:\s+out)?|change)\s+([^.,;]+?)\s+(?:with|for|to|into)\s+([^.,;]+?)(?=\s+and\s+(?:replace|swap|switch|change|make|put|use)\b|[.,;]|$)/gi;

/**
 * 1 word 0.7 · 2 words 0.85 · 3 or more 1. Under 0.8 the caller should confirm,
 * not open.
 *
 * Articles are not counted, because they carry no part of a name: "the swap" is
 * one word of evidence, not two, and opening a whole sheet on it was wrong.
 */
export function nameConfidence(phrase: string): number {
  const words = phrase
    .trim()
    .split(/\s+/)
    .filter((w) => w && !/^(?:the|a|an|my)$/i.test(w)).length;
  return words >= 3 ? 1 : words === 2 ? 0.85 : 0.7;
}

const WORD = /[a-z0-9]+/g;
const norm = (s: string) => (s.toLowerCase().match(WORD) || []).join(" ");

/** True when `needle` appears in `hay` as whole words, not inside another word. */
function hasPhrase(hay: string, needle: string): boolean {
  if (!needle) return false;
  return ` ${hay} `.includes(` ${needle} `);
}

/**
 * Which workflow the owner is asking for. An explicit name always wins over a
 * guess, and the LONGEST matching name wins, so "custom video swap" beats "swap".
 */
export function routeWorkflow(text: string, extra: WorkflowName[] = []): RoutedWorkflow {
  const hay = norm(text);
  if (!hay) return { id: "", how: "none", confidence: 0, because: "" };

  // 1. Called by name — including the @mention form the Studio chat uses.
  const names = [...EXTRA_NAMES, ...extra];
  let best: { id: string; phrase: string } | null = null;
  for (const w of names) {
    const all = [w.id, w.name ?? "", ...(w.aliases ?? [])].map(norm).filter(Boolean);
    for (const phrase of all) {
      if (!hasPhrase(hay, phrase)) continue;
      if (!best || phrase.length > best.phrase.length) best = { id: w.id, phrase };
    }
  }
  if (best) {
    return {
      id: best.id,
      how: "named",
      // How sure we are rises with how much of the name they actually said:
      // "the swap" is a guess worth confirming, "custom video swap" is not.
      confidence: nameConfidence(best.phrase),
      because: best.phrase,
    };
  }

  // 2. Not named — does the sentence DESCRIBE a swap? Two things have to be
  //    true: a video is in play, and somebody is becoming somebody else.
  const swap = swapIntent(text);
  if (swap.score >= 0.6) return { id: "custom-video-swap", how: "intent", confidence: swap.score, because: swap.because };
  return { id: "", how: "none", confidence: swap.score, because: swap.because };
}

const VIDEO = /\b(?:video|clip|reel|footage|movie|film|short|tiktok|this vid)\b/i;
const BECOMES =
  /\b(?:as the|as a|as my|instead of|in place of|replace|swap|switch out|turn (?:her|him|them|it) into|make (?:her|him|them) the|becomes?|playing the|play the)\b/i;
const PERSONISH =
  /\b(?:persona|character|channel|lady|woman|girl|man|guy|dude|dancer|person|people|actor|her|him|them|me|myself|face)\b/i;

/** How strongly a sentence reads as "put someone else in this video". */
export function swapIntent(text: string): { score: number; because: string } {
  const hits: string[] = [];
  let score = 0;
  const v = VIDEO.exec(text);
  if (v) { score += 0.35; hits.push(v[0]); }
  const b = BECOMES.exec(text);
  if (b) { score += 0.4; hits.push(b[0]); }
  const p = PERSONISH.exec(text);
  if (p) { score += 0.25; hits.push(p[0]); }
  // "change the background of this video" is this workflow too, with nobody recast.
  // A clip AND a background change is unambiguous on its own — nobody says that about
  // anything but this workflow — so the pair of them clears the bar with no person named.
  if (/\b(?:background|backdrop)\b/i.test(text) && v) { score += 0.3; hits.push("background"); }
  return { score: Math.min(1, score), because: hits.join(" · ") };
}

// ----- Who becomes whom --------------------------------------------------------

export interface CastRead {
  /** One per pair the sentence described, in the order it described them. */
  pairs: Array<{ /** the person in the clip, in the owner's words */ was: string; /** who they become */ becomes: string }>;
  /** Names in the sentence that match a persona or channel the owner has. */
  personas: string[];
  /** What the sentence said about the new world, "" when it said nothing. */
  world: string;
}

/**
 * "make a video of Brandy as the lady in this video dancing"
 *   → was: "the lady in this video dancing", becomes: "Brandy"
 * "replace the man at the bar with Deen"
 *   → was: "the man at the bar", becomes: "Deen"
 *
 * Both directions are read, because the owner writes it both ways.
 */
export function readCast(text: string, known: string[] = []): CastRead {
  const pairs: CastRead["pairs"] = [];
  const seen = new Set<string>();
  const add = (was: string, becomes: string) => {
    const w = tidy(was);
    const b = tidy(becomes);
    if (!w || !b) return;
    // "change the background of this clip to a rooftop" is the same shape as
    // "change the man at the bar to Deen", and it is NOT a cast pair — it is the
    // new world. Measured: it put "a rooftop" in a casting chair with a face
    // frame round it. The scene half of the sentence belongs to readPrompt.
    if (SCENEISH.test(w) || SCENEISH.test(b)) return;
    const key = `${w.toLowerCase()}→${b.toLowerCase()}`;
    if (seen.has(key) || pairs.length >= MAX_CAST) return;
    seen.add(key);
    pairs.push({ was: w, becomes: b });
  };

  // "<NEW> as <OLD>" — the owner's own phrasing.
  for (const m of text.matchAll(/([A-Za-z][\w'’-]*(?:\s+[A-Za-z][\w'’-]*){0,2})\s+as\s+(the|a|an|my)\s+([^.,;]+)/gi)) {
    add(`${m[2]} ${m[3]}`, m[1]);
  }
  // "put me in this video as the guy at the bar" — the general pattern above
  // takes the three words before "as", which here are "in this video", so the
  // one person in the sentence was lost. This one names the verb instead.
  for (const m of text.matchAll(
    /\b(?:put|cast|make)\s+([A-Za-z][\w'’-]*)\s+(?:in\s+(?:this|the|that)\s+(?:video|clip|reel|footage)\s+)?as\s+(the|a|an|my)\s+([^.,;]+)/gi,
  )) {
    add(`${m[2]} ${m[3]}`, m[1]);
  }
  // "replace/swap <OLD> with/for <NEW>"
  for (const m of text.matchAll(NEXT_INSTRUCTION)) {
    add(m[1], m[2]);
  }
  // "make <OLD> <NEW>" — "make the lady Brandy"
  for (const m of text.matchAll(/\bmake\s+(the|that|this)\s+([^.,;]+?)\s+(?:into\s+)?([A-Z][\w'’-]*)\b/g)) {
    add(`${m[1]} ${m[2]}`, m[3]);
  }

  const lowerKnown = known.map((k) => k.toLowerCase());
  const personas = Array.from(
    new Set(
      (text.match(/[A-Za-z][\w'’-]+/g) || [])
        .filter((w) => lowerKnown.includes(w.toLowerCase()))
        .map((w) => known[lowerKnown.indexOf(w.toLowerCase())]),
    ),
  );

  // "her" is Brandy, when Brandy is the only person named. With nobody named,
  // or several, there is no honest answer, so the pair is dropped rather than
  // guessed at — the sheet asks for a face instead of inventing one.
  const resolved = pairs.flatMap((pair) => {
    if (!POINTS_AT.test(pair.becomes)) return [pair];
    return personas.length === 1 ? [{ ...pair, becomes: personas[0] }] : [];
  });
  const once = new Set<string>();
  const final = resolved.filter((p) => {
    const key = `${p.was.toLowerCase()}→${p.becomes.toLowerCase()}`;
    if (once.has(key)) return false;
    once.add(key);
    return true;
  });

  return { pairs: final, personas, world: readPrompt(text).scenePrompt };
}

/**
 * A third-person pronoun can never BE the person going in — it points at
 * somebody already named. Measured live on 2026-12-29: "use Brandy my persona
 * … make a video of her as the lady dancing" opened the sheet with TWO people,
 * "her" waiting for a face under ① and Brandy stranded under ②, when the whole
 * sentence is one pair. "me" and "myself" are left alone: those are the owner,
 * and they really are who goes in.
 */
const POINTS_AT = /^(?:her|him|them|they|she|he|it|hers|his|theirs)$/i;

/** Words that mean a half of a pair is the WORLD, not a person in it. */
const SCENEISH = /\b(?:background|backdrop|scene|setting|location|world|wall|room|sky|street|place)\b/i;

const FILLER = /^(?:a|an|the|my|that|this|of|video|clip|please)\b\s*/i;
function tidy(s: string): string {
  let t = s.replace(/\s+/g, " ").trim().replace(/^[,\s]+|[,\s.]+$/g, "");
  t = t.replace(/\b(?:in|from|on)\s+(?:this|the|that)\s+(?:video|clip|reel|footage)\b/gi, "").trim();
  t = t.replace(/\b(?:my|the)\s+persona\b/gi, "").trim();
  // "use Brandy as the lady dancing" hands this "use Brandy" — the pattern takes
  // the words before "as", and the verb is one of them. Measured live on
  // 2026-12-29: the sheet read "so use Brandy stands under ①", and no persona
  // matched a name with a verb glued to its front.
  t = t.replace(/^(?:use|using|make|made|put|cast|swap|swapped|have|get|add|with|take)\s+/i, "").trim();
  while (FILLER.test(t) && t.split(" ").length > 1 && /^(?:of|video|clip|please)\b/i.test(t)) t = t.replace(FILLER, "");
  return t.replace(/\s+/g, " ").trim().slice(0, 80);
}

// ----- A role always has a name ------------------------------------------------

/**
 * The owner: "It will show the names of the people u are adding or make up names
 * users can change." So no slot is ever nameless. If the sentence described them,
 * that description IS the name; otherwise they get a made-up one by position.
 */
export const MADE_UP_ROLES = ["Lead dancer", "Second dancer", "Person at the back", "Fourth person"];

export function roleName(described: string, index: number): string {
  const d = tidy(described);
  if (d) return d.replace(/^(?:the|a|an)\s+/i, "").replace(/^./, (c) => c.toUpperCase()).slice(0, 40);
  return MADE_UP_ROLES[index] ?? `Person ${index + 1}`;
}

// ----- The filled-in sheet ------------------------------------------------------

/** A person on the casting sheet. Extends the render plan's person with names. */
export interface CastSlot extends SwapPerson {
  /** What the person in the CLIP is called. Made up when the sentence didn't say. */
  name: string;
  /** Who they become. "" until a face is dropped in. */
  asName: string;
  /** The persona this came from, when it came from one. */
  personaId: string;
  /** True when the app invented the name, so the popup can say so. */
  nameWasMadeUp: boolean;
}

export function blankSlot(index: number): CastSlot {
  return { ...blankPerson(), name: roleName("", index), asName: "", personaId: "", nameWasMadeUp: true };
}

export interface SeedInput {
  text: string;
  /** The owner's personas, so a named one lands in its slot already filled. */
  personas?: Array<{ id: string; name: string; username?: string; avatar?: string | null }>;
}

export interface Seeded {
  draft: SwapDraft;
  cast: CastSlot[];
  routed: RoutedWorkflow;
  /** The owner's own sentence, kept to show under the workflow name. */
  said: string;
}

/**
 * The sentence → the popup's opening state. Always at least one slot, never more
 * than four, and the render plan never sees more people than it can mask.
 */
export function seedFromSentence(input: SeedInput): Seeded {
  const text = input.text ?? "";
  const personas = input.personas ?? [];
  const routed = routeWorkflow(text);
  const read = readCast(text, personas.map((p) => p.name));
  const byName = new Map(personas.map((p) => [p.name.toLowerCase(), p]));

  const cast: CastSlot[] = [];
  for (const pair of read.pairs.slice(0, MAX_CAST)) {
    const persona = byName.get(pair.becomes.toLowerCase());
    const described = pair.was;
    cast.push({
      ...blankPerson(persona?.avatar || ""),
      name: roleName(described, cast.length),
      nameWasMadeUp: !tidy(described),
      asName: persona?.name ?? pair.becomes,
      personaId: persona?.id ?? "",
    });
  }
  // A persona named with no pair ("use Brandy") still gets a slot of their own.
  for (const name of read.personas) {
    if (cast.some((c) => c.asName.toLowerCase() === name.toLowerCase())) continue;
    if (cast.length >= MAX_CAST) break;
    const persona = byName.get(name.toLowerCase());
    cast.push({
      ...blankPerson(persona?.avatar || ""),
      name: roleName("", cast.length),
      nameWasMadeUp: true,
      asName: persona?.name ?? name,
      personaId: persona?.id ?? "",
    });
  }
  if (cast.length === 0) cast.push(blankSlot(0));

  const prompt = readPrompt(text);
  const draft = blankDraft();
  draft.request = text;
  draft.scene.prompt = prompt.scenePrompt;
  draft.scene.mode = prompt.keepBackground ? "keep" : "replace";
  if (prompt.aspect) draft.aspect = prompt.aspect;
  if (prompt.quality) draft.quality = prompt.quality;
  if (prompt.motion) draft.scene.motion = prompt.motion;
  // The render plan masks at most MAX_PEOPLE faces on one frame; the sheet shows
  // four. Anything past the render limit is carried as a slot but flagged there,
  // never silently dropped.
  draft.people = cast.slice(0, Math.min(cast.length, MAX_CAST)).map(toPerson);

  return { draft, cast, routed, said: text.trim() };
}

export const toPerson = (s: CastSlot): SwapPerson => ({ id: s.id, x: s.x, y: s.y, crop: s.crop, image: s.image, note: s.note });

/** True when the sheet asks for more faces than one frame edit can mask cleanly. */
export const overRenderLimit = (cast: CastSlot[]): boolean => cast.filter((c) => c.image || c.asName).length > MAX_PEOPLE;

/** A pair is complete when we know who they were AND who they become. */
export const isCast = (s: CastSlot): boolean => Boolean(s.asName && (s.image || s.personaId));

/** Can the owner press Make it? One complete pair, or a new world, is enough. */
export function canMake(cast: CastSlot[], draft: SwapDraft): boolean {
  if (cast.some(isCast)) return true;
  return draft.scene.mode === "replace" && Boolean(draft.scene.image || draft.scene.prompt);
}

/**
 * The line-up: everyone in the clip, left to right as they stand in the frame,
 * each carrying whatever casting is known about them.
 *
 * It lives here rather than in the sheet because the popup and the app's own
 * screen both draw this row, and a second copy of the ordering rule is a second
 * row that can disagree with the first. Left-to-right is the order because it is
 * how the owner refers to people — "the one on the left" — not the order they
 * happened to be marked in.
 */
export function lineUp(people: SwapPerson[], cast: CastSlot[]): CastSlot[] {
  return leftToRight(people).map((p, i) => {
    const slot = cast.find((c) => c.id === p.id);
    if (!slot) return { ...p, name: roleName("", i), asName: "", personaId: "", nameWasMadeUp: true };
    return { ...slot, ...p, name: slot.name, asName: slot.asName, personaId: slot.personaId, nameWasMadeUp: slot.nameWasMadeUp };
  });
}

/**
 * Who is named but was never cut out of the clip — the names to say out loud
 * before Make it.
 *
 * A swap needs BOTH halves: a mark on the frame saying WHICH person in the clip
 * they are, and a picture of who goes in. A name alone renders nothing, so the
 * brief comes out "Swap: none — keep the people as they are" while the chairs
 * read "cast". Measured live on 2026-12-29: Make it filed a background-only job
 * with two people sitting in the line-up. That is the owner saying something and
 * nothing changing, which is the failure this list exists to say out loud.
 */
export function namedButNotCut(slots: CastSlot[]): string[] {
  return slots
    .filter((s) => (s.asName.trim() || s.personaId) && (!s.image || s.x < 0 || s.y < 0))
    .map((s) => s.asName.trim() || s.name);
}

/** What a chair is still waiting for. */
export type CastState = "cast" | "needs-name" | "needs-face" | "empty";

/**
 * Which half of a pair is missing.
 *
 * The line-up used to say "waiting for a face" whenever a chair was not cast,
 * which is the wrong sentence half the time: drop a photo in and it still said
 * "waiting for a face" while what it actually wanted was the name. The one
 * thing left to do was the one thing the screen did not say.
 */
export function castState(s: CastSlot): CastState {
  const face = Boolean(s.image || s.personaId);
  const named = Boolean(s.asName.trim());
  if (face && named) return "cast";
  if (face) return "needs-name";
  if (named) return "needs-face";
  return "empty";
}

/** What that chair should say about itself, in the owner's words. */
export function castSays(s: CastSlot): string {
  switch (castState(s)) {
    case "cast":
      return s.personaId ? "cast · your persona" : "cast";
    case "needs-name":
      return "name them and they're cast";
    case "needs-face":
      return "waiting for a face";
    default:
      return "nobody yet";
  }
}

/**
 * A name for a photo that arrived without one, from its file name — so dropping
 * a picture in is one step, not two. "brandy-smile.png" becomes "Brandy Smile".
 * Anything that reads like a camera's own name (IMG_4821, DSC00012, a long run
 * of digits) is no name at all, so it gives none and the chair asks.
 */
export function nameFromFile(fileName: string): string {
  const stem = fileName.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim();
  const words = stem.split(/\s+/).filter((w) => w && !/^[\d.]+$/.test(w));
  // A camera's own name is not a name. The digits may be glued to the prefix
  // (DSC00012) or a word of their own (IMG_4821), so this runs on the first
  // word left after the pure-number ones are dropped.
  if (!words.length || /^(img|dsc|dscn|pxl|photo|image|screenshot|scr|vid|mov)\d*$/i.test(words[0])) return "";
  return words
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
    .slice(0, 40);
}

/**
 * Does this opening actually carry a job, or is it just "the app was opened"?
 *
 * The app's own page has no sentence behind it, so its seed is a blank draft.
 * Loading that over the hook's saved state wiped the owner's work on every
 * reload — people marked, page refreshed, line-up empty.
 */
export function seedIsEmpty(seed: Seeded): boolean {
  // A blank seed is not people-less: seedFromSentence always stands one empty
  // chair up. So "empty" means nobody is marked and nobody is cast.
  return (
    !seed.said.trim() &&
    !seed.draft.request.trim() &&
    !seed.draft.scene.prompt.trim() &&
    !seed.draft.scene.image &&
    !seed.draft.people.some((p) => isMarked(p) || p.image) &&
    !seed.cast.some((c) => c.asName.trim() || c.personaId || c.image)
  );
}
