// ---------------------------------------------------------------------------
// Bills — the shape of every bill Jarvis knows about.
//
// Two sources, one list:
//
//   "typed"    — entered on the Bills tab. Lives in this app's own blob.
//   "profiles" — DERIVED, every read, from a row in the Profiles app. Never
//                stored, so a bill edited in a profile is already right here;
//                its id is "profiles:<item id>" so the paid marks survive.
//
// Dates follow the convention the finance engine set and paid for in std-safe:
// a bill is due on a DAY, never at a moment, so every date here is a plain
// "YYYY-MM-DD" string and all arithmetic goes through lib/finance/dates.
// Amounts are positive when money leaves, same as lib/finance.
// ---------------------------------------------------------------------------

import type { Cadence, Day } from "@/lib/finance/types";

export type { Cadence, Day };

export type BillSource = "typed" | "profiles";

/**
 * What kind of thing is being paid.
 *
 * Narrow and fixed, because it drives what the Connect panel offers: an
 * 'electric' bill is paid from a bank account, a 'card' bill is paid TO an
 * account the owner can also connect. Mirrored by a check constraint on
 * finance_bills.payee_kind — add here and there together.
 */
export type PayeeKind =
  | "electric"
  | "gas"
  | "water"
  | "internet"
  | "phone"
  | "tv"
  | "rent"
  | "mortgage"
  | "card"
  | "loan"
  | "insurance"
  | "subscription"
  | "tax"
  | "childcare"
  | "other";

export const PAYEE_KINDS: { id: PayeeKind; label: string }[] = [
  { id: "electric", label: "Electric" },
  { id: "gas", label: "Gas" },
  { id: "water", label: "Water / sewer" },
  { id: "internet", label: "Internet" },
  { id: "phone", label: "Phone" },
  { id: "tv", label: "TV / streaming" },
  { id: "rent", label: "Rent" },
  { id: "mortgage", label: "Mortgage" },
  { id: "card", label: "Credit card" },
  { id: "loan", label: "Loan / car note" },
  { id: "insurance", label: "Insurance" },
  { id: "subscription", label: "Subscription" },
  { id: "tax", label: "Tax" },
  { id: "childcare", label: "Childcare" },
  { id: "other", label: "Something else" },
];

/**
 * How a bill came to be marked paid.
 *
 * There are two, and there will never be a third meaning "its date passed".
 * The owner's rule — never mark a bill paid on the schedule alone — is this
 * type plus the check constraint that makes 'transaction' require a txn id.
 */
export type PaymentSource = "transaction" | "user";

export interface BillPayment {
  id: string;
  /** The browser's bill id, which is what the tab and the calendar key on. */
  billRef: string;
  /** The occurrence paid: the day it was DUE, not the day it was paid. */
  due: Day;
  source: PaymentSource;
  /** The transaction that proves it. Always set when source is 'transaction'. */
  txnId: string | null;
  amount: number | null;
  currency: string;
  /** The day the money actually moved, when the bank reported one. */
  paidOn: Day | null;
  paidAt: string;
  /** The sentence shown under an auto-marked bill, naming the evidence. */
  note: string;
}

export interface Bill {
  id: string;
  name: string;
  /** Positive = money out. */
  amount: number;
  currency: string;
  cadence: Cadence;
  /** 1–31 for monthly/quarterly/annual. 31 means "the last day". */
  dayOfMonth: number | null;
  /** 0 = Sunday … 6 = Saturday, for weekly and fortnightly. */
  weekday: number | null;
  /** 1–12, for annual. */
  monthOfYear: number | null;
  firstDue: Day;
  endDate: Day | null;
  autopay: boolean;
  paused: boolean;
  notes?: string;
  /** The Profiles node this bill was found on ("DTF Printer"). */
  profileId: string | null;
  profileName: string | null;
  /** The main profile it belongs to — what the filter chips are. */
  ownerId: string | null;
  ownerName: string | null;
  /** "My Businesses › Northside Prints › DTF Printer". */
  where?: string;
  source: BillSource;
  /** The Profiles item id, so a re-read updates the same bill. */
  sourceRef?: string;
  // ----- who you actually pay -----------------------------------------------
  /** The company or person behind it: "Duke Energy", "Spectrum", "my landlord". */
  payee?: string;
  /** What kind of payee, so the UI can offer the right way to connect it. */
  payeeKind?: PayeeKind | null;
  /**
   * Where you actually go to pay it, saved by the owner — never derived.
   *
   * A link guessed from a payee's name is a link that can send someone to the
   * wrong site to pay their rent, so a bill with no address shows no link.
   * Rendering is guarded again at the point of use (`payeeHost`), which drops
   * anything that is not http(s).
   */
  payeeUrl?: string;
  /** The connected bank this bill is expected to be paid FROM. */
  providerConnectionId?: string | null;
  /**
   * Whether a matched bank transaction may mark this bill paid by itself.
   *
   * Off until the owner says yes, per bill. Connecting a bank is permission to
   * READ it, not permission to start closing bills on the owner's behalf.
   */
  autoPaidAllowed?: boolean;
  /** True when no due day was written down and the 1st was assumed. */
  dayGuessed?: boolean;
  /** Read off one of Profiles' seeded examples, not the owner's own data. */
  example?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The owner's corrections to a bill Profiles wrote. Profiles owns the rest. */
export interface BillOverride {
  cadence?: Cadence;
  dayOfMonth?: number | null;
  amount?: number;
  paused?: boolean;
  /**
   * Where the owner goes to pay it.
   *
   * It lives in the override, not on the bill, because a profile bill is
   * DERIVED on every read — nothing written onto it survives. Profiles has no
   * idea where you pay; that is the owner's own note, so it is kept with their
   * other corrections and applied on top.
   */
  payeeUrl?: string;
  /** Taken off the Bills tab entirely — it was not really a bill. */
  dropped?: boolean;
}

export interface BillsData {
  version: 1;
  /** Bills typed here. Profile bills are never in this list. */
  bills: Bill[];
  /** `${billId}|${due}` → when it was confirmed paid. One mark per occurrence. */
  paid: Record<string, string>;
  /** Keyed by a profile bill's id. */
  overrides: Record<string, BillOverride>;
}

export function emptyBills(): BillsData {
  return { version: 1, bills: [], paid: {}, overrides: {} };
}

/** One occurrence of one bill, on one day. What the tab and the grid draw. */
export interface DueBill {
  bill: Bill;
  due: Day;
  amount: number;
  paid: boolean;
  paidAt?: string;
  /**
   * The payment row behind the tick, when there is one.
   *
   * Present means the paid mark can show its evidence — the charge, its date
   * and its amount — which is the difference between "Jarvis says this is
   * paid" and "Jarvis can show you why it says that".
   */
  payment?: BillPayment;
  /** Unpaid and the day has gone. */
  overdue: boolean;
  /** Days from today; negative is in the past. */
  dueIn: number;
}

export type SortMode = "due" | "amount" | "name";

export const SORTS: { id: SortMode; label: string }[] = [
  { id: "due", label: "By date" },
  { id: "amount", label: "Highest first" },
  { id: "name", label: "A–Z" },
];

export const CADENCE_LABEL: Record<Cadence, string> = {
  weekly: "Weekly",
  fortnightly: "Every 2 weeks",
  monthly: "Monthly",
  quarterly: "Every 3 months",
  annual: "Yearly",
  one_off: "One off",
};

/** The key a paid mark is stored under. */
export function paidKey(billId: string, due: Day): string {
  return `${billId}|${due}`;
}
