import { describe, expect, it } from "vitest";
import {
  birthdayYear,
  daysUntilBirthday,
  matchesFilter,
  offerStatus,
  publishable,
  sortByUrgency,
  urgencySummary,
} from "./birthday";
import type { BirthdayOffer } from "./types";

// Local time: daysUntilBirthday works in the viewer's own calendar.
const MAR_15 = new Date(2027, 2, 15, 12).getTime();

function offer(over: Partial<BirthdayOffer> = {}): BirthdayOffer {
  return {
    id: over.id ?? "o1",
    merchant: over.merchant ?? "Denny's",
    whatYouGet: over.whatYouGet ?? "Free Grand Slam",
    category: over.category ?? "restaurant",
    isFree: over.isFree ?? true,
    discountNote: over.discountNote ?? "",
    loyaltyRequired: over.loyaltyRequired ?? false,
    loyaltyName: over.loyaltyName ?? "",
    signupUrl: over.signupUrl ?? "",
    signupLeadDays: over.signupLeadDays ?? 0,
    advanceRegistration: over.advanceRegistration ?? false,
    validDaysBefore: over.validDaysBefore ?? 0,
    validDaysAfter: over.validDaysAfter ?? 0,
    validNote: over.validNote ?? "",
    isNational: over.isNational ?? true,
    city: over.city ?? "",
    state: over.state ?? "",
    coords: over.coords,
    source: over.source ?? { kind: "official", url: "https://dennys.com/birthday", label: "Denny's" },
    expiresAt: over.expiresAt,
    removed: false,
    createdAt: "2027-01-01T00:00:00Z",
    updatedAt: "2027-01-01T00:00:00Z",
  };
}

describe("daysUntilBirthday", () => {
  it("is zero on the day", () => {
    expect(daysUntilBirthday({ month: 3, day: 15 }, MAR_15)).toBe(0);
  });

  it("counts forward within the year", () => {
    expect(daysUntilBirthday({ month: 3, day: 25 }, MAR_15)).toBe(10);
  });

  it("rolls to next year once the date has passed", () => {
    const days = daysUntilBirthday({ month: 3, day: 10 }, MAR_15);
    expect(days).toBeGreaterThan(350);
  });

  it("handles a December birthday from March", () => {
    expect(daysUntilBirthday({ month: 12, day: 25 }, MAR_15)).toBe(285);
  });
});

describe("birthdayYear", () => {
  it("is this year when the date is still ahead", () => {
    expect(birthdayYear({ month: 6, day: 1 }, MAR_15)).toBe(2027);
  });

  it("is next year once it has passed", () => {
    expect(birthdayYear({ month: 1, day: 1 }, MAR_15)).toBe(2028);
  });

  it("is this year on the day itself", () => {
    expect(birthdayYear({ month: 3, day: 15 }, MAR_15)).toBe(2027);
  });
});

