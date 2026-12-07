import { describe, expect, it } from "vitest";
import { billNotices, LATE_NOTICES, lateRung, LEAD_DAYS } from "./notices";
import type { Bill, DueBill } from "./types";

const TODAY = "2026-12-07";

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

/** One occurrence, the way dueBills would have produced it. */
function due(day: string, over: Partial<DueBill> = {}): DueBill {
  const b = over.bill ?? bill();
  const dueIn = Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${TODAY}T00:00:00Z`)) / 86_400_000,
  );
  return {
    bill: b,
    due: day,
    amount: b.amount,
    paid: false,
    overdue: dueIn < 0,
    dueIn,
    ...over,
  };
}

describe("lateRung — the ladder a late bill climbs", () => {
  it("speaks on each of the first three days", () => {
    expect(lateRung(1)).toBe(1);
    expect(lateRung(2)).toBe(2);
    expect(lateRung(3)).toBe(3);
  });

  it("then once a week, and is quiet in between", () => {
    expect(lateRung(4)).toBeNull();
    expect(lateRung(5)).toBeNull();
    expect(lateRung(6)).toBeNull();
    expect(lateRung(7)).toBe(7);
    expect(lateRung(8)).toBeNull();
    expect(lateRung(14)).toBe(14);
    expect(lateRung(70)).toBe(70);
  });

  it("says nothing about a bill that is not late", () => {
    expect(lateRung(0)).toBeNull();
    expect(lateRung(-3)).toBeNull();
  });
});

describe("billNotices — coming up", () => {
  it("starts exactly LEAD_DAYS out and not a day sooner", () => {
    expect(LEAD_DAYS).toBe(3);
    const far = billNotices([due("2026-12-11")], TODAY); // 4 days
    expect(far).toEqual([]);
    const near = billNotices([due("2026-12-10")], TODAY); // 3 days
    expect(near).toHaveLength(1);
    expect(near[0]?.kind).toBe("soon");
  });

  it("gives each day of the countdown its own id, so each pops once", () => {
    const three = billNotices([due("2026-12-10")], TODAY)[0];
    const one = billNotices([due("2026-12-08")], TODAY)[0];
    expect(three?.id).toContain("soon-3");
    expect(one?.id).toContain("soon-1");
    expect(three?.id).not.toBe(one?.id);
  });

  it("reads naturally on the day itself", () => {
    const [n] = billNotices([due(TODAY)], TODAY);
    expect(n?.title).toBe("Spectrum — $89.99 due today");
    expect(n?.when).toBe("today");
  });

  it("names who you pay, which is what you reach for", () => {
    const [n] = billNotices([due("2026-12-08", { bill: bill({ payee: "Spectrum Billing" }) })], TODAY);
    expect(n?.detail).toBe("you pay Spectrum Billing");
  });

  it("says nothing about a bill that is already paid", () => {
    expect(billNotices([due("2026-12-08", { paid: true, paidAt: "x" })], TODAY)).toEqual([]);
  });

  it("says nothing about a paused bill", () => {
    expect(billNotices([due("2026-12-08", { bill: bill({ paused: true }) })], TODAY)).toEqual([]);
  });

  it("does not tell you to pay something that pays itself", () => {
    expect(billNotices([due("2026-12-08", { bill: bill({ autopay: true }) })], TODAY)).toEqual([]);
  });

  it("asks for the day rather than pretending it knows it", () => {
    const [n] = billNotices([due("2026-12-08", { bill: bill({ dayGuessed: true }) })], TODAY);
    expect(n?.detail).toContain("never written down");
  });
});

describe("billNotices — late", () => {
  it("speaks on a rung and stays quiet between them", () => {
    expect(billNotices([due("2026-12-04")], TODAY, { late: true })).toHaveLength(1); // 3 days late
    expect(billNotices([due("2026-12-03")], TODAY, { late: true })).toEqual([]); // 4 — quiet
    expect(billNotices([due("2026-11-30")], TODAY, { late: true })).toHaveLength(1); // 7 — weekly rung
  });

  it("changes its id at each rung, so one dismissal does not buy silence for good", () => {
    const d1 = billNotices([due("2026-12-06")], TODAY, { late: true })[0];
    const d7 = billNotices([due("2026-11-30")], TODAY, { late: true })[0];
    expect(d1?.id).toContain("late-1");
    expect(d7?.id).toContain("late-7");
  });

  it("is ONE row per bill however many occurrences went unpaid", () => {
    // A weekly bill nobody ticked for a month. Four rows would be a wall.
    const weekly = bill({ id: "w", name: "Cleaner", amount: 60, cadence: "weekly" });
    const rows = billNotices(
      [
        due("2026-11-16", { bill: weekly }),
        due("2026-11-23", { bill: weekly }),
        due("2026-11-30", { bill: weekly }),
      ],
      TODAY,
      { late: true },
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.due).toBe("2026-11-16"); // the oldest is the row
    expect(rows[0]?.detail).toContain("3 unpaid");
    expect(rows[0]?.detail).toContain("$180.00");
  });

  it("counts from the OLDEST unpaid one, which is the real age of the problem", () => {
    const b = bill({ id: "x" });
    const [n] = billNotices([due("2026-12-06", { bill: b }), due("2026-11-16", { bill: b })], TODAY, { late: true });
    expect(n?.title).toContain("21 days late");
  });

  it("never calls a bill late on a day it invented", () => {
    // dayGuessed means Profiles had an amount and no date, so a day was made
    // up to put it on the calendar. Accusing someone on that is a false alarm.
    expect(billNotices([due("2026-11-30", { bill: bill({ dayGuessed: true }) })], TODAY, { late: true })).toEqual([]);
  });

  it("DOES chase an autopay bill, which is the whole point of watching one", () => {
    const [n] = billNotices([due("2026-12-06", { bill: bill({ autopay: true }) })], TODAY, { late: true });
    expect(n?.kind).toBe("late");
    expect(n?.detail).toContain("check it went through");
  });

  it("says nothing once the bill is paid, with no row to clean up", () => {
    // The feed is derived, so a tick is all it takes — this is the test that
    // says so.
    expect(billNotices([due("2026-12-06", { paid: true, paidAt: "x" })], TODAY, { late: true })).toEqual([]);
  });

  it("says nothing about a paused bill", () => {
    expect(billNotices([due("2026-12-06", { bill: bill({ paused: true }) })], TODAY, { late: true })).toEqual([]);
  });
});

describe("billNotices — ordering and shape", () => {
  it("puts what is already late above what is merely coming", () => {
    const late = bill({ id: "late", name: "Rent" });
    const soon = bill({ id: "soon", name: "Spectrum" });
    const rows = billNotices([due(TODAY, { bill: soon }), due("2026-12-06", { bill: late })], TODAY, { late: true });
    expect(rows.map((r) => r.kind)).toEqual(["late", "soon"]);
  });

  it("sorts by the due day under the window, so the sheet reads as a calendar", () => {
    const b = (id: string) => bill({ id, name: id });
    const rows = billNotices(
      [due("2026-12-10", { bill: b("c") }), due("2026-12-08", { bill: b("a") }), due(TODAY, { bill: b("b") })],
      TODAY,
    );
    expect(rows.map((r) => r.billId)).toEqual(["b", "a", "c"]);
  });

  it("carries a real instant for the feed to sort on", () => {
    const [n] = billNotices([due("2026-12-08")], TODAY);
    expect(Number.isNaN(Date.parse(n?.at ?? ""))).toBe(false);
    expect(Number.isNaN(Date.parse(n?.startsAt ?? ""))).toBe(false);
  });

  it("names the profile a bill belongs to, so two rents are telling apart", () => {
    const [n] = billNotices(
      [due("2026-12-08", { bill: bill({ name: "Rent", profileName: "Northside Prints" }) })],
      TODAY,
    );
    expect(n?.title).toContain("Rent (Northside Prints)");
  });
});

describe("missed payments are off, on the owner's instruction", () => {
  it("says nothing about a bill that went unpaid", () => {
    // The ladder is built, tested above, and not switched on: chasing a missed
    // payment needs a structure the owner has not asked for yet.
    expect(LATE_NOTICES).toBe(false);
    expect(billNotices([due("2026-12-06")], TODAY)).toEqual([]);
    expect(billNotices([due("2026-11-30")], TODAY)).toEqual([]);
  });

  it("still says what is coming up, which is the half that was asked for", () => {
    expect(billNotices([due("2026-12-08")], TODAY)).toHaveLength(1);
  });
});
