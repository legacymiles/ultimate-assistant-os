// ---------------------------------------------------------------------------
// "my birthday is 03-14-1990" - a plain statement of one detail, read without
// a model.
//
// The owner said a sentence of exactly that shape in the Forms chat on
// 2026-12-24 at 19:31 (his own date is not written here). Every
// line around it got a card; that one got nothing - no card, no error, no
// question. Two causes, both fixed: the two write tools each told the model to
// use the OTHER one for a date of birth (record_set: "not on the Forms lane";
// profile_propose: "only what the Life Record has no field for"), and on the
// day it was written the cloud brain answered 400 to every turn anyway.
//
// So the basic statements are read here first, the way a person would read
// them, and become the same card the model would have put up. Anything this
// reader is not sure of goes to the model untouched.
//
//   my birthday is 03-14-1990           -> Date of birth on the owner
//   sam's birthday is 3/14/1990         -> the same card (my = his own name)
//   my son's birthday is May 9, 2016    -> My Son
//   my shop's phone is 555-0100         -> his shop
//   my email is sam@example.com
//
// Never: a question, a sentence with no clear label, an address (the model
// splits those into street, city, state and postcode, which this cannot do
// well), or anything secret - those go through record_capture, which never
// shows anyone the value.
// ---------------------------------------------------------------------------

import { sensitivityOf } from "@/lib/profiles/sensitive";
import type { ProfilesData } from "@/lib/profiles/types";
import type { NewFact } from "./intake";
import { whoIs, type Who } from "./who";

export interface Statement {
  /** The card, when the detail and the profile are both clear. */
  fact?: NewFact;
  /** What Jarvis says back, in plain words, so the owner sees it understood. */
  said: string;
  /** Answers to tap - the profiles to choose from, when it is not clear whose. */
  chips?: string[];
}

interface Field {
  /** How a form asks for it, and the label the card uses. */
  label: string;
  /** Other labels the same row may already carry on a profile. */
  same: RegExp;
  date?: boolean;
}

/** The details a plain sentence names, and how a form asks for each. */
const FIELDS: { words: RegExp; field: Field }[] = [
  {
    words: /^(birthday|b-?day|bday|birth ?day|birth ?date|date of birth|dob|d\.o\.b\.?|born)$/i,
    field: { label: "Date of birth", same: /^(date of birth|birthday|birth ?date|dob|born)$/i, date: true },
  },
  { words: /^(phone|phone number|cell|cell number|cell phone|mobile|mobile number|number|telephone|tel)$/i, field: { label: "Phone", same: /^(phone|phone number|cell|mobile|telephone)$/i } },
  { words: /^(email|e-mail|email address|e-mail address|mail)$/i, field: { label: "Email", same: /^(email|e-?mail address)$/i } },
  { words: /^(full name|name|legal name)$/i, field: { label: "Full name", same: /^(full name|name|legal name)$/i } },
  { words: /^(first name|given name)$/i, field: { label: "Legal first name", same: /^(legal first name|first name|given name)$/i } },
  { words: /^(last name|surname|family name)$/i, field: { label: "Legal last name", same: /^(legal last name|last name|surname)$/i } },
  { words: /^(middle name)$/i, field: { label: "Middle name", same: /^middle name$/i } },
  { words: /^(website|site|web site|url)$/i, field: { label: "Website", same: /^(website|site|url)$/i } },
  { words: /^(ein|tax id|federal tax id|employer id)$/i, field: { label: "EIN", same: /^(ein|tax id|federal tax id)$/i } },
];

/** A label not in the list still counts when it plainly names one detail. */
const DETAIL_NOUN = /\b(number|no\.?|id|code|date|name|email|phone|plate|vin|license|licence|model|size|color|colour|height|weight|school|grade|employer|job title|title)$/i;

