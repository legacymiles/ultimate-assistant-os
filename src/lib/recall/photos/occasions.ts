// ---------------------------------------------------------------------------
// What a photo was TAKEN FOR, as a word you can search.
//
// The Photos tab already answers "who is in it". It could not answer "show me
// Thanksgiving", because nothing in a camera roll says Thanksgiving: the file
// is IMG_4821.HEIC, the folder is Unsorted, and the only record of the day is
// the turkey in the frame. So the occasion has to be READ off the picture and
// written down as a word, and then "pictures of my son at Thanksgiving" is two
// words meeting rather than a search problem.
//
// Three decisions hold this together:
//
//   A VOCABULARY, not free text. A model asked for "tags" returns `family`,
//   `familial`, `family-gathering` and `gathering` across four photos of one
//   dinner, and nothing matches anything. The list below is what it may
//   answer with; anything else is funnelled through `asOccasion` or refused.
//
//   The owner can still add their own. A vocabulary that cannot grow is a
//   vocabulary that is wrong about somebody's life by the second week, so a
//   word they type is kept (`custom`) and offered from then on.
//
//   A tag is written only after a yes. These words end up in search, in the
//   memory index and in what Jarvis says out loud; a wrong one is not a
//   cosmetic error, it is Jarvis telling you a funeral was a birthday.
// ---------------------------------------------------------------------------

export type OccasionGroup = "Holidays" | "Milestones" | "Sport" | "Out and about" | "Everyday";

export interface Occasion {
  /** The tag word itself — lower case, hyphenated, what lands on the item. */
  id: string;
  /** How it is shown. */
  label: string;
  group: OccasionGroup;
  /** Other ways it gets said, so a question in plain words still finds it. */
  also?: string[];
}

/**
 * The starting vocabulary. Deliberately ordinary: these are the days people
 * actually photograph, not an ontology. The owner's own words join them.
 */
export const OCCASIONS: Occasion[] = [
  { id: "thanksgiving", label: "Thanksgiving", group: "Holidays", also: ["turkey day"] },
  { id: "christmas", label: "Christmas", group: "Holidays", also: ["xmas", "christmas day"] },
  { id: "halloween", label: "Halloween", group: "Holidays", also: ["trick or treat"] },
  { id: "easter", label: "Easter", group: "Holidays" },
  { id: "new-year", label: "New Year", group: "Holidays", also: ["new years", "nye"] },
  { id: "fourth-of-july", label: "Fourth of July", group: "Holidays", also: ["july 4th", "independence day"] },

  { id: "birthday", label: "Birthday", group: "Milestones", also: ["bday", "birthday party"] },
  { id: "wedding", label: "Wedding", group: "Milestones" },
  { id: "funeral", label: "Funeral", group: "Milestones", also: ["memorial", "wake"] },
  { id: "graduation", label: "Graduation", group: "Milestones", also: ["grad"] },
  { id: "newborn", label: "New baby", group: "Milestones", also: ["baby", "hospital"] },
  { id: "anniversary", label: "Anniversary", group: "Milestones" },

  { id: "basketball", label: "Basketball", group: "Sport", also: ["hoops", "ball game"] },
  { id: "football", label: "Football", group: "Sport" },
  { id: "baseball", label: "Baseball", group: "Sport" },
  { id: "soccer", label: "Soccer", group: "Sport" },
  { id: "game-day", label: "Game day", group: "Sport", also: ["the game"] },

  { id: "vacation", label: "Vacation", group: "Out and about", also: ["holiday", "trip"] },
  { id: "beach", label: "Beach", group: "Out and about" },
  { id: "park", label: "Park", group: "Out and about", also: ["playground"] },
  { id: "concert", label: "Concert", group: "Out and about", also: ["show", "gig"] },
  { id: "church", label: "Church", group: "Out and about" },
  { id: "restaurant", label: "Eating out", group: "Out and about", also: ["dinner out", "meal out"] },

  { id: "school", label: "School", group: "Everyday", also: ["first day", "class"] },
  { id: "cookout", label: "Cookout", group: "Everyday", also: ["bbq", "barbecue", "grill"] },
  { id: "family-dinner", label: "Family dinner", group: "Everyday", also: ["dinner at home"] },
  { id: "pets", label: "Pets", group: "Everyday", also: ["dog", "cat"] },
];

