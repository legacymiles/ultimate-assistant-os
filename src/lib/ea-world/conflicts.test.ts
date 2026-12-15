import { describe, expect, it } from "vitest";
import { detectConflicts } from "./conflicts";
import { orderFeatures, buildPrompt } from "./buildPrompt";
import { mergeById } from "./store";
import type { Feature } from "./types";

function feature(id: string, tags: string[], over: Partial<Feature> = {}): Feature {
  return {
    id,
    title: id,
    summary: `summary for ${id}`,
    kind: "code",
    lang: "mql4",
    code: `// ${id}`,
    spec: "",
    takenFrom: "",
    tags,
    category: "risk",
    rating: 3,
    complexity: 2,
    risk: "safe",
    proven: "unproven",
    addedAt: 0,
    ...over,
  };
}

describe("detectConflicts", () => {
  it("finds a contradiction when two features carry opposing tags", () => {
    const found = detectConflicts([
      feature("sizer", ["Martingale"]),
      feature("floor", ["Drawdown Control"]),
    ]);
    expect(found).toHaveLength(1);
    expect(found[0].rule.id).toBe("martingale-vs-ceiling");
    expect(found[0].left.map((f) => f.id)).toEqual(["sizer"]);
    expect(found[0].right.map((f) => f.id)).toEqual(["floor"]);
  });

  it("stays quiet when only one side of a rule is present", () => {
    expect(detectConflicts([feature("floor", ["Drawdown Control"])])).toEqual([]);
  });

  it("matches tags regardless of case and surrounding space", () => {
    const found = detectConflicts([
      feature("a", ["  hedging "]),
      feature("b", ["FIFO SAFE"]),
    ]);
    expect(found.map((c) => c.rule.id)).toEqual(["hedging-vs-fifo"]);
  });

  it("does not flag one feature that carries both tags — it has already reconciled them", () => {
    // The virtual-stop feature is exactly this case: it holds "Virtual Stop"
    // and "Restart Safe" because the real backstop resolves the tension.
    expect(detectConflicts([feature("both", ["Virtual Stop", "Restart Safe"])])).toEqual([]);
  });

  it("DOES flag a naive hazard drafted next to the guarantee", () => {
    const found = detectConflicts([
      feature("both", ["Virtual Stop", "Restart Safe"]),
      feature("naive", ["Virtual Stop"]),
    ]);
    expect(found).toHaveLength(1);
    // Only the unreconciled one is the offender; the feature that carries its
    // own fix is listed on the claim side, not blamed.
    expect(found[0].left.map((f) => f.id)).toEqual(["naive"]);
    expect(found[0].right.map((f) => f.id)).toEqual(["both"]);
  });

  it("stays quiet when a reconciled feature sits next to another that shares its guarantee", () => {
    // Virtual Stop with Real Backstop + Restart-Safe Book Scan. Nothing is
    // wrong here, and a warning that fires when nothing is wrong is how you
    // teach someone to ignore the warnings.
    expect(
      detectConflicts([
        feature("both", ["Virtual Stop", "Restart Safe"]),
        feature("scan", ["Restart Safe"]),
      ]),
    ).toEqual([]);
  });

  it("fires only when the guarantee is actually claimed by something drafted", () => {
    // A martingale sizer on its own is a choice, not a contradiction. It
    // becomes one the moment a drawdown ceiling is drafted beside it.
    expect(detectConflicts([feature("sizer", ["Martingale"])])).toEqual([]);
  });

  it("orders always-on vs manual confirmation hazard-first", () => {
    const found = detectConflicts([
      feature("gate", ["Manual Confirmation"]),
      feature("charter", ["Always-On"]),
    ]);
    expect(found.map((c) => c.rule.id)).toEqual(["always-on-vs-manual"]);
    expect(found[0].left.map((f) => f.id)).toEqual(["gate"]);
  });

  it("reports every rule that fires, not just the first", () => {
    const found = detectConflicts([
      feature("sizer", ["Martingale"]),
      feature("floor", ["Drawdown Control"]),
      feature("hedge", ["Hedging"]),
      feature("fifo", ["FIFO Safe"]),
    ]);
    expect(found.map((c) => c.rule.id).sort()).toEqual([
      "hedging-vs-fifo",
      "martingale-vs-ceiling",
    ]);
  });
});

