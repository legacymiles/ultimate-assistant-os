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
  mergePlacements,
  sameAnswer,
  type Placement,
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

describe("mergePlacements — the model re-proposes the same fact every turn", () => {
  const place = (factId: string, label: string, value: string, homeId: string, on = true): Placement => ({
    cardId: factId,
    factId,
    label,
    value,
    kind: "text",
    quote: "",
    homes: [{ id: homeId, kind: "profile", path: ["Home", "Pets"], label: "Your record › Home › Pets", why: "", on, primary: true }],
  });

  it("does not add the same answer twice when only the wording changed", () => {
    const first = place("f1", "Pet", "lucky", "h-pets");
    const second = place("f2", "Cat", "Lucky", "h-pets");
    const out = mergePlacements([first], [second]);
    expect(out).toHaveLength(1);
  });

  it("keeps the newer wording, which is usually the better one", () => {
    const out = mergePlacements([place("f1", "Pet", "lucky", "h-pets")], [place("f2", "Cat", "Lucky", "h-pets")]);
    expect(out[0].value).toBe("Lucky");
    expect(out[0].label).toBe("Cat");
  });

  it("matches on the label alone when the value was corrected", () => {
    const out = mergePlacements([place("f1", "Name", "josh", "h-me")], [place("f2", "Name", "Joshua", "h-me")]);
    expect(out).toHaveLength(1);
    expect(out[0].value).toBe("Joshua");
  });

  it("keeps two genuinely different answers apart", () => {
    const out = mergePlacements([place("f1", "Cat", "Lucky", "h-pets")], [place("f2", "Dog", "Rex", "h-pets")]);
    expect(out).toHaveLength(2);
  });

  it("does not merge the same words aimed at different places", () => {
    const a = place("f1", "Name", "Josh", "h-me");
    const b = place("f2", "Name", "Josh", "h-work");
    b.homes[0].id = "h-work";
    expect(mergePlacements([a], [b])).toHaveLength(2);
  });

  it("carries the owner's ticks across, both on and off", () => {
    const old = place("f1", "Pet", "lucky", "h-pets", false); // they unticked it
    const out = mergePlacements([old], [place("f2", "Cat", "Lucky", "h-pets", true)]);
    expect(out[0].homes[0].on).toBe(false);
  });

  it("adds a new proposal when nothing matches", () => {
    expect(mergePlacements([], [place("f1", "Cat", "Lucky", "h-pets")])).toHaveLength(1);
  });
});

describe("mergePlacements through the real placementsFor path", () => {
  // The unit tests above use hand-made Placements. This one goes through the
  // same call the app makes, because the merge depends on two facts landing on
  // the SAME generated home id — and that is the part a hand-made object
  // cannot prove.
  const fact = (id: string, label: string, value: string, path: string[]) =>
    ({
      id,
      op: "set" as const,
      target: { surface: "profile" as const, path, pack: "" },
      label,
      value,
      kind: "text" as const,
      quote: "",
      verdict: "new" as const,
      chosen: true,
    });

  const names = emptyRecordNames();

  it("treats the same answer from two turns as one card", () => {
    const turn1 = placementsFor([fact("f1", "Pet", "lucky", ["Home", "Pets"])], names);
    const turn2 = placementsFor([fact("f2", "Cat", "Lucky", ["Home", "Pets"])], names);
    expect(turn1[0].homes[0].id).toBe(turn2[0].homes[0].id);
    expect(mergePlacements(turn1, turn2)).toHaveLength(1);
  });

  it("merges a re-proposed name and keeps the later capitalisation", () => {
    const turn1 = placementsFor([fact("f1", "Name", "josh", ["Me", "Basics"])], names);
    const turn2 = placementsFor([fact("f2", "Name", "Josh", ["Me", "Basics"])], names);
    const out = mergePlacements(turn1, turn2);
    expect(out).toHaveLength(1);
    expect(out[0].value).toBe("Josh");
  });

  it("still keeps a genuinely new answer from the same turn", () => {
    const turn1 = placementsFor([fact("f1", "Name", "josh", ["Me", "Basics"])], names);
    const turn2 = placementsFor(
      [fact("f2", "Name", "Josh", ["Me", "Basics"]), fact("f3", "Role", "Logistics driver", ["Me", "Work"])],
      names,
    );
    expect(mergePlacements(turn1, turn2)).toHaveLength(2);
  });
});

describe("a card keeps its identity across a merge", () => {
  // This is the bug that put five cards on screen for three answers: React was
  // keyed on factId, a merge replaces the fact, so the card was torn down and
  // rebuilt — and inside <AnimatePresence> the outgoing node lingered.
  const fact = (id: string, label: string, value: string, path: string[]) =>
    ({ id, op: "set" as const, target: { surface: "profile" as const, path, pack: "" }, label, value, kind: "text" as const, quote: "", verdict: "new" as const, chosen: true });
  const names = emptyRecordNames();

  it("keeps the original cardId but takes the newer fact", () => {
    const turn1 = placementsFor([fact("f1", "Pet", "lucky", ["Home", "Pets"])], names);
    const turn2 = placementsFor([fact("f2", "Cat", "Lucky", ["Home", "Pets"])], names);
    const out = mergePlacements(turn1, turn2);
    expect(out).toHaveLength(1);
    expect(out[0].cardId).toBe(turn1[0].cardId); // the card the owner sees does not move
    expect(out[0].factId).toBe("f2"); // but what gets written is the newer one
    expect(out[0].value).toBe("Lucky");
  });

  it("gives every new card its own id", () => {
    const out = placementsFor(
      [fact("f1", "Name", "Josh", ["Me", "Basics"]), fact("f2", "Pet", "Lucky", ["Home", "Pets"])],
      names,
    );
    expect(new Set(out.map((p) => p.cardId)).size).toBe(2);
  });
});
