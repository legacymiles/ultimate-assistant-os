// A plain question → the few things it is really asking about. No model, no
// network: the words that matter are names, days, places and things, and
// everything not understood stays a word to look for, never dropped in silence.

import { OCCASIONS } from "@/lib/recall/photos/occasions";
import { MORE_HOLIDAYS, holidaySpans, isHoliday, lastHoliday, readDates, type Clock, type Span } from "./dates";
import { clean, fold, keys, meant, needle, split, stem } from "./text";

export interface Term {
  /** The chip's id. Never holds a comma, because ?drop= is a list of them. */
  id: string;
  kind: "person" | "word" | "date" | "type" | "all";
  label: string;
  /** Any of these phrases, as word keys. */
  phrases: string[][];
  /** Pieces of text to ask the database for. */
  needles: string[];
  spans?: (firstYear: number) => Span[];
  mediaKind?: "photo" | "video";
  /** Client rooms this names in full. */
  rooms: string[];
  /** Rooms it only half names: used when the family has nothing by that word. */
  maybeRooms: string[];
  at: number;
}
export interface Lexicon {
  /** Names of people, from person albums, named piles and person words. */
  people: string[];
  /** Other album names worth reading as one thing: "Beach day". */
  albums: string[];
  rooms: { id: string; name: string }[];
}

interface Known { id: string; label: string; forms: string[] }
/** Kinds of picture, and the ways people ask for them. */
const THINGS: Known[] = [
  { id: "meme", label: "Memes", forms: ["meme", "funny", "joke"] },
  { id: "cooking", label: "Cooking", forms: ["cooking", "cook"] },
  { id: "screenshot", label: "Screenshots", forms: ["screenshot", "screen shot"] },
];
/** Asking for a dog must not bring the cats, though recall files both under Pets. Same for these. */
const NARROW = new Set(["dog", "cat", "babi", "baby", "hospital", "wake", "memorial", "class", "grill"]);
const KNOWN: Known[] = [
  ...[...OCCASIONS, ...MORE_HOLIDAYS].map((o) => ({ id: o.id, label: o.label, forms: [...new Set([o.id.replace(/-/g, " "), o.label, ...(o.also ?? [])])] })),
  ...THINGS,
];

const NOISE = new Set(split(`a about all am an and any anything are around as at be by can clip could did do does during every everybody everyone everything
 find for from gave get give got had has have hello her hers hey his i im in image is it its ive jarvis just let like look looking me mine my need of on one ones only or our ours
 out pic pics photo photos picture pictures please pull s said say saying says search see shot show snapshot some something still stuff take taken talking talks thats that the their them then there these they thing things this those to
 took up us want was we were what when where which who whos with you your file files image images those before after since`));
const VIDEO = new Set(["video", "vid", "clip", "movi", "film", "footage"]);

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const slug = (s: string) => keys(s).join("-") || "x";
const Cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function known(phrase: string[]): Known | undefined {
  if (phrase.length === 1 && NARROW.has(phrase[0])) return undefined;
  return KNOWN.find((k) => k.forms.some((f) => same(keys(f), phrase)));
}
function knownTerm(k: Known, at: number, c: Clock): Term {
  return { id: `word:${k.id}`, kind: "word", label: k.label, phrases: k.forms.map(keys), needles: [...new Set(k.forms.map(needle))], spans: holidaySpans(k.id, c) ?? undefined, rooms: [], maybeRooms: [], at };
}
const nameTerm = (name: string, at: number): Term =>
  ({ id: `person:${slug(name)}`, kind: "person", label: name, phrases: [keys(name)], needles: [needle(name)], rooms: [], maybeRooms: [], at });

/** Words in a client's name that say nothing about which client. */
const PLAIN = new Set(split("the a and video music film studio production entertainment media llc inc co").map(stem));

