import { describe, expect, it } from "vitest";
import { BENCHMARKS, benchmarkBlock, echoesBenchmark } from "./benchmarks";

describe("a read that copied a benchmark", () => {
  it("is caught when it is the benchmark word for word — the first live read did exactly this", () => {
    const [electric] = BENCHMARKS;
    expect(echoesBenchmark(electric)).toBe("ELECTRIC NATURE");
  });

  it("is caught on the name alone, the description alone, or three shared traits", () => {
    expect(echoesBenchmark({ name: "Neon Dreams" })).toBe("NEON DREAMS");
    expect(echoesBenchmark({ description: BENCHMARKS[2].description.split(". ").slice(0, 3).join(". ") })).toBe("DREAMSCAPE");
    expect(echoesBenchmark({ traits: ["Glossy reflective highlights", "Deep atmospheric shadows", "Vibrant neon color grading", "Something new"] })).toBe("NEON DREAMS");
  });

  it("is NOT flagged for writing in the same voice about a different look", () => {
    expect(
      echoesBenchmark({
        name: "STORMGLASS",
        description:
          "A charged, elemental style where cold aqua light and a violet storm glow collide. Water and sky feel alive, sculpted into glassy curves and crisp suspended droplets, while deep night shadows keep everything taut and dramatic. The camera sits low and close to the action, so every frame feels immersive, physical and a little dangerous. It is wild energy held perfectly still.",
        traits: ["Aqua and violet storm palette", "Glass-sharp suspended spray", "Low immersive vantage", "Charged night atmosphere"],
      }),
    ).toBeNull();
  });

  it("allows a single shared phrase — styles can both have deep shadows", () => {
    expect(echoesBenchmark({ traits: ["Deep atmospheric shadows", "Warm tungsten glow", "Soft film grain", "Quiet intimacy"] })).toBeNull();
  });
});

describe("the prompt's benchmark block", () => {
  it("shows all three, with what the reference was", () => {
    const block = benchmarkBlock();
    for (const b of BENCHMARKS) {
      expect(block).toContain(b.name);
      expect(block).toContain(b.reference);
    }
  });
});
