// ---------------------------------------------------------------------------
// Bills, as the chat drives them.
//
// The Bills chat is the same harness as every other Jarvis chat (one door, one
// lane — see lib/jarvis-chat/purposes.ts); this is what its six tools actually
// do. It sits here rather than in the component because the hard parts are not
// UI and are worth testing: turning "on the 12th every month" into a cadence
// and a first due date, finding the bill the owner meant from the words they
// used, and deciding WHICH occurrence "I paid the electric" is about.
//
// Two rules run through the whole file:
//
//   1. A BILL IS NEVER PAID BECAUSE ITS DATE PASSED. nearestOpen() hands back
//      the occurrence a person most likely means, and the caller still has to
//      be a person (or a matched bank charge). A date that has gone by with no
//      payment makes a bill LATE.
//   2. NEVER A SECOND COPY. addFromChat refuses a bill the owner already has,
//      and says which one it found, because two of the same bill on the
//      calendar is the bug this whole piece of work started from.
// ---------------------------------------------------------------------------

import { addDays, monthEndSafe, parts, todayKey } from "@/lib/finance/dates";
import { occurrences } from "@/lib/finance/occurrences";
import { loadLocal } from "@/lib/sync/appState";
import { emptyProfiles } from "@/lib/profiles/seed";
import { STORE_KEY as PROFILES_KEY } from "@/lib/profiles/useProfiles";
import type { ProfilesData } from "@/lib/profiles/types";
import { billsFromProfiles } from "./fromProfiles";
import {
  createBill,
  load,
  removeBill as removeTypedBill,
  setOverride,
  safeUrl,
  setPaid,
  updateBill as updateStoredBill,
} from "./store";
import { allBills, money } from "./view";
import {
  CADENCE_LABEL,
  PAYEE_KINDS,
  paidKey,
  type Bill,
  type Cadence,
  type Day,
  type PayeeKind,
} from "./types";

type Args = Record<string, unknown>;

const s = (a: Args, k: string): string => (typeof a[k] === "string" ? (a[k] as string).trim() : "");
const n = (a: Args, k: string): number | null => {
  const v = typeof a[k] === "number" ? a[k] : Number(a[k]);
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

const CADENCES: Cadence[] = ["weekly", "fortnightly", "monthly", "quarterly", "annual", "one_off"];

/** The words a model might use for each rhythm, beyond the canonical name. */
const CADENCE_WORDS: [RegExp, Cadence][] = [
  [/fortnight|bi-?weekly|every (?:two|2) weeks/i, "fortnightly"],
  [/week/i, "weekly"],
  [/quarter|every (?:three|3) months/i, "quarterly"],
  [/annual|year/i, "annual"],
  [/month/i, "monthly"],
  [/one.?off|once|single/i, "one_off"],
];

export function parseCadence(raw: string, fallback: Cadence = "monthly"): Cadence {
  const v = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((CADENCES as string[]).includes(v)) return v as Cadence;
  for (const [re, c] of CADENCE_WORDS) if (re.test(raw)) return c;
  return fallback;
}

/** "friday" / "fri" / "5" → 5. Null when it is not a weekday. */
export function parseWeekday(raw: string): number | null {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  const i = WEEKDAYS.findIndex((d) => d === v || d.slice(0, 3) === v.slice(0, 3));
  if (i >= 0) return i;
  const num = Number(v);
  return Number.isInteger(num) && num >= 0 && num <= 6 ? num : null;
}

/** "march" / "mar" / "3" → 3. Null when it is not a month. */
export function parseMonth(raw: string): number | null {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  const i = MONTHS.findIndex((m) => m === v || m.slice(0, 3) === v.slice(0, 3));
  if (i >= 0) return i + 1;
  const num = Number(v);
  return Number.isInteger(num) && num >= 1 && num <= 12 ? num : null;
}

export function parsePayeeKind(raw: string): PayeeKind | null {
  const v = raw.trim().toLowerCase();
  return PAYEE_KINDS.find((k) => k.id === v)?.id ?? null;
}

const isDay = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v);

