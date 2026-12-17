import { describe, expect, it } from "vitest";

import { inMonth, monthGrid, shiftMonth } from "./calendar";

describe("monthGrid", () => {
  it("is always six Monday-first weeks, so the grid never changes height", () => {
    for (const d of ["2026-02-01", "2026-12-17", "2027-01-31", "2028-02-29"]) {
      const g = monthGrid(new Date(`${d}T12:00:00`));
      expect(g.days).toHaveLength(42);
      expect(new Date(`${g.days[0]}T12:00:00`).getDay()).toBe(1);
    }
  });

  it("holds every day of the month, including the 31st", () => {
    const g = monthGrid(new Date("2026-12-17T12:00:00"));
    const own = g.days.filter((d) => inMonth(d, "2026-12"));
    expect(own).toHaveLength(31);
    expect(own[0]).toBe("2026-12-01");
    expect(own[30]).toBe("2026-12-31");
  });

  it("handles a month that starts on a Sunday without losing a week", () => {
    // 1 Feb 2026 is a Sunday: Monday-first means six leading blanks.
    const g = monthGrid(new Date("2026-02-15T12:00:00"));
    expect(g.days[0]).toBe("2026-01-26");
    expect(g.days[6]).toBe("2026-02-01");
    expect(g.days.filter((d) => inMonth(d, "2026-02"))).toHaveLength(28);
  });

  it("gets a leap February right", () => {
    const g = monthGrid(new Date("2028-02-10T12:00:00"));
    expect(g.days.filter((d) => inMonth(d, "2028-02"))).toHaveLength(29);
    expect(g.days).toContain("2028-02-29");
  });

  it("names the month it is showing", () => {
    expect(monthGrid(new Date("2026-12-17T12:00:00")).month).toBe("2026-12");
    expect(monthGrid(new Date("2026-12-17T12:00:00")).label).toContain("2026");
  });

  it("has no gaps or repeats", () => {
    const g = monthGrid(new Date("2026-12-17T12:00:00"));
    expect(new Set(g.days).size).toBe(42);
    for (let i = 1; i < g.days.length; i += 1) {
      const gap = Date.parse(`${g.days[i]}T12:00:00`) - Date.parse(`${g.days[i - 1]}T12:00:00`);
      expect(Math.round(gap / 86_400_000)).toBe(1);
    }
  });
});

describe("shiftMonth", () => {
  it("steps by months, not by thirty days", () => {
    expect(monthGrid(shiftMonth(new Date("2026-01-31T12:00:00"), 1)).month).toBe("2026-02");
    expect(monthGrid(shiftMonth(new Date("2026-03-31T12:00:00"), -1)).month).toBe("2026-02");
  });

  it("crosses the year in both directions", () => {
    expect(monthGrid(shiftMonth(new Date("2026-12-17T12:00:00"), 1)).month).toBe("2027-01");
    expect(monthGrid(shiftMonth(new Date("2026-01-17T12:00:00"), -1)).month).toBe("2025-12");
  });
});