/** The word as it lands on an item: lower case, spaces hyphenated. */
export function asTag(word: string): string {
  return word
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** An occasion the owner typed, so their own words survive the vocabulary. */
export function customOccasion(word: string): Occasion | null {
  const id = asTag(word);
  if (!id) return null;
  return { id, label: word.trim(), group: "Everyday" };
}

/**
 * Every occasion in play: the built-in list plus whatever has actually been
 * used in the library, so a word the owner invented is a first-class tag.
 */
export function vocabulary(used: string[] = []): Occasion[] {
  const known = new Map(OCCASIONS.map((o) => [o.id, o]));
  for (const w of used) {
    const id = asTag(w);
    if (!id || known.has(id)) continue;
    known.set(id, { id, label: w.trim(), group: "Everyday" });
  }
  return [...known.values()];
}

/**
 * Read one word a model (or the owner) offered as an occasion we recognise.
 * A synonym resolves to the real one so "turkey day" and "Thanksgiving" are
 * never two different tags on two photos of the same table.
 */
export function asOccasion(word: string, vocab: Occasion[] = OCCASIONS): Occasion | null {
  const id = asTag(word);
  if (!id) return null;
  const direct = vocab.find((o) => o.id === id);
  if (direct) return direct;
  const spoken = word.toLowerCase().trim();
  return vocab.find((o) => (o.also ?? []).some((a) => asTag(a) === id || a === spoken)) ?? null;
}

/** The occasion words already on an item. */
export function occasionsOf(tags: string[], vocab: Occasion[] = OCCASIONS): Occasion[] {
  const out: Occasion[] = [];
  for (const t of tags) {
    const o = asOccasion(t, vocab);
    if (o && !out.some((x) => x.id === o.id)) out.push(o);
  }
  return out;
}

/** What tagging a photo with an occasion changes. Never touches anything else. */
export function occasionPatch(tags: string[], add: string[], remove: string[] = []): string[] {
  const gone = new Set(remove.map(asTag));
  const next = tags.filter((t) => !gone.has(asTag(t)));
  for (const a of add) {
    const id = asTag(a);
    if (id && !next.some((t) => asTag(t) === id)) next.push(id);
  }
  return next;
}

// ---------------------------------------------------------------------------
// What has already been looked at.
//
// "Not an occasion" is a real answer and most photos deserve it — a kitchen, a
// receipt, the dog on the sofa. Without a record of having asked, every one of
// those is re-read on every visit, and the owner pays again for the same
// answer forever. This is the same bargain the face sweep makes.
// ---------------------------------------------------------------------------

export const READ_KEY = "photo-occasions-read:v1";
/** Ids kept. Past this the oldest are forgotten and may be offered again. */
export const READ_CAP = 5000;

export interface ReadAtRest {
  v: 1;
  ids: string[];
}

export function rememberRead(at: ReadAtRest | null, ids: string[]): ReadAtRest {
  return { v: 1, ids: [...new Set([...(at?.ids ?? []), ...ids])].slice(-READ_CAP) };
}

/** Photos still worth asking about: no occasion on them, and never read. */
export function unread<T extends { id: string; tags?: string[] }>(
  items: T[],
  vocab: Occasion[],
  at: ReadAtRest | null,
): T[] {
  const known = new Set(vocab.map((o) => o.id));
  const seen = new Set(at?.ids ?? []);
  return items.filter((i) => !seen.has(i.id) && !(i.tags ?? []).some((t) => known.has(asTag(t))));
}

// ----- the owner's own words ------------------------------------------------

/**
 * The occasion words the owner has typed themselves.
 *
 * This list exists because a photo's `tags` are a single flat array shared
 * with everything else that tags a photo — a person's name among them. Reading
 * the vocabulary off "every tag in the library" therefore files Isaiah as an
 * occasion, puts him on the album wall in amber beside Thanksgiving, and sends
 * him to Jarvis Memory as one. A word is an occasion because the owner used it
 * as one, which is a thing worth writing down rather than guessing at.
 */
export const OWN_KEY = "photo-occasion-words:v1";

/** No ceiling worth hitting; the cap is only there so a bug cannot grow forever. */
export const OWN_CAP = 200;

export interface OwnWordsAtRest {
  v: 1;
  words: string[];
}

/** Remember a word the owner just used as an occasion. */
export function rememberWord(at: OwnWordsAtRest | null, word: string): OwnWordsAtRest {
  const id = asTag(word);
  const kept = (at?.words ?? []).filter((w) => asTag(w) !== id);
  return { v: 1, words: (id ? [...kept, word.trim()] : kept).slice(-OWN_CAP) };
}

/** Every occasion in play: the built-in list plus the owner's own words. */
export function ownVocabulary(at: OwnWordsAtRest | null): Occasion[] {
  return vocabulary(at?.words ?? []);
}
