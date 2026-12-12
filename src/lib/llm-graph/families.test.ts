import { describe, expect, it } from "vitest";
import {
  DEFAULT_TASK,
  DIM_INK,
  FREE_INK,
  MAKER_INKS,
  TASK_SIZES,
  buildCurves,
  cheapestAbove,
  costPerTask,
  makerLabel,
  modelLabel,
  assignInks,
  taskMoney,
  taskTicks,
  taskOf,
} from "./families";
import type { LlmPoint } from "./types";

const NOW = Date.UTC(2026, 11, 10);

function pt(over: Partial<LlmPoint> = {}): LlmPoint {
  return {
    id: "a/b",
    name: "A: B",
    vendor: "a",
    priceIn: 1,
    priceOut: 1,
    blended: 1,
    metrics: { intelligence: 50 },
    tier: "paid",
    variant: "standard",
    openWeights: false,
    context: 1000,
    maxOutput: null,
    listedAt: new Date(NOW).toISOString(),
    ageDays: 0,
    inputs: ["text"],
    reasoning: "no",
    moderated: false,
    cutoff: null,
    huggingFace: null,
    arenas: [],
    blurb: "",
    url: "https://openrouter.ai/a/b",
    ...over,
  };
}

const AGENT = taskOf("agent");

describe("what a task costs", () => {
  it("is the two prices against the two token counts, nothing else", () => {
    // 200k in at $2/M = $0.40; 25k out at $8/M = $0.20
    const p = pt({ priceIn: 2, priceOut: 8 });
    expect(costPerTask(p, AGENT)).toBeCloseTo(0.6, 10);
  });

  it("is exactly zero for a free model, not a rounded sliver", () => {
    // the free LANE depends on this: log(tiny) has a position, log(0) does not
    expect(costPerTask(pt({ priceIn: 0, priceOut: 0 }), AGENT)).toBe(0);
  });

  it("flips which model is cheaper when the task changes shape", () => {
    // An agent run is more input-heavy than a question (8:1 against 4:1), so a
    // model that charges a lot to READ is fine on a short prompt and ruinous
    // on a 200k-token run. Which model to buy genuinely depends on the job,
    // which is why the task size is a control and not a buried constant.
    const dearToRead = pt({ id: "r", priceIn: 5, priceOut: 1 });
    const dearToWrite = pt({ id: "w", priceIn: 1, priceOut: 20 });
    const q = taskOf("question");
    expect(costPerTask(dearToRead, q)).toBeLessThan(costPerTask(dearToWrite, q));
    expect(costPerTask(dearToRead, AGENT)).toBeGreaterThan(costPerTask(dearToWrite, AGENT));
  });

  it("names a task size for every id it offers, and falls back to the last", () => {
    for (const t of TASK_SIZES) expect(taskOf(t.id).id).toBe(t.id);
    expect(taskOf("no-such-task").id).toBe(TASK_SIZES[TASK_SIZES.length - 1]!.id);
    expect(taskOf(DEFAULT_TASK).id).toBe("agent");
  });

  it("spells out its token counts, because the number is an assumption", () => {
    for (const t of TASK_SIZES) expect(t.hint).toMatch(/\d/);
  });
});

