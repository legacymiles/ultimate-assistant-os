import { beforeEach, describe, expect, it, vi } from "vitest";
import { BILLS_KEY, createBill, load, safeDay, setPaid, updateBill } from "./store";
import { paidKey } from "./types";
import type { BillsData } from "./types";

// A minimal localStorage so the real load → mutate → save path runs in Node.
// saveSynced's remote half needs Supabase, which is unconfigured here, so it
// degrades to local-only — exactly the offline path the app must keep.
function installBrowser() {
  const map = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, String(v)),
      removeItem: (k: string) => void map.delete(k),
      clear: () => map.clear(),
      key: (i: number) => [...map.keys()][i] ?? null,
      get length() {
        return map.size;
      },
    },
  });
  vi.stubGlobal("document", { cookie: "" });
  return map;
}

let store: Map<string, string>;

/** Writes a blob straight past the store, the way a sync from the phone would. */
function seed(data: Partial<BillsData>) {
  store.set(
    BILLS_KEY,
    JSON.stringify({ version: 1, bills: [], paid: {}, overrides: {}, ...data }),
  );
}

const RENT = {
  name: "Rent",
  amount: 1400,
  cadence: "monthly" as const,
  dayOfMonth: 1,
  firstDue: "2026-12-01",
};

beforeEach(() => {
  store = installBrowser();
});

describe("safeDay", () => {
  it("pulls an impossible date back to the end of its month", () => {
    expect(safeDay("2026-11-31")).toBe("2026-11-30");
    expect(safeDay("2027-02-30")).toBe("2027-02-28");
  });

  it("leaves a real date alone", () => {
    expect(safeDay("2026-12-25")).toBe("2026-12-25");
  });

  it("leaves something that is not a date alone rather than inventing one", () => {
    expect(safeDay("")).toBe("");
    expect(safeDay("soon")).toBe("soon");
  });
});

describe("createBill", () => {
  it("saves a bill", () => {
    const data = createBill(RENT);
    expect(data.bills).toHaveLength(1);
    expect(data.bills[0].name).toBe("Rent");
  });

  it("refuses the same bill twice — the double-tap that made the duplicate", () => {
    createBill(RENT);
    const data = createBill(RENT);
    expect(data.bills).toHaveLength(1);
  });

  it("still saves a second bill that shares only its name", () => {
    createBill(RENT);
    const data = createBill({ ...RENT, amount: 600 });
    expect(data.bills).toHaveLength(2);
  });

  it("clamps a day the month does not have, so the bill still shows that month", () => {
    const data = createBill({ ...RENT, dayOfMonth: 31, firstDue: "2026-11-31" });
    expect(data.bills[0].firstDue).toBe("2026-11-30");
    // 31 is kept as the rule — it means "the last day" — while the date is real.
    expect(data.bills[0].dayOfMonth).toBe(31);
  });
});

describe("load", () => {
  it("collapses a duplicate already in the blob and keeps the first one", () => {
    seed({
      bills: [
        { ...RENT, id: "bill_a", currency: "USD", weekday: null, monthOfYear: null, endDate: null, autopay: false, paused: false, profileId: null, profileName: null, ownerId: null, ownerName: null, source: "typed", createdAt: "2026-11-01T10:00:00.000Z", updatedAt: "2026-11-01T10:00:00.000Z" },
        { ...RENT, id: "bill_b", currency: "USD", weekday: null, monthOfYear: null, endDate: null, autopay: false, paused: false, profileId: null, profileName: null, ownerId: null, ownerName: null, source: "typed", createdAt: "2026-11-01T10:00:03.000Z", updatedAt: "2026-11-01T10:00:03.000Z" },
      ],
      paid: { [paidKey("bill_b", "2026-12-01")]: "2026-12-01T09:00:00.000Z" },
    });
    const data = load();
    expect(data.bills).toHaveLength(1);
    expect(data.bills[0].id).toBe("bill_a");
    // The tick followed the bill rather than being stranded on the dead id.
    expect(data.paid[paidKey("bill_a", "2026-12-01")]).toBe("2026-12-01T09:00:00.000Z");
  });

  it("writes the cleaned blob back, so the next device reads it clean", () => {
    seed({
      bills: [
        { ...RENT, id: "bill_a", currency: "USD", weekday: null, monthOfYear: null, endDate: null, autopay: false, paused: false, profileId: null, profileName: null, ownerId: null, ownerName: null, source: "typed", createdAt: "2026-11-01T10:00:00.000Z", updatedAt: "2026-11-01T10:00:00.000Z" },
        { ...RENT, id: "bill_b", currency: "USD", weekday: null, monthOfYear: null, endDate: null, autopay: false, paused: false, profileId: null, profileName: null, ownerId: null, ownerName: null, source: "typed", createdAt: "2026-11-01T10:00:03.000Z", updatedAt: "2026-11-01T10:00:03.000Z" },
      ],
    });
    load();
    const written = JSON.parse(store.get(BILLS_KEY)!) as BillsData;
    expect(written.bills).toHaveLength(1);
  });

  it("repairs an impossible date already stored", () => {
    seed({
      bills: [
        { ...RENT, id: "bill_a", firstDue: "2026-11-31", dayOfMonth: 31, currency: "USD", weekday: null, monthOfYear: null, endDate: null, autopay: false, paused: false, profileId: null, profileName: null, ownerId: null, ownerName: null, source: "typed", createdAt: "", updatedAt: "" },
      ],
    });
    expect(load().bills[0].firstDue).toBe("2026-11-30");
  });

  it("leaves a clean blob alone", () => {
    createBill(RENT);
    const before = store.get(BILLS_KEY);
    load();
    expect(store.get(BILLS_KEY)).toBe(before);
  });
});

describe("setPaid", () => {
  it("marks one occurrence, not the bill", () => {
    const id = createBill(RENT).bills[0].id;
    const data = setPaid(id, "2026-12-01", true);
    expect(data.paid[paidKey(id, "2026-12-01")]).toBeTruthy();
    expect(data.paid[paidKey(id, "2027-01-01")]).toBeUndefined();
  });

  it("un-marks it again", () => {
    const id = createBill(RENT).bills[0].id;
    setPaid(id, "2026-12-01", true);
    expect(setPaid(id, "2026-12-01", false).paid[paidKey(id, "2026-12-01")]).toBeUndefined();
  });
});

describe("updateBill", () => {
  it("clamps an impossible date an edit tries to set", () => {
    const id = createBill(RENT).bills[0].id;
    const data = updateBill(id, { firstDue: "2027-02-31" });
    expect(data.bills[0].firstDue).toBe("2027-02-28");
  });
});
