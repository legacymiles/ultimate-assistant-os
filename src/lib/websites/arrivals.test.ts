import { describe, expect, it } from "vitest";
import { arrivals } from "./arrivals";

describe("arrivals", () => {
  it("treats everything on the first look as already known", () => {
    const out = arrivals(null, ["a", "b"], {});
    expect(out.known).toEqual(["a", "b"]);
    expect(out.fresh.size).toBe(0);
  });

  it("marks a later site as new, and keeps it new until the owner touches it", () => {
    const first = arrivals(["a"], ["a", "b"], {});
    expect([...first.fresh]).toEqual(["b"]);
    expect([...arrivals(first.known, ["a", "b"], {}).fresh]).toEqual(["b"]);

    const opened = arrivals(first.known, ["a", "b"], { b: { visits: 1 } });
    expect(opened.fresh.size).toBe(0);
    expect(opened.known).toContain("b");
  });

  it("takes no baseline from an empty library", () => {
    expect(arrivals(null, [], {}).known).toBeNull();
  });
});
