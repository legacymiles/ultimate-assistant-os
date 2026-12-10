import { describe, expect, it } from "vitest";
import {
  BillAmbiguous,
  BillNotFound,
  describeSchedule,
  findBill,
  firstDueFrom,
  nearestOpen,
  parseCadence,
  parseMonth,
  parsePayeeKind,
  parseWeekday,
} from "./chat";
import { paidKey, type Bill } from "./types";
import { addMonths } from "@/lib/finance/dates";

const TODAY = "2026-12-07"; // a Monday

function bill(over: Partial<Bill> = {}): Bill {
  return {
    id: "b1",
    name: "Spectrum",
    amount: 89.99,
    currency: "USD",
    cadence: "monthly",
    dayOfMonth: 12,
    weekday: null,
    monthOfYear: null,
    firstDue: "2026-12-12",
    endDate: null,
    autopay: false,
    paused: false,
    profileId: null,
    profileName: null,
    ownerId: null,
    ownerName: null,
    source: "typed",
    createdAt: "",
    updatedAt: "",
    ...over,
  };
}

describe("parseCadence", () => {
  it("takes the canonical names", () => {
    expect(parseCadence("monthly")).toBe("monthly");
    expect(parseCadence("one_off")).toBe("one_off");
    expect(parseCadence("one off")).toBe("one_off");
  });

  it("takes the words a person would say", () => {
    expect(parseCadence("every month")).toBe("monthly");
    expect(parseCadence("every 2 weeks")).toBe("fortnightly");
    expect(parseCadence("bi-weekly")).toBe("fortnightly");
    expect(parseCadence("once a year")).toBe("annual");
    expect(parseCadence("every quarter")).toBe("quarterly");
    expect(parseCadence("per month")).toBe("monthly");
  });

  it("prefers fortnightly over weekly when both words are present", () => {
    // "every two weeks" contains "week"; ordering decides, so it is asserted.
    expect(parseCadence("every two weeks")).toBe("fortnightly");
  });

  it("falls back rather than inventing a rhythm", () => {
    expect(parseCadence("", "annual")).toBe("annual");
    expect(parseCadence("gibberish")).toBe("monthly");
  });
});

describe("parseWeekday and parseMonth", () => {
  it("reads names, short names and numbers", () => {
    expect(parseWeekday("friday")).toBe(5);
    expect(parseWeekday("Fri")).toBe(5);
    expect(parseWeekday("0")).toBe(0);
    expect(parseMonth("march")).toBe(3);
    expect(parseMonth("Mar")).toBe(3);
    expect(parseMonth("12")).toBe(12);
  });

  it("says nothing rather than guessing", () => {
    expect(parseWeekday("someday")).toBeNull();
    expect(parseWeekday("")).toBeNull();
    expect(parseMonth("13")).toBeNull();
  });
});

describe("parsePayeeKind", () => {
  it("accepts a known kind and refuses an invented one", () => {
    expect(parsePayeeKind("electric")).toBe("electric");
    expect(parsePayeeKind("ELECTRIC")).toBe("electric");
    // A value the check constraint would reject must not reach the database.
    expect(parsePayeeKind("electricity")).toBeNull();
  });
});

describe("firstDueFrom", () => {
  const base = { dayOfMonth: null, weekday: null, monthOfYear: null, date: "" };

  it("uses a given date as given", () => {
    expect(firstDueFrom({ ...base, cadence: "one_off", date: "2027-01-09" }, TODAY)).toBe("2027-01-09");
  });

  it("never builds a date that does not exist", () => {
    // The bug this feature already paid for: "2026-11-31" made the bill
    // invisible for all of November.
    expect(firstDueFrom({ ...base, cadence: "monthly", dayOfMonth: 31 }, "2026-11-05")).toBe("2026-11-30");
    expect(firstDueFrom({ ...base, cadence: "monthly", date: "2027-02-31" }, TODAY)).toBe("2027-02-28");
  });

  it("takes this month when the day is still ahead", () => {
    expect(firstDueFrom({ ...base, cadence: "monthly", dayOfMonth: 12 }, TODAY)).toBe("2026-12-12");
  });

  // These two asserted the opposite until 2026-12-09. Rolling a gone day into
  // next month was done so a new bill never arrived already overdue — but it
  // meant a bill you had just added was nowhere in the month you added it, and
  // the owner said twice which way they want it: "when a bill is added it is
  // updated for the month we are in not the next month ... it can do all month
  // after but it starts the month the users asks." Shown as already due that
  // month is correct, because it was.
  it("starts in the month it was asked for, even when the day has gone", () => {
    expect(firstDueFrom({ ...base, cadence: "monthly", dayOfMonth: 1 }, TODAY)).toBe("2026-12-01");
  });

  it("does not push a December bill into next year", () => {
    expect(firstDueFrom({ ...base, cadence: "monthly", dayOfMonth: 3 }, "2026-12-20")).toBe("2026-12-03");
  });

  // Monthly after the first one is untouched: it repeats from where it started.
  it("still repeats every month after the month it started in", () => {
    const first = firstDueFrom({ ...base, cadence: "monthly", dayOfMonth: 13 }, TODAY);
    expect(first).toBe("2026-12-13");
    expect(addMonths(first, 1)).toBe("2027-01-13");
  });

  // A named month is a real instruction, so it is still allowed to mean next
  // year; only an unnamed one follows the "this month" rule.
  it("keeps a named annual month, rolling to next year when it has gone", () => {
    expect(
      firstDueFrom({ ...base, cadence: "annual", monthOfYear: 6, dayOfMonth: 3 }, TODAY),
    ).toBe("2027-06-03");
  });

  it("starts an annual bill with no month named in this month", () => {
    expect(
      firstDueFrom({ ...base, cadence: "annual", monthOfYear: null, dayOfMonth: 1 }, TODAY),
    ).toBe("2026-12-01");
  });

  it("lands a weekly bill on the next time that weekday comes round", () => {
    // 2026-12-07 is a Monday, so Friday is the 11th.
    expect(firstDueFrom({ ...base, cadence: "weekly", weekday: 5 }, TODAY)).toBe("2026-12-11");
  });

  it("counts today as the next one for a weekly bill due today", () => {
    expect(firstDueFrom({ ...base, cadence: "weekly", weekday: 1 }, TODAY)).toBe("2026-12-07");
  });

  it("puts an annual bill in next year when its month has passed", () => {
    expect(firstDueFrom({ ...base, cadence: "annual", monthOfYear: 3, dayOfMonth: 14 }, TODAY)).toBe("2027-03-14");
  });

  it("keeps an annual bill this year when its month is still ahead", () => {
    expect(firstDueFrom({ ...base, cadence: "annual", monthOfYear: 12, dayOfMonth: 25 }, TODAY)).toBe("2026-12-25");
  });
});