export interface ScheduleInput {
  cadence: Cadence;
  dayOfMonth: number | null;
  weekday: number | null;
  monthOfYear: number | null;
  date: string;
}

/**
 * The first day a bill falls due, from whatever the owner happened to say.
 *
 * Always a date that exists: monthEndSafe, never a string paste. "The 31st" in
 * a 30-day month used to produce "2026-11-31", and a bill whose firstDue is
 * impossible is invisible for that whole month — the bug this feature already
 * paid for once.
 *
 * A repeat STARTS IN THE MONTH IT WAS ASKED FOR, and repeats from there. The
 * owner's rule, said twice: "when a bill is added it is updated for the month
 * we are in not the next month ... it can do all month after but it starts the
 * month the users asks."
 *
 * This used to roll forward: a bill whose day had already gone was dated next
 * month instead, so adding "rent, the 5th" on the 8th made a bill that was
 * nowhere to be seen in the month you added it. That was done to avoid a bill
 * arriving already overdue — but a bill missing from the month you just put it
 * in is the worse of the two, and the owner is the one who decides which. The
 * month it lands in is now the month you are in, past day or not; being shown
 * as already due that month is correct, because it was.
 */
export function firstDueFrom(input: ScheduleInput, today: Day = todayKey()): Day {
  if (input.date && isDay(input.date)) {
    const [dy, dm, dd] = parts(input.date);
    return monthEndSafe(dy, dm, dd);
  }
  const [y, m] = parts(today);

  if (input.cadence === "weekly" || input.cadence === "fortnightly") {
    if (input.weekday === null) return today;
    // The next time that weekday comes round, today included.
    const [ty, tm, td] = parts(today);
    const shift = (input.weekday - new Date(ty, tm - 1, td).getDay() + 7) % 7;
    return addDays(today, shift);
  }

  if (input.cadence === "annual") {
    const day = input.dayOfMonth ?? 1;
    // A named month is a real instruction, so "every June 3rd" said in December
    // means next June, not a June that has gone. With NO month named the only
    // thing the owner told us is "yearly, starting now" — so it starts in this
    // month, this year, by the same rule as the monthly family below.
    if (input.monthOfYear === null) return monthEndSafe(y, m, day);
    const thisYear = monthEndSafe(y, input.monthOfYear, day);
    return thisYear >= today ? thisYear : monthEndSafe(y + 1, input.monthOfYear, day);
  }

  // The month you are in, whether or not the day has gone. No roll-forward.
  return monthEndSafe(y, m, input.dayOfMonth ?? 1);
}

// ----- finding the bill the owner meant -------------------------------------

