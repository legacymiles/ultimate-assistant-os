// ---------------------------------------------------------------------------
// Image Studio › Styleprint — the pure spec engine.
//
// Nothing here touches the network, the database or the DOM, so every rule
// below is covered by styleprint.test.ts. Four jobs:
//
//   1. Make a spec safe to store (`cleanSpec`) — anything a model or a browser
//      sends is untrusted.
//   2. Keep the SUBJECT out of it (`scrubSubject`). This is the rule the whole
//      app rests on: a Styleprint that smuggles "a woman in a red dress on a
//      red carpet" into its facets will reproduce that woman in every
//      generation, which is the exact failure the app exists to avoid.
//   3. Say what changed between two versions (`diffSpec`) — the Director's diff.
//   4. Version a spec without ever losing the old one (`applyEdit`).
// ---------------------------------------------------------------------------

import { FACETS, FACET_BY_ID, FACET_IDS, type FacetId, type StyleOverview, type StyleSpec, type StyleprintVersion } from "./types";

export const MAX_FACET = 420;
export const MAX_PHRASE = 90;
export const MAX_PHRASES = 14;

/**
 * The rule that is in every Styleprint, whatever the analyser writes.
 *
 * Without it, a model handed a long description of a photograph tends to
 * recreate that photograph. It is kept as a constant rather than written into
 * each spec so that improving it improves every style ever saved, including
 * other people's.
 */
export const ANTI_COPY = [
  "a recreation of any reference photograph",
  "the specific person, place, garment or event from the reference",
  "copying a source image rather than applying its look",
];

export function emptySpec(): StyleSpec {
  return {
    facets: Object.fromEntries(FACET_IDS.map((f) => [f, ""])) as Record<FacetId, string>,
    positive: [],
    negative: [...ANTI_COPY],
  };
}