describe("findBill", () => {
  const bills = [
    bill({ id: "b1", name: "Spectrum", payee: "Spectrum" }),
    bill({ id: "b2", name: "Electric", payee: "Duke Energy" }),
    bill({ id: "b3", name: "Car insurance", amount: 142 }),
    bill({ id: "b4", name: "Home insurance", amount: 96 }),
  ];

  it("finds a bill by its name", () => {
    expect(findBill(bills, "Spectrum").id).toBe("b1");
  });

  it("finds a bill by who it is paid to", () => {
    expect(findBill(bills, "duke energy").id).toBe("b2");
  });

  it("finds a bill from a longer phrase the owner used", () => {
    expect(findBill(bills, "the electric").id).toBe("b2");
  });

  it("asks instead of guessing when two bills could match", () => {
    // Picking one would write a wrong amount onto the calendar, and the owner
    // would have no reason to look.
    expect(() => findBill(bills, "insurance")).toThrow(BillAmbiguous);
    try {
      findBill(bills, "insurance");
    } catch (e) {
      expect((e as Error).message).toContain("Car insurance");
      expect((e as Error).message).toContain("Home insurance");
    }
  });

  it("says what does exist when nothing matches", () => {
    try {
      findBill(bills, "netflix");
      throw new Error("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(BillNotFound);
      expect((e as Error).message).toContain("Spectrum");
    }
  });

  it("says so when there are no bills at all", () => {
    expect(() => findBill([], "rent")).toThrow(/no bills are saved yet/i);
  });

  it("refuses an empty phrase rather than picking the first bill", () => {
    expect(() => findBill(bills, "   ")).toThrow(BillNotFound);
  });
});

describe("nearestOpen", () => {
  it("picks the occurrence a person has in their hand — the last one due", () => {
    const b = bill({ dayOfMonth: 1, firstDue: "2026-10-01" });
    expect(nearestOpen(b, {}, TODAY)?.due).toBe("2026-12-01");
  });

  it("skips one already marked paid", () => {
    const b = bill({ dayOfMonth: 1, firstDue: "2026-10-01" });
    const paid = { [paidKey(b.id, "2026-12-01")]: "x" };
    expect(nearestOpen(b, paid, TODAY)?.due).toBe("2026-11-01");
  });

  it("takes the next one coming when nothing is due yet", () => {
    const b = bill({ dayOfMonth: 20, firstDue: "2026-12-20" });
    expect(nearestOpen(b, {}, TODAY)?.due).toBe("2026-12-20");
  });

  it("gives nothing when every occurrence is already paid", () => {
    const b = bill({ cadence: "one_off", firstDue: "2026-12-01", dayOfMonth: null });
    const paid = { [paidKey(b.id, "2026-12-01")]: "x" };
    expect(nearestOpen(b, paid, TODAY)).toBeNull();
  });

  it("expands a paused bill, because paying one is still a real event", () => {
    // occurrences() drops a paused bill, so nearestOpen asks for it unpaused:
    // "I paused the gym but paid last month's" has to be recordable.
    const b = bill({ paused: true, dayOfMonth: 1, firstDue: "2026-10-01" });
    expect(nearestOpen(b, {}, TODAY)?.due).toBe("2026-12-01");
  });
});

describe("describeSchedule", () => {
  it("says a monthly bill's day in words", () => {
    expect(describeSchedule(bill({ dayOfMonth: 12 }))).toBe("monthly on the 12th");
    expect(describeSchedule(bill({ dayOfMonth: 1 }))).toBe("monthly on the 1st");
    expect(describeSchedule(bill({ dayOfMonth: 2 }))).toBe("monthly on the 2nd");
    expect(describeSchedule(bill({ dayOfMonth: 3 }))).toBe("monthly on the 3rd");
  });

  it("says the last day rather than the 31st", () => {
    expect(describeSchedule(bill({ dayOfMonth: 31 }))).toBe("monthly on the last day");
  });

  it("says the weekday for a weekly bill", () => {
    expect(describeSchedule(bill({ cadence: "weekly", weekday: 5, dayOfMonth: null }))).toBe(
      "weekly on fridays",
    );
  });

  it("names the month for a yearly bill", () => {
    expect(
      describeSchedule(bill({ cadence: "annual", monthOfYear: 3, dayOfMonth: 14 })),
    ).toBe("yearly in march on the 14th");
  });

  it("gives a one-off its date", () => {
    expect(describeSchedule(bill({ cadence: "one_off", firstDue: "2027-01-09" }))).toBe(
      "once, on 2027-01-09",
    );
  });
});
