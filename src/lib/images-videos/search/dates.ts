// "July", "last year", "Christmas": when a photo was taken, as people say it.

/** From, up to but not including, in milliseconds. */
export type Span = [number, number];
export interface When {
  key: string;
  label: string;
  /** Every stretch of time it could mean, given the oldest year in the shoebox. */
  spans: (firstYear: number) => Span[];
}

const DAY = 86_400_000;
export interface Clock { now: Date; /** Minutes behind UTC, as Date.getTimezoneOffset() gives it. */ tz: number }

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = "(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)";
const monthOf = (w: string) => MONTHS.findIndex((m) => m.startsWith(w.slice(0, 3)));
const Cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The n-th weekday of a month (0 = Sunday); n = -1 is the last one. */
function nth(year: number, month: number, weekday: number, n: number): number {
  if (n < 0) { const last = new Date(Date.UTC(year, month + 1, 0)); return last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7); }
  return 1 + ((weekday - new Date(Date.UTC(year, month, 1)).getUTCDay() + 7) % 7) + (n - 1) * 7;
}
function easter(y: number): [number, number] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 19 * l) / 433), month = Math.floor((h + l - 7 * m + 90) / 25);
  return [month - 1, (h + l - 7 * m + 33 * month + 19) % 32];
}

/** Holiday id → [month, first day, how many days] in a year. Ids match recall's OCCASIONS where it has them. */
const HOLIDAY_DAYS: Record<string, (y: number) => [number, number, number]> = {
  christmas: () => [11, 24, 2],
  thanksgiving: (y) => [10, nth(y, 10, 4, 4), 1],
  halloween: () => [9, 31, 1],
  easter: (y) => [...easter(y), 1],
  "new-year": () => [11, 31, 2],
  "fourth-of-july": () => [6, 4, 1],
  "valentines-day": () => [1, 14, 1],
  "mothers-day": (y) => [4, nth(y, 4, 0, 2), 1],
  "fathers-day": (y) => [5, nth(y, 5, 0, 3), 1],
  "memorial-day": (y) => [4, nth(y, 4, 1, -1), 1],
  "labor-day": (y) => [8, nth(y, 8, 1, 1), 1],
  juneteenth: () => [5, 19, 1],
  "st-patricks-day": () => [2, 17, 1],
};
/** Holidays recall's list does not have yet. */
export const MORE_HOLIDAYS: { id: string; label: string; also: string[] }[] = [
  { id: "valentines-day", label: "Valentine's Day", also: ["valentine", "valentines"] },
  { id: "mothers-day", label: "Mother's Day", also: ["mother day"] },
  { id: "fathers-day", label: "Father's Day", also: ["father day"] },
  { id: "memorial-day", label: "Memorial Day", also: [] },
  { id: "labor-day", label: "Labor Day", also: ["labour day"] },
  { id: "juneteenth", label: "Juneteenth", also: [] },
  { id: "st-patricks-day", label: "St Patrick's Day", also: ["saint patrick day", "st patrick day", "st patty day"] },
];
export const isHoliday = (id: string) => id in HOLIDAY_DAYS;

const at = (c: Clock, y: number, m: number, d: number) => Date.UTC(y, m, d) + c.tz * 60_000;
const here = (c: Clock) => new Date(c.now.getTime() - c.tz * 60_000);
const each = (c: Clock, one: (y: number) => Span) => (first: number): Span[] => {
  const out: Span[] = [], last = here(c).getUTCFullYear();
  for (let y = Math.max(first, last - 60) - 1; y <= last; y++) out.push(one(y));
  return out;
};

export function holidaySpans(id: string, c: Clock): When["spans"] | null {
  const f = HOLIDAY_DAYS[id];
  if (!f) return null;
  return each(c, (y) => { const [m, d, n] = f(y); return [at(c, y, m, d), at(c, y, m, d + n)]; });
}
/** The latest one that has already started: "last Christmas". */
export function lastHoliday(id: string, c: Clock): Span | null {
  const all = holidaySpans(id, c)?.(here(c).getUTCFullYear() - 1) ?? [];
  return all.filter(([from]) => from <= c.now.getTime()).pop() ?? null;
}

const SEASONS: Record<string, number> = { spring: 2, summer: 5, fall: 8, autumn: 8, winter: 11 };

export interface FoundWhen extends When { at: number; length: number; /** Also worth looking for as a word ("summer"). */ word?: string }

/**
 * Take every date out of a cleaned, lower-case question. A month that is also a
 * name (April, June, May) is left alone when `names` has that person and
 * nothing around it says it is a date.
 */
