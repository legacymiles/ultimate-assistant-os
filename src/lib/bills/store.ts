// ---------------------------------------------------------------------------
// Bills — the store.
//
// Same shape as the calendar's own store (lib/recall/calendar/store.ts):
// localStorage is the read path, every write also pushes to the owner's
// app_state row, so the bills follow the account onto the phone.
//
// Its OWN key, not folded into the calendar blob: bills are written from a
// different surface and a shared blob would make every tick of a checkmark
// re-push every event under last-write-wins.
// ---------------------------------------------------------------------------

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { nowIso, uid } from "@/lib/utils";
import { monthEndSafe, parts } from "@/lib/finance/dates";
import { billFingerprint, repairBills } from "./dedupe";
import {
  emptyBills,
  paidKey,
  type Bill,
  type BillOverride,
  type BillSource,
  type BillsData,
  type Day,
  type PayeeKind,
} from "./types";

export const BILLS_KEY = "jarvis-bills:v1";

/**
 * A day string that is a real day.
 *
 * "2026-11-31" is not, and it used to be writable: the add form built firstDue
 * by pasting the chosen day onto the month on screen, so picking the 31st in
 * November produced a date that does not exist. occurrences() compares day
 * strings, so `d >= "2026-11-31"` was false for every day in November and the
 * bill VANISHED from the month it was added in, reappearing in December. It is
 * clamped on the way in and on every load, which repairs the ones already
 * stored.
 */
export function safeDay(d: Day): Day {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const [y, m, dd] = parts(d);
  if (!y || !m || m > 12 || !dd) return d;
  return monthEndSafe(y, m, dd);
}

/**
 * A payee address the UI may render, or undefined.
 *
 * http(s) only, and a bare "spectrum.com" is given a scheme rather than
 * refused — nobody types the scheme. Anything else, javascript: above all, is
 * dropped here so it can never reach an href.
 */
export function safeUrl(raw?: string): string | undefined {
  const text = (raw ?? "").trim();
  if (!text) return undefined;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/** Fill in fields added after a bill was first written. */
function normalize(b: Bill): Bill {
  const dom = b.dayOfMonth ?? null;
  return {
    ...b,
    currency: b.currency || "USD",
    // A bill is money you owe, so it has no sign. A minus sign in front of one
    // is either a typo in the add form or a transaction feed's outflow
    // convention leaking in, and either way "-$120 due on the 1st" is a row
    // nobody can read. Math.abs rather than a refusal: the amount is right,
    // only its sign is wrong, and dropping the bill would lose the schedule
    // with it. Enforced here so it holds for the add form, an edit, the chat
    // tool and a blob that already carries one — normalize runs on every read.
    amount: Math.abs(Number(b.amount) || 0),
    cadence: b.cadence ?? "monthly",
    // 31 legitimately means "the last day"; anything outside 1–31 is a typo.
    dayOfMonth: dom === null ? null : Math.min(31, Math.max(1, Math.round(dom))),
    weekday: b.weekday ?? null,
    monthOfYear: b.monthOfYear ?? null,
    firstDue: safeDay(b.firstDue),
    endDate: b.endDate ? safeDay(b.endDate) : null,
    autopay: b.autopay === true,
    paused: b.paused === true,
    profileId: b.profileId ?? null,
    profileName: b.profileName ?? null,
    ownerId: b.ownerId ?? null,
    ownerName: b.ownerName ?? null,
    payeeKind: b.payeeKind ?? null,
    payeeUrl: safeUrl(b.payeeUrl),
    providerConnectionId: b.providerConnectionId ?? null,
    // Consent is opt-in and per bill: a connected bank may be READ without
    // being allowed to close bills on the owner's behalf.
    autoPaidAllowed: b.autoPaidAllowed === true,
    source: b.source === "profiles" ? "profiles" : "typed",
  };
}

/**
 * The blob, normalized and de-duplicated.
 *
 * repairBills runs on every read and the clean copy is written back, which is
 * what makes the fix reach the phone: whichever device opens Bills next cleans
 * the blob and pushes it, rather than the owner deleting the twin everywhere.
 * It is a no-op on a clean blob, so this does not re-push on every read.
 */
export function load(): BillsData {
  const got = loadLocal<BillsData | null>(BILLS_KEY, null);
  if (!got || got.version !== 1 || !Array.isArray(got.bills)) return emptyBills();
  const bills = got.bills.map(normalize);
  const read: BillsData = {
    version: 1,
    bills,
    paid: got.paid && typeof got.paid === "object" ? got.paid : {},
    overrides: got.overrides && typeof got.overrides === "object" ? got.overrides : {},
  };
  const { data, changed } = repairBills(read);
  // normalize fixes things as well as filling them in — a negative amount, an
  // impossible date, a day outside 1–31 — and those corrections have to be
  // WRITTEN, or every device goes on holding the bad value and repairing it
  // again on each read. Only the four fields it can correct are compared:
  // treating a field it merely filled in as a change would make every load
  // write, and every write is a sync push.
  const corrected = bills.some((b, i) => {
    const raw = got.bills[i];
    return (
      !raw ||
      b.amount !== raw.amount ||
      b.firstDue !== raw.firstDue ||
      b.endDate !== (raw.endDate ?? null) ||
      b.dayOfMonth !== (raw.dayOfMonth ?? null)
    );
  });
  return changed || corrected ? save(data) : data;
}

/**
 * The event that tells THIS tab the bills changed.
 *
 * `storage` only fires in the OTHER tabs, which is fine while one hook owns
 * the blob and was not fine the moment a second reader appeared: the Updates
 * feed watches bills too, and a bill ticked paid on the Bills tab went on
 * being nudged as late in the panel beside it until something else happened
 * to refresh. Anything reading bills listens for this.
 */
export const BILLS_CHANGED = "jarvis:bills-changed";

function save(data: BillsData): BillsData {
  saveSynced(BILLS_KEY, data);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(BILLS_CHANGED));
  return data;
}