function text(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/\u0000/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

function phrases(v: unknown, max = MAX_PHRASES): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    const t = text(item, MAX_PHRASE).replace(/^[-•*\s]+/, "");
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Words that name a particular person, place or event rather than a look.
 *
 * Deliberately a small, blunt list. Its job is not to catch everything — a
 * model asked for an aesthetic rarely writes "Taylor Swift" — but to catch the
 * two things it genuinely does do: naming the reference's setting ("on the red
 * carpet at the premiere") and naming its wardrobe ("in the red satin dress").
 * Both make a style stop being a style.
 */
const SUBJECT_PATTERNS: { re: RegExp; why: string }[] = [
  { re: /\b(?:wearing|dressed in|in a|in an)\s+[a-z-]*\s*(?:dress|suit|gown|jacket|hoodie|t-?shirt|coat|uniform|jersey|bikini|lingerie)\b/gi, why: "wardrobe" },
  { re: /\b(?:at|on|in)\s+the\s+(?:red carpet|premiere|afterparty|wedding|concert|stadium|beach|airport|gala|awards?)\b/gi, why: "a particular place" },
  { re: /\b(?:a|the)\s+(?:man|woman|girl|boy|child|model|singer|rapper|actor|actress|celebrity)\s+(?:called|named)\s+\p{Lu}[\p{L}'-]*/gu, why: "a named person" },
  { re: /\b(?:holding|carrying|riding|driving)\s+(?:a|an|the)\s+[a-z-]+/gi, why: "a particular prop" },
];

export interface Scrub {
  text: string;
  /** What was taken out, so the UI can say so rather than silently editing. */
  removed: string[];
}

/** Strip subject-specific phrasing out of one facet sentence. */
export function scrubSubject(value: string): Scrub {
  let out = value;
  const removed: string[] = [];
  for (const { re } of SUBJECT_PATTERNS) {
    out = out.replace(new RegExp(re.source, re.flags), (m) => {
      removed.push(m.trim());
      return "";
    });
  }
  // Tidy the punctuation a removal leaves behind: ", ," and " ." and a comma
  // at the start or end of the sentence.
  out = out
    .replace(/\s*,\s*(?=[,.;])/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;])/g, "$1")
    .replace(/^[\s,;.]+/, "")
    .replace(/[\s,;]+$/, "")
    .trim();
  return { text: out, removed };
}

export interface CleanResult {
  spec: StyleSpec;
  /** Phrases taken out because they named a subject rather than a look. */
  scrubbed: string[];
}

/**
 * Make any input safe to store as a spec: known facets only, length-capped,
 * de-duplicated phrases, the anti-copy rule always present, subject phrasing
 * removed. Never throws — a malformed spec becomes an empty one.
 */
export function cleanSpec(input: unknown): CleanResult {
  const raw = (input ?? {}) as Partial<StyleSpec>;
  const rawFacets = (raw.facets ?? {}) as Record<string, unknown>;
  const spec = emptySpec();
  const scrubbed: string[] = [];

  for (const id of FACET_IDS) {
    const { text: clean, removed } = scrubSubject(text(rawFacets[id], MAX_FACET));
    spec.facets[id] = clean;
    scrubbed.push(...removed);
  }

  spec.positive = phrases(raw.positive);
  // The anti-copy rule leads, then whatever the look itself forbids. A spec
  // whose negatives were edited away still gets it back.
  const theirs = phrases(raw.negative).filter((n) => !ANTI_COPY.some((a) => a.toLowerCase() === n.toLowerCase()));
  spec.negative = [...ANTI_COPY, ...theirs].slice(0, MAX_PHRASES + ANTI_COPY.length);

  const overview = cleanOverview(raw.overview);
  if (overview) {
    spec.overview = overview.overview;
    scrubbed.push(...overview.removed);
  }

  return { spec, scrubbed: [...new Set(scrubbed)] };
}

// ----- the overview ------------------------------------------------------------

export const MAX_SUBTITLE = 40;
export const MAX_TRAIT = 60;
export const MAX_TRAITS = 7;
/** The owner asked for 75-110 words. Past this it is a report, not a style. */
export const OVERVIEW_MAX_WORDS = 130;
export const MAX_KEYWORD = 44;
export const MAX_KEYWORDS = 8;
/**
 * The recipe is the deliverable, so it has room to breathe - but only as much
 * as a model will actually weight. The owner's own example is 95 words; a
 * style built from several techniques may need more, and nothing needs 300.
 */
export const PROMPT_MAX_WORDS = 170;

/** Cut a paragraph to `max` words, ending on a whole sentence where it can. */
export function capWords(text: string, max: number): string {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(" ");
  const cut = words.slice(0, max).join(" ");
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.endsWith(".") ? cut.length - 1 : -1);
  return end > cut.length * 0.5 ? cut.slice(0, end + 1) : `${cut.replace(/[,;:\s]+$/, "")}.`;
}

/**
 * Make a model's overview safe to store, or return null when it wrote none.
 *
 * Subject phrasing is scrubbed here too: the overview is the part a person
 * reads first, so it is the worst place for "the woman in the red dress" to
 * survive.
 */