function norm(v: string): string {
  return v.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export class BillNotFound extends Error {}
export class BillAmbiguous extends Error {}

/**
 * The bill behind a phrase, or a refusal that says what to say next.
 *
 * Deliberately strict about ambiguity: "insurance" when there are three is a
 * question, not a coin flip. Acting on the wrong bill writes a wrong amount
 * onto the owner's calendar, and they would have no reason to look.
 */
export function findBill(bills: Bill[], words: string): Bill {
  const want = norm(words);
  if (!want) throw new BillNotFound("Say which bill you mean.");

  const named = (b: Bill) => [norm(b.name), norm(b.payee ?? "")].filter(Boolean);
  const exact = bills.filter((b) => named(b).includes(want));
  if (exact.length === 1) return exact[0];

  const starts = bills.filter((b) => named(b).some((x) => x.startsWith(want)));
  if (starts.length === 1) return starts[0];

  const loose = bills.filter((b) =>
    named(b).some((x) => x.includes(want) || want.includes(x)),
  );
  const pool = exact.length > 1 ? exact : starts.length > 1 ? starts : loose;

  if (pool.length === 1) return pool[0];
  if (pool.length > 1) {
    throw new BillAmbiguous(
      `"${words}" could be ${pool.map((b) => `${b.name} (${money(b.amount, b.currency)})`).join(", ")}. Which one?`,
    );
  }
  const have = bills.slice(0, 12).map((b) => b.name);
  throw new BillNotFound(
    have.length
      ? `There is no bill called "${words}". The ones saved are: ${have.join(", ")}.`
      : `There is no bill called "${words}", and no bills are saved yet.`,
  );
}

// ----- which occurrence -----------------------------------------------------

export interface OpenOccurrence {
  due: Day;
  amount: number;
}

/**
 * The occurrence "I paid the electric" is about.
 *
 * The most recent one due on or before today that is still open, because that
 * is the bill a person has in their hand. Failing that, the next one coming —
 * someone paying early is ordinary. Nothing is inferred about whether it WAS
 * paid; this only decides which date a person's statement refers to.
 */
export function nearestOpen(
  bill: Bill,
  paid: Record<string, string>,
  today: Day = todayKey(),
): OpenOccurrence | null {
  const list = occurrences(
    {
      id: bill.id,
      name: bill.name,
      matchers: [bill.name],
      amountExpected: bill.amount,
      amountTolerance: 1,
      amountTolerancePct: 5,
      currency: bill.currency,
      accountId: null,
      autopay: bill.autopay,
      cadence: bill.cadence,
      dayOfMonth: bill.dayOfMonth,
      weekday: bill.weekday,
      monthOfYear: bill.monthOfYear,
      firstDue: bill.firstDue,
      endDate: bill.endDate,
      graceDays: 3,
      reminders: [],
      paused: false,
      origin: "typed",
    },
    addDays(today, -400),
    addDays(today, 400),
  );
  const open = list.filter((o) => !paid[paidKey(bill.id, o.due)]);
  const past = open.filter((o) => o.due <= today);
  const pick = past.length ? past[past.length - 1] : open[0];
  return pick ? { due: pick.due, amount: pick.amountExpected } : null;
}

// ----- the world ------------------------------------------------------------

/**
 * The owner's profiles, or nothing. Never the examples — see the same function
 * in useBills.ts. This one is worse than the tab if it lies, because the chat
 * SPEAKS the answer: with the demo fallback, asking Jarvis what bills were due
 * could have it read out a market stall the owner has never heard of as though
 * it were theirs.
 */
function loadProfiles(): ProfilesData {
  const got = loadLocal<ProfilesData | null>(PROFILES_KEY, null);
  return got && got.version === 1 && got.nodes?.root ? got : emptyProfiles();
}

/** Every bill the tab would show, read the same way the tab reads it. */
export function readBills(today: Day = todayKey()): { bills: Bill[]; paid: Record<string, string> } {
  const data = load();
  const bills = allBills(data.bills, billsFromProfiles(loadProfiles(), { today }), data.overrides);
  return { bills, paid: data.paid };
}

/** How often, in the owner's words, with the day it lands on. */
export function describeSchedule(b: Bill): string {
  const label = CADENCE_LABEL[b.cadence];
  if (b.cadence === "one_off") return `once, on ${b.firstDue}`;
  if (b.cadence === "weekly" || b.cadence === "fortnightly") {
    return b.weekday === null ? label.toLowerCase() : `${label.toLowerCase()} on ${WEEKDAYS[b.weekday]}s`;
  }
  const day = b.dayOfMonth;
  const when = day === null ? "" : day === 31 ? " on the last day" : ` on the ${ordinal(day)}`;
  const month = b.cadence === "annual" && b.monthOfYear ? ` in ${MONTHS[b.monthOfYear - 1]}` : "";
  return `${label.toLowerCase()}${month}${when}`;
}

function ordinal(v: number): string {
  const t = ["th", "st", "nd", "rd"];
  const r = v % 100;
  return `${v}${t[(r - 20) % 10] ?? t[r] ?? t[0]}`;
}

// ----- the six tools --------------------------------------------------------

/** Push the bill list up so a payment has a row to point at. Best effort. */
async function pushMirror(bills: Bill[]): Promise<void> {
  try {
    await fetch("/api/bills/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bills }),
    });
  } catch {
    // Offline. The local blob is still right; the server catches up when the
    // tab next opens.
  }
}

