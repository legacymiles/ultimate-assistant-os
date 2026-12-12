import { describe, it, expect } from "vitest";
import {
  factsFrom,
  factsToWrite,
  homeLabel,
  homesFor,
  isLive,
  placementLine,
  placementsFor,
  primaryHome,
  saveCount,
  toggleHome,
} from "./destinations";
import type { CapturedFact, CaptureTarget } from "../capture/types";
import { emptyRecordNames } from "../interview/coverage";

function fact(over: Partial<CapturedFact> = {}): CapturedFact {
  return {
    id: "f1",
    op: "set",
    target: { surface: "profile", path: ["Me", "Basics"], pack: "" },
    label: "Name",
    value: "Joshua",
    kind: "text",
    quote: "my name is joshua",
    verdict: "new",
    chosen: true,
    ...over,
  } as CapturedFact;
}

const person = (kind: "person" | "business", displayName = "Honey Suite Studios"): CaptureTarget => ({
  surface: "person",
  displayName,
  kind,
});

describe("homeLabel", () => {
  it("names the app the thing actually lives in", () => {
    expect(homeLabel("profile", ["Me", "Basics"])).toBe("Your record › Me › Basics");
    expect(homeLabel("person", ["Maya"])).toBe("Profiles › Maya");
    expect(homeLabel("folder", ["Money"])).toBe("Folders › Money");
  });
});

describe("primaryHome", () => {
  it("is always on and always marked primary", () => {
    const h = primaryHome({ surface: "profile", path: ["Me"], pack: "" });
    expect(h.on).toBe(true);
    expect(h.primary).toBe(true);
  });

  it("says whether a person is new or already on the board", () => {
    expect(primaryHome(person("person", "Maya")).why).toMatch(/new profile/i);
    const matched: CaptureTarget = { surface: "person", displayName: "Maya", kind: "person", profileId: "p1" };
    expect(primaryHome(matched).why).toMatch(/already/i);
  });
});

