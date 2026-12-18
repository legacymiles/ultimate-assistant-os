// ---------------------------------------------------------------------------
// Birthday freebies — eligibility, not just a list.
//
// The brief's §8 ends with the rule that shapes this whole file: "Do not invent
// birthday freebies. Build a source-backed offer database with expiration dates
// and verification status."
//
// Two consequences:
//
//   1. `publishable()` refuses an offer with no source URL. It is called by the
//      store before any insert, so there is no path — seed, AI sweep, community
//      submission — that gets an unsourced freebie into the table.
//
//   2. The useful half of the feature is not the list, it is the TIMING. Most
//      birthday offers require you to have joined a loyalty scheme some days
//      before your birthday, and a list that shows a free steak you can no
//      longer claim is worse than no list. So every offer is resolved against
//      the person's actual date into one of four states, and the ones you must
//      act on NOW sort first.
//
// Pure. Fully tested in birthday.test.ts.
// ---------------------------------------------------------------------------

import type { BirthdayOffer } from "./types";

const DAY_MS = 86_400_000;

/**
 * A birthday is stored as month + day, with no year — the year is what makes a
 * birth date identity-theft material and the finder does not need it.
 */
export interface Birthday {
  month: number; // 1-12
  day: number; // 1-31
}

/** Days from today until the next occurrence of this month/day. 0 means today. */
export function daysUntilBirthday(bd: Birthday, now: number = Date.now()): number {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const year = today.getFullYear();

  const candidate = (y: number) => {
    const d = new Date(y, bd.month - 1, bd.day);
    d.setHours(0, 0, 0, 0);
    // 29 Feb in a common year rolls to 1 March, which is how most merchants
    // handle it and better than silently dropping the offer for that person.
    return d;
  };

  let next = candidate(year);
  if (next.getTime() < today.getTime()) next = candidate(year + 1);
  return Math.round((next.getTime() - today.getTime()) / DAY_MS);
}

/** Which calendar year's birthday the current window belongs to, for redemption records. */
export function birthdayYear(bd: Birthday, now: number = Date.now()): number {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const thisYear = new Date(today.getFullYear(), bd.month - 1, bd.day);
  thisYear.setHours(0, 0, 0, 0);
  return thisYear.getTime() < today.getTime() ? today.getFullYear() + 1 : today.getFullYear();
}

// ----- eligibility ------------------------------------------------------------

export type OfferState =
  /** Redeemable right now. */
  | "claimable"
  /** You must sign up today or you will miss it. The urgent one. */
  | "signup-now"
  /** Nothing to do yet; we will tell you when. */
  | "later"
  /** The window has closed for this year, or the offer has expired. */
  | "missed";

export interface OfferStatus {
  state: OfferState;
  /** Shown on the card. Written for a person, never a code. */
  note: string;
  /** Days until the action this offer needs. Used for sorting. */
  actInDays: number;
  /** True when the offer itself has expired, as opposed to the window closing. */
  offerExpired: boolean;
}

/**
 * Where this offer stands for this person, today.
 *
 * The `signup-now` case is the one that earns the feature: an offer requiring
 * 14 days' membership, 15 days before the birthday, is a thing you must do
 * TODAY and will otherwise lose. No other list surfaces that.
 */
export function offerStatus(
  offer: BirthdayOffer,
  bd: Birthday | null,
  opts: { redeemedYears?: number[]; now?: number } = {},
): OfferStatus {
  const now = opts.now ?? Date.now();

  if (offer.expiresAt) {
    const t = Date.parse(offer.expiresAt);
    if (Number.isFinite(t) && t < now) {
      return { state: "missed", note: "This offer has ended.", actInDays: Infinity, offerExpired: true };
    }
  }

  if (!bd) {
    return {
      state: "later",
      note: "Add your birthday to see when you can claim this.",
      actInDays: Infinity,
      offerExpired: false,
    };
  }

  const year = birthdayYear(bd, now);
  if (opts.redeemedYears?.includes(year)) {
    return { state: "missed", note: "You've marked this as used this year.", actInDays: Infinity, offerExpired: false };
  }

  const until = daysUntilBirthday(bd, now);
  const before = offer.validDaysBefore;
  const after = offer.validDaysAfter;

  // The redemption window, expressed in days-until terms. Positive is future.
  // Being `after` days past the birthday reads as `until` close to a full year.
  const inWindowBefore = until <= before;
  const daysPast = until === 0 ? 0 : 365 - until;
  const inWindowAfter = after > 0 && daysPast > 0 && daysPast <= after;

  if (until === 0 || inWindowBefore || inWindowAfter) {
    // Claimable — unless membership was required and the lead time has passed.
    if (offer.loyaltyRequired && offer.signupLeadDays > 0 && until < offer.signupLeadDays) {
      return {
        state: "missed",
        note: `Needs ${offer.loyaltyName || "a loyalty account"} set up ${offer.signupLeadDays} days ahead. Join now and it's yours next year.`,
        actInDays: until,
        offerExpired: false,
      };
    }
    return {
      state: "claimable",
      note: windowWords(offer, until, daysPast),
      actInDays: 0,
      offerExpired: false,
    };
  }

  // Not yet in the window. Is there something to do today?
  if (offer.loyaltyRequired && offer.signupLeadDays > 0) {
    const signupDeadline = until - offer.signupLeadDays;
    if (signupDeadline <= 0) {
      return {
        state: "missed",
        note: `${offer.loyaltyName || "Membership"} had to be set up ${offer.signupLeadDays} days before your birthday. Join now for next year.`,
        actInDays: until,
        offerExpired: false,
      };
    }
    if (signupDeadline <= 3) {
      return {
        state: "signup-now",
        note: `Join ${offer.loyaltyName || "their rewards"} within ${signupDeadline === 1 ? "a day" : `${signupDeadline} days`} or you'll miss this one.`,
        actInDays: signupDeadline,
        offerExpired: false,
      };
    }
    return {
      state: "later",
      note: `Join ${offer.loyaltyName || "their rewards"} by ${signupDeadline} days from now, then claim on your birthday.`,
      actInDays: signupDeadline,
      offerExpired: false,
    };
  }

  if (offer.advanceRegistration) {
    return {
      state: until <= 7 ? "signup-now" : "later",
      note: "Needs registering in advance — do it before your birthday.",
      actInDays: Math.max(0, until - 7),
      offerExpired: false,
    };
  }

  return {
    state: "later",
    note: until === 1 ? "Claimable tomorrow." : `Claimable in ${until} days.`,
    actInDays: until,
    offerExpired: false,
  };
}