describe("the maker curves", () => {
  const field = [
    // Anthropic-shaped: cheap and smart, then a dear model that scores less
    pt({ id: "an/haiku", name: "Anthropic: Haiku", vendor: "an", priceIn: 0.1, priceOut: 0.4, metrics: { intelligence: 37 } }),
    pt({ id: "an/mid", name: "Anthropic: Mid", vendor: "an", priceIn: 1, priceOut: 4, metrics: { intelligence: 20 } }),
    pt({ id: "an/opus", name: "Anthropic: Opus", vendor: "an", priceIn: 5, priceOut: 20, metrics: { intelligence: 60 } }),
    // one maker with a single scored model
    pt({ id: "solo/one", name: "Solo: One", vendor: "solo", priceIn: 2, priceOut: 2, metrics: { intelligence: 44 } }),
    // unscored on this metric — must not appear at all
    pt({ id: "an/mystery", name: "Anthropic: Mystery", vendor: "an", metrics: {} }),
  ];

  it("never plots a model with no score for the metric", () => {
    const curves = buildCurves(field, { metric: "intelligence", task: AGENT });
    const ids = curves.flatMap((c) => c.all.map((p) => p.point.id));
    expect(ids).not.toContain("an/mystery");
    expect(ids).toHaveLength(4);
  });

  it("traces best-so-far and drops the rest below the line", () => {
    const curves = buildCurves(field, { metric: "intelligence", task: AGENT });
    const an = curves.find((c) => c.vendor === "an")!;
    expect(an.rise.map((p) => p.point.id)).toEqual(["an/haiku", "an/opus"]);
    expect(an.below.map((p) => p.point.id)).toEqual(["an/mid"]);
  });

  it("keeps the line rising, which is the whole reason it is not price order", () => {
    const curves = buildCurves(field, { metric: "intelligence", task: AGENT });
    for (const c of curves) {
      for (let i = 1; i < c.rise.length; i++) {
        expect(c.rise[i]!.score).toBeGreaterThan(c.rise[i - 1]!.score);
        expect(c.rise[i]!.cost).toBeGreaterThanOrEqual(c.rise[i - 1]!.cost);
      }
    }
  });

  it("accounts for every model: rise plus below is all of them", () => {
    const curves = buildCurves(field, { metric: "intelligence", task: AGENT });
    for (const c of curves) expect(c.rise.length + c.below.length).toBe(c.all.length);
  });

  it("gives a lone model a curve of its own rather than hiding it", () => {
    const curves = buildCurves(field, { metric: "intelligence", task: AGENT });
    const solo = curves.find((c) => c.vendor === "solo")!;
    expect(solo.rise).toHaveLength(1);
    expect(solo.below).toHaveLength(0);
  });

  it("hands out no more inks than it has, and a neutral to everyone else", () => {
    const many = Array.from({ length: 9 }, (_, i) =>
      pt({ id: `v${i}/m`, name: `V${i}: M`, vendor: `v${i}`, metrics: { intelligence: 10 + i } }),
    );
    const curves = buildCurves(many, { metric: "intelligence", task: AGENT });
    const coloured = curves.filter((c) => c.named);
    expect(coloured).toHaveLength(MAKER_INKS.length);
    expect(new Set(coloured.map((c) => c.ink)).size).toBe(MAKER_INKS.length);
    for (const c of curves) if (!c.named) expect(c.ink).toBe(DIM_INK);
  });

  it("never hands a maker the colour reserved for free", () => {
    const curves = buildCurves(field, { metric: "intelligence", task: AGENT });
    for (const c of curves) expect(c.ink).not.toBe(FREE_INK);
  });

  it("colours the maker the reader pinned, ahead of the big ones", () => {
    const curves = buildCurves(field, { metric: "intelligence", task: AGENT, colour: 1, pinned: ["solo"] });
    expect(curves.find((c) => c.vendor === "solo")!.named).toBe(true);
    expect(curves.find((c) => c.vendor === "an")!.named).toBe(false);
  });

  it("draws the coloured makers last, so they land on top of the crowd", () => {
    const curves = buildCurves(field, { metric: "intelligence", task: AGENT, colour: 1 });
    const firstNamed = curves.findIndex((c) => c.named);
    expect(curves.slice(firstNamed).every((c) => c.named)).toBe(true);
  });

  it("gives the same colours twice for the same data", () => {
    const a = buildCurves(field, { metric: "intelligence", task: AGENT, colour: 1 });
    const b = buildCurves([...field].reverse(), { metric: "intelligence", task: AGENT, colour: 1 });
    expect(a.map((c) => `${c.vendor}:${c.ink}`).sort()).toEqual(b.map((c) => `${c.vendor}:${c.ink}`).sort());
  });

  it("marks a $0 model free whoever makes it", () => {
    const curves = buildCurves(
      [...field, pt({ id: "an/gift", name: "Anthropic: Gift", vendor: "an", priceIn: 0, priceOut: 0, metrics: { intelligence: 9 } })],
      { metric: "intelligence", task: AGENT },
    );
    const gift = curves.find((c) => c.vendor === "an")!.all.find((p) => p.point.id === "an/gift")!;
    expect(gift.free).toBe(true);
  });

  it("re-sorts when the task changes, because the cheapest model changes", () => {
    const pair = [
      pt({ id: "x/dear-to-read", name: "X: Dear to read", vendor: "x", priceIn: 5, priceOut: 1, metrics: { intelligence: 10 } }),
      pt({ id: "x/dear-to-write", name: "X: Dear to write", vendor: "x", priceIn: 1, priceOut: 20, metrics: { intelligence: 20 } }),
    ];
    const short = buildCurves(pair, { metric: "intelligence", task: taskOf("question") })[0]!;
    const long = buildCurves(pair, { metric: "intelligence", task: AGENT })[0]!;
    expect(short.all[0]!.point.id).toBe("x/dear-to-read");
    expect(long.all[0]!.point.id).toBe("x/dear-to-write");
  });

  it("is empty rather than throwing when nothing has a score", () => {
    expect(buildCurves([pt({ metrics: {} })], { metric: "intelligence", task: AGENT })).toEqual([]);
    expect(buildCurves([], { metric: "intelligence", task: AGENT })).toEqual([]);
  });
});

describe("the names on the chart", () => {
  it("takes the maker's name from how OpenRouter writes it", () => {
    expect(makerLabel([pt({ name: "Z.ai: GLM 5.3" })], "z-ai")).toBe("Z.ai");
  });

  it("falls back to the id segment when no name carries a colon", () => {
    expect(makerLabel([pt({ name: "GLM 5.3" })], "z-ai")).toBe("z-ai");
  });

  it("drops the maker off the model's own label", () => {
    expect(modelLabel(pt({ name: "Anthropic: Claude Fable 5.2" }))).toBe("Claude Fable 5.2");
    expect(modelLabel(pt({ name: "Standalone" }))).toBe("Standalone");
  });
});

