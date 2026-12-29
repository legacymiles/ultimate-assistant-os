// ---------------------------------------------------------------------------
// Deal Scout › Calendar — the pure half: which lane a sale sits on, where a
// day lands on the 35-day orbit, the add-a-date form's checks, found dates
// turned into board dates, and the .ics file "Add to my calendar" downloads.
//
// Every date is a plain yyyy-mm-dd day (county sales publish a day, rarely an
// hour), so all maths here is in whole UTC days — no time zone can move a sale.
// ---------------------------------------------------------------------------

import { newId, type SaleDate } from "./board";

export type CalendarLane = "sheriff" | "tax" | "land" | "other";

/** Outer lane to inner, the order the orbit draws them. */
export const CALENDAR_LANES: { id: CalendarLane; label: string; short: string; badge: string; strategy: string | null }[] = [
  { id: "sheriff", label: "Sheriff & foreclosure sales", short: "Sheriff", badge: "SHERIFF SALE", strategy: "sheriff-sale" },
  { id: "tax", label: "Tax deed · lien · forfeited", short: "Tax", badge: "TAX SALE", strategy: "tax-deed" },
  { id: "land", label: "Land bank releases", short: "Land bank", badge: "LAND BANK", strategy: "land-bank" },
  { id: "other", label: "Other sale dates", short: "Other", badge: "SALE DATE", strategy: null },
];

/** The kinds a date can be typed as by hand — the same words the calendar search writes. */
export const DATE_KINDS: { id: string; label: string }[] = [
  { id: "sheriff-sale", label: "Sheriff sale" },
  { id: "foreclosure", label: "Foreclosure auction" },
  { id: "tax-deed", label: "Tax deed / forfeited land sale" },
  { id: "tax-lien", label: "Tax lien certificate sale" },
  { id: "land-bank", label: "Land bank release" },
  { id: "other", label: "Something else" },
];

export function laneOf(kind: string): CalendarLane {
  if (kind === "sheriff-sale" || kind === "foreclosure") return "sheriff";
  if (kind === "tax-deed" || kind === "tax-lien") return "tax";
  if (kind === "land-bank") return "land";
  return "other";
}

export function kindLabel(kind: string): string {
  return DATE_KINDS.find((k) => k.id === kind)?.label ?? "Sale date";
}

// --- Days --------------------------------------------------------------------

const DAY = 86_400_000;
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const dayMs = (s: string) => Date.parse(`${s}T00:00:00Z`);

/** Today as yyyy-mm-dd on this device's own clock. */
export function todayIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(day: string, n: number): string {
  return new Date(dayMs(day) + n * DAY).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative when `to` has passed). */
