import { describe, expect, it } from "vitest";
import { hueOfHex, hueOfId, HOUSE_HUE, roomHue } from "./room";

describe("the room's colour", () => {
  it("reads a hue off a hex colour", () => {
    expect(hueOfHex("#ff0000")).toBeCloseTo(0, 1);
    expect(hueOfHex("#00ff00")).toBeCloseTo(120, 1);
    expect(hueOfHex("#0000ff")).toBeCloseTo(240, 1);
    expect(hueOfHex("4a90d9")).toBeGreaterThan(190);
  });

  it("refuses to call a grey a colour", () => {
    // The trap this exists for: a black-and-white style measured as #1a1a1a
    // would otherwise report hue 0 and paint the whole room red.
    expect(hueOfHex("#1a1a1a")).toBeNull();
    expect(hueOfHex("#ffffff")).toBeNull();
    expect(hueOfHex("#808080")).toBeNull();
    expect(hueOfHex("not a colour")).toBeNull();
  });

  it("gives a style with no picture a hue of its own anyway", () => {
    const a = roomHue({ id: "direct-flash" });
    const b = roomHue({ id: "tungsten-noir" });
    expect(a).not.toBe(b);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(360);
    expect(hueOfId("direct-flash")).toBe(a);
  });

  it("prefers a real measured colour to the id", () => {
    const hue = roomHue({ id: "anything", examples: [{ tint: "#00ff00" }] });
    expect(hue).toBeCloseTo(120, 0);
  });

  it("skips a grey example and keeps looking", () => {
    const hue = roomHue({ id: "x", examples: [{ tint: "#101010" }, { tint: "#0000ff" }] });
    expect(hue).toBeCloseTo(240, 0);
  });

  it("knows what the house hue is", () => {
    expect(HOUSE_HUE).toBe(75);
  });
});