/** Addresses are the model's: it splits them into the parts forms ask for. */
const ADDRESS = /\baddress|adress|street|apt|apartment|unit|city|state|zip|postal|postcode\b/i;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_AT: Record<string, number> = Object.fromEntries(
  MONTHS.flatMap((m, i) => [[m.toLowerCase(), i], [m.slice(0, 3).toLowerCase(), i], ...(m === "September" ? [["sept", i]] : [])]),
);

export interface ReadDate {
  /** "March 14, 1990" */
  text: string;
  /** True when the numbers could be read either way round. */
  ambiguous: boolean;
}

function year(y: string): number {
  const n = Number(y);
  if (y.length === 4) return n;
  // "95" is 1995, "07" is 2007: a two-digit year is read as the nearest past.
  const now = new Date().getFullYear() % 100;
  return n > now ? 1900 + n : 2000 + n;
}

function valid(y: number, m: number, d: number): boolean {
  if (m < 0 || m > 11 || d < 1 || y < 1900 || y > 2100) return false;
  return d <= new Date(y, m + 1, 0).getDate();
}

/**
 * Read a date the way the owner types one. Numbers are month first, as in the
 * US where he lives - "03-04-1990" is March 4 - unless the first number
 * cannot be a month. Either way the card SAYS how it was read.
 */
export function readDate(raw: string): ReadDate | null {
  const t = raw.trim().replace(/(\d)(st|nd|rd|th)\b/gi, "$1").replace(/,/g, " ").replace(/\s+/g, " ");

  // 1990-03-14
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
    return valid(y, mo, d) ? { text: `${MONTHS[mo]} ${d}, ${y}`, ambiguous: false } : null;
  }
  // 03-14-1990, 3/14/90
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(t);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = year(m[3]);
    const monthFirst = a <= 12;
    const [mo, d] = monthFirst ? [a - 1, b] : [b - 1, a];
    if (!valid(y, mo, d)) return null;
    return { text: `${MONTHS[mo]} ${d}, ${y}`, ambiguous: monthFirst && b <= 12 && a !== b };
  }
  // March 14 1990, mar 14 90
  m = /^([a-z]+)\.? (\d{1,2}) (\d{2}|\d{4})$/i.exec(t);
  if (m && m[1].toLowerCase() in MONTH_AT) {
    const [mo, d, y] = [MONTH_AT[m[1].toLowerCase()], Number(m[2]), year(m[3])];
    return valid(y, mo, d) ? { text: `${MONTHS[mo]} ${d}, ${y}`, ambiguous: false } : null;
  }
  // 14 March 1990
  m = /^(\d{1,2}) ([a-z]+)\.? (\d{2}|\d{4})$/i.exec(t);
  if (m && m[2].toLowerCase() in MONTH_AT) {
    const [d, mo, y] = [Number(m[1]), MONTH_AT[m[2].toLowerCase()], year(m[3])];
    return valid(y, mo, d) ? { text: `${MONTHS[mo]} ${d}, ${y}`, ambiguous: false } : null;
  }
  return null;
}

