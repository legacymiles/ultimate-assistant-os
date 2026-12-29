import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "../presets/library";
import { cutsPerMinute } from "./styles";
import { resolveMix, type MixSpec } from "./mix";
import { interpretTune } from "./tune";

const presets = BUILT_IN_PRESETS;
const rated = presets.map((p) => ({ p, r: cutsPerMinute(p, 120) })).sort((a, b) => a.r - b.r);
const slowest = rated[0].p;
const quickest = rated[rated.length - 1].p;
/** Two styles with genuinely different rates, so "faster" has somewhere to go. */
const pair = (): MixSpec => ({ a: slowest.id, b: quickest.id, blend: 0.5 });
const rateOf = (s: MixSpec) => cutsPerMinute(resolveMix(s, presets)!, 120);

describe("asking for a different pace", () => {
  it("makes a mix quicker by leaning toward the faster of the two", () => {
    const out = interpretTune("make it faster", pair(), presets, 120);
    expect(out.changed).toBe(true);
    expect(rateOf(out.spec)).toBeGreaterThan(rateOf(pair()));
  });

  it("makes a mix calmer by leaning the other way", () => {
    const out = interpretTune("too choppy, let it breathe", pair(), presets, 120);
    expect(out.changed).toBe(true);
    expect(rateOf(out.spec)).toBeLessThan(rateOf(pair()));
  });

  it("moves further for 'a lot' than for 'a bit'", () => {
    const big = interpretTune("way faster", pair(), presets, 120);
    const small = interpretTune("a bit faster", pair(), presets, 120);
    expect(big.spec.blend).toBeGreaterThan(small.spec.blend);
  });

  it("blends in a second style when only one is picked", () => {
    const out = interpretTune("snappier please", { a: slowest.id, b: null, blend: 0 }, presets, 120);
    expect(out.changed).toBe(true);
    expect(out.spec.b).toBeTruthy();
    expect(rateOf(out.spec)).toBeGreaterThan(cutsPerMinute(slowest, 120));
  });

  it("says so rather than pretending when a style is already the quickest", () => {
    const out = interpretTune("faster", { a: quickest.id, b: null, blend: 0 }, presets, 120);
    expect(out.changed).toBe(false);
    expect(out.said).toMatch(/already the quickest/);
  });

  it("says so rather than pretending when a style is already the calmest", () => {
    const out = interpretTune("slower", { a: slowest.id, b: null, blend: 0 }, presets, 120);
    expect(out.changed).toBe(false);
    expect(out.said).toMatch(/already the calmest/);
  });

  it("admits a pace request is pointless when both styles cut at the same rate", () => {
    const twin = { ...presets[0], id: "twin", name: "Twin" };
    const out = interpretTune("faster", { a: presets[0].id, b: "twin", blend: 0.5 }, [...presets, twin], 120);
    expect(out.changed).toBe(false);
    expect(out.said).toMatch(/same rate/);
  });

  it("stops at the end of the slider and says what to do next", () => {
    const out = interpretTune("faster", { a: slowest.id, b: quickest.id, blend: 1 }, presets, 120);
    expect(out.changed).toBe(false);
    expect(out.said).toMatch(/already all .*quickest/s);
  });
});

