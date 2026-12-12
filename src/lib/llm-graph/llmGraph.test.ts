import { describe, expect, it } from "vitest";
import { OUTPUT_SHARE, isLanguageModel, toPayload, toPoint, variantOf, type RawModel } from "./normalize";
import { buildPlot, frontierOf, linearTicks, logTicks, priceLabel, thinTicks } from "./plot";
import { NO_FILTERS, applyFilters, bestValue, matches, sortPoints, vendorsOf } from "./filters";
import { DEFAULT_METRIC, METRICS, metricOf, readMetrics } from "./metrics";
import type { LlmPoint } from "./types";

const NOW = Date.UTC(2026, 11, 10);
const DAY = 86_400_000;

/** A raw model with the fields this code reads, overridable per test. */
function raw(over: Partial<RawModel> = {}): RawModel {
  return {
    id: "acme/thinker-1",
    name: "Acme: Thinker 1",
    created: Math.floor((NOW - 5 * DAY) / 1000),
    description: "A model.",
    context_length: 128_000,
    is_open_weight: false,
    architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    pricing: { prompt: "0.000001", completion: "0.000005" },
    top_provider: { context_length: 200_000, max_completion_tokens: 8_000, is_moderated: false },
    benchmarks: { artificial_analysis: { intelligence_index: 40 }, design_arena: [] },
    ...over,
  };
}