export function daysBetween(from: string, to: string): number {
  return Math.round((dayMs(to) - dayMs(from)) / DAY);
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function weekdayOf(day: string): number {
  return new Date(dayMs(day)).getUTCDay();
}

/** "Mon 4 Jan 2027" (the year only when it is not this year's). */
export function fmtDay(day: string, thisYear?: number): string {
  const d = new Date(dayMs(day));
  const y = d.getUTCFullYear();
  return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}${thisYear != null && y === thisYear ? "" : ` ${y}`}`;
}

/** "4 Jan" */
export function fmtShort(day: string): string {
  const d = new Date(dayMs(day));
  return `${d.getUTCDate()} ${MO[d.getUTCMonth()]}`;
}

export function weekdayShort(day: string): string {
  return WD[weekdayOf(day)];
}

/** "in 8 days", "tomorrow", "today". */
export function untilText(today: string, day: string): string {
  const n = daysBetween(today, day);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n < 0) return `${-n} day${n === -1 ? "" : "s"} ago`;
  return `in ${n} days`;
}

// --- The orbit -----------------------------------------------------------------

export const ORBIT_DAYS = 35;

/** Index 0..ORBIT_DAYS-1 of a day on the orbit that starts on `start`, or null when it is off this window. */
export function orbitIndex(start: string, day: string, days = ORBIT_DAYS): number | null {
  const i = daysBetween(start, day);
  return i >= 0 && i < days ? i : null;
}

/** Angle in radians for an orbit slot: slot 0 sits just right of twelve o'clock, clockwise = later. */
export function orbitAngle(i: number, days = ORBIT_DAYS): number {
  return ((-90 + ((i + 0.5) * 360) / days) * Math.PI) / 180;
}

/** Which 35-day window a day falls in, counted from `today` (0 = the first one). */
export function windowOf(today: string, day: string, days = ORBIT_DAYS): number {
  return Math.max(0, Math.floor(daysBetween(today, day) / days));
}

/** Group dates (already soonest-first) under "This week" / "Week of Mon 4 Jan" headings; weeks start Monday. */
export function agendaWeeks<T extends { date: string }>(dates: T[], today: string): { label: string; items: T[] }[] {
  const monday = (day: string) => addDays(day, -((weekdayOf(day) + 6) % 7));
  const thisMon = monday(today);
  const out: { label: string; key: string; items: T[] }[] = [];
  for (const d of dates) {
    const key = monday(d.date);
    let g = out.find((x) => x.key === key);
    if (!g) {
      const label = key === thisMon ? "This week" : key === addDays(thisMon, 7) ? "Next week" : `Week of ${fmtDay(key, Number(today.slice(0, 4)))}`;
      g = { label, key, items: [] };
      out.push(g);
    }
    g.items.push(d);
  }
  return out.map(({ label, items }) => ({ label, items }));
}

// --- Found dates → board dates ----------------------------------------------------

export interface FoundDate {
  date: string;
  kind: string;
  title: string;
  url: string | null;
  note: string;
}

/**
 * What the calendar feed answered, as dates the board can keep. Past days,
 * days more than two years out (almost always a page's copyright or a claim
 * deadline, not a sale) and broken rows are dropped.
 */
export function toSaleDates(found: FoundDate[], county: string, state: string, today: string, maxDays = 730): SaleDate[] {
  return found
    .filter((f) => f && isDay(f.date) && f.date >= today && daysBetween(today, f.date) <= maxDays && typeof f.title === "string" && f.title.trim())
    .map((f) => ({
      id: newId("date"),
      date: f.date,
      kind: f.kind || "other",
      title: f.title.trim().slice(0, 160),
      county,
      state,
      url: f.url && /^https?:\/\//i.test(f.url) ? f.url : null,
      note: (f.note ?? "").trim().slice(0, 400),
      origin: "found" as const,
    }));
}

// --- The add-a-date form -------------------------------------------------------------

export interface DateForm {
  date: string;
  kind: string;
  title: string;
  url: string;
  note: string;
}

export type DateFormErrors = Partial<Record<keyof DateForm, string>>;

export function checkDateForm(f: DateForm, existing: SaleDate[], today: string): DateFormErrors {
  const e: DateFormErrors = {};
  if (!isDay(f.date)) e.date = "Pick the day of the sale.";
  else if (f.date < today) e.date = "That day has passed — pick today or a later day.";
  else if (daysBetween(today, f.date) > 730) e.date = "That is more than two years away — check the year.";
  if (!f.title.trim()) e.title = 'Say what it is, e.g. "Sheriff sale — first offering".';
  else if (f.title.trim().length > 160) e.title = "Keep it under 160 characters.";
  const url = f.url.trim();
  if (url && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(url)) e.url = "The link must start with http:// or https:// and be a full web address.";
  if (!e.date && !e.title) {
    const t = f.title.trim().toLowerCase();
    const dup = existing.some((d) => d.date === f.date && ((url && d.url === url) || d.title.toLowerCase() === t));
    if (dup) e.title = "That date is already on your calendar.";
  }
  return e;
}

export function dateFromForm(f: DateForm, county: string, state: string): SaleDate {
  return {
    id: newId("date"),
    date: f.date,
    kind: f.kind || "other",
    title: f.title.trim(),
    county,
    state,
    url: f.url.trim() || null,
    note: f.note.trim(),
    origin: "owner",
  };
}

// --- .ics ------------------------------------------------------------------------------

/** RFC 5545 text escaping. */
export function icsEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

const octets = (ch: string) => {
  const c = ch.codePointAt(0) ?? 0;
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
};

/** Fold a content line at 75 octets (never inside a character); continuation lines start with a space. */
export function icsFold(line: string): string {
  const parts: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = octets(ch);
    const limit = parts.length === 0 ? 75 : 74;
    if (size + n > limit) {
      parts.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  parts.push(cur);
  return parts.map((p, i) => (i === 0 ? p : ` ${p}`)).join("\r\n");
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/**
 * One all-day event for a sale date, with a reminder `alarmDays` before
 * (0 = 9 AM the morning of). Opened on a phone, it lands in that phone's own
 * calendar — the reminder is the phone's, not Deal Scout's.
 */
export function icsFor(d: SaleDate, opts: { alarmDays?: number; now?: Date } = {}): string {
  const alarm = Math.max(0, Math.min(14, Math.round(opts.alarmDays ?? 1)));
  const start = d.date.replace(/-/g, "");
  const end = addDays(d.date, 1).replace(/-/g, "");
  const where = [d.county && `${d.county} County`, d.state].filter(Boolean).join(", ");
  const desc = [
    d.note,
    d.origin === "found" ? "Found by Deal Scout on a web page — confirm the day on the county's own site before you go." : "Added by you in Deal Scout.",
    d.url ? `Source: ${d.url}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const trigger = alarm === 0 ? "PT9H" : `-P${alarm}D`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Deal Scout//Sale calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${d.id}@deal-scout`,
    `DTSTAMP:${stamp(opts.now ?? new Date())}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${icsEscape(d.title)}`,
    where ? `LOCATION:${icsEscape(where)}` : "",
    desc ? `DESCRIPTION:${icsEscape(desc)}` : "",
    d.url ? `URL:${d.url}` : "",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsEscape(d.title)}`,
    `TRIGGER;RELATED=START:${trigger}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return `${lines.map(icsFold).join("\r\n")}\r\n`;
}

export function icsFileName(d: SaleDate): string {
  const slug = d.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "sale";
  return `${d.date}-${slug}.ics`;
}

/** The reminder choices for the .ics file. */
export const ALARMS: { days: number; label: string }[] = [
  { days: 2, label: "2 days before" },
  { days: 1, label: "The day before" },
  { days: 0, label: "Morning of" },
];
