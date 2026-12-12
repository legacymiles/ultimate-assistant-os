import { describe, it, expect } from "vitest";
import { adoptFacts } from "./adopt";

const coerced = {
  id: "cf-1",
  op: "set",
  target: { surface: "person", displayName: "Lantern Test Studio", kind: "business" },
  label: "Address",
  value: "14 Harbour Road",
  kind: "address",
  quote: "its address is 14 Harbour Road",
};

const rawModel = {
  op: "set",
  surface: "profile",
  path: ["Me", "Basics"],
  pack: "",
  label: "Name",
  value: "Joshua",
  valueKind: "text",
  quote: "my name is joshua",
};

describe("adoptFacts", () => {
  it("keeps a fact the hub route already coerced — the bug that emptied the panel", () => {
    const out = adoptFacts([coerced]);
    expect(out).toHaveLength(1);
    expect(out[0].value).toBe("14 Harbour Road");
    expect(out[0].target.surface).toBe("person");
  });

  it("still coerces the PC rung's raw model shape", () => {
    const out = adoptFacts([rawModel]);
    expect(out).toHaveLength(1);
    expect(out[0].value).toBe("Joshua");
    expect(out[0].target).toEqual({ surface: "profile", path: ["Me", "Basics"], pack: "" });
  });

  it("returns nothing for an empty or junk list", () => {
    expect(adoptFacts([])).toEqual([]);
    expect(adoptFacts(null)).toEqual([]);
    expect(adoptFacts("facts")).toEqual([]);
    expect(adoptFacts([null, 3, "x"])).toEqual([]);
  });

  it("drops a coerced fact with no usable target", () => {
    expect(adoptFacts([{ ...coerced, target: { surface: "person" } }])).toHaveLength(0);
    expect(adoptFacts([{ ...coerced, target: { surface: "folder", path: [] } }])).toHaveLength(0);
    expect(adoptFacts([{ ...coerced, target: { surface: "nonsense", path: ["x"] } }])).toHaveLength(0);
  });

  it("drops a coerced fact with no label or no value", () => {
    expect(adoptFacts([{ ...coerced, label: "" }])).toHaveLength(0);
    expect(adoptFacts([{ ...coerced, value: "   " }])).toHaveLength(0);
  });

  it("refuses a credential on the ALREADY-COERCED path too", () => {
    // The route guards its own output, but this path must not be the hole.
    const out = adoptFacts([{ ...coerced, label: "Password", value: "hunter2hunter2" }]);
    expect(out).toHaveLength(0);
  });

  it("gives a fact without an id one, so React keys and undo still work", () => {
    const { id: _drop, ...noId } = coerced;
    expect(adoptFacts([noId])[0].id).toMatch(/^cf-/);
  });

  it("caps a runaway list", () => {
    expect(adoptFacts(Array.from({ length: 50 }, (_, i) => ({ ...coerced, id: `cf-${i}` })))).toHaveLength(20);
  });
});
