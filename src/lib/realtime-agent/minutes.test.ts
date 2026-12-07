import { describe, expect, it } from "vitest";

import { FREE_PLAN } from "./anam";
import {
  EMPTY,
  addSeconds,
  canStart,
  leftMinutes,
  leftSeconds,
  minutesLine,
  monthKey,
  normalize,
  usedSeconds,
} from "./minutes";

const JAN = Date.UTC(2027, 0, 15, 12);
const FEB = Date.UTC(2027, 1, 3, 12);
const FULL = FREE_PLAN.minutesPerMonth * 60;

describe("the month", () => {
  it("is Anam's calendar month in UTC, not a rolling window", () => {
    expect(monthKey(JAN)).toBe("2027-01");
    expect(monthKey(FEB)).toBe("2027-02");
    expect(monthKey(Date.UTC(2027, 8, 1))).toBe("2027-09");
  });

  it("starts the allowance over in a new month", () => {
    const spent = addSeconds(EMPTY, FULL, JAN);
    expect(canStart(spent, JAN)).toBe(false);
    expect(canStart(spent, FEB)).toBe(true);
    expect(leftMinutes(spent, FEB)).toBe(FREE_PLAN.minutesPerMonth);
  });
});

describe("counting", () => {
  it("starts with the whole free plan", () => {
    expect(usedSeconds(EMPTY, JAN)).toBe(0);
    expect(leftMinutes(EMPTY, JAN)).toBe(FREE_PLAN.minutesPerMonth);
    expect(canStart(EMPTY, JAN)).toBe(true);
  });

  it("adds up across sessions in the same month", () => {
    let d = addSeconds(EMPTY, 60, JAN);
    d = addSeconds(d, 90, JAN);
    expect(usedSeconds(d, JAN)).toBe(150);
    expect(leftSeconds(d, JAN)).toBe(FULL - 150);
  });

  // Being wrong towards "you have less than you think" is free; the other way
  // is the one that surprises someone mid-sentence.
  it("rounds the minutes left DOWN, so it never promises a minute it hasn't got", () => {
    const d = addSeconds(EMPTY, 30, JAN); // 29 min 30 s left
    expect(leftSeconds(d, JAN)).toBe(FULL - 30);
    expect(leftMinutes(d, JAN)).toBe(FREE_PLAN.minutesPerMonth - 1);
  });

  it("never goes below zero, however far it is overrun", () => {
    const d = addSeconds(EMPTY, FULL * 5, JAN);
    expect(leftSeconds(d, JAN)).toBe(0);
    expect(leftMinutes(d, JAN)).toBe(0);
    expect(canStart(d, JAN)).toBe(false);
  });

  it("ignores nonsense rather than corrupting the count", () => {
    expect(usedSeconds(addSeconds(EMPTY, -50, JAN), JAN)).toBe(0);
    expect(usedSeconds(addSeconds(EMPTY, NaN, JAN), JAN)).toBe(0);
    expect(usedSeconds(addSeconds(EMPTY, Infinity, JAN), JAN)).toBe(0);
  });

  it("keeps only this month and last, so the document cannot grow forever", () => {
    let d = addSeconds(EMPTY, 10, Date.UTC(2026, 0, 5));
    d = addSeconds(d, 10, Date.UTC(2026, 5, 5));
    d = addSeconds(d, 10, JAN);
    expect(Object.keys(d.used).sort()).toEqual(["2027-01"]);
  });

  it("keeps last month when there is one", () => {
    const d = addSeconds(addSeconds(EMPTY, 10, Date.UTC(2026, 11, 20)), 10, JAN);
    expect(Object.keys(d.used).sort()).toEqual(["2026-12", "2027-01"]);
  });
});

describe("reading a stored document", () => {
  it("survives anything, and a broken one reads as nothing used", () => {
    for (const bad of [null, undefined, 7, "x", [], {}, { used: null }, { used: "no" }]) {
      expect(normalize(bad)).toEqual({ used: {} });
    }
  });

  it("drops entries that are not a month and a positive number", () => {
    const d = normalize({ used: { "2027-01": 60, nope: 10, "2027-13-01": 5, "2027-02": -3, "2027-03": "x" } });
    expect(d.used).toEqual({ "2027-01": 60 });
  });
});

describe("what the page says", () => {
  it("names the minutes while there are some", () => {
    expect(minutesLine(EMPTY, JAN)).toContain(`${FREE_PLAN.minutesPerMonth}`);
    expect(minutesLine(addSeconds(EMPTY, 10 * 60, JAN), JAN)).toContain("20");
  });

  // "About 30 of this month's 30 free minutes left" is what a counter says, not
  // what a person says. An untouched month is worth its own sentence.
  it("says an untouched month plainly rather than 'about 30 of 30'", () => {
    const line = minutesLine(EMPTY, JAN);
    expect(line).toContain("still there");
    expect(line).not.toContain("About");
  });

  it("says under a minute rather than zero when there is a little left", () => {
    expect(minutesLine(addSeconds(EMPTY, FULL - 30, JAN), JAN)).toContain("Under a minute");
  });

  // Running out is not a failure here - it is the plan working. Say so.
  it("says nothing was charged when they run out", () => {
    const line = minutesLine(addSeconds(EMPTY, FULL, JAN), JAN);
    expect(line).toContain("nothing was charged");
    expect(line).toContain("next month");
  });
});
