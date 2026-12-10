import { describe, expect, it } from "vitest";
import {
  billFingerprint,
  dedupeBills,
  nearMatches,
  remapPaid,
  repairBills,
} from "./dedupe";
import { emptyBills, paidKey, type Bill } from "./types";

function bill(over: Partial<Bill> = {}): Bill {
  return {
    id: "b1",
    name: "Spectrum Internet",
    amount: 89.99,
    currency: "USD",
    cadence: "monthly",
    dayOfMonth: 12,
    weekday: null,
    monthOfYear: null,
    firstDue: "2026-11-12",
    endDate: null,
    autopay: false,
    paused: false,
    profileId: null,
    profileName: null,
    ownerId: null,
    ownerName: null,
    source: "typed",
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-11-01T10:00:00.000Z",
    ...over,
  };
}

describe("billFingerprint", () => {
  it("ignores case and extra spacing in the name", () => {
    expect(billFingerprint(bill({ name: "Spectrum  internet " }))).toBe(
      billFingerprint(bill({ name: "Spectrum Internet" })),
    );
  });

  it("does not let the month a repeat was typed in separate two copies", () => {
    // The add form builds firstDue from the month on screen, so the same bill
    // typed in October and in November carries two different firstDues.
    expect(billFingerprint(bill({ firstDue: "2026-10-12" }))).toBe(
      billFingerprint(bill({ firstDue: "2026-11-12" })),
    );
  });

  it("keeps two bills apart when the day differs", () => {
    expect(billFingerprint(bill({ dayOfMonth: 1 }))).not.toBe(
      billFingerprint(bill({ dayOfMonth: 15 })),
    );
  });

  it("keeps two bills apart when the amount differs by a cent", () => {
    expect(billFingerprint(bill({ amount: 89.99 }))).not.toBe(
      billFingerprint(bill({ amount: 89.98 })),
    );
  });
});

describe("dedupeBills", () => {
  it("collapses the same bill typed twice and keeps the first one", () => {
    const first = bill({ id: "bill_a", createdAt: "2026-11-01T10:00:00.000Z" });
    const second = bill({ id: "bill_b", createdAt: "2026-11-01T10:00:01.000Z" });
    const { bills, merged } = dedupeBills([], [second, first]);
    expect(bills).toHaveLength(1);
    expect(bills[0].id).toBe("bill_a");
    expect(merged.get("bill_b")).toBe("bill_a");
  });

  it("lets the Profiles row win over a typed copy of the same bill", () => {
    const fromProfiles = bill({ id: "profiles:item1", source: "profiles" });
    const typed = bill({ id: "bill_a" });
    const { bills, merged } = dedupeBills([fromProfiles], [typed]);
    expect(bills).toHaveLength(1);
    expect(bills[0].source).toBe("profiles");
    expect(merged.get("bill_a")).toBe("profiles:item1");
  });

  it("collapses one Profiles row that was read twice", () => {
    const a = bill({ id: "profiles:item1", source: "profiles" });
    const { bills, merged } = dedupeBills([a, { ...a }], []);
    expect(bills).toHaveLength(1);
    expect(merged.get("profiles:item1")).toBe("profiles:item1");
  });

  it("keeps two real bills that only share a name", () => {
    const rent = bill({ id: "b1", name: "Rent", amount: 1400, dayOfMonth: 1 });
    const room = bill({ id: "b2", name: "Rent", amount: 600, dayOfMonth: 1 });
    expect(dedupeBills([], [rent, room]).bills).toHaveLength(2);
  });

  it("keeps the same bill on two different days apart", () => {
    const a = bill({ id: "b1", dayOfMonth: 1 });
    const b = bill({ id: "b2", dayOfMonth: 15 });
    expect(dedupeBills([], [a, b]).bills).toHaveLength(2);
  });
});