export function cleanOverview(input: unknown): { overview: StyleOverview; removed: string[] } | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const removed: string[] = [];
  const scrub = (v: string) => {
    const r = scrubSubject(v);
    removed.push(...r.removed);
    return r.text;
  };
  const description = capWords(scrub(text(raw.description, 1400)), OVERVIEW_MAX_WORDS);
  const traits = phrases(raw.traits, MAX_TRAITS)
    .map((t) => scrub(clip(t.replace(/\.$/, ""), MAX_TRAIT)))
    .filter((t) => t.length > 2);
  // "styleprint" is what the model is asked for, because that is what the
  // thing is called; "recipe" is accepted too, since the Director has used
  // that word and an older answer should not be thrown away over a key name.
  const prompt = capWords(scrub(text(raw.styleprint ?? raw.prompt ?? raw.recipe, 2400)), PROMPT_MAX_WORDS);
  const keywords = phrases(raw.keywords, MAX_KEYWORDS)
    .map((k) => clip(k.replace(/\.$/, "").trim(), MAX_KEYWORD))
    .filter((k) => k.length > 2);
  if (!description && !traits.length && !prompt) return null;
  const overview: StyleOverview = { subtitle: text(raw.subtitle, MAX_SUBTITLE).replace(/["']/g, ""), description, traits };
  // Set only when there is something: an older style keeps exactly the shape
  // it was saved with, so nothing is rewritten just by being read.
  if (keywords.length) overview.keywords = keywords;
  if (prompt) overview.prompt = prompt;
  return { overview, removed };
}

/** Did the overview move between two versions? */
export function overviewChanged(before: StyleSpec, after: StyleSpec): boolean {
  const a = before.overview;
  const b = after.overview;
  if (!a && !b) return false;
  if (!a || !b) return true;
  return (
    a.subtitle !== b.subtitle ||
    a.description !== b.description ||
    a.traits.join("|") !== b.traits.join("|") ||
    (a.keywords ?? []).join("|") !== (b.keywords ?? []).join("|") ||
    (a.prompt ?? "") !== (b.prompt ?? "")
  );
}

/**
 * The one line that goes on a card, from the overview.
 *
 * A style's `description` field is capped at 300 characters and shown on every
 * card; the overview is a paragraph. Its first sentence is the line a person
 * would quote, so that is the card line.
 */
export function cardLine(overview: StyleOverview | undefined, max = 300): string {
  if (!overview?.description) return "";
  const first = overview.description.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? overview.description;
  return clip(first.trim(), max);
}

/** How many of the fourteen facets actually say something. */
export function filledFacets(spec: StyleSpec): FacetId[] {
  return FACET_IDS.filter((id) => spec.facets[id].trim().length > 2);
}

/**
 * Is this spec usable?
 *
 * Four facets is the floor. Below it the style has not been read, it has been
 * guessed at, and generating with it would produce whatever the model felt
 * like — which the person would reasonably call broken.
 */
export function specIsUsable(spec: StyleSpec): boolean {
  if (filledFacets(spec).length >= 4) return true;
  // The owner's rule of 28 Dec 2026: "some may need only one or two defining
  // techniques". A style whose concept is written out properly is read, not
  // guessed at, even with two facets - so the recipe clears the same floor.
  return promptWords(spec) >= 25 && filledFacets(spec).length >= 1;
}

/** How many words the style's own prompt runs to. 0 when it has none. */
export function promptWords(spec: StyleSpec): number {
  return (spec.overview?.prompt ?? "").split(/\s+/).filter(Boolean).length;
}

/**
 * The style as it should be SAID to an image model, and where it came from.
 *
 * The recipe when the style has one - that is the whole point of it - and the
 * facets when it does not, which is every style read before 28 Dec 2026.
 */
export function styleText(spec: StyleSpec): { text: string; from: "prompt" | "facets" } {
  const own = (spec.overview?.prompt ?? "").trim();
  if (own) return { text: own, from: "prompt" };
  return { text: "", from: "facets" };
}

/** The artistic terms this style is named by, ready to send. "" when none. */
export function keywordLine(spec: StyleSpec): string {
  return (spec.overview?.keywords ?? []).filter((k) => k.trim()).join(", ");
}

export interface FacetDiff {
  facet: FacetId;
  label: string;
  before: string;
  after: string;
}

/** Which facets differ, in reading order. The Director's diff is built on this. */
export function diffSpec(before: StyleSpec, after: StyleSpec): FacetDiff[] {
  return FACET_IDS.filter((id) => before.facets[id].trim() !== after.facets[id].trim()).map((id) => ({
    facet: id,
    label: FACET_BY_ID[id].label,
    before: before.facets[id],
    after: after.facets[id],
  }));
}

/**
 * Apply an edited spec as a NEW version, keeping the old one.
 *
 * Nothing in this app overwrites a spec in place: the Director, the Mixer and
 * a hand edit all come through here, so "restore v2" is always possible and a
 * remix can never damage what it came from.
 */
export function applyEdit(
  current: { spec: StyleSpec; version: number; history: StyleprintVersion[] },
  next: StyleSpec,
  note: string,
  now = new Date().toISOString(),
): { spec: StyleSpec; version: number; history: StyleprintVersion[]; changed: FacetId[] } {
  const changed = diffSpec(current.spec, next).map((d) => d.facet);
  // The overview moving IS a change worth a version, even with every facet
  // untouched: "make the description less surreal" is an edit to the style.
  if (!changed.length && !overviewChanged(current.spec, next) && current.version > 0) {
    // Nothing moved — do not mint a version for it. A history full of
    // identical entries is worse than no history.
    return { spec: current.spec, version: current.version, history: current.history, changed: [] };
  }
  const kept: StyleprintVersion = {
    v: current.version,
    spec: current.spec,
    note: "",
    changed: [],
    at: now,
  };
  return {
    spec: next,
    version: current.version + 1,
    history: [{ ...kept, note: note.slice(0, 240), changed }, ...current.history].slice(0, 30),
    changed,
  };
}

/** Restore an older version as the newest one. The version being left is kept. */
export function restoreVersion(
  current: { spec: StyleSpec; version: number; history: StyleprintVersion[] },
  v: number,
  now = new Date().toISOString(),
): { spec: StyleSpec; version: number; history: StyleprintVersion[]; changed: FacetId[] } | null {
  const found = current.history.find((h) => h.v === v);
  if (!found) return null;
  return applyEdit(current, found.spec, `Restored v${v}`, now);
}

/**
 * A one-line human read of a spec, for a card and a search index.
 * Takes the facets that most define a look, in the order a person would say them.
 */
export function summarise(spec: StyleSpec): string {
  const order: FacetId[] = ["lighting", "color", "texture", "composition", "mood"];
  return order
    .map((id) => spec.facets[id])
    .filter(Boolean)
    .map((s) => s.replace(/\.$/, ""))
    .join(". ")
    .slice(0, 300);
}

/** Short trait chips — what a style "specialises in", for the detail page. */
/**
 * Shorten to `max` characters without cutting a word in half.
 *
 * A hard slice was ending trait chips on "as the only sou" and "heavy barrel
 * di" — which reads as a broken page, not as a summary. Falls back to the hard
 * cut only when the first word is itself longer than the limit.
 */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  const kept = space > max * 0.5 ? cut.slice(0, space) : cut;
  return `${kept.replace(/[,;:\s]+$/, "")}…`;
}

export function traits(spec: StyleSpec, limit = 6): { facet: FacetId; label: string; text: string }[] {
  // A style with a creative overview already says what it specialises in, in
  // words written to be read; the facet clauses are the fallback.
  if (spec.overview?.traits.length) {
    return spec.overview.traits.slice(0, limit).map((t) => ({ facet: "signature" as FacetId, label: "Signature", text: t }));
  }
  return FACETS.filter((f) => spec.facets[f.id].trim())
    .map((f) => ({
      facet: f.id,
      label: f.label,
      // The first clause of a facet is almost always the characteristic itself;
      // the rest is the detail behind it.
      text: clip(spec.facets[f.id].split(/[,.;—]/)[0].trim(), 60),
    }))
    .filter((t) => t.text.length > 2)
    .slice(0, limit);
}

/** Everything searchable about a style, lower-cased. */
export function searchText(s: { name: string; description: string; creator: string; category: string; spec: StyleSpec }): string {
  return [s.name, s.description, s.creator, s.category, summarise(s.spec), ...s.spec.positive, s.spec.overview?.subtitle ?? "", s.spec.overview?.description ?? "", ...(s.spec.overview?.traits ?? [])]
    .join(" ")
    .toLowerCase()
    .slice(0, 6000);
}