describe("the sentence over the chart", () => {
  const curves = buildCurves(
    [
      pt({ id: "a/cheap", name: "A: Cheap", vendor: "a", priceIn: 0.1, priceOut: 0.1, metrics: { intelligence: 55 } }),
      pt({ id: "b/dear", name: "B: Dear", vendor: "b", priceIn: 9, priceOut: 9, metrics: { intelligence: 60 } }),
      pt({ id: "c/weak", name: "C: Weak", vendor: "c", priceIn: 0.01, priceOut: 0.01, metrics: { intelligence: 20 } }),
    ],
    { metric: "intelligence", task: AGENT },
  );

  it("names the cheapest model that clears the bar", () => {
    expect(cheapestAbove(curves, 50)!.point.id).toBe("a/cheap");
  });

  it("says nothing rather than something false when nothing clears it", () => {
    expect(cheapestAbove(curves, 99)).toBeNull();
  });
});

describe("the money on the axis", () => {
  it("says free, never $0.00", () => {
    expect(taskMoney(0)).toBe("free");
  });

  it("keeps a readable number of digits at every size", () => {
    expect(taskMoney(0.25)).toBe("$0.25");
    expect(taskMoney(3.25)).toBe("$3.25");
    expect(taskMoney(42)).toBe("$42.0");
    expect(taskMoney(1200)).toBe("$1200");
  });

  it("writes anything under a cent in cents, never in exponents", () => {
    expect(taskMoney(0.003)).toBe("0.3¢");
    expect(taskMoney(0.00005)).toBe("0.005¢");
    expect(taskMoney(0.0001)).toBe("0.01¢");
    expect(taskMoney(0.005)).toBe("0.5¢");
    expect(taskMoney(0.01)).toBe("$0.01");
    for (const v of [0.00001, 0.00005, 0.0002, 0.001, 0.004, 0.0099]) {
      expect(taskMoney(v)).not.toMatch(/e[-+]/i);
    }
  });
});

describe("the task sizes read in a sentence", () => {
  it("gives every size a name with no article on it", () => {
    // "What one an agent task costs" shipped to the axis once. The label
    // keeps its article for the switch; the noun is what a sentence uses.
    for (const t of TASK_SIZES) {
      expect(t.noun).toBeTruthy();
      expect(t.noun.toLowerCase()).not.toMatch(/^(a|an|the) /);
      expect(`What one ${t.noun} costs`).not.toMatch(/one (a|an|the) /i);
    }
  });

  it("keeps the article on the label the switch shows", () => {
    expect(TASK_SIZES.map((t) => t.label)).toEqual(["A question", "A long document", "An agent task"]);
  });
});

describe("an ink belongs to the maker, not to their rank", () => {
  const five = ["anthropic", "google", "meta", "nvidia", "openai"];

  it("gives every chosen maker a different ink", () => {
    const map = assignInks(five);
    expect(map.size).toBe(5);
    expect(new Set(map.values()).size).toBe(5);
  });

  it("does not repaint a maker when the order it was given changes", () => {
    const a = assignInks(five);
    const b = assignInks([...five].reverse());
    for (const v of five) expect(b.get(v)).toBe(a.get(v));
  });

  it("keeps most makers' colours when a new one is pinned in", () => {
    // Pinning used to shove every other maker one ink along.
    const before = assignInks(five);
    const after = assignInks(["deepseek", "anthropic", "google", "nvidia", "openai"]);
    const kept = ["anthropic", "google", "nvidia", "openai"].filter(
      (v) => after.get(v) === before.get(v),
    );
    expect(kept.length).toBeGreaterThanOrEqual(3);
  });

  it("never hands out more inks than there are", () => {
    const map = assignInks(["a", "b", "c", "d", "e", "f", "g"]);
    expect(map.size).toBeLessThanOrEqual(5);
  });
});

describe("a ruler keeps one unit", () => {
  it("writes a whole cheap axis in cents", () => {
    // The question axis spans $0.00005 to about $0.05.
    const tick = taskTicks(0.05);
    expect([0.00005, 0.0005, 0.005, 0.05].map(tick)).toEqual(["0.005\u00a2", "0.05\u00a2", "0.5\u00a2", "5\u00a2"]);
  });

  it("writes a whole dear axis in dollars", () => {
    // This mixed units at the cent line: 0.5c sat next to $0.01.
    const tick = taskTicks(3.25);
    expect([0.005, 0.01, 0.1, 1, 2].map(tick).every((s) => s.startsWith("$"))).toBe(true);
  });

  it("never writes an exponent on either", () => {
    for (const max of [0.05, 3.25, 400]) {
      const tick = taskTicks(max);
      for (const v of [0.00001, 0.0001, 0.001, 0.01, 0.1, 1, 10, 100]) {
        expect(tick(v)).not.toMatch(/e[-+]/i);
      }
    }
  });

  it("still calls $0 free", () => {
    expect(taskTicks(0.05)(0)).toBe("free");
    expect(taskTicks(3.25)(0)).toBe("free");
  });
});