export interface BillInput {
  name: string;
  amount: number;
  cadence: Bill["cadence"];
  dayOfMonth?: number | null;
  /**
   * True when NOBODY said which day — the caller anchored the bill to the 1st
   * only so it would not be lost. The calendar refuses to draw a bill carrying
   * this (see billsByDay), because the 1st is a placeholder and not a date.
   * Every road in has to set it: profiles does, and so does the chat tool,
   * which was placing unexplained 1st-of-month bills before 2026-12-09.
   */
  dayGuessed?: boolean;
  weekday?: number | null;
  monthOfYear?: number | null;
  firstDue: Day;
  endDate?: Day | null;
  currency?: string;
  autopay?: boolean;
  notes?: string;
  profileId?: string | null;
  profileName?: string | null;
  ownerId?: string | null;
  ownerName?: string | null;
  where?: string;
  payee?: string;
  payeeKind?: PayeeKind | null;
  payeeUrl?: string;
  providerConnectionId?: string | null;
  autoPaidAllowed?: boolean;
}

/**
 * Add a bill — unless it is already there.
 *
 * The second half is the fix for how the owner got one bill twice: the add
 * form had no guard, so a double-tap ran this twice and wrote two rows. The
 * button is disabled while saving now, but a guard in the UI only covers the
 * UI, and the chat and the agent reach this function too. An exact repeat is
 * therefore refused here, where every road meets.
 *
 * Exact means the same name, amount, currency and schedule — so two genuinely
 * different bills that share a name still both save.
 */
export function createBill(input: BillInput): BillsData {
  const data = load();
  const at = nowIso();
  const bill: Bill = normalize({
    id: uid("bill"),
    name: input.name.trim() || "Untitled bill",
    amount: Number(input.amount) || 0,
    currency: input.currency ?? "USD",
    cadence: input.cadence,
    dayOfMonth: input.dayOfMonth ?? null,
    dayGuessed: input.dayGuessed === true ? true : undefined,
    weekday: input.weekday ?? null,
    monthOfYear: input.monthOfYear ?? null,
    firstDue: input.firstDue,
    endDate: input.endDate ?? null,
    autopay: input.autopay === true,
    paused: false,
    notes: input.notes,
    profileId: input.profileId ?? null,
    profileName: input.profileName ?? null,
    ownerId: input.ownerId ?? null,
    ownerName: input.ownerName ?? null,
    where: input.where,
    payee: input.payee?.trim() || undefined,
    payeeKind: input.payeeKind ?? null,
    payeeUrl: safeUrl(input.payeeUrl),
    providerConnectionId: input.providerConnectionId ?? null,
    autoPaidAllowed: input.autoPaidAllowed === true,
    source: "typed",
    createdAt: at,
    updatedAt: at,
  });
  const print = billFingerprint(bill);
  if (data.bills.some((b) => billFingerprint(b) === print)) return data;
  return save({ ...data, bills: [...data.bills, bill] });
}

export function updateBill(id: string, patch: Partial<Bill>): BillsData {
  const data = load();
  return save({
    ...data,
    bills: data.bills.map((b) => (b.id === id ? normalize({ ...b, ...patch, id: b.id, updatedAt: nowIso() }) : b)),
  });
}

/** Removes a typed bill. A profile bill is dropped with an override instead. */
export function removeBill(id: string): BillsData {
  const data = load();
  const paid = { ...data.paid };
  for (const k of Object.keys(paid)) if (k.startsWith(`${id}|`)) delete paid[k];
  return save({ ...data, bills: data.bills.filter((b) => b.id !== id), paid });
}

/**
 * Confirm (or un-confirm) one occurrence as paid. Per occurrence, not per
 * bill: October's rent being paid says nothing about November's.
 */
export function setPaid(id: string, due: Day, paid: boolean): BillsData {
  const data = load();
  const next = { ...data.paid };
  if (paid) next[paidKey(id, due)] = nowIso();
  else delete next[paidKey(id, due)];
  return save({ ...data, paid: next });
}

export function setOverride(id: string, patch: BillOverride): BillsData {
  const data = load();
  const current = data.overrides[id] ?? {};
  const merged = { ...current, ...patch };
  const overrides = { ...data.overrides, [id]: merged };
  // An override with nothing left in it is noise in the blob.
  if (Object.values(merged).every((v) => v === undefined)) delete overrides[id];
  return save({ ...data, overrides });
}

/**
 * Save (or clear) the website a bill is paid on, whichever source it came from.
 *
 * This exists because `updateBill` maps over `data.bills`, which holds TYPED
 * bills only. A profile bill's id is `profiles:<item id>` and it is derived on
 * every read, so it is never in that list — `updateBill` found nothing, changed
 * nothing, and reported success. Most bills come from profiles, so for most
 * bills "add the website" did nothing at all.
 *
 * Route by source: a typed bill keeps it on the bill, a profile bill keeps it
 * in the owner's overrides, where `applyOverride` puts it back on every read.
 */
export function setPayeeUrl(id: string, source: BillSource, raw: string): BillsData {
  const url = safeUrl(raw);
  return source === "profiles" ? setOverride(id, { payeeUrl: url }) : updateBill(id, { payeeUrl: url });
}

export function clearOverride(id: string): BillsData {
  const data = load();
  const overrides = { ...data.overrides };
  delete overrides[id];
  return save({ ...data, overrides });
}
