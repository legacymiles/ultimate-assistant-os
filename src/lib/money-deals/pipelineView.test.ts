import { describe, expect, it } from "vitest";
import type { Deal } from "./board";
import {
  checkSale,
  lastMoves,
  moneyCell,
  parseMoney,
  soldSummary,
  stageCounts,
  stationLook,
  trackRows,
} from "./pipelineView";

const deal = (over: Partial<Deal> = {}): Deal => ({
  id: Math.random().toString(36).slice(2),
  kind: "property",
  title: "1 Ashbury Ave",
  category: "land-bank",
  url: null,
  address: "1 Ashbury Ave",
  zip: "44105",
  price: 4500,
  value: 61000,
  valueSource: "County",
  rent: null,
  beds: null,
  baths: null,
  sqft: null,
  sourceName: null,
  image: null,
  stage: "watch",
  paid: null,
  soldFor: null,
  note: "",
  addedAt: "2026-12-20T00:00:00Z",
  movedAt: "2026-12-20T00:00:00Z",
  ...over,
});

describe("pipelineView", () => {
  it("lights the line up to where a deal sits, and keeps Passed a siding", () => {
    expect(stationLook("offer", 0)).toMatchObject({
      done: true,
      lit: true,
      here: false,
    });
    expect(stationLook("offer", 2)).toMatchObject({
      here: true,
      half: true,
      lit: false,
    });
    expect(stationLook("offer", 3)).toMatchObject({ done: false, lit: false });
    expect(stationLook("sold", 4)).toMatchObject({ here: true, half: false });
    expect(stationLook("passed", 0)).toMatchObject({ done: false, lit: false });
    expect(stationLook("passed", 5)).toMatchObject({
      here: true,
      passed: true,
    });
  });

  it("orders the track by stage, then the newest move, and filters by kind", () => {
    const a = deal({ id: "a", stage: "sold" });
    const b = deal({
      id: "b",
      stage: "watch",
      movedAt: "2026-12-21T00:00:00Z",
    });
    const c = deal({
      id: "c",
      stage: "watch",
      movedAt: "2026-12-25T00:00:00Z",
      kind: "thing",
    });
    expect(trackRows([a, b, c], "all").map((d) => d.id)).toEqual([
      "c",
      "b",
      "a",
    ]);
    expect(trackRows([a, b, c], "thing").map((d) => d.id)).toEqual(["c"]);
    expect(stageCounts([a, b, c])).toMatchObject({
      watch: 2,
      sold: 1,
      offer: 0,
    });
  });

  it("says real money only at Sold, and never invents a value", () => {
    expect(
      moneyCell(deal({ stage: "sold", paid: 7480, soldFor: 14200 })),
    ).toEqual({ kind: "real", amount: 6720, soldFor: 14200 });
    expect(moneyCell(deal({ stage: "sold" }))).toEqual({
      kind: "real-missing",
    });
    expect(moneyCell(deal({ stage: "won", paid: 6300 }))).toEqual({
      kind: "tied",
      amount: 6300,
    });
    expect(moneyCell(deal({ stage: "contacted", value: null }))).toEqual({
      kind: "no-value",
    });
    expect(moneyCell(deal({ stage: "watch" }))).toEqual({
      kind: "paper",
      amount: 56500,
    });
    expect(moneyCell(deal({ stage: "passed" }))).toEqual({ kind: "passed" });
  });

  it("sums the sold deals and scales their bars to the biggest sale", () => {
    const s = soldSummary([
      deal({ id: "x", stage: "sold", paid: 260, soldFor: 820 }),
      deal({ id: "y", stage: "sold", paid: 7480, soldFor: 14200 }),
      deal({ stage: "won", paid: 6300 }),
    ]);
    expect(s).toMatchObject({
      count: 2,
      bought: 7740,
      soldFor: 15020,
      profit: 7280,
    });
    const y = s.bars.find((b) => b.id === "y")!;
    expect(y.paidAt).toBeCloseTo(7480 / 14200);
    expect(y.profitWidth).toBeCloseTo(6720 / 14200);
  });

  it("lists the last move on each deal, newest first", () => {
    const m = lastMoves([
      deal({ id: "old", movedAt: "2026-12-01T00:00:00Z" }),
      deal({
        id: "new",
        stage: "won",
        paid: 900,
        movedAt: "2026-12-26T00:00:00Z",
      }),
    ]);
    expect(m.map((x) => x.id)).toEqual(["new", "old"]);
    expect(m[0].paid).toBe(900);
  });

  it("reads typed money and checks a sale", () => {
    expect(parseMoney("$6,300")).toBe(6300);
    expect(parseMoney("6.3k")).toBe(6300);
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("")).toBeNull();
    expect(checkSale("6800", "680", "14,200")).toEqual({
      allIn: 7480,
      profit: 6720,
      problems: [],
    });
    expect(checkSale("6800", "", "14200").allIn).toBe(6800);
    const bad = checkSale("", "x", "");
    expect(bad.problems.map((p) => p.field)).toEqual(["paid", "costs", "sold"]);
    expect(bad.profit).toBeNull();
  });
});