describe("orderFeatures", () => {
  it("puts governing rules before the risk floor, and entries before management", () => {
    const groups = orderFeatures([
      feature("trail", ["Trailing Stop"]),
      feature("entry", ["Entry Logic"]),
      feature("charter", ["Always-On"]),
      feature("lock", ["Drawdown Control"]),
    ]);
    expect(groups.map((g) => g.items.map((f) => f.id))).toEqual([
      ["charter"],
      ["lock"],
      ["entry"],
      ["trail"],
    ]);
  });

  it("sorts by rating inside a band, and prefers code over spec on a tie", () => {
    const groups = orderFeatures([
      feature("spec-tie", ["Risk Control"], { rating: 4, kind: "spec", code: "" }),
      feature("low", ["Risk Control"], { rating: 1 }),
      feature("code-tie", ["Risk Control"], { rating: 4 }),
    ]);
    expect(groups[0].items.map((f) => f.id)).toEqual(["code-tie", "spec-tie", "low"]);
  });

  it("keeps untagged features rather than dropping them, in a band of their own", () => {
    const groups = orderFeatures([feature("orphan", ["Something New"])]);
    expect(groups).toHaveLength(1);
    expect(groups[0].items.map((f) => f.id)).toEqual(["orphan"]);
  });

  it("returns no empty bands", () => {
    const groups = orderFeatures([feature("entry", ["Entry Logic"])]);
    expect(groups.every((g) => g.items.length > 0)).toBe(true);
  });
});

describe("buildPrompt", () => {
  it("states contradictions before any code", () => {
    const md = buildPrompt({
      goal: "",
      features: [feature("sizer", ["Martingale"]), feature("floor", ["Drawdown Control"])],
      bots: [],
      ideas: [],
    });
    const warning = md.indexOf("Resolve these before writing any code");
    const code = md.indexOf("```mql4");
    expect(warning).toBeGreaterThan(-1);
    expect(code).toBeGreaterThan(-1);
    expect(warning).toBeLessThan(code);
  });

  it("omits the contradiction section entirely when there are none", () => {
    const md = buildPrompt({ goal: "", features: [feature("entry", ["Entry Logic"])], bots: [], ideas: [] });
    expect(md).not.toContain("Resolve these before writing any code");
  });

  it("fences code in the feature's own language and leaves spec features unfenced", () => {
    const md = buildPrompt({
      goal: "",
      features: [feature("py", ["Execution"], { lang: "python", code: "print(1)" })],
      bots: [],
      ideas: [],
    });
    expect(md).toContain("```python\nprint(1)\n```");

    const specOnly = buildPrompt({
      goal: "",
      features: [feature("s", ["Execution"], { kind: "spec", code: "", spec: "do the thing" })],
      bots: [],
      ideas: [],
    });
    expect(specOnly).toContain("do the thing");
    expect(specOnly).not.toContain("```");
  });

  it("carries the owner's goal through verbatim", () => {
    const md = buildPrompt({ goal: "XAUUSD only, 0.02 fixed", features: [], bots: [], ideas: [] });
    expect(md).toContain("XAUUSD only, 0.02 fixed");
  });
});

describe("mergeById", () => {
  const seed = (id: string) => ({ id, v: "seed" });
  const edit = (id: string) => ({ id, v: "edited" });

  it("lets a stored edit win over the seed of the same id, in the seed's place", () => {
    const out = mergeById([seed("a"), seed("b")], [edit("b")], []);
    expect(out).toEqual([{ id: "a", v: "seed" }, { id: "b", v: "edited" }]);
  });

  it("appends records that were never seeds", () => {
    const out = mergeById([seed("a")], [edit("own")], []);
    expect(out.map((x) => x.id)).toEqual(["a", "own"]);
  });

  it("keeps a hidden seed hidden", () => {
    expect(mergeById([seed("a"), seed("b")], [], ["a"]).map((x) => x.id)).toEqual(["b"]);
  });

  it("keeps a hidden seed hidden even when an edited copy was stored", () => {
    // Deleting a seed you had already edited has to remove both, or the edit
    // resurrects the record on the next reload.
    expect(mergeById([seed("a")], [edit("a")], ["a"])).toEqual([]);
  });

  it("never duplicates a record", () => {
    const out = mergeById([seed("a")], [edit("a")], []);
    expect(out).toHaveLength(1);
  });
});