function windowWords(offer: BirthdayOffer, until: number, daysPast: number): string {
  if (until === 0) return "Claimable today — it's your birthday.";
  if (until > 0 && until <= offer.validDaysBefore) {
    return until === 1 ? "Claimable from today, through your birthday." : `Claimable now — the window opened ${offer.validDaysBefore - until} days ago.`;
  }
  if (daysPast > 0) {
    const left = offer.validDaysAfter - daysPast;
    return left <= 1 ? "Last day to claim this." : `Still claimable for ${left} more days.`;
  }
  return "Claimable now.";
}

// ----- the gate ------------------------------------------------------------------

/**
 * May this offer be published?
 *
 * The brief's instruction enforced in code. An offer needs a merchant, something
 * it actually gives you, and a link somebody can check. Called by the store on
 * every insert and update, so no route can route around it.
 */
export function publishable(offer: Partial<BirthdayOffer>): { ok: true } | { ok: false; why: string } {
  if (!offer.merchant?.trim()) return { ok: false, why: "An offer needs the business's name." };
  if (!offer.whatYouGet?.trim()) return { ok: false, why: "An offer needs to say what you actually get." };
  const url = offer.source?.url?.trim() ?? "";
  if (!url) {
    return {
      ok: false,
      why: "An offer needs a link to the business's own page saying so. Birthday freebies are not published here without a source.",
    };
  }
  if (!/^https?:\/\//i.test(url)) return { ok: false, why: "The source link must be a full web address." };
  if (offer.loyaltyRequired && !offer.signupUrl?.trim()) {
    return { ok: false, why: "This needs a loyalty account, so it also needs the sign-up link." };
  }
  return { ok: true };
}

// ----- sorting and filtering ---------------------------------------------------------

export const BIRTHDAY_FILTERS = [
  { id: "all", label: "Everything" },
  { id: "food", label: "Food" },
  { id: "restaurant", label: "Restaurants" },
  { id: "shopping", label: "Shopping" },
  { id: "entertainment", label: "Entertainment" },
  { id: "beauty", label: "Beauty" },
  { id: "experience", label: "Experiences" },
  { id: "free", label: "Free only" },
  { id: "discount", label: "Discounts" },
] as const;

export type BirthdayFilterId = (typeof BIRTHDAY_FILTERS)[number]["id"];

export function matchesFilter(offer: BirthdayOffer, filter: BirthdayFilterId): boolean {
  switch (filter) {
    case "all":
      return true;
    case "free":
      return offer.isFree;
    case "discount":
      return !offer.isFree;
    default:
      return offer.category === filter;
  }
}

const STATE_ORDER: Record<OfferState, number> = {
  "signup-now": 0,
  claimable: 1,
  later: 2,
  missed: 3,
};

/**
 * Sort by what you must do, soonest action first.
 *
 * `signup-now` leads even over `claimable`, because a claimable offer will keep
 * until tomorrow and a closing sign-up window will not.
 */
export function sortByUrgency(
  rows: { offer: BirthdayOffer; status: OfferStatus }[],
): { offer: BirthdayOffer; status: OfferStatus }[] {
  return [...rows].sort((a, b) => {
    const s = STATE_ORDER[a.status.state] - STATE_ORDER[b.status.state];
    if (s !== 0) return s;
    if (a.status.actInDays !== b.status.actInDays) return a.status.actInDays - b.status.actInDays;
    // Free before discounted, then alphabetical, so the order is stable.
    if (a.offer.isFree !== b.offer.isFree) return a.offer.isFree ? -1 : 1;
    return a.offer.merchant.localeCompare(b.offer.merchant);
  });
}

/** A short line for the top of the page: what needs doing, if anything. */
export function urgencySummary(rows: { status: OfferStatus }[], bd: Birthday | null, now: number = Date.now()): string {
  if (!bd) return "Add your birthday and this fills with offers you can actually claim.";
  const urgent = rows.filter((r) => r.status.state === "signup-now").length;
  const claimable = rows.filter((r) => r.status.state === "claimable").length;
  const until = daysUntilBirthday(bd, now);
  if (urgent > 0) {
    return `${urgent} ${urgent === 1 ? "offer needs" : "offers need"} you to sign up in the next few days or you'll miss ${urgent === 1 ? "it" : "them"}.`;
  }
  if (claimable > 0) return `${claimable} ${claimable === 1 ? "offer is" : "offers are"} claimable right now.`;
  if (until === 0) return "Happy birthday — here's what's going free today.";
  return `${until} days to your birthday. Nothing to do yet; we'll tell you when to sign up.`;
}
