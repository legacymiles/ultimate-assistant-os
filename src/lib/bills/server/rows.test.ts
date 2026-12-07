import { describe, expect, it } from "vitest";
import { refOf, toBillPayment } from "./rows";

describe("refOf", () => {
  it("reads the join when PostgREST returns an object", () => {
    expect(refOf({ source_ref: "bill_a" })).toBe("bill_a");
  });

  it("reads the join when PostgREST returns a one-element array", () => {
    expect(refOf([{ source_ref: "profiles:item1" }])).toBe("profiles:item1");
  });

  it("gives an empty ref rather than throwing on a missing join", () => {
    expect(refOf(null)).toBe("");
    expect(refOf([])).toBe("");
  });
});

describe("toBillPayment", () => {
  it("turns the numeric string PostgREST sends into a number", () => {
    const p = toBillPayment({ amount: "89.99", finance_bills: { source_ref: "b1" } });
    expect(p.amount).toBe(89.99);
    expect(typeof p.amount).toBe("number");
  });

  it("keeps a bank payment's evidence", () => {
    const p = toBillPayment({
      id: "p1",
      due: "2026-12-12",
      source: "transaction",
      txn_id: "txn_7",
      amount: "89.99",
      currency: "USD",
      paid_on: "2026-12-11",
      paid_at: "2026-12-11T14:02:00.000Z",
      note: "Spectrum",
      finance_bills: { source_ref: "bill_a" },
    });
    expect(p).toMatchObject({
      billRef: "bill_a",
      due: "2026-12-12",
      source: "transaction",
      txnId: "txn_7",
      paidOn: "2026-12-11",
    });
  });

  it("treats an unknown source as the owner's own tick, never as bank proof", () => {
    expect(toBillPayment({ source: "scheduled" }).source).toBe("user");
    expect(toBillPayment({ source: null }).source).toBe("user");
  });

  it("reports no amount rather than zero when the column is null", () => {
    // Zero would read as "paid $0.00" in the UI, which is a different claim.
    expect(toBillPayment({ amount: null }).amount).toBeNull();
  });
});