export function readDates(text: string, c: Clock, names: string[] = []): { found: FoundWhen[]; rest: string } {
  const t = here(c), Y = t.getUTCFullYear(), M = t.getUTCMonth(), D = t.getUTCDate();
  const found: FoundWhen[] = [];
  let rest = text;
  const take = (re: RegExp, f: (m: RegExpExecArray) => Omit<FoundWhen, "at" | "length"> | null) => {
    for (const m of [...rest.matchAll(re)]) {
      const w = f(m as RegExpExecArray);
      if (!w) continue;
      found.push({ ...w, at: m.index, length: m[0].length });
      rest = rest.slice(0, m.index) + "\u0001".repeat(m[0].length) + rest.slice(m.index + m[0].length);
    }
  };
  const one = (key: string, label: string, from: number, to: number) => ({ key, label, spans: () => [[from, to]] as Span[] });
  const day = (y: number, m: number, d: number, label: string) => one(`${y}-${m + 1}-${d}`, label, at(c, y, m, d), at(c, y, m, d + 1));
  const dayOf = (m: number, d: number, y?: string) => {
    if (d < 1 || d > 31) return null;
    const label = `${Cap(MONTHS[m])} ${d}`;
    return y ? day(+y, m, d, `${label}, ${y}`) : { key: `${m + 1}-${d}`, label, spans: each(c, (yy) => [at(c, yy, m, d), at(c, yy, m, d + 1)]) };
  };

  take(new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?(?!\\d)(?:,? ((?:19|20)\\d\\d))?\\b`, "g"), (m) => dayOf(monthOf(m[1]), +m[2], m[3]));
  take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH}(?: ((?:19|20)\\d\\d))?\\b`, "g"), (m) => dayOf(monthOf(m[2]), +m[1], m[3]));
  take(new RegExp(`(?:\\b(last|this|in|from|during|of|since|before) )?\\b${MONTH}(?:,? (?:of )?((?:19|20)\\d\\d|last year|this year))?\\b`, "g"), (m) => {
    const w = m[2], mo = monthOf(w), sure = Boolean(m[1] || m[3]);
    if (!sure && (names.includes(w) || ["may", "march", "mar"].includes(w)) && text.trim() !== w) return null;
    const name = Cap(MONTHS[mo]);
    let y = m[3] === "last year" ? Y - 1 : m[3] === "this year" ? Y : m[3] ? +m[3] : null;
    if (y === null && m[1] === "this") y = Y;
    if (y === null && m[1] === "last") y = mo < M ? Y : Y - 1;
    if (y === null) return { key: `m${mo + 1}`, label: name, spans: each(c, (yy) => [at(c, yy, mo, 1), at(c, yy, mo + 1, 1)]) };
    return one(`${y}-${mo + 1}`, `${name} ${y}`, at(c, y, mo, 1), at(c, y, mo + 1, 1));
  });
  take(/(?:\b(last|this) )?\b(spring|summer|fall|autumn|winter)(?: (?:of )?((?:19|20)\d\d|last year|this year))?\b/g, (m) => {
    const s = m[2], mo = SEASONS[s], name = Cap(s);
    let y = m[3] === "last year" ? Y - 1 : m[3] === "this year" ? Y : m[3] ? +m[3] : null;
    if (y === null && m[1] === "this") y = Y;
    // Last summer is the last one that is over.
    if (y === null && m[1] === "last") y = at(c, Y, mo + 3, 1) <= c.now.getTime() ? Y : Y - 1;
    if (y === null) return { key: s, label: name, word: s, spans: each(c, (yy) => [at(c, yy, mo, 1), at(c, yy, mo + 3, 1)]) };
    return one(`${s}-${y}`, `${name} ${y}`, at(c, y, mo, 1), at(c, y, mo + 3, 1));
  });
  take(/\b(today|yesterday)\b/g, (m) => { const d = m[1] === "today" ? D : D - 1; return one(m[1], Cap(m[1]), at(c, Y, M, d), at(c, Y, M, d + 1)); });
  take(/\b(?:the )?(?:last|past) (\d{1,2}) (day|week|month|year)s?\b/g, (m) => {
    const n = +m[1], u = m[2];
    const from = u === "day" ? at(c, Y, M, D - n) : u === "week" ? at(c, Y, M, D - 7 * n) : u === "month" ? at(c, Y, M - n, D) : at(c, Y - n, M, D);
    return one(`last-${n}-${u}`, `Last ${n} ${u}${n === 1 ? "" : "s"}`, from, at(c, Y, M, D + 1));
  });
  take(/\b(\d{1,2}|a|one|two|three|four|five|ten) (month|year)s? ago\b/g, (m) => {
    const n = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 }[m[1]] ?? +m[1];
    if (m[2] === "year") return one(`${Y - n}`, `${Y - n}`, at(c, Y - n, 0, 1), at(c, Y - n + 1, 0, 1));
    const d = new Date(Date.UTC(Y, M - n, 1));
    return one(`${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`, `${Cap(MONTHS[d.getUTCMonth()])} ${d.getUTCFullYear()}`, at(c, Y, M - n, 1), at(c, Y, M - n + 1, 1));
  });
  take(/\b(last|this) (year|month|week)\b/g, (m) => {
    const back = m[1] === "last" ? 1 : 0;
    if (m[2] === "year") return one(`${Y - back}`, `${Y - back}`, at(c, Y - back, 0, 1), at(c, Y - back + 1, 0, 1));
    if (m[2] === "month") { const d = new Date(Date.UTC(Y, M - back, 1)); return one(`${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`, `${Cap(MONTHS[d.getUTCMonth()])} ${d.getUTCFullYear()}`, at(c, Y, M - back, 1), at(c, Y, M - back + 1, 1)); }
    const sunday = D - t.getUTCDay() - 7 * back;
    return one(`${m[1]}-week`, `${Cap(m[1])} week`, at(c, Y, M, sunday), at(c, Y, M, sunday + 7));
  });
  take(/\b(before|since|after) ((?:19|20)\d\d)\b/g, (m) => {
    const y = +m[2];
    if (m[1] === "before") return one(`before-${y}`, `Before ${y}`, 0, at(c, y, 0, 1));
    const from = m[1] === "since" ? y : y + 1;
    return one(`${m[1]}-${y}`, `${Cap(m[1])} ${y}`, at(c, from, 0, 1), c.now.getTime() + DAY);
  });
  take(/\b((?:19|20)\d\d)\b/g, (m) => one(m[1], m[1], at(c, +m[1], 0, 1), at(c, +m[1] + 1, 0, 1)));
  return { found, rest };
}
