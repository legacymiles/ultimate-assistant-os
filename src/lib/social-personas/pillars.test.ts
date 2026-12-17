import { describe, expect, it } from "vitest";

import { newDraft } from "./studio";
import { CADENCE_PER_WEEK, normalizeShares, pillarBalance, seriesQuota, starterPillars, writingOrder, type Pillar } from "./pillars";
import type { Draft } from "./types";

const pillar = (id: string, share: number, name = id): Pillar => ({ id, name, why: "", share });

/** A draft on a given day, optionally filed under a pillar. */
const on = (day: string | null, pillarId?: string): Draft => ({
  ...newDraft({ title: "x" }),
  scheduledAt: day ? `${day}T12:00:00.000Z` : null,
  ...(pillarId ? { pillarId } : {}),
});

describe("normalizeShares", () => {
  it("leaves a set that already sums to 100 alone", () => {
    const out = normalizeShares([pillar("a", 60), pillar("b", 40)]);
    expect(out.map((p) => p.share)).toEqual([60, 40]);
  });

  it("splits evenly when nothing has been chosen yet", () => {
    expect(normalizeShares([pillar("a", 0), pillar("b", 0), pillar("c", 0)]).map((p) => p.share)).toEqual([34, 33, 33]);
  });

  it("scales a set that sums to anything else", () => {
    const out = normalizeShares([pillar("a", 2), pillar("b", 1), pillar("c", 1)]);
    expect(out.map((p) => p.share)).toEqual([50, 25, 25]);
    expect(out.reduce((n, p) => n + p.share, 0)).toBe(100);
  });

  it("always lands on exactly 100, even where thirds do not divide", () => {
    for (const n of [3, 6, 7, 9, 11, 13]) {
      const set = Array.from({ length: n }, (_, i) => pillar(`p${i}`, 1));
      expect(normalizeShares(set).reduce((t, p) => t + p.share, 0)).toBe(100);
    }
  });

  it("puts the rounding remainder on the largest, not the first", () => {
    const out = normalizeShares([pillar("small", 1), pillar("big", 2)]);
    expect(out.find((p) => p.id === "big")!.share).toBe(67);
    expect(out.reduce((n, p) => n + p.share, 0)).toBe(100);
  });

  it("treats a negative share as zero instead of erroring", () => {
    const out = normalizeShares([pillar("a", -5), pillar("b", 50)]);
    expect(out.find((p) => p.id === "a")!.share).toBe(0);
    expect(out.find((p) => p.id === "b")!.share).toBe(100);
  });

  it("keeps an empty set empty", () => {
    expect(normalizeShares([])).toEqual([]);
  });

  it("ships a starter set that is already valid", () => {
    const starter = starterPillars();
    expect(starter).toHaveLength(4);
    expect(starter.reduce((n, p) => n + p.share, 0)).toBe(100);
    for (const p of starter) expect(p.why).not.toBe("");
  });
});

describe("seriesQuota", () => {
  it("counts a weekly series once a week and twice-weekly twice", () => {
    expect(seriesQuota({ id: "s", name: "", pillarId: "a", cadence: "weekly" }, 7)).toBe(1);
    expect(seriesQuota({ id: "s", name: "", pillarId: "a", cadence: "twice-weekly" }, 7)).toBe(2);
    expect(seriesQuota({ id: "s", name: "", pillarId: "a", cadence: "weekly" }, 28)).toBe(4);
  });

  it("rounds a half post down to none, rather than promising one", () => {
    expect(seriesQuota({ id: "s", name: "", pillarId: "a", cadence: "monthly" }, 7)).toBe(0);
    expect(seriesQuota({ id: "s", name: "", pillarId: "a", cadence: "monthly" }, 28)).toBe(1);
    expect(CADENCE_PER_WEEK.monthly).toBeLessThan(1);
  });
});

