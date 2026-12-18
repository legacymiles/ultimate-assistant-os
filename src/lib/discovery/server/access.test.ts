import { describe, expect, it } from "vitest";
import { num, int } from "./access";

// ---------------------------------------------------------------------------
// The null check in `num` is not defensive tidying — it is the fix for four
// empty screens. `url.searchParams.get("lat")` is null when the parameter was
// never sent, `Number(null)` is 0, and 0 is a perfectly finite latitude, so
// every screen answered "0 things within 25 miles" about the Gulf of Guinea.
// ---------------------------------------------------------------------------

describe("num", () => {
  it("falls back when the value was never sent", () => {
    expect(num(null, -90, 90, NaN)).toBeNaN();
    expect(num(undefined, -90, 90, NaN)).toBeNaN();
    expect(num("", -90, 90, NaN)).toBeNaN();
  });

  it("does not clamp a missing value up to the minimum", () => {
    // What a missing price used to do: 0 clamped to 0.5, saved as if reported.
    expect(num(null, 0.5, 9.99, 0)).toBe(0);
  });

  it("reads a real number, including zero", () => {
    expect(num("0", -90, 90, NaN)).toBe(0);
    expect(num(0, -90, 90, NaN)).toBe(0);
    expect(num("39.9612", -90, 90, NaN)).toBeCloseTo(39.9612, 4);
  });

  it("clamps a value that is out of range", () => {
    expect(num("200", -90, 90, 0)).toBe(90);
    expect(num("-200", -90, 90, 0)).toBe(-90);
  });

  it("falls back on something that is not a number at all", () => {
    expect(num("Columbus", -90, 90, 12)).toBe(12);
    expect(num({}, -90, 90, 12)).toBe(12);
  });

  it("int rounds on top of the same rules", () => {
    expect(int(null, 1, 50, 25)).toBe(25);
    expect(int("12.6", 1, 50, 25)).toBe(13);
  });
});