describe("homesFor", () => {
  it("offers the primary home first, and only it is ticked", () => {
    const homes = homesFor(fact({ target: person("business"), label: "Address", value: "12 Mill St" }));
    expect(homes[0].primary).toBe(true);
    expect(homes.filter((h) => h.on)).toHaveLength(1);
    expect(homes.length).toBeGreaterThan(1);
  });

  it("sends a business's contact details to the Business folder as well", () => {
    const homes = homesFor(fact({ target: person("business"), label: "Address", value: "12 Mill St" }));
    expect(homes.map((h) => h.label)).toContain("Folders › Business › Honey Suite Studios");
  });

  it("does not send a PERSON's address to the Business folder", () => {
    const homes = homesFor(fact({ target: person("person", "Maya"), label: "Address", value: "12 Mill St" }));
    expect(homes.map((h) => h.label).join(" ")).not.toMatch(/Business/);
  });

  it("offers Money for anything with a renewal or a cost", () => {
    const homes = homesFor(fact({ label: "Renewal date", value: "2027-03-01" }));
    expect(homes.map((h) => h.path.join("/"))).toContain("Money");
  });

  it("offers Legal & Docs for a registration or a policy", () => {
    const homes = homesFor(fact({ label: "Insurance policy", value: "ABC-123" }));
    expect(homes.map((h) => h.path.join("/"))).toContain("Legal & Docs");
  });

  it("never offers a duplicate of the primary home", () => {
    // Primary IS the Money folder; the money rule must not add it twice.
    const homes = homesFor(fact({ target: { surface: "folder", path: ["Money"] }, label: "Price", value: "$9" }));
    const ids = homes.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("says when a suggested folder already exists rather than offering to create it", () => {
    const names = { ...emptyRecordNames(), paths: ["Money"] };
    const homes = homesFor(fact({ label: "Price", value: "$9" }), names);
    const moneyHome = homes.find((h) => h.path.join("/") === "Money");
    expect(moneyHome?.why).toMatch(/already exists/i);
    // Still off: existing or not, it is not written without a tick.
    expect(moneyHome?.on).toBe(false);
  });

  it("writes nothing at all when the subject has not been named yet", () => {
    const f = fact({ target: person("business", ""), label: "Address", value: "x" });
    const homes = homesFor(f);
    // Never a blank path segment — that is what creates a nameless profile.
    expect(homes.every((h) => h.path.every((seg) => seg.trim().length > 0))).toBe(true);
    // The primary home is shown and explained, but off, so a save is a no-op.
    expect(homes[0].primary).toBe(true);
    expect(homes[0].on).toBe(false);
    expect(homes[0].why).toMatch(/whose this is/i);
    expect(factsFrom(placementsFor([f])[0], f)).toHaveLength(0);
  });
});

describe("toggleHome", () => {
  it("turns a suggestion on, and the primary off", () => {
    let p = placementsFor([fact({ target: person("business"), label: "Address", value: "12 Mill St" })])[0];
    const extra = p.homes.find((h) => !h.primary)!;
    p = toggleHome(p, extra.id);
    expect(p.homes.find((h) => h.id === extra.id)!.on).toBe(true);
    expect(saveCount([p]).homes).toBe(2);

    p = toggleHome(p, p.homes.find((h) => h.primary)!.id);
    expect(p.homes.find((h) => h.primary)!.on).toBe(false);
    expect(saveCount([p]).homes).toBe(1);
  });

  it("leaves a card with nothing ticked as not being saved", () => {
    let p = placementsFor([fact()])[0];
    for (const h of p.homes.filter((x) => x.on)) p = toggleHome(p, h.id);
    expect(isLive(p)).toBe(false);
    expect(placementLine(p)).toMatch(/not being saved/i);
  });
});

describe("factsFrom", () => {
  it("makes one fact per ticked home, with distinct ids", () => {
    const f = fact({ target: person("business"), label: "Address", value: "12 Mill St" });
    let p = placementsFor([f])[0];
    p = toggleHome(p, p.homes.find((h) => !h.primary)!.id);
    const out = factsFrom(p, f);
    expect(out).toHaveLength(2);
    expect(new Set(out.map((x) => x.id)).size).toBe(2);
  });

  it("keeps the person target intact and sends the other copy to a folder", () => {
    const f = fact({ target: person("business"), label: "Address", value: "12 Mill St" });
    let p = placementsFor([f])[0];
    p = toggleHome(p, p.homes.find((h) => !h.primary)!.id);
    const out = factsFrom(p, f);
    expect(out[0].target.surface).toBe("person");
    expect(out[1].target.surface).toBe("folder");
  });

  it("writes nothing for a card with no ticked home", () => {
    const f = fact();
    let p = placementsFor([f])[0];
    for (const h of p.homes.filter((x) => x.on)) p = toggleHome(p, h.id);
    expect(factsFrom(p, f)).toHaveLength(0);
  });

  it("carries the value and label onto every copy, so no home gets a blank", () => {
    const f = fact({ target: person("business"), label: "Website", value: "honeysuite.studio" });
    let p = placementsFor([f])[0];
    for (const h of p.homes) if (!h.on) p = toggleHome(p, h.id);
    for (const out of factsFrom(p, f)) {
      expect(out.value).toBe("honeysuite.studio");
      expect(out.label).toBe("Website");
    }
  });
});

describe("factsToWrite", () => {
  it("skips a placement whose fact has gone missing rather than writing a blank", () => {
    const f = fact();
    const p = placementsFor([f])[0];
    expect(factsToWrite([p], new Map())).toHaveLength(0);
    expect(factsToWrite([p], new Map([[f.id, f]]))).toHaveLength(1);
  });
});

describe("placementLine", () => {
  it("reads as a sentence with two homes", () => {
    const f = fact({ target: person("business"), label: "Address", value: "12 Mill St" });
    let p = placementsFor([f])[0];
    p = toggleHome(p, p.homes.find((h) => !h.primary)!.id);
    expect(placementLine(p)).toBe("Address → Honey Suite Studios and Business › Honey Suite Studios");
  });

  it("reads as a sentence with one home", () => {
    expect(placementLine(placementsFor([fact()])[0])).toBe("Name → Me › Basics");
  });
});

describe("saveCount", () => {
  it("counts facts and homes separately, because one fact can touch three places", () => {
    const a = fact({ id: "a", target: person("business"), label: "Address", value: "12 Mill St" });
    const b = fact({ id: "b", label: "Name", value: "Joshua" });
    let [pa, pb] = placementsFor([a, b]);
    pa = toggleHome(pa, pa.homes.find((h) => !h.primary)!.id);
    expect(saveCount([pa, pb])).toEqual({ facts: 2, homes: 3 });
  });
});