/** A point, for the pure layers that never see raw JSON. */
function pt(over: Partial<LlmPoint> = {}): LlmPoint {
  return {
    id: "a/b",
    name: "A B",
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

describe("normalize — what belongs on the graph", () => {
  it("prices per million tokens, blended at the stated input:output ratio", () => {
    const p = toPoint(raw(), NOW)!;
    expect(p.priceIn).toBeCloseTo(1, 6);
    expect(p.priceOut).toBeCloseTo(5, 6);
    // 1 * 0.75 + 5 * 0.25
    expect(p.blended).toBeCloseTo(1 * (1 - OUTPUT_SHARE) + 5 * OUTPUT_SHARE, 6);
    expect(p.blended).toBeCloseTo(2, 6);
  });

  it("keeps a text-only model and drops generators that are merely priced in tokens", () => {
    expect(isLanguageModel(raw())).toBe(true);
    // A music model: text in, audio out, both token prices 0. Left in, it
    // lands on the graph as a free LLM with no score — the exact dot the free
    // colour is supposed to make trustworthy.
    const music = raw({
      id: "google/lyria-3-pro-preview",
      architecture: { input_modalities: ["text"], output_modalities: ["text", "audio"] },
      pricing: { prompt: "0", completion: "0" },
    });
    expect(isLanguageModel(music)).toBe(false);
    expect(toPoint(music, NOW)).toBeNull();
    // Image generators list `image+text` out and are dropped for the same reason.
    expect(isLanguageModel(raw({ architecture: { output_modalities: ["image", "text"] } }))).toBe(false);
  });

  it("drops OpenRouter's own routers, which are not models", () => {
    expect(toPoint(raw({ id: "openrouter/free" }), NOW)).toBeNull();
    expect(toPoint(raw({ id: "openrouter/auto" }), NOW)).toBeNull();
  });

  it("reads free off the price, not off the id", () => {
    // A `:free` suffix is a convention, not a guarantee, and the price is the
    // fact being plotted.
    const free = toPoint(raw({ id: "x/y:free", pricing: { prompt: "0", completion: "0" } }), NOW)!;
    expect(free.tier).toBe("free");
    expect(free.variant).toBe("free");
    const paidSuffix = toPoint(raw({ id: "x/y:free", pricing: { prompt: "0.000002", completion: "0.000002" } }), NOW)!;
    expect(paidSuffix.tier).toBe("paid");
  });

  it("tells the price tiers of one model apart", () => {
    expect(variantOf("anthropic/claude-fable-5.2")).toBe("standard");
    expect(variantOf("anthropic/claude-fable-5.2:batch")).toBe("batch");
    expect(variantOf("x/y:free")).toBe("free");
    expect(variantOf("x/y:nitro")).toBe("other");
  });

  it("dates a listing from `created` and counts its age in whole days", () => {
    const p = toPoint(raw(), NOW)!;
    expect(p.listedAt.slice(0, 10)).toBe("2026-12-05");
    expect(p.ageDays).toBe(5);
  });

  it("leaves a missing benchmark absent rather than scoring it zero", () => {
    // The distinction the whole graph rests on: `0` is a real score.
    const none = toPoint(raw({ benchmarks: { artificial_analysis: null, design_arena: [] } }), NOW)!;
    expect(none.metrics.intelligence).toBeUndefined();
    expect("intelligence" in none.metrics).toBe(false);
    const zero = toPoint(raw({ benchmarks: { artificial_analysis: { intelligence_index: 0 } } }), NOW)!;
    expect(zero.metrics.intelligence).toBe(0);
  });

  it("treats a null index the way it treats a missing one", () => {
    const p = toPoint(raw({ benchmarks: { artificial_analysis: { intelligence_index: null, legal_index: 35 } } }), NOW)!;
    expect(p.metrics.intelligence).toBeUndefined();
    expect(p.metrics.legal).toBe(35);
  });

  it("prefers the top provider's context, which is the one you actually get", () => {
    const p = toPoint(raw({ context_length: 1_000_000, top_provider: { context_length: 200_000 } }), NOW)!;
    expect(p.context).toBe(200_000);
  });

  it("trims the blurb instead of shipping a megabyte of prose", () => {
    const p = toPoint(raw({ description: "x".repeat(900) }), NOW)!;
    expect(p.blurb.length).toBeLessThanOrEqual(280);
    expect(p.blurb.endsWith("…")).toBe(true);
  });

  it("survives a response with junk in it", () => {
    const out = toPayload(
      { data: [raw(), null, { id: 42 }, raw({ id: "b/c" }), "nope"] },
      NOW,
    );
    expect(out.points.map((p) => p.id)).toEqual(["acme/thinker-1", "b/c"]);
    expect(out.listed).toBe(5);
    expect(out.points.every((p) => Number.isFinite(p.blended))).toBe(true);
  });

  it("counts what it dropped, so the page can account for the difference", () => {
    const out = toPayload(
      {
        data: [
          raw(),
          raw({ id: "openrouter/free" }),
          raw({ id: "g/music", architecture: { output_modalities: ["text", "audio"] } }),
        ],
      },
      NOW,
    );
    expect(out.points).toHaveLength(1);
    expect(out.skipped.router).toBe(1);
    expect(out.skipped.notText).toBe(1);
    expect(out.listed).toBe(3);
  });

  it("answers an empty or broken body with an empty payload, not a throw", () => {
    expect(toPayload(null, NOW).points).toEqual([]);
    expect(toPayload({}, NOW).points).toEqual([]);
    expect(toPayload({ data: "x" }, NOW).listed).toBe(0);
  });

  it("sorts newest listing first", () => {
    const out = toPayload(
      {
        data: [
          raw({ id: "old/one", created: Math.floor((NOW - 400 * DAY) / 1000) }),
          raw({ id: "new/one", created: Math.floor((NOW - 1 * DAY) / 1000) }),
        ],
      },
      NOW,
    );
    expect(out.points[0].id).toBe("new/one");
  });

  it("keeps arena placings strongest first", () => {
    const p = toPoint(
      raw({
        benchmarks: {
          artificial_analysis: null,
          design_arena: [
            { arena: "models", category: "svg", elo: 1100, win_rate: 40, rank: 20 },
            { arena: "models", category: "website", elo: 1400, win_rate: 65, rank: 2 },
          ],
        },
      }),
      NOW,
    )!;
    expect(p.arenas.map((a) => a.elo)).toEqual([1400, 1100]);
    // And the mean is what the arena metric plots.
    expect(p.metrics["arena-models"]).toBe(1250);
  });
});

describe("metrics — the axis is a choice, named", () => {
  it("defaults to the blended intelligence index", () => {
    expect(DEFAULT_METRIC).toBe("intelligence");
    expect(metricOf(null).id).toBe("intelligence");
    expect(metricOf("nonsense").id).toBe("intelligence");
    expect(metricOf("legal").id).toBe("legal");
  });

  it("names a source and a unit for every metric, so a number is traceable", () => {
    for (const m of METRICS) {
      expect(m.source).toMatch(/Artificial Analysis|Design Arena/);
      expect(["index", "elo"]).toContain(m.unit);
      expect(m.hint.length).toBeGreaterThan(10);
    }
    expect(new Set(METRICS.map((m) => m.id)).size).toBe(METRICS.length);
  });

  it("never blends the two score families into one number", () => {
    const both = readMetrics({ intelligence_index: 40 }, [
      { arena: "models", category: "website", elo: 1300, winRate: null, rank: null },
    ]);
    expect(both.intelligence).toBe(40);
    expect(both["arena-models"]).toBe(1300);
    expect(both["arena-agents"]).toBeUndefined();
  });
});

describe("plot — geometry", () => {
  it("spaces the price axis by multiple, not by difference", () => {
    const p = buildPlot(
      [pt({ id: "cheap", blended: 0.1 }), pt({ id: "mid", blended: 1 }), pt({ id: "dear", blended: 10 })],
      { metric: "intelligence", width: 800, height: 400 },
    );
    const x = Object.fromEntries(p.dots.map((d) => [d.point.id, d.cx]));
    // Equal decades take equal width — that is what makes the axis readable.
    expect(x.mid - x.cheap).toBeCloseTo(x.dear - x.mid, 1);
  });

  it("puts free models in their own lane, left of where the axis starts", () => {
    const p = buildPlot(
      [pt({ id: "free", blended: 0, tier: "free" }), pt({ id: "cheapest", blended: 0.2 })],
      { metric: "intelligence", width: 800, height: 400 },
    );
    const free = p.dots.find((d) => d.point.id === "free")!;
    const cheapest = p.dots.find((d) => d.point.id === "cheapest")!;
    expect(p.freeLane).not.toBeNull();
    // There is a paid model here, so the lane has a break to sit left of.
    const breakAt = p.freeLane!.breakAt;
    expect(breakAt).not.toBeNull();
    expect(free.cx).toBeLessThan(breakAt!);
    expect(free.cx).toBeLessThan(cheapest.cx);
    // And a free dot is never NaN — log(0) is the trap this lane exists for.
    expect(Number.isFinite(free.cx)).toBe(true);
  });

  it("gives the whole chart to the free lane when nothing is paid", () => {
    // What "Free only" does. The old behaviour kept an 11% lane and drew a
    // $0.01-$1 ruler beside it from the empty-data fallback — a price axis
    // asserting prices on a chart where nothing costs anything.
    const p = buildPlot(
      [
        pt({ id: "f1", blended: 0, tier: "free", metrics: { intelligence: 14 } }),
        pt({ id: "f2", blended: 0, tier: "free", metrics: { intelligence: 6 } }),
      ],
      { metric: "intelligence", width: 800, height: 400 },
    );
    expect(p.xTicks).toEqual([]);
    expect(p.freeLane?.breakAt).toBeNull();
    expect(p.xRange).toEqual([0, 0]);
    // The lane is centred in the plot, not squeezed against the left edge.
    expect(p.freeLane!.x).toBeCloseTo(p.area.x + p.area.w / 2, 1);
    for (const d of p.dots) expect(d.cx).toBeCloseTo(p.area.x + p.area.w / 2, 1);
  });

  it("keeps the price ruler as soon as one model costs something", () => {
    const p = buildPlot(
      [pt({ id: "f", blended: 0, tier: "free" }), pt({ id: "p", blended: 3 })],
      { metric: "intelligence", width: 800, height: 400 },
    );
    expect(p.xTicks.length).toBeGreaterThan(0);
    expect(p.freeLane?.breakAt).toBeTypeOf("number");
  });

  it("has no free lane when nothing is free", () => {
    const p = buildPlot([pt({ blended: 1 })], { metric: "intelligence", width: 800, height: 400 });
    expect(p.freeLane).toBeNull();
  });

  it("puts a higher score higher on the screen", () => {
    const p = buildPlot(
      [pt({ id: "dim", metrics: { intelligence: 10 } }), pt({ id: "bright", metrics: { intelligence: 60 } })],
      { metric: "intelligence", width: 800, height: 400 },
    );
    const dim = p.dots.find((d) => d.point.id === "dim")!;
    const bright = p.dots.find((d) => d.point.id === "bright")!;
    expect(bright.cy).toBeLessThan(dim.cy);
  });

  it("sets unmeasured models aside instead of plotting them", () => {
    const p = buildPlot(
      [pt({ id: "scored" }), pt({ id: "unscored", metrics: {} }), pt({ id: "other-metric", metrics: { legal: 20 } })],
      { metric: "intelligence", width: 800, height: 400 },
    );
    expect(p.dots.map((d) => d.point.id)).toEqual(["scored"]);
    expect(p.unplotted.map((u) => u.id).sort()).toEqual(["other-metric", "unscored"]);
  });

  it("draws an axis even with no data at all", () => {
    const p = buildPlot([], { metric: "intelligence", width: 800, height: 400 });
    expect(p.dots).toEqual([]);
    expect(p.frontier).toBe("");
    expect(p.yTicks.length).toBeGreaterThan(0);
    expect(p.yRange.every(Number.isFinite)).toBe(true);
    expect(p.xRange.every(Number.isFinite)).toBe(true);
  });

  it("keeps every dot inside the plot frame", () => {
    const pts = [0, 0.017, 0.5, 3, 20].map((b, i) =>
      pt({ id: `m${i}`, blended: b, tier: b === 0 ? "free" : "paid", metrics: { intelligence: 4 + i * 15 } }),
    );
    const p = buildPlot(pts, { metric: "intelligence", width: 900, height: 420 });
    for (const d of p.dots) {
      expect(d.cx).toBeGreaterThanOrEqual(p.area.x);
      expect(d.cx).toBeLessThanOrEqual(p.area.x + p.area.w);
      expect(d.cy).toBeGreaterThanOrEqual(p.area.y);
      expect(d.cy).toBeLessThanOrEqual(p.area.y + p.area.h);
    }
  });

  it("thins the price labels instead of letting them collide", () => {
    // What a phone did to this axis: nine labels across ~300 px ran together
    // into "$0.0$0.0$0.2$0.5$1.$2.$5" — unreadable, and still looking
    // authoritative while it was.
    const narrow = buildPlot(
      [pt({ id: "a", blended: 0.02 }), pt({ id: "b", blended: 20, metrics: { intelligence: 60 } })],
      { metric: "intelligence", width: 375, height: 420 },
    );
    const gaps = narrow.xTicks.slice(1).map((t, i) => t.at - narrow.xTicks[i].at);
    expect(gaps.every((g) => g >= 56)).toBe(true);
    expect(narrow.xTicks.length).toBeGreaterThan(1);

    // Given room, the full 1-2-5 ruler comes back.
    const wide = buildPlot(
      [pt({ id: "a", blended: 0.02 }), pt({ id: "b", blended: 20, metrics: { intelligence: 60 } })],
      { metric: "intelligence", width: 1400, height: 520 },
    );
    expect(wide.xTicks.length).toBeGreaterThan(narrow.xTicks.length);
  });

  it("keeps every label it has room for, prefers decades, and never returns none", () => {
    const ticks = [0, 60, 120, 180].map((at) => ({ at, label: "$" + at, major: at % 120 === 0 }));
    const major = (t: { major?: boolean }) => t.major === true;
    expect(thinTicks(ticks, 56, major)).toHaveLength(4);
    // Too tight for all four: the decades carry it.
    expect(thinTicks(ticks, 100, major).map((t) => t.at)).toEqual([0, 120]);
    // Tighter than even the decades, and it still says something.
    expect(thinTicks(ticks, 500, major).length).toBeGreaterThan(0);
  });

  it("labels a log ruler at 1, 2 and 5 per decade", () => {
    expect(logTicks(0.1, 10)).toEqual([0.1, 0.2, 0.5, 1, 2, 5, 10]);
    expect(logTicks(0, 10)).toEqual([]);
    expect(logTicks(5, 1)).toEqual([]);
  });

  it("writes prices the way a price is read", () => {
    expect(priceLabel(0)).toBe("Free");
    expect(priceLabel(0.0017)).toBe("$0.0017");
    expect(priceLabel(0.5)).toBe("$0.50");
    expect(priceLabel(16)).toBe("$16");
  });

  it("picks round metric ticks", () => {
    expect(linearTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(linearTicks(5, 5)).toEqual([5]);
  });
});

describe("frontier — the one line worth drawing", () => {
  it("keeps only models nothing beats on both price and score", () => {
    const beaten = pt({ id: "beaten", blended: 5, metrics: { intelligence: 30 } });
    const cheapGood = pt({ id: "cheap-good", blended: 1, metrics: { intelligence: 40 } });
    const dearBest = pt({ id: "dear-best", blended: 10, metrics: { intelligence: 60 } });
    const ids = frontierOf([beaten, cheapGood, dearBest], "intelligence").map((p) => p.id);
    // `beaten` is dearer than cheap-good AND worse, so it is off the line.
    expect(ids).toEqual(["cheap-good", "dear-best"]);
  });

  it("runs cheapest first, so the polyline does not cross itself", () => {
    const got = frontierOf(
      [
        pt({ id: "c", blended: 9, metrics: { intelligence: 60 } }),
        pt({ id: "a", blended: 0, tier: "free", metrics: { intelligence: 20 } }),
        pt({ id: "b", blended: 2, metrics: { intelligence: 45 } }),
      ],
      "intelligence",
    );
    expect(got.map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(got.map((p) => p.blended)).toEqual([0, 2, 9]);
  });

  it("breaks a price tie on the better score, so a loser cannot claim the corner", () => {
    const ids = frontierOf(
      [
        pt({ id: "weak-free", blended: 0, tier: "free", metrics: { intelligence: 6 } }),
        pt({ id: "strong-free", blended: 0, tier: "free", metrics: { intelligence: 14 } }),
      ],
      "intelligence",
    ).map((p) => p.id);
    expect(ids).toEqual(["strong-free"]);
  });

  it("can be handed in, so a filter never re-crowns the survivors", () => {
    // The bug this guards: computed inside "Free only", the frontier crowned
    // every free model as best value when all they had beaten was each other.
    const free = pt({ id: "free", blended: 0, tier: "free", metrics: { intelligence: 14 } });
    const alsoFree = pt({ id: "free-2", blended: 0, tier: "free", metrics: { intelligence: 6 } });
    const strong = pt({ id: "paid", blended: 4, metrics: { intelligence: 60 } });

    // Over the whole field only the better free model and the strong paid one win.
    const whole = new Set(frontierOf([free, alsoFree, strong], "intelligence").map((p) => p.id));
    expect([...whole].sort()).toEqual(["free", "paid"]);

    // Drawing only the free slice keeps that verdict instead of restating it.
    const filtered = buildPlot([free, alsoFree], {
      metric: "intelligence",
      width: 800,
      height: 400,
      frontierIds: whole,
    });
    expect(filtered.dots.filter((d) => d.best).map((d) => d.point.id)).toEqual(["free"]);

    // Without it, the slice would crown the loser too — the old behaviour.
    const alone = buildPlot([free, alsoFree], { metric: "intelligence", width: 800, height: 400 });
    expect(alone.dots.filter((d) => d.best).map((d) => d.point.id)).toEqual(["free"]);
  });

  it("draws the line only through the members on screen, cheapest first", () => {
    const a = pt({ id: "a", blended: 0, tier: "free", metrics: { intelligence: 10 } });
    const b = pt({ id: "b", blended: 1, metrics: { intelligence: 40 } });
    const c = pt({ id: "c", blended: 9, metrics: { intelligence: 60 } });
    const ids = new Set(["a", "b", "c"]);

    const all3 = buildPlot([c, a, b], { metric: "intelligence", width: 800, height: 400, frontierIds: ids });
    const xs = all3.frontier.split(" ").map((pair) => Number(pair.split(",")[0]));
    expect(xs).toHaveLength(3);
    expect([...xs].sort((m, n) => m - n)).toEqual(xs);

    // One member filtered away: the line is shorter, not broken or re-fitted.
    const two = buildPlot([a, c], { metric: "intelligence", width: 800, height: 400, frontierIds: ids });
    expect(two.frontier.split(" ")).toHaveLength(2);

    // A single surviving member is not a line.
    const one = buildPlot([a], { metric: "intelligence", width: 800, height: 400, frontierIds: ids });
    expect(one.frontier).toBe("");
  });

  it("ignores models with no number for the metric being drawn", () => {
    const ids = frontierOf([pt({ id: "scored" }), pt({ id: "not", metrics: {} })], "intelligence").map((p) => p.id);
    expect(ids).toEqual(["scored"]);
  });
});

describe("filters", () => {
  const board = [
    pt({ id: "a/free", vendor: "a", blended: 0, tier: "free", openWeights: true, ageDays: 3 }),
    pt({ id: "a/paid", vendor: "a", blended: 2, ageDays: 200 }),
    pt({ id: "b/batch", vendor: "b", blended: 1, variant: "batch", ageDays: 10 }),
    pt({ id: "b/open", vendor: "b", blended: 4, openWeights: true, ageDays: 60 }),
  ];

  it("hides the re-listings of a model already on the graph, by default", () => {
    expect(applyFilters(board, NO_FILTERS).map((p) => p.id)).toEqual(["a/free", "a/paid", "b/open"]);
    expect(applyFilters(board, { ...NO_FILTERS, showVariants: true })).toHaveLength(4);
  });

  it("filters by free, open weights, age and maker", () => {
    expect(applyFilters(board, { ...NO_FILTERS, freeOnly: true }).map((p) => p.id)).toEqual(["a/free"]);
    expect(applyFilters(board, { ...NO_FILTERS, openOnly: true }).map((p) => p.id)).toEqual(["a/free", "b/open"]);
    expect(applyFilters(board, { ...NO_FILTERS, within: 30 }).map((p) => p.id)).toEqual(["a/free"]);
    expect(applyFilters(board, { ...NO_FILTERS, vendor: "b" }).map((p) => p.id)).toEqual(["b/open"]);
  });

  it("searches the way people type a model name", () => {
    const claude = pt({ id: "anthropic/claude-fable-5.2", name: "Anthropic: Claude Fable 5.2", vendor: "anthropic" });
    expect(matches(claude, "claude fable")).toBe(true);
    expect(matches(claude, "claude-fable")).toBe(true);
    expect(matches(claude, "CLAUDEFABLE5.2")).toBe(true);
    expect(matches(claude, "anthropic")).toBe(true);
    expect(matches(claude, "")).toBe(true);
    expect(matches(claude, "gemini")).toBe(false);
  });

  it("reports which filters are on", () => {
    expect(filtersActiveSafe(NO_FILTERS)).toBe(false);
    expect(filtersActiveSafe({ ...NO_FILTERS, freeOnly: true })).toBe(true);
    expect(filtersActiveSafe({ ...NO_FILTERS, query: "  " })).toBe(false);
  });

  it("lists makers with the busiest first", () => {
    expect(vendorsOf(board)).toEqual([
      { id: "a", count: 2 },
      { id: "b", count: 2 },
    ]);
  });
});

// Imported separately so the describe above reads as prose.
import { filtersActive as filtersActiveSafe } from "./filters";

describe("sorting the table", () => {
  const rows = [
    pt({ id: "mid", blended: 2, metrics: { intelligence: 40 }, context: 100, listedAt: "2026-01-01T00:00:00.000Z" }),
    pt({ id: "unmeasured", blended: 0.1, metrics: {}, context: 900, listedAt: "2026-06-01T00:00:00.000Z" }),
    pt({ id: "top", blended: 9, metrics: { intelligence: 65 }, context: 500, listedAt: "2026-03-01T00:00:00.000Z" }),
  ];

  it("sinks the unmeasured models rather than calling them the worst", () => {
    expect(sortPoints(rows, "score", "intelligence").map((p) => p.id)).toEqual(["top", "mid", "unmeasured"]);
  });

  it("sorts by price, date and context", () => {
    expect(sortPoints(rows, "price", "intelligence").map((p) => p.id)).toEqual(["unmeasured", "mid", "top"]);
    expect(sortPoints(rows, "new", "intelligence").map((p) => p.id)).toEqual(["unmeasured", "top", "mid"]);
    expect(sortPoints(rows, "context", "intelligence").map((p) => p.id)).toEqual(["unmeasured", "top", "mid"]);
  });

  it("does not mutate what it was given", () => {
    const before = rows.map((p) => p.id);
    sortPoints(rows, "price", "intelligence");
    expect(rows.map((p) => p.id)).toEqual(before);
  });
});

describe("best value — the sentence above the graph", () => {
  it("names the cheapest model within reach of the leader", () => {
    const got = bestValue(
      [
        pt({ id: "leader", blended: 16, metrics: { intelligence: 65 } }),
        pt({ id: "nearly", blended: 4, metrics: { intelligence: 62 } }),
        pt({ id: "weak", blended: 0.1, metrics: { intelligence: 20 } }),
      ],
      "intelligence",
    )!;
    expect(got.pick.id).toBe("nearly");
    expect(got.leader.id).toBe("leader");
    expect(got.savesPct).toBe(75);
  });

  it("says nothing when the leader is already the cheapest in reach", () => {
    expect(
      bestValue(
        [pt({ id: "leader", blended: 1, metrics: { intelligence: 65 } }), pt({ id: "dear", blended: 9, metrics: { intelligence: 64 } })],
        "intelligence",
      ),
    ).toBeNull();
    expect(bestValue([pt()], "intelligence")).toBeNull();
    expect(bestValue([], "intelligence")).toBeNull();
  });
});
