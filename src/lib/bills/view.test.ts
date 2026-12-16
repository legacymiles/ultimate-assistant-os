import { describe, expect, it } from "vitest";
import {
  allBills,
  applyOverride,
  billsByDay,
  describeNearMatch,
  dueBills,
  filterByOwner,
  filterUnpaid,
  money,
  moneyShort,
  payeeHost,
  sortDueBills,
  totalsOf,
  whenLabel,
} from "./view";
import { paidKey, type Bill, type DueBill } from "./types";

const TODAY = "2026-11-22";

function bill(over: Partial<Bill> = {}): Bill {
  return {
    id: "b1",
    name: "Rent",
    amount: 1400,
    currency: "USD",
    cadence: "monthly",
    dayOfMonth: 1,
    weekday: null,
    monthOfYear: null,
    firstDue: "2026-11-01",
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

describe("dueBills", () => {
  it("expands a monthly bill onto its day in each month", () => {
    const list = dueBills([bill()], "2026-11-01", "2027-01-31", {}, TODAY);
    expect(list.map((d) => d.due)).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"]);
  });

  it("puts a 31st bill on the last day of a short month", () => {
    const list = dueBills([bill({ dayOfMonth: 31, firstDue: "2027-01-31" })], "2027-01-01", "2027-02-28", {}, TODAY);
    expect(list.map((d) => d.due)).toEqual(["2027-01-31", "2027-02-28"]);
  });

  it("attaches the paid mark to one occurrence only", () => {
    const paid = { [paidKey("b1", "2026-11-01")]: "2026-11-01T10:00:00.000Z" };
    const list = dueBills([bill()], "2026-11-01", "2026-12-31", paid, TODAY);
    expect(list[0].paid).toBe(true);
    expect(list[0].paidAt).toBe("2026-11-01T10:00:00.000Z");
    expect(list[1].paid).toBe(false);
  });

  it("calls a bill overdue only when it is unpaid and the day has gone", () => {
    const list = dueBills([bill()], "2026-11-01", "2026-12-31", {}, TODAY);
    expect(list[0].overdue).toBe(true);
    expect(list[0].dueIn).toBe(-21);
    expect(list[1].overdue).toBe(false);
    const paid = dueBills([bill()], "2026-11-01", "2026-12-31", { [paidKey("b1", "2026-11-01")]: "x" }, TODAY);
    expect(paid[0].overdue).toBe(false);
  });

  it("leaves a paused bill out", () => {
    expect(dueBills([bill({ paused: true })], "2026-11-01", "2026-12-31", {}, TODAY)).toEqual([]);
  });

  it("shows the 1st of the month first, by date, biggest first on a tie", () => {
    const list = dueBills(
      [
        bill({ id: "b1", name: "Rent", dayOfMonth: 1, amount: 1400 }),
        bill({ id: "b2", name: "Phone", dayOfMonth: 1, amount: 85, firstDue: "2026-11-01" }),
        bill({ id: "b3", name: "Gym", dayOfMonth: 15, amount: 40, firstDue: "2026-11-15" }),
      ],
      "2026-11-01",
      "2026-11-30",
      {},
      TODAY,
    );
    expect(list.map((d) => d.bill.name)).toEqual(["Rent", "Phone", "Gym"]);
  });
});

describe("sorting and filtering", () => {
  const list = dueBills(
    [
      bill({ id: "b1", name: "Rent", amount: 1400, dayOfMonth: 1, ownerId: "me", ownerName: "My Profile" }),
      bill({ id: "b2", name: "Car insurance", amount: 245, dayOfMonth: 15, firstDue: "2026-11-15", ownerId: "gf", ownerName: "Girlfriend" }),
      bill({ id: "b3", name: "Gym", amount: 40, dayOfMonth: 20, firstDue: "2026-11-20" }),
    ],
    "2026-11-01",
    "2026-11-30",
    { [paidKey("b1", "2026-11-01")]: "x" },
    TODAY,
  );

  it("sorts highest first on request", () => {
    expect(sortDueBills(list, "amount").map((d) => d.amount)).toEqual([1400, 245, 40]);
  });

  it("sorts A-Z on request", () => {
    expect(sortDueBills(list, "name").map((d) => d.bill.name)).toEqual(["Car insurance", "Gym", "Rent"]);
  });

  it("filters to one profile", () => {
    expect(filterByOwner(list, "gf").map((d) => d.bill.name)).toEqual(["Car insurance"]);
  });

  it("filters to the bills that are in no profile", () => {
    expect(filterByOwner(list, "none").map((d) => d.bill.name)).toEqual(["Gym"]);
  });

  it("leaves everything in on 'all'", () => {
    expect(filterByOwner(list, "all")).toHaveLength(3);
  });

  it("can hide what is already paid", () => {
    expect(filterUnpaid(list, true).map((d) => d.bill.name)).toEqual(["Car insurance", "Gym"]);
    expect(filterUnpaid(list, false)).toHaveLength(3);
  });

  it("groups by day for the month grid", () => {
    const map = billsByDay(list);
    expect([...map.keys()]).toEqual(["2026-11-01", "2026-11-15", "2026-11-20"]);
    expect(map.get("2026-11-01")?.[0].bill.name).toBe("Rent");
  });

  // The owner asked three times for a "DTF printer payment" to come off the
  // 1st. It was a bill filed in a profile with no due day, anchored to the 1st
  // so the list would not lose it — and the grid drew that placeholder as a
  // date, in red once it had passed, twice over when the row arrived down two
  // roads. The anchor is for the list; a square is only for a real day.
  it("gives no calendar day to a bill whose day nobody wrote down", () => {
    const guessed: DueBill = {
      ...list[0]!,
      bill: { ...list[0]!.bill, id: "profiles:dtf", name: "DTF printer payment", dayGuessed: true },
    };
    const map = billsByDay([...list, guessed]);
    const onFirst = (map.get("2026-11-01") ?? []).map((d) => d.bill.name);
    expect(onFirst).toEqual(["Rent"]);
    expect([...map.values()].flat().some((d) => d.bill.dayGuessed)).toBe(false);
  });

  // Two copies of the same unknown-day bill is what the owner actually saw.
  // Neither belongs on a day, so dedupe is not what has to save us here.
  it("gives no day to EITHER copy when the same unknown-day bill arrives twice", () => {
    const one: DueBill = {
      ...list[0]!,
      bill: { ...list[0]!.bill, id: "profiles:dtf", name: "DTF printer payment", dayGuessed: true },
    };
    const two: DueBill = { ...one, bill: { ...one.bill, id: "typed:dtf" } };
    const map = billsByDay([one, two]);
    expect(map.size).toBe(0);
  });

  // And the moment a real day is set it takes its square, so the fix the panel
  // offers actually lands somewhere visible.
  it("places the bill as soon as a real day is set", () => {
    const fixed: DueBill = {
      ...list[0]!,
      due: "2026-11-13",
      bill: { ...list[0]!.bill, id: "profiles:dtf", name: "DTF printer payment", dayOfMonth: 13 },
    };
    expect([...billsByDay([fixed]).keys()]).toEqual(["2026-11-13"]);
  });

  it("totals what is due, paid, left and late", () => {
    expect(totalsOf(list)).toEqual({
      count: 3,
      total: 1685,
      paid: 1400,
      left: 285,
      // Both unpaid bills fell before today; the paid one never counts as late.
      overdue: 285,
      overdueCount: 2,
    });
  });
});

describe("corrections", () => {
  it("drops a row that was never really a bill", () => {
    expect(applyOverride(bill(), { dropped: true })).toBeNull();
  });

  it("lets the owner set the day Profiles could not know", () => {
    const fixed = applyOverride(bill({ dayGuessed: true }), { dayOfMonth: 9 })!;
    expect(fixed.dayOfMonth).toBe(9);
    expect(fixed.dayGuessed).toBeUndefined();
    expect(dueBills([fixed], "2026-11-01", "2026-11-30", {}, TODAY)[0].due).toBe("2026-11-09");
  });

  it("keeps profile bills and typed bills in one list", () => {
    const typed = [bill({ id: "t1", name: "Storage unit" })];
    const derived = [bill({ id: "profiles:x", name: "Car insurance", source: "profiles" })];
    expect(allBills(typed, derived, {}).map((b) => b.name)).toEqual(["Car insurance", "Storage unit"]);
    expect(allBills(typed, derived, { "profiles:x": { dropped: true } }).map((b) => b.name)).toEqual(["Storage unit"]);
  });
});

describe("words", () => {
  it("writes money the way it is read", () => {
    expect(money(39)).toBe("$39.00");
    expect(money(15.49)).toBe("$15.49");
    expect(money(1400)).toBe("$1,400.00");
  });

  it("drops the cents only where a calendar day has no room", () => {
    expect(moneyShort(1400)).toBe("$1,400");
    expect(moneyShort(79.99)).toBe("$79.99");
  });

  it("says when a bill is due in plain words", () => {
    const list = dueBills([bill({ dayOfMonth: 22, firstDue: "2026-11-22" })], "2026-11-01", "2026-11-30", {}, TODAY);
    expect(whenLabel(list[0])).toBe("due today");
    const late = dueBills([bill()], "2026-11-01", "2026-11-30", {}, TODAY);
    expect(whenLabel(late[0])).toBe("was due Nov 1");
    const soon = dueBills([bill({ dayOfMonth: 23, firstDue: "2026-11-23" })], "2026-11-01", "2026-11-30", {}, TODAY);
    expect(whenLabel(soon[0])).toBe("due tomorrow");
  });

  // Chasing a missed payment is its own feature, and the owner asked for it
  // NOT to be built yet. A label that counts up every morning is that feature
  // arriving by the back door, so a passed day states the date and stops.
  it("says a passed day's date, and says the same thing tomorrow", () => {
    const one = dueBills([bill()], "2026-11-01", "2026-11-30", {}, "2026-11-02");
    const twenty = dueBills([bill()], "2026-11-01", "2026-11-30", {}, "2026-11-21");
    expect(whenLabel(one[0])).toBe("was due Nov 1");
    expect(whenLabel(twenty[0])).toBe(whenLabel(one[0]));
    expect(whenLabel(twenty[0])).not.toMatch(/late|overdue|\bdays\b/);
  });
});

describe("describeNearMatch — saying the thing that is different", () => {
  const b = (over: Partial<Bill>): Bill => ({
    id: "x",
    name: "DTF payment",
    amount: 120,
    currency: "USD",
    cadence: "monthly",
    dayOfMonth: 1,
    weekday: null,
    monthOfYear: null,
    firstDue: "2026-12-01",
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
  });

  it("names the days when the amount is the same", () => {
    const copy = describeNearMatch([b({ id: "a", dayOfMonth: 1 }), b({ id: "c", dayOfMonth: 15 })]);
    expect(copy.why).toContain("the 1st and the 15th");
    expect(copy.labels.get("c")).toBe("Remove the 15th one");
  });

  it("names the amounts when the day is the same", () => {
    const copy = describeNearMatch([b({ id: "a", amount: 120 }), b({ id: "c", amount: 95 })]);
    expect(copy.why).toContain("Both on the 1st");
    expect(copy.why).toContain("$120.00 and $95.00");
    expect(copy.labels.get("c")).toBe("Remove the $95.00 one");
  });

  it("gives every button its own words, which is what makes it a choice", () => {
    const copy = describeNearMatch([
      b({ id: "a", amount: 120, dayOfMonth: 1 }),
      b({ id: "c", amount: 95, dayOfMonth: 15 }),
    ]);
    const said = [...copy.labels.values()];
    expect(new Set(said).size).toBe(said.length);
    expect(copy.labels.get("c")).toBe("Remove $95.00 on the 15th");
  });

  it("calls the 31st the last day, because that is what it means", () => {
    const copy = describeNearMatch([b({ id: "a", dayOfMonth: 31 }), b({ id: "c", dayOfMonth: 5 })]);
    expect(copy.labels.get("a")).toBe("Remove the last day one");
  });
});

describe("payeeHost", () => {
  it("names the site a bill's pay link will open", () => {
    expect(payeeHost("https://www.duke-energy.com/pay")).toBe("duke-energy.com");
    expect(payeeHost("http://spectrum.net")).toBe("spectrum.net");
    expect(payeeHost("https://pay.example.co.uk:8443/bill")).toBe("pay.example.co.uk:8443");
  });

  it("shows no link when the owner never saved an address", () => {
    expect(payeeHost(undefined)).toBe("");
    expect(payeeHost("")).toBe("");
  });

  it("refuses anything that is not http(s), so a saved address cannot run code", () => {
    expect(payeeHost("javascript:alert(1)")).toBe("");
    expect(payeeHost("data:text/html,<script>alert(1)</script>")).toBe("");
    expect(payeeHost("file:///C:/Windows/System32")).toBe("");
    expect(payeeHost("not a url at all")).toBe("");
  });
});

describe("applyOverride — the website on a profile bill", () => {
  // A profile bill is rebuilt from the profile on every read, so the owner's
  // address cannot live on the bill. It lives in their overrides and is put
  // back here. Without this the address saved fine and then disappeared.
  it("puts the owner's saved website back onto a derived bill", () => {
    const b = bill({ id: "profiles:abc", source: "profiles", payeeUrl: undefined });
    const out = applyOverride(b, { payeeUrl: "https://spectrum.net/" });
    expect(out?.payeeUrl).toBe("https://spectrum.net/");
  });

  it("leaves a bill alone when the owner saved no website", () => {
    const b = bill({ id: "profiles:abc", source: "profiles" });
    expect(applyOverride(b, { amount: 50 })?.payeeUrl).toBeUndefined();
  });

  it("prefers the owner's website over one the source carried", () => {
    const b = bill({ payeeUrl: "https://old.example/" });
    expect(applyOverride(b, { payeeUrl: "https://new.example/" })?.payeeUrl).toBe("https://new.example/");
  });
});
