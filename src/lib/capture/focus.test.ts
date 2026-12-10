import { describe, expect, it } from "vitest";
import { coerceFocus, focusFact, focusHint, focusLabel, orderByFocus, type Focus } from "./focus";
import type { CapturedFact } from "./types";

const BIZ: Focus = { id: "p-north", name: "Northside Prints", kind: "business" };

function fact(target: CapturedFact["target"]): CapturedFact {
  return {
    id: "f1",
    label: "Registered address",
    value: "12 Mill Lane",
    op: "set",
    quote: "our registered address is 12 Mill Lane",
    target,
    chosen: true,
  } as CapturedFact;
}

describe("focusFact", () => {
  it("fills in a person with nobody attached", () => {
    const out = focusFact(fact({ surface: "person", displayName: "", kind: "person" }), BIZ);
    expect(out.target).toMatchObject({ surface: "person", profileId: "p-north", displayName: "Northside Prints", kind: "business" });
  });

  it("treats a placeholder name as nobody", () => {
    for (const name of ["someone", "Unknown", "n/a", "the owner", " me "]) {
      const out = focusFact(fact({ surface: "person", displayName: name, kind: "person" }), BIZ);
      expect(out.target).toMatchObject({ profileId: "p-north" });
    }
  });

  // The rule that matters. Filing a child's school under a company because the
  // conversation happened to be about the company is the failure this guards.
  it("never overrides a named person", () => {
    const named = fact({ surface: "person", displayName: "Leo", kind: "person" });
    expect(focusFact(named, BIZ)).toBe(named);
  });

  it("never overrides a person already matched to a profile", () => {
    const matched = fact({ surface: "person", profileId: "p-leo", displayName: "Leo", kind: "person" });
    expect(focusFact(matched, BIZ)).toBe(matched);
  });

  it("never touches the owner's own tree or a folder", () => {
    const tree = fact({ surface: "profile", path: ["Me", "Vehicles"], pack: "" });
    const folder = fact({ surface: "folder", path: ["Receipts"] });
    expect(focusFact(tree, BIZ)).toBe(tree);
    expect(focusFact(folder, BIZ)).toBe(folder);
  });

  it("changes nothing with no focus set", () => {
    const blank = fact({ surface: "person", displayName: "", kind: "person" });
    expect(focusFact(blank, null)).toBe(blank);
  });
});

describe("orderByFocus", () => {
  it("puts the focused profile's rows first and keeps the rest in order", () => {
    const options = [
      { label: "Leo — person" },
      { label: "Northside Prints — business" },
      { label: "Profile › Me › Vehicles" },
      { label: "Folders › Receipts" },
    ];
    expect(orderByFocus(options, BIZ).map((o) => o.label)).toEqual([
      "Northside Prints — business",
      "Leo — person",
      "Profile › Me › Vehicles",
      "Folders › Receipts",
    ]);
  });

  it("leaves the list alone with no focus", () => {
    const options = [{ label: "a" }, { label: "b" }];
    expect(orderByFocus(options, null)).toBe(options);
  });
});

describe("labels", () => {
  it("says Anyone when nothing is focused, and says what that means", () => {
    expect(focusLabel(null)).toBe("Anyone");
    expect(focusHint(null)).toMatch(/works out who/);
  });

  it("spells out that a named person still wins", () => {
    expect(focusLabel(BIZ)).toBe("Northside Prints");
    expect(focusHint(BIZ)).toContain("Anything you name goes to that person instead.");
  });
});

describe("coerceFocus", () => {
  it("accepts a real focus and defaults the kind to person", () => {
    expect(coerceFocus({ id: "x", name: "Acme" })).toEqual({ id: "x", name: "Acme", kind: "person" });
  });

  it("refuses anything without both an id and a name", () => {
    for (const bad of [null, undefined, 7, "x", {}, { id: "x" }, { name: "y" }, { id: "", name: "y" }, { id: "x", name: "  " }]) {
      expect(coerceFocus(bad)).toBeNull();
    }
  });

  it("does not inherit a prototype-polluted kind", () => {
    expect(coerceFocus(JSON.parse('{"id":"x","name":"Acme","__proto__":{"kind":"business"}}'))).toEqual({
      id: "x",
      name: "Acme",
      kind: "person",
    });
  });
});