export async function billsListFromChat(a: Args, today: Day = todayKey()): Promise<string> {
  const { bills, paid } = readBills(today);
  const filter = norm(s(a, "name"));
  const pool = filter
    ? bills.filter((b) => norm(b.name).includes(filter) || norm(b.payee ?? "").includes(filter))
    : bills;
  if (!pool.length) {
    return filter
      ? `No bill matches "${s(a, "name")}". ${bills.length} saved in total.`
      : "No bills are saved yet.";
  }

  const window = s(a, "window") || "month";
  const [from, to] =
    window === "week"
      ? [today, addDays(today, 7)]
      : window === "next-30"
        ? [today, addDays(today, 30)]
        : window === "overdue"
          ? [addDays(today, -400), addDays(today, -1)]
          : window === "history"
            ? [addDays(today, -400), today]
            : [`${today.slice(0, 8)}01`, monthEndSafe(parts(today)[0], parts(today)[1], 31)];

  const { dueBills } = await import("./view");
  let rows = dueBills(pool, from, to, paid, today);
  if (window === "overdue") rows = rows.filter((d) => d.overdue);
  if (window === "history") rows = rows.filter((d) => d.paid);
  if (!rows.length) return `Nothing ${window === "overdue" ? "overdue" : `due in that window`}.`;

  const lines = rows.slice(0, 40).map((d) => {
    const state = d.paid
      ? `paid${d.payment?.source === "transaction" ? " (bank matched)" : ""}`
      : d.overdue
        ? `LATE by ${Math.abs(d.dueIn)} day${Math.abs(d.dueIn) === 1 ? "" : "s"}`
        : d.dueIn === 0
          ? "due today"
          : `due in ${d.dueIn} days`;
    const payee = d.bill.payee ? ` → ${d.bill.payee}` : "";
    return `- ${d.due} ${d.bill.name}${payee} ${money(d.amount, d.bill.currency)} — ${state}, ${describeSchedule(d.bill)}`;
  });
  const owed = rows.filter((d) => !d.paid).reduce((t, d) => t + d.amount, 0);
  return `${rows.length} in that window; ${money(owed)} still to pay.\n${lines.join("\n")}`;
}

export async function billAddFromChat(a: Args, today: Day = todayKey()): Promise<string> {
  const name = s(a, "name");
  if (!name) throw new Error("A bill needs a name.");
  const amount = n(a, "amount");
  if (amount === null || amount <= 0) {
    throw new Error("A bill needs an amount — ask them what it costs before adding it.");
  }

  const { bills } = readBills(today);
  // Never a second copy. Refusing and SAYING WHICH ONE is the difference
  // between a guard and a dead end: the model can go straight to bill_update.
  try {
    const existing = findBill(bills, name);
    if (norm(existing.name) === norm(name)) {
      return `"${existing.name}" is already saved — ${money(existing.amount, existing.currency)}, ${describeSchedule(existing)}. Use bill_update to change it rather than adding a second copy.`;
    }
  } catch {
    // Not found, or ambiguous against other bills. Either way this is new.
  }

  const cadence = parseCadence(s(a, "cadence"));
  const weekday = parseWeekday(s(a, "weekday"));
  const monthOfYear = parseMonth(s(a, "month"));
  const dayRaw = n(a, "day_of_month");
  const dayOfMonth = dayRaw === null ? null : Math.min(31, Math.max(1, Math.round(dayRaw)));
  const date = s(a, "date");
  if (cadence === "one_off" && !isDay(date)) {
    throw new Error("A one-off bill needs the date it is due (YYYY-MM-DD).");
  }

  const firstDue = firstDueFrom({ cadence, dayOfMonth, weekday, monthOfYear, date }, today);
  const repeatsByDay = cadence === "weekly" || cadence === "fortnightly";
  const data = createBill({
    name,
    amount,
    cadence,
    dayOfMonth: repeatsByDay || cadence === "one_off" ? null : (dayOfMonth ?? parts(firstDue)[2]),
    // "Add a $629 DTF printer payment" names no day, so firstDueFrom anchors
    // it to the 1st to keep it. Saying so is what keeps it off the calendar:
    // without this flag the chat road put unexplained bills on the 1st of the
    // month, in red once that date passed, while the identical bill arriving
    // from a profile was correctly held back. The owner asked for this to stop
    // for bills "from profiles chats etc" — so both roads now say it.
    dayGuessed:
      !repeatsByDay && cadence !== "one_off" && dayOfMonth === null ? true : undefined,
    weekday: repeatsByDay ? weekday : null,
    monthOfYear: cadence === "annual" ? (monthOfYear ?? parts(firstDue)[1]) : null,
    firstDue,
    autopay: a.autopay === true,
    payee: s(a, "payee") || undefined,
    payeeKind: parsePayeeKind(s(a, "payee_kind")),
    notes: s(a, "notes") || undefined,
  });

  const saved = data.bills[data.bills.length - 1];
  await pushMirror(readBills(today).bills);
  const payee = saved?.payee ? ` paid to ${saved.payee}` : "";
  return `Added ${saved?.name ?? name}${payee} — ${money(amount, saved?.currency ?? "USD")}, ${saved ? describeSchedule(saved) : cadence}. Next due ${firstDue}.`;
}