describe("pillarBalance", () => {
  const pillars = [pillar("teach", 50, "Teach"), pillar("prove", 50, "Prove")];

  it("counts only what is inside the window", () => {
    const drafts = [on("2026-12-17", "teach"), on("2026-12-23", "teach"), on("2027-01-05", "teach")];
    const b = pillarBalance(pillars, drafts, { from: "2026-12-17", days: 7 });
    expect(b.total).toBe(2);
  });

  it("does not count a draft with no date — the tray is not the calendar", () => {
    const b = pillarBalance(pillars, [on(null, "teach"), on("2026-12-17", "teach")], { from: "2026-12-17", days: 7 });
    expect(b.total).toBe(1);
  });

  it("includes the last day of the window, not up to it", () => {
    const b = pillarBalance(pillars, [on("2026-12-23", "teach")], { from: "2026-12-17", days: 7 });
    expect(b.total).toBe(1);
  });

  it("names the starved pillar and says so in one line", () => {
    const drafts = [on("2026-12-17", "teach"), on("2026-12-18", "teach"), on("2026-12-19", "teach"), on("2026-12-20", "teach")];
    const b = pillarBalance(pillars, drafts, { from: "2026-12-17", days: 7 });
    expect(b.next?.id).toBe("prove");
    expect(b.reading).toContain("Nothing at all for Prove");
    expect(b.rows.find((r) => r.pillar.id === "teach")!.starved).toBe(false);
  });

  it("counts a post filed under no pillar as unfiled, not as a pillar's", () => {
    const b = pillarBalance(pillars, [on("2026-12-17"), on("2026-12-18", "teach")], { from: "2026-12-17", days: 7 });
    expect(b.unfiled).toBe(1);
    expect(b.reading).toContain("filed under no pillar");
  });

  it("ignores a pillar id that no longer exists, rather than inventing a row", () => {
    const b = pillarBalance(pillars, [on("2026-12-17", "deleted-pillar")], { from: "2026-12-17", days: 7 });
    expect(b.rows).toHaveLength(2);
    expect(b.unfiled).toBe(1);
  });

  it("says nothing is starved when it is balanced", () => {
    const b = pillarBalance(pillars, [on("2026-12-17", "teach"), on("2026-12-18", "prove")], { from: "2026-12-17", days: 7 });
    expect(b.next).toBe(null);
    expect(b.reading).toBe("Balanced across every pillar.");
  });

  it("is honest about an empty stretch and about having no pillars at all", () => {
    expect(pillarBalance(pillars, [], { from: "2026-12-17", days: 7 }).reading).toBe("Nothing planned in this stretch yet.");
    expect(pillarBalance([], [on("2026-12-17")], { from: "2026-12-17", days: 7 }).reading).toContain("No pillars yet");
  });
});

describe("writingOrder", () => {
  const pillars = [pillar("a", 25), pillar("b", 25), pillar("c", 25), pillar("d", 25)];

  it("spreads a batch instead of writing seven of the loudest", () => {
    const empty = pillarBalance(pillars, [], { from: "2026-12-17", days: 7 });
    const order = writingOrder(pillars, empty, 7).map((p) => p!.id);
    const counts = order.reduce<Record<string, number>>((m, id) => ({ ...m, [id]: (m[id] ?? 0) + 1 }), {});
    expect(Object.values(counts).sort()).toEqual([1, 2, 2, 2]);
  });

  it("starts with whatever the week is already missing", () => {
    const drafts = [on("2026-12-17", "a"), on("2026-12-18", "a"), on("2026-12-19", "a")];
    const b = pillarBalance(pillars, drafts, { from: "2026-12-17", days: 7 });
    const order = writingOrder(pillars, b, 3).map((p) => p!.id);
    expect(order).not.toContain("a");
    expect(new Set(order)).toEqual(new Set(["b", "c", "d"]));
  });

  it("honours an uneven share across a longer batch", () => {
    const uneven = [pillar("most", 60), pillar("least", 40)];
    const b = pillarBalance(uneven, [], { from: "2026-12-17", days: 10 });
    const order = writingOrder(uneven, b, 10).map((p) => p!.id);
    expect(order.filter((id) => id === "most")).toHaveLength(6);
  });

  it("still plans for a channel with no pillars at all", () => {
    const b = pillarBalance([], [], { from: "2026-12-17", days: 7 });
    expect(writingOrder([], b, 3)).toEqual([null, null, null]);
  });

  it("asks for nothing and gets nothing", () => {
    const b = pillarBalance(pillars, [], { from: "2026-12-17", days: 7 });
    expect(writingOrder(pillars, b, 0)).toEqual([]);
  });
});