describe("asking to move the balance", () => {
  it("leans toward the first or the second on request", () => {
    expect(interpretTune("more of the first", pair(), presets, 120).spec.blend).toBeLessThan(0.5);
    expect(interpretTune("more of the second", pair(), presets, 120).spec.blend).toBeGreaterThan(0.5);
  });

  it("takes a style by name, and understands 'less' of it", () => {
    const more = interpretTune(`more ${quickest.name}`, pair(), presets, 120);
    expect(more.spec.blend).toBeGreaterThan(0.5);
    const less = interpretTune(`less ${quickest.name}`, pair(), presets, 120);
    expect(less.spec.blend).toBeLessThan(0.5);
  });

  it("takes an exact percentage, read against the style it names", () => {
    const out = interpretTune(`make it 70% ${slowest.name}`, pair(), presets, 120);
    expect(out.changed).toBe(true);
    // 70% of the FIRST style is a blend of 0.30 toward the second.
    expect(out.spec.blend).toBeCloseTo(0.3, 2);
  });

  it("splits it evenly", () => {
    const out = interpretTune("make it half and half", { a: slowest.id, b: quickest.id, blend: 0.9 }, presets, 120);
    expect(out.spec.blend).toBe(0.5);
  });

  it("swaps the two over, keeping the same edit", () => {
    const out = interpretTune("swap them", { a: slowest.id, b: quickest.id, blend: 0.3 }, presets, 120);
    expect(out.spec.a).toBe(quickest.id);
    expect(out.spec.b).toBe(slowest.id);
    // Same edit, said the other way round: 30% toward B is 70% toward A.
    expect(out.spec.blend).toBeCloseTo(0.7, 5);
  });

  it("drops one of the two when asked", () => {
    const dropB = interpretTune("just the first one", pair(), presets, 120);
    expect(dropB.spec.b).toBeNull();
    expect(dropB.spec.a).toBe(slowest.id);
    const dropA = interpretTune("only the second", pair(), presets, 120);
    expect(dropA.spec.b).toBeNull();
    expect(dropA.spec.a).toBe(quickest.id);
  });

  it("mixes in a style named by someone who only picked one", () => {
    const out = interpretTune(`mix in ${quickest.name}`, { a: slowest.id, b: null, blend: 0 }, presets, 120);
    expect(out.spec.b).toBe(quickest.id);
    expect(out.spec.blend).toBe(0.5);
  });

  it("explains instead of failing when there is nothing to slide between", () => {
    const out = interpretTune("half and half", { a: slowest.id, b: null, blend: 0 }, presets, 120);
    expect(out.changed).toBe(false);
    expect(out.said).toMatch(/nothing to slide between/);
  });
});

describe("what it will not do", () => {
  it("never invents a style that is not in the library", () => {
    const out = interpretTune("make it more like a Hype Williams video", pair(), presets, 120);
    const ids = presets.map((p) => p.id);
    expect(ids).toContain(out.spec.a);
    if (out.spec.b) expect(ids).toContain(out.spec.b);
  });

  it("never silently does nothing — it says what it can change", () => {
    const out = interpretTune("asdfgh", pair(), presets, 120);
    expect(out.changed).toBe(false);
    expect(out.said).toMatch(/could not tell what to change/);
    expect(out.said).toMatch(/quicker or calmer/);
    expect(out.spec).toEqual(pair());
  });

  it("keeps the blend inside the slider whatever is asked", () => {
    for (const text of ["way way way faster", "far more of the second", "300%", "0%"]) {
      for (const start of [0, 0.5, 1]) {
        const out = interpretTune(text, { a: slowest.id, b: quickest.id, blend: start }, presets, 120);
        expect(out.spec.blend).toBeGreaterThanOrEqual(0);
        expect(out.spec.blend).toBeLessThanOrEqual(1);
      }
    }
  });

  it("always returns a spec the picker can resolve", () => {
    for (const text of ["faster", "slower", "swap them", "just the first", "60% of the second", "nonsense"]) {
      const out = interpretTune(text, pair(), presets, 120);
      expect(resolveMix(out.spec, presets)).not.toBeNull();
    }
  });

  it("says so when the chosen style has gone from the library", () => {
    const out = interpretTune("faster", { a: "deleted-style", b: null, blend: 0 }, presets, 120);
    expect(out.changed).toBe(false);
    expect(out.said).toMatch(/no longer in the library/);
  });
});

describe("asking for an effect by name", () => {
  const one: MixSpec = { a: "velvet-suspension", b: null, blend: 0 };
  it("brings in a style that is built on it", () => {
    const out = interpretTune("add smoke", one, presets, 100);
    expect(out.changed).toBe(true);
    const got = resolveMix(out.spec, presets)!.vfxStyle!.recipe;
    expect([...got.steps.map((s) => s.technique), ...got.joins]).toContain("smoke-pass");
    // Lightning is in no built-in style, so it points to where it can be added instead of guessing.
    expect(interpretTune("I want lightning on me", one, presets, 100)).toMatchObject({ changed: false, said: expect.stringMatching(/Director/) });
  });
  it("says so when the style already has it, or when the person wants it gone", () => {
    expect(interpretTune("more silk", one, presets, 100)).toMatchObject({ changed: false, spec: one });
    expect(interpretTune("no lightning please", one, presets, 100).said).toMatch(/main chat/);
  });
});