describe("remapPaid", () => {
  it("moves a paid mark from the dropped bill onto its keeper", () => {
    const paid = { [paidKey("bill_b", "2026-11-12")]: "2026-11-12T09:00:00.000Z" };
    const out = remapPaid(paid, new Map([["bill_b", "bill_a"]]));
    expect(out[paidKey("bill_a", "2026-11-12")]).toBe("2026-11-12T09:00:00.000Z");
    expect(out[paidKey("bill_b", "2026-11-12")]).toBeUndefined();
  });

  it("keeps the earlier confirmation when both twins were ticked", () => {
    const paid = {
      [paidKey("bill_a", "2026-11-12")]: "2026-11-12T18:00:00.000Z",
      [paidKey("bill_b", "2026-11-12")]: "2026-11-12T09:00:00.000Z",
    };
    const out = remapPaid(paid, new Map([["bill_b", "bill_a"]]));
    expect(out[paidKey("bill_a", "2026-11-12")]).toBe("2026-11-12T09:00:00.000Z");
  });

  it("leaves a blob with nothing merged exactly as it was", () => {
    const paid = { [paidKey("bill_a", "2026-11-12")]: "x" };
    expect(remapPaid(paid, new Map())).toBe(paid);
  });

  it("survives a bill id that itself contains the separator", () => {
    const paid = { [paidKey("profiles:a|b", "2026-11-12")]: "x" };
    const out = remapPaid(paid, new Map([["profiles:a|b", "bill_a"]]));
    expect(out[paidKey("bill_a", "2026-11-12")]).toBe("x");
  });
});

describe("repairBills", () => {
  it("cleans a blob that already holds the duplicate, carrying the tick over", () => {
    const first = bill({ id: "bill_a", createdAt: "2026-11-01T10:00:00.000Z" });
    const second = bill({ id: "bill_b", createdAt: "2026-11-01T10:00:02.000Z" });
    const { data, changed } = repairBills({
      ...emptyBills(),
      bills: [first, second],
      paid: { [paidKey("bill_b", "2026-11-12")]: "2026-11-12T09:00:00.000Z" },
    });
    expect(changed).toBe(true);
    expect(data.bills).toHaveLength(1);
    expect(data.bills[0].id).toBe("bill_a");
    expect(data.paid[paidKey("bill_a", "2026-11-12")]).toBe("2026-11-12T09:00:00.000Z");
  });

  it("moves a correction made against the twin onto the keeper", () => {
    const first = bill({ id: "bill_a", createdAt: "2026-11-01T10:00:00.000Z" });
    const second = bill({ id: "bill_b", createdAt: "2026-11-01T10:00:02.000Z" });
    const { data } = repairBills({
      ...emptyBills(),
      bills: [first, second],
      overrides: { bill_b: { paused: true } },
    });
    expect(data.overrides.bill_a).toEqual({ paused: true });
    expect(data.overrides.bill_b).toBeUndefined();
  });

  // The owner's car payment was saved as due in January while they were looking
  // at December, because firstDueFrom used to roll a passed day forward. Fixing
  // that function only helps bills added afterwards, so the blob is repaired on
  // read too — otherwise their existing bills stay invisible this month and
  // they have to ask a third time.
  it("pulls a monthly bill saved in NEXT month back into this one", () => {
    const car = bill({ id: "bill_car", name: "Car payment", dayOfMonth: 5, firstDue: "2027-01-05" });
    const { data, changed } = repairBills(
      { ...emptyBills(), bills: [car] },
      "2026-12-09",
    );
    expect(changed).toBe(true);
    expect(data.bills[0].firstDue).toBe("2026-12-05");
  });

  it("keeps the day when the month moves, month-end safe", () => {
    const b = bill({ id: "b31", dayOfMonth: 31, firstDue: "2027-03-31" });
    const { data } = repairBills({ ...emptyBills(), bills: [b] }, "2027-02-10");
    expect(data.bills[0].firstDue).toBe("2027-02-28");
  });

  // Narrow on purpose. A wrong repair is worse than none, so anything that is
  // not the old bug's exact fingerprint is left alone.
  it("leaves a bill the owner deliberately set months ahead", () => {
    const b = bill({ id: "b_far", dayOfMonth: 5, firstDue: "2027-05-05" });
    const { data, changed } = repairBills({ ...emptyBills(), bills: [b] }, "2026-12-09");
    expect(changed).toBe(false);
    expect(data.bills[0].firstDue).toBe("2027-05-05");
  });

  it("leaves quarterly and annual bills alone, whose rhythm a month would break", () => {
    const q = bill({ id: "bq", cadence: "quarterly", dayOfMonth: 5, firstDue: "2027-01-05" });
    const a = bill({ id: "ba", cadence: "annual", monthOfYear: 1, dayOfMonth: 5, firstDue: "2027-01-05" });
    const { data, changed } = repairBills({ ...emptyBills(), bills: [q, a] }, "2026-12-09");
    expect(changed).toBe(false);
    expect(data.bills.map((b) => b.firstDue)).toEqual(["2027-01-05", "2027-01-05"]);
  });

  it("leaves a bill already due this month exactly where it is", () => {
    const b = bill({ id: "b_now", dayOfMonth: 13, firstDue: "2026-12-13" });
    const { data, changed } = repairBills({ ...emptyBills(), bills: [b] }, "2026-12-09");
    expect(changed).toBe(false);
    expect(data.bills[0].firstDue).toBe("2026-12-13");
  });

  it("reports no change for a clean blob, so nothing is re-pushed", () => {
    const data = { ...emptyBills(), bills: [bill()] };
    const out = repairBills(data);
    expect(out.changed).toBe(false);
    expect(out.data).toBe(data);
  });
});