export async function billUpdateFromChat(a: Args, today: Day = todayKey()): Promise<string> {
  const { bills } = readBills(today);
  const bill = findBill(bills, s(a, "bill"));

  const patch: Partial<Bill> = {};
  const amount = n(a, "amount");
  if (amount !== null && amount > 0) patch.amount = amount;
  if (s(a, "cadence")) patch.cadence = parseCadence(s(a, "cadence"), bill.cadence);
  const dayRaw = n(a, "day_of_month");
  if (dayRaw !== null) patch.dayOfMonth = Math.min(31, Math.max(1, Math.round(dayRaw)));
  const weekday = parseWeekday(s(a, "weekday"));
  if (weekday !== null) patch.weekday = weekday;
  if (isDay(s(a, "date"))) patch.firstDue = s(a, "date");
  if (s(a, "payee")) patch.payee = s(a, "payee");
  const kind = parsePayeeKind(s(a, "payee_kind"));
  if (kind) patch.payeeKind = kind;
  if (typeof a.paused === "boolean") patch.paused = a.paused;
  if (typeof a.autopay === "boolean") patch.autopay = a.autopay;
  if (s(a, "notes")) patch.notes = s(a, "notes");

  if (!Object.keys(patch).length) return `Nothing to change on ${bill.name}.`;

  // A bill Profiles owns keeps its name and amount there — this app does not
  // get to rewrite the profile. The schedule and "paused" are the two things
  // Profiles genuinely cannot know, so those are stored as a correction.
  if (bill.source === "profiles") {
    const override: Record<string, unknown> = {};
    if (patch.cadence !== undefined) override.cadence = patch.cadence;
    if (patch.dayOfMonth !== undefined) override.dayOfMonth = patch.dayOfMonth;
    if (patch.amount !== undefined) override.amount = patch.amount;
    if (patch.paused !== undefined) override.paused = patch.paused;
    if (!Object.keys(override).length) {
      return `${bill.name} comes from your ${bill.profileName ?? "profile"}, so change it there — I can only correct its amount, how often it repeats, its due day, or pause it.`;
    }
    setOverride(bill.id, override);
    await pushMirror(readBills(today).bills);
    const after = findBill(readBills(today).bills, bill.name);
    return `${bill.name} (from your ${bill.profileName ?? "profile"}) is now ${money(after.amount, after.currency)}, ${describeSchedule(after)}${after.paused ? ", paused" : ""}.`;
  }

  updateStoredBill(bill.id, patch);
  await pushMirror(readBills(today).bills);
  const after = findBill(readBills(today).bills, bill.name);
  if (patch.paused === true) return `${after.name} is paused — it will stop showing as due.`;
  if (patch.paused === false) return `${after.name} is back on — ${describeSchedule(after)}.`;
  return `${after.name} is now ${money(after.amount, after.currency)}, ${describeSchedule(after)}. Next due ${nearestOpen(after, {}, today)?.due ?? after.firstDue}.`;
}

