import { describe, expect, it } from "vitest";
import {
  altScale,
  brrrr,
  clampInput,
  parseTyped,
  planRooms,
  rentalOf,
  riskLines,
  startInputs,
  tickLabel,
} from "./dossier";
import { rental } from "./math";

describe("dossier calculator", () => {
  it("starts from what is known and never guesses repairs or rent", () => {
    const v = startInputs({ price: 4500, value: 61000, rent: null });
    expect(v).toMatchObject({
      price: 4500,
      arv: 61000,
      repairs: 0,
      rent: 0,
      rule: 70,
      down: 25,
      rate: 7.5,
    });
    expect(startInputs({ price: 0, value: null, rent: 1150 }).arv).toBe(0);
  });

  it("reads what a person types and keeps it in range", () => {
    expect(parseTyped("$1,250")).toBe(1250);
    expect(parseTyped("7.5%")).toBe(7.5);
    expect(parseTyped("120k")).toBe(120000);
    expect(parseTyped("abc")).toBeNull();
    expect(clampInput("rule", 120)).toBe(90);
    expect(clampInput("price", -5)).toBe(0);
    expect(clampInput("ltv", Number.NaN)).toBe(50);
  });

  it("runs BRRRR on the refinance and the rental on the all-in basis", () => {
    const v = {
      ...startInputs({ price: 4500, value: 61000, rent: 1150 }),
      repairs: 38000,
    };
    const b = brrrr(v);
    expect(b.cashIn).toBe(Math.round(4500 * 1.03 + 38000));
    expect(b.loan).toBe(45750);
    expect(b.left).toBe(b.cashIn - b.loan);
    expect(b.after.loan).toBe(45750);
    expect(rentalOf(v)).toEqual(
      rental({
        price: 42500,
        rent: 1150,
        downPct: 25,
        ratePct: 7.5,
        vacancyPct: 8,
        maintenancePct: 8,
        managementPct: 0,
        taxYear: 0,
      }),
    );
  });
});

describe("risk check", () => {
  it("puts a high flood risk first, then the listing's flags, then the strategy's risks, without repeats", () => {
    const lines = riskLines(
      "tax-deed",
      ["Occupied — check before bidding.", "occupied — check before bidding."],
      { zone: "AE", highRisk: true, plain: "Flood zone AE: high risk." },
    );
    expect(lines[0]).toEqual({
      text: "Flood zone AE: high risk.",
      from: "flood",
    });
    expect(lines[1].from).toBe("listing");
    expect(lines.filter((l) => l.from === "listing")).toHaveLength(1);
    expect(lines.some((l) => l.from === "strategy")).toBe(true);
  });

  it("adds a low flood read last, and works with an unknown category", () => {
    const lines = riskLines("nope", [], {
      zone: "X",
      highRisk: false,
      plain: "Flood zone X: minimal flood risk.",
    });
    expect(lines).toEqual([
      { text: "Flood zone X: minimal flood risk.", from: "flood" },
    ]);
  });
});

describe("value altimeter", () => {
  it("has a round top above every marker and evenly spaced ticks", () => {
    const s = altScale([4500, 61000, 42500, 4700]);
    expect(s.top).toBeGreaterThanOrEqual(61000 * 1.08);
    expect(s.ticks[0]).toBe(0);
    expect(s.ticks[s.ticks.length - 1]).toBe(s.top);
    expect(s.ticks.length).toBeGreaterThanOrEqual(6);
    expect(s.ticks.length).toBeLessThanOrEqual(10);
    expect(altScale([]).top).toBeGreaterThanOrEqual(10000);
    expect(tickLabel(60000)).toBe("60K");
    expect(tickLabel(1_250_000)).toBe("1.3M");
  });
});

describe("plan", () => {
  it("draws one room per bed and bath plus living and kitchen, filling the box", () => {
    const r = planRooms(3, 1);
    expect(r.map((x) => x.label)).toEqual([
      "LIVING",
      "KITCHEN",
      "BED 1",
      "BED 2",
      "BED 3",
      "BATH",
    ]);
    const back = r.slice(2);
    expect(back[back.length - 1].x + back[back.length - 1].w).toBe(340);
    expect(planRooms(0, 0)).toHaveLength(2);
    expect(
      planRooms(2, 1.5).filter((x) => x.label.startsWith("BATH")),
    ).toHaveLength(2);
  });
});
