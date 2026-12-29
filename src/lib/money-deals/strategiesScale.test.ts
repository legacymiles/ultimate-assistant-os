import { describe, expect, it } from "vitest";
import { categoryById } from "./categories";
import { axisPct, axisValue, CASH_MAX, CASH_MIN, dialCash, dialFraction, fitLine, kUsd, niceCash, stepCash } from "./strategiesScale";

describe("the scoreboard scale", () => {
  it("maps dollars to a log axis and back", () => {
    expect(axisPct(1)).toBe(0);
    expect(axisPct(150_000)).toBe(100);
    expect(axisPct(1_000_000)).toBe(100);
    expect(Math.round(axisValue(axisPct(5_000)))).toBe(5_000);
  });

  it("rounds cash to two figures inside the dial", () => {
    expect(niceCash(12_345)).toBe(12_000);
    expect(niceCash(10)).toBe(CASH_MIN);
    expect(niceCash(9e9)).toBe(CASH_MAX);
    expect(niceCash(Number.NaN)).toBe(CASH_MIN);
  });

  it("steps between detents from any amount", () => {
    expect(stepCash(5_000, 1)).toBe(10_000);
    expect(stepCash(5_000, -1)).toBe(2_500);
    expect(stepCash(7_000, -1)).toBe(5_000);
    expect(stepCash(150_000, 1)).toBe(150_000);
    expect(stepCash(500, -1)).toBe(500);
  });

  it("turns the dial both ways", () => {
    expect(dialFraction(CASH_MIN)).toBe(0);
    expect(dialFraction(CASH_MAX)).toBe(1);
    expect(Math.round(dialCash(dialFraction(25_000)))).toBe(25_000);
  });

  it("says in plain words whether cash can start a strategy", () => {
    const deed = categoryById("tax-deed")!;
    expect(fitLine(deed, 20_000)).toMatch(/you can start/);
    expect(fitLine(deed, 1_000)).toMatch(/low end/);
    expect(fitLine(categoryById("fix-and-flip")!, 5_000)).toBe("Starts at $20,000 — $15,000 more than you have.");
    expect(kUsd(5_000)).toBe("$5K");
    expect(kUsd(500)).toBe("$500");
  });
});