export async function billRemoveFromChat(a: Args, today: Day = todayKey()): Promise<string> {
  const { bills } = readBills(today);
  const bill = findBill(bills, s(a, "bill"));
  if (bill.source === "profiles") {
    setOverride(bill.id, { dropped: true });
    await pushMirror(readBills(today).bills);
    return `${bill.name} is off your Bills list. Its row is still in your ${bill.profileName ?? "profile"} — delete it there if you want it gone for good.`;
  }
  removeTypedBill(bill.id);
  await pushMirror(readBills(today).bills);
  return `${bill.name} is gone, along with its payment history.`;
}

export async function billMarkPaidFromChat(a: Args, today: Day = todayKey()): Promise<string> {
  const { bills, paid } = readBills(today);
  const bill = findBill(bills, s(a, "bill"));
  const unmark = a.paid === false;

  let due = s(a, "due");
  if (!isDay(due)) {
    if (unmark) {
      // Un-marking needs a date that IS marked; the nearest OPEN one is by
      // definition not it.
      const marked = Object.keys(paid)
        .filter((k) => k.startsWith(`${bill.id}|`))
        .map((k) => k.slice(k.lastIndexOf("|") + 1))
        .sort();
      due = marked[marked.length - 1] ?? "";
      if (!due) return `${bill.name} is not marked paid for any date.`;
    } else {
      const open = nearestOpen(bill, paid, today);
      if (!open) return `Every ${bill.name} bill I can see is already marked paid.`;
      due = open.due;
    }
  }

  setPaid(bill.id, due, !unmark);
  // The mirror must exist before the payment is posted, or the server has no
  // bill for the payment to belong to.
  await pushMirror(readBills(today).bills);

  if (unmark) {
    try {
      await fetch(
        `/api/bills/payments?billRef=${encodeURIComponent(bill.id)}&due=${encodeURIComponent(due)}`,
        { method: "DELETE" },
      );
    } catch {
      // Local mark is already cleared; the server catches up on next sync.
    }
    return `${bill.name} for ${due} is no longer marked paid.`;
  }

  const paidOn = isDay(s(a, "paid_on")) ? s(a, "paid_on") : null;
  try {
    await fetch("/api/bills/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        billRef: bill.id,
        due,
        amount: bill.amount,
        currency: bill.currency,
        paidOn,
        note: "you told Jarvis you paid this",
      }),
    });
  } catch {
    // The owner's word is already recorded locally. Losing that because a
    // fetch failed would be the worse bug.
  }
  return `${bill.name} for ${due} is marked paid${paidOn ? ` (money moved ${paidOn})` : ""}.`;
}

export async function billSetPayeeFromChat(a: Args, today: Day = todayKey()): Promise<string> {
  const { bills } = readBills(today);
  const bill = findBill(bills, s(a, "bill"));
  const payee = s(a, "payee");
  const kind = parsePayeeKind(s(a, "payee_kind"));
  // Where the owner goes to pay. safeUrl drops anything that is not http(s),
  // so a model cannot put a javascript: address behind a link they will tap.
  const url = safeUrl(s(a, "payee_url"));
  const auto = a.auto_paid;

  if (bill.source === "profiles" && (payee || kind)) {
    return `${bill.name} comes from your ${bill.profileName ?? "profile"}, so who it is paid to is written there. Edit that row and it updates here.`;
  }

  const patch: Partial<Bill> = {};
  if (payee) patch.payee = payee;
  if (kind) patch.payeeKind = kind;
  // The address is the owner's whichever source the bill came from — it is
  // where THEY go to pay, which the profile row knows nothing about.
  if (url) patch.payeeUrl = url;
  if (typeof auto === "boolean") patch.autoPaidAllowed = auto;
  if (!Object.keys(patch).length) return `Nothing to set on ${bill.name}.`;

  updateStoredBill(bill.id, patch);
  await pushMirror(readBills(today).bills);

  const said: string[] = [];
  if (payee) said.push(`${bill.name} is paid to ${payee}`);
  if (url) said.push(`there is a Pay link on it now`);
  if (typeof auto === "boolean") {
    said.push(
      auto
        ? `and may be marked paid on its own when a matching charge shows up in your bank — amount and payee both have to match, and you can switch this off on the Bills tab`
        : `and will only be marked paid when you say so`,
    );
  }
  return `${said.join(" ")}.`;
}