export function readQuestion(q: string, lex: Lexicon, c: Clock): Term[] {
  const terms: Term[] = [];
  const add = (t: Term) => { if (!terms.some((x) => x.id === t.id)) terms.push(t); };
  const people = lex.people.map((name) => ({ name, k: keys(name) })).filter((p) => p.k.length);
  const albums = lex.albums.map((name) => ({ name, k: keys(name) })).filter((a) => a.k.length > 1);
  let text = split(clean(q)).join(" ");

  // Holidays come before dates, or "Fourth of July" would mean all of July.
  const holidays = KNOWN.filter((k) => isHoliday(k.id)).flatMap((k) => k.forms.map((f) => ({ k, f: split(clean(f)).join(" ") }))).sort((a, b) => b.f.length - a.f.length);
  for (const { k, f } of holidays) {
    const m = new RegExp(`(?<![\\p{L}\\p{N}])(?:(last) )?(?:${f})s?(?![\\p{L}\\p{N}])`, "u").exec(text);
    if (!m) continue;
    add(knownTerm(k, m.index, c));
    const last = m[1] && lastHoliday(k.id, c);
    if (last) {
      const y = new Date(last[0] - c.tz * 60_000).getUTCFullYear();
      add({ id: `date:${k.id}-${y}`, kind: "date", label: String(y), phrases: [], needles: [], spans: () => [last], rooms: [], maybeRooms: [], at: m.index + 0.5 });
    }
    text = text.slice(0, m.index) + "\u0001".repeat(m[0].length) + text.slice(m.index + m[0].length);
  }

  const { found, rest } = readDates(text, c, people.filter((p) => p.k.length === 1).map((p) => fold(p.name)));
  for (const w of found) {
    add({ id: `date:${w.key}`, kind: "date", label: w.label, phrases: w.word ? [keys(w.word)] : [], needles: w.word ? [needle(w.word)] : [], spans: w.spans, rooms: [], maybeRooms: [], at: w.at });
  }

  const words = [...rest.matchAll(/[\p{L}\p{N}]+|\u0001+/gu)].map((m) => ({ raw: m[0], at: m.index, key: stem(fold(m[0])), cut: m[0][0] === "\u0001" }));
  for (let i = 0; i < words.length;) {
    let used = 0;
    for (let size = Math.min(4, words.length - i); size >= 1 && !used; size--) {
      const run = words.slice(i, i + size);
      if (run.some((w) => w.cut)) continue;
      const phrase = run.map((w) => w.key), at = run[0].at;
      const person = people.find((p) => same(p.k, phrase));
      if (person) { add(nameTerm(person.name, at)); used = size; continue; }
      if (size === 1 && NOISE.has(fold(run[0].raw)) && !VIDEO.has(phrase[0])) { used = 1; continue; }
      if (size === 1 && VIDEO.has(phrase[0])) { add({ id: "type:video", kind: "type", label: "Videos", phrases: [], needles: [], mediaKind: "video", rooms: [], maybeRooms: [], at }); used = 1; continue; }
      const k = known(phrase);
      if (k) { add(knownTerm(k, at, c)); used = size; continue; }
      const album = albums.find((a) => same(a.k, phrase));
      if (album) { add({ id: `word:${slug(album.name)}`, kind: "word", label: album.name, phrases: [album.k], needles: [needle(album.name)], rooms: [], maybeRooms: [], at }); used = size; continue; }
      if (size === 1) {
        // "Sheryl" when the album says "Aunt Sheryl".
        const partly = people.some((p) => p.k.includes(phrase[0]));
        add({ id: `${partly ? "person" : "word"}:${phrase[0]}`, kind: partly ? "person" : "word", label: Cap(run[0].raw), phrases: [phrase], needles: [needle(run[0].raw)], rooms: [], maybeRooms: [], at });
        used = 1;
      }
    }
    i += used || 1;
  }

  // A client's name opens that client's room.
  const asked = new Set(words.filter((w) => !w.cut).map((w) => w.key));
  for (const r of lex.rooms) {
    const name = keys(r.name).filter((k) => !PLAIN.has(k));
    if (!name.length) continue;
    const hit = terms.filter((t) => (t.kind === "person" || t.kind === "word") && !t.spans && t.phrases.some((p) => p.some((k) => name.includes(k))));
    const whole = name.every((k) => asked.has(k));
    for (const t of hit) if (whole) t.rooms.push(r.id); else if (t.phrases[0][0] === name[0]) t.maybeRooms.push(r.id);
  }
  return terms.sort((a, b) => a.at - b.at);
}

/** Nothing has this word. Was it a slip for a name or a day we do know? */
export function corrected(t: Term, people: string[], c: Clock): Term | null {
  if (t.phrases.length !== 1 || t.phrases[0].length !== 1) return null;
  const names = people.flatMap((name) => split(clean(name)).map((part) => ({ part, name })));
  const typed = fold(t.label), best = meant(typed, [...names.map((n) => fold(n.part)), ...KNOWN.map((k) => fold(k.forms[0])).filter((f) => !f.includes(" ") && f.length >= 5)]);
  if (!best) return null;
  const person = names.find((n) => fold(n.part) === best);
  const day = KNOWN.find((k) => fold(k.forms[0]) === best);
  const next = person ? nameTerm(split(clean(person.name)).length === 1 ? person.name : Cap(person.part), t.at) : day ? knownTerm(day, t.at, c) : null;
  return next && next.id !== t.id ? { ...next, rooms: t.rooms, maybeRooms: t.maybeRooms } : null;
}
