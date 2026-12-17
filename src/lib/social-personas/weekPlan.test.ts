import { describe, expect, it } from "vitest";

import { newPersona } from "./logic";
import { starterPillars } from "./pillars";
import { planBatch } from "./weekPlan";
import type { Persona } from "./types";

const NOW = new Date("2026-12-17T09:00:00");

const channel = (over: Partial<Persona> = {}): Persona => ({ ...newPersona({ name: "Barry" }), ...over });

describe("planBatch", () => {
  it("plans the number asked for, every one an unapproved idea", () => {
    const { drafts } = planBatch(channel({ pillars: starterPillars() }), { count: 14, now: NOW });
    expect(drafts).toHaveLength(14);
    for (const d of drafts) {
      expect(d.stage).toBe("idea");
      expect(d.results).toEqual([]);
      expect(d.accountIds).toEqual([]);
      expect(d.scheduledAt).not.toBe(null);
    }
  });

  it("says plainly that nothing it planned is scheduled", () => {
    const { reading } = planBatch(channel({ pillars: starterPillars() }), { count: 5, now: NOW });
    expect(reading).toContain("None of them are scheduled");
  });

  it("never puts two posts in the same two hours", () => {
    const { drafts } = planBatch(channel(), { count: 10, now: NOW });
    const times = drafts.map((d) => Date.parse(d.scheduledAt!)).sort((a, b) => a - b);
    for (let i = 1; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(2 * 60 * 60 * 1000);
  });

  it("never plans anything in the past", () => {
    const { drafts } = planBatch(channel(), { count: 6, now: NOW });
    for (const d of drafts) expect(Date.parse(d.scheduledAt!)).toBeGreaterThan(NOW.getTime());
  });

  it("works around what is already on the calendar", () => {
    const taken = planBatch(channel(), { count: 4, now: NOW }).drafts;
    const { drafts } = planBatch(channel({ drafts: taken }), { count: 4, now: NOW });
    const old = taken.map((d) => Date.parse(d.scheduledAt!));
    for (const d of drafts) {
      for (const t of old) expect(Math.abs(Date.parse(d.scheduledAt!) - t)).toBeGreaterThanOrEqual(2 * 60 * 60 * 1000);
    }
  });

  it("balances the batch across the pillars", () => {
    const pillars = starterPillars();
    const { drafts } = planBatch(channel({ pillars }), { count: 8, now: NOW });
    const used = new Set(drafts.map((d) => d.pillarId));
    expect(used.size).toBe(pillars.length);
    for (const d of drafts) expect(pillars.some((p) => p.id === d.pillarId)).toBe(true);
  });

  it("leans into whatever the calendar is already missing", () => {
    const pillars = starterPillars();
    const existing = planBatch(channel({ pillars }), { count: 6, now: NOW }).drafts.map((d) => ({ ...d, pillarId: pillars[0].id }));
    const { drafts } = planBatch(channel({ pillars, drafts: existing }), { count: 3, now: NOW });
    expect(drafts.every((d) => d.pillarId !== pillars[0].id)).toBe(true);
  });

  it("uses the words it was given, in order", () => {
    const written = [{ title: "Three knots", hook: "Most people tie this wrong" }, { title: "Why it slips" }];
    const { drafts } = planBatch(channel(), { count: 2, now: NOW, written });
    expect(drafts.map((d) => d.title)).toEqual(["Three knots", "Why it slips"]);
    expect(drafts[0].hook).toBe("Most people tie this wrong");
  });

  it("marks an unwritten post as unwritten instead of inventing a title", () => {
    const { drafts, reading } = planBatch(channel({ pillars: starterPillars() }), {
      count: 3,
      now: NOW,
      written: [{ title: "The real one" }],
    });
    expect(drafts[0].title).toBe("The real one");
    expect(drafts[1].title).toContain("not written yet");
    expect(reading).toContain("2 still need");
  });

  it("plans for a channel that has never set up a pillar", () => {
    const { drafts } = planBatch(channel(), { count: 3, now: NOW });
    expect(drafts).toHaveLength(3);
    for (const d of drafts) expect(d.pillarId).toBeUndefined();
  });

  it("asks for nothing, plans nothing", () => {
    for (const count of [0, -5]) {
      const out = planBatch(channel(), { count, now: NOW });
      expect(out.drafts).toEqual([]);
      expect(out.reading).toBe("Nothing to plan.");
    }
  });

  it("caps a runaway batch rather than planning a thousand posts", () => {
    expect(planBatch(channel(), { count: 500, now: NOW }).drafts).toHaveLength(60);
  });

  it("gives every draft its own id", () => {
    const { drafts } = planBatch(channel(), { count: 12, now: NOW });
    expect(new Set(drafts.map((d) => d.id)).size).toBe(12);
  });
});