function fieldFor(words: string): Field | null {
  const w = words.trim().replace(/\s+/g, " ");
  for (const f of FIELDS) if (f.words.test(w)) return f.field;
  if (w.split(" ").length <= 4 && DETAIL_NOUN.test(w)) {
    const label = w.replace(/\b([a-z])/g, (c) => c.toUpperCase());
    return { label, same: new RegExp(`^${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") };
  }
  return null;
}

/** Shapes of one plain statement. The owner's part, then the field, then the value. */
const SHAPES: RegExp[] = [
  // sam's birthday is ..., my son's birthday is ..., my shop's phone is ...
  /^(?<who>[a-z][\w .&'-]{0,40}?)['’]s\s+(?<field>[a-z][\w .\-/]{0,40}?)\s+(?:is|=|:)\s+(?<value>.+)$/i,
  // my birthday is ..., my birthday: ...
  /^(?<who>my|our)\s+(?<field>[a-z][\w .\-/]{0,40}?)\s*(?:\s(?:is|=)\s|:\s*)(?<value>.+)$/i,
  // i was born on ...
  /^(?<who>i)\s+was\s+born\s+(?:on\s+)?(?<value>.+)$/i,
];

const QUESTION = /\?\s*$|^(what|when|where|who|whose|how|why|which|is|are|do|does|did|can|could|should|would|will)\b/i;

/** Which existing row on the profile this detail is, so a change edits it in place. */
function labelOn(data: ProfilesData, who: Who, field: Field): string {
  const node = who.card ? data.nodes[who.card.id] : undefined;
  for (const s of node?.sections ?? []) {
    for (const i of s.items ?? []) if (field.same.test(i.k?.trim() ?? "")) return i.k.trim();
  }
  return field.label;
}

/**
 * Read one line of the Forms chat as a plain statement of a detail. Null hands
 * the turn to the model unchanged.
 */
export function readStatement(data: ProfilesData | null | undefined, input: string): Statement | null {
  const text = input.trim().replace(/\s+/g, " ");
  if (!text || text.length > 160 || QUESTION.test(text)) return null;

  let whoWords = "";
  let fieldWords = "";
  let value = "";
  for (const re of SHAPES) {
    const m = re.exec(text);
    if (!m?.groups) continue;
    whoWords = m.groups.who ?? "";
    fieldWords = m.groups.field ?? "birthday"; // "i was born on ..."
    value = (m.groups.value ?? "").trim().replace(/[.!]+$/, "");
    break;
  }
  if (!fieldWords || !value) return null;
  if (/^(my|our|i)$/i.test(whoWords)) whoWords = "me";
  // "my son birthday is" without the 's: the field soaks up the owner's words.
  if (whoWords === "me" && /^(son|daughter|wife|husband|girlfriend|boyfriend|mom|mother|dad|father|shop|business|company)\s+/i.test(fieldWords)) {
    const [rel, ...rest] = fieldWords.split(" ");
    whoWords = `my ${rel}`;
    fieldWords = rest.join(" ");
  }

  if (ADDRESS.test(fieldWords)) return null;
  const field = fieldFor(fieldWords);
  if (!field) return null;
  if (value.split(" ").length > 10) return null;

  // Secrets never ride on a card the chat writes. record_capture takes those.
  if (sensitivityOf(field.label, value) === "never") return null;

  let v = value;
  let readAs = "";
  if (field.date) {
    const d = readDate(value);
    if (!d) {
      return { said: `I heard a date of birth but couldn't read "${value}" as a date. Say it with the month's name, like "March 14, 1990", and I'll put it up.` };
    }
    v = d.text;
    if (d.text.toLowerCase() !== value.toLowerCase()) {
      readAs = d.ambiguous
        ? ` I read "${value}" as ${d.text} — month first. If you meant the other way round, tap Not that and say it with the month's name.`
        : ` I read "${value}" as ${d.text}.`;
    }
  }

  const who = whoIs(data, whoWords);
  if (who.choices?.length) {
    return {
      said: `That ${field.label.toLowerCase()} could go on more than one profile. Whose is it?`,
      chips: who.choices.map((c) => `${c}'s ${fieldWords} is ${value}`),
    };
  }

  const profileName = who.card?.name ?? who.name;
  const label = data ? labelOn(data, who, field) : field.label;
  const fact: NewFact = {
    ...(who.card ? { profileId: who.card.id } : {}),
    profileName,
    kind: who.kind,
    section: "Details",
    k: label,
    v,
    why: `You told Jarvis in the Forms chat${readAs ? ` ("${value}")` : ""}.`,
  };

  const whose = who.owner ? `your profile (${profileName})` : who.card ? profileName : `a new ${who.kind === "business" ? "business" : "person"} profile, ${profileName}`;
  return {
    fact,
    said: `Got it — ${label}: ${v}, for ${whose}.${readAs} The card is up; nothing is saved until you tap Keep it.`,
  };
}