describe("offerStatus", () => {
  const bd = { month: 3, day: 25 }; // 10 days away

  it("is claimable on the day", () => {
    const got = offerStatus(offer(), { month: 3, day: 15 }, { now: MAR_15 });
    expect(got.state).toBe("claimable");
    expect(got.note).toMatch(/today/i);
  });

  it("is claimable inside a window that opens early", () => {
    const got = offerStatus(offer({ validDaysBefore: 14 }), bd, { now: MAR_15 });
    expect(got.state).toBe("claimable");
  });

  it("is still claimable in the days after, when the offer allows it", () => {
    // Birthday was 3 days ago.
    const got = offerStatus(offer({ validDaysAfter: 7 }), { month: 3, day: 12 }, { now: MAR_15 });
    expect(got.state).toBe("claimable");
    expect(got.note).toMatch(/more days|Last day/i);
  });

  it("surfaces the urgent sign-up — the reason this feature earns its place", () => {
    // Needs 8 days' membership, birthday is 10 days away: act within 2 days.
    const got = offerStatus(
      offer({ loyaltyRequired: true, loyaltyName: "Denny's Rewards", signupLeadDays: 8, signupUrl: "https://x.test" }),
      bd,
      { now: MAR_15 },
    );
    expect(got.state).toBe("signup-now");
    expect(got.note).toMatch(/Denny's Rewards/);
    expect(got.actInDays).toBe(2);
  });

  it("tells you to join for next year once the lead time has gone", () => {
    // Needs 30 days, birthday is 10 days away.
    const got = offerStatus(
      offer({ loyaltyRequired: true, loyaltyName: "Rewards", signupLeadDays: 30, signupUrl: "https://x.test" }),
      bd,
      { now: MAR_15 },
    );
    expect(got.state).toBe("missed");
    expect(got.note).toMatch(/next year/i);
  });

  it("says there is nothing to do yet when there is time", () => {
    const got = offerStatus(
      offer({ loyaltyRequired: true, signupLeadDays: 3, signupUrl: "https://x.test" }),
      { month: 6, day: 1 },
      { now: MAR_15 },
    );
    expect(got.state).toBe("later");
  });

  it("reports an expired offer as expired, not claimable", () => {
    const got = offerStatus(offer({ expiresAt: "2027-01-01T00:00:00Z" }), { month: 3, day: 15 }, { now: MAR_15 });
    expect(got.state).toBe("missed");
    expect(got.offerExpired).toBe(true);
  });

  it("asks for a birthday rather than guessing one", () => {
    const got = offerStatus(offer(), null, { now: MAR_15 });
    expect(got.state).toBe("later");
    expect(got.note).toMatch(/Add your birthday/i);
  });

  it("stops nagging once marked used this year", () => {
    const got = offerStatus(offer(), { month: 3, day: 15 }, { now: MAR_15, redeemedYears: [2027] });
    expect(got.state).toBe("missed");
    expect(got.note).toMatch(/used this year/i);
  });

  it("treats advance registration as urgent within a week", () => {
    const got = offerStatus(offer({ advanceRegistration: true }), { month: 3, day: 20 }, { now: MAR_15 });
    expect(got.state).toBe("signup-now");
  });
});

describe("publishable — the no-invented-freebies gate", () => {
  it("refuses an offer with no source link", () => {
    const got = publishable({ merchant: "X", whatYouGet: "Free thing", source: { kind: "ai", url: "", label: "" } });
    expect(got.ok).toBe(false);
    if (!got.ok) expect(got.why).toMatch(/not published here without a source/i);
  });

  it("refuses a source that is not a web address", () => {
    const got = publishable({ merchant: "X", whatYouGet: "Y", source: { kind: "ai", url: "dennys.com", label: "" } });
    expect(got.ok).toBe(false);
  });

  it("refuses an offer with no merchant or no benefit", () => {
    expect(publishable({ whatYouGet: "Y", source: { kind: "official", url: "https://x.test", label: "" } }).ok).toBe(false);
    expect(publishable({ merchant: "X", source: { kind: "official", url: "https://x.test", label: "" } }).ok).toBe(false);
  });

  it("refuses a loyalty offer with no sign-up link — it would be unactionable", () => {
    const got = publishable({
      merchant: "X",
      whatYouGet: "Y",
      loyaltyRequired: true,
      source: { kind: "official", url: "https://x.test", label: "" },
    });
    expect(got.ok).toBe(false);
    if (!got.ok) expect(got.why).toMatch(/sign-up link/i);
  });

  it("accepts a properly sourced offer", () => {
    expect(publishable(offer()).ok).toBe(true);
  });
});

describe("matchesFilter", () => {
  it("filters by category and by free/discount", () => {
    const free = offer({ category: "food", isFree: true });
    const discount = offer({ category: "beauty", isFree: false });
    expect(matchesFilter(free, "all")).toBe(true);
    expect(matchesFilter(free, "food")).toBe(true);
    expect(matchesFilter(free, "beauty")).toBe(false);
    expect(matchesFilter(free, "free")).toBe(true);
    expect(matchesFilter(discount, "free")).toBe(false);
    expect(matchesFilter(discount, "discount")).toBe(true);
  });
});

describe("sortByUrgency", () => {
  it("puts a closing sign-up window above something claimable today", () => {
    const rows = [
      { offer: offer({ id: "claim" }), status: { state: "claimable" as const, note: "", actInDays: 0, offerExpired: false } },
      { offer: offer({ id: "signup" }), status: { state: "signup-now" as const, note: "", actInDays: 2, offerExpired: false } },
    ];
    expect(sortByUrgency(rows)[0].offer.id).toBe("signup");
  });

  it("pushes missed offers to the bottom", () => {
    const rows = [
      { offer: offer({ id: "missed" }), status: { state: "missed" as const, note: "", actInDays: Infinity, offerExpired: false } },
      { offer: offer({ id: "later" }), status: { state: "later" as const, note: "", actInDays: 40, offerExpired: false } },
    ];
    expect(sortByUrgency(rows).map((r) => r.offer.id)).toEqual(["later", "missed"]);
  });

  it("is stable for equal urgency", () => {
    const rows = [
      { offer: offer({ id: "b", merchant: "Bravo" }), status: { state: "claimable" as const, note: "", actInDays: 0, offerExpired: false } },
      { offer: offer({ id: "a", merchant: "Alpha" }), status: { state: "claimable" as const, note: "", actInDays: 0, offerExpired: false } },
    ];
    expect(sortByUrgency(rows).map((r) => r.offer.merchant)).toEqual(["Alpha", "Bravo"]);
  });
});

describe("urgencySummary", () => {
  it("leads with what must be done now", () => {
    const rows = [{ status: { state: "signup-now" as const, note: "", actInDays: 1, offerExpired: false } }];
    expect(urgencySummary(rows, { month: 3, day: 25 }, MAR_15)).toMatch(/sign up/i);
  });

  it("asks for a birthday when there is none", () => {
    expect(urgencySummary([], null, MAR_15)).toMatch(/Add your birthday/i);
  });

  it("says how long to wait when there is nothing to do", () => {
    expect(urgencySummary([], { month: 3, day: 25 }, MAR_15)).toMatch(/10 days/);
  });
});