describe("nearMatches", () => {
  it("offers the same name and amount on two different days", () => {
    const a = bill({ id: "b1", dayOfMonth: 1, createdAt: "2026-11-01T10:00:00.000Z" });
    const b = bill({ id: "b2", dayOfMonth: 15, createdAt: "2026-11-02T10:00:00.000Z" });
    const groups = nearMatches([b, a]);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((x) => x.id)).toEqual(["b1", "b2"]);
  });

  it("offers the same name on the same day for two different amounts", () => {
    // The owner's bug: "DTF payment" on the 1st twice, one of the two with a
    // minus sign. This used to return nothing, so the tab showed both rows and
    // gave no way to say which was real.
    const a = bill({ id: "b1", name: "DTF payment", amount: 120, dayOfMonth: 1 });
    const b = bill({
      id: "b2",
      name: "DTF payment",
      amount: 95,
      dayOfMonth: 1,
      createdAt: "2026-11-02T10:00:00.000Z",
    });
    const groups = nearMatches([b, a]);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((x) => x.id)).toEqual(["b1", "b2"]);
  });

  it("leaves two profiles' rents alone, which is the false alarm to avoid", () => {
    // Two properties, both due on the 1st, different rents. Flagging these
    // would teach the owner to dismiss the banner that matters.
    const a = bill({ id: "b1", name: "Rent", amount: 1400, dayOfMonth: 1, profileId: "p1" });
    const b = bill({ id: "b2", name: "Rent", amount: 900, dayOfMonth: 1, profileId: "p2" });
    expect(nearMatches([a, b])).toEqual([]);
  });

  it("says nothing about two bills that share only a name", () => {
    expect(
      nearMatches([
        bill({ id: "b1", dayOfMonth: 1, amount: 50 }),
        bill({ id: "b2", dayOfMonth: 20, amount: 12, cadence: "weekly", weekday: 3 }),
      ]),
    ).toEqual([]);
  });

  it("returns one clump, not two banners, when the misses overlap", () => {
    // b1 and b2 share the amount on different days; b2 and b3 share the day
    // for different amounts. All three are one decision.
    const b1 = bill({ id: "b1", amount: 50, dayOfMonth: 1, createdAt: "2026-11-01T00:00:00.000Z" });
    const b2 = bill({ id: "b2", amount: 50, dayOfMonth: 9, createdAt: "2026-11-02T00:00:00.000Z" });
    const b3 = bill({ id: "b3", amount: 70, dayOfMonth: 9, createdAt: "2026-11-03T00:00:00.000Z" });
    const groups = nearMatches([b3, b2, b1]);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((x) => x.id)).toEqual(["b1", "b2", "b3"]);
  });
});
