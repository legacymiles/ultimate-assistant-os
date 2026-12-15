import { describe, expect, it } from "vitest";
import { DEFAULT_KID, callName, normalizeKid } from "./kid";
import { EMPTY_PROGRESS, levelFor, normalizeProgress, recordStruggle, recordWin } from "./progress";
import { nextUnlock, unlockedBetween } from "./cosmetics";
import { ARCADE, featuredFor, libraryFor } from "./ages";

describe("kid profile", () => {
  it("survives garbage and keeps only known choices", () => {
    expect(normalizeKid(null)).toEqual(DEFAULT_KID);
    const k = normalizeKid({ name: "Leo", photo: "https://evil/x.png", look: { base: "dragon", hat: "crown" }, car: "taxi" });
    expect(k.photo).toBeNull();
    expect(k.look.base).toBe("me");
    expect(k.look.hat).toBe("crown");
    expect(k.car).toBe("taxi");
    expect(callName(k)).toBe("Leo");
    expect(callName(DEFAULT_KID)).toBe("Superstar");
  });
});

describe("progress", () => {
  it("two wins in a row level a game up, three struggles ease it down", () => {
    let p = EMPTY_PROGRESS;
    p = recordWin(p, "race", 3).progress;
    const r = recordWin(p, "race", 2);
    expect(r.levelUp).toBe(true);
    p = r.progress;
    expect(levelFor(p, "race")).toBe(2);
    expect(p.stars).toBe(5);
    p = recordStruggle(recordStruggle(recordStruggle(p, "race"), "race"), "race");
    expect(levelFor(p, "race")).toBe(1);
  });

  it("never goes below level 1 and the parent can lean it", () => {
    let p = EMPTY_PROGRESS;
    for (let i = 0; i < 9; i++) p = recordStruggle(p, "memory");
    expect(levelFor(p, "memory")).toBe(1);
    expect(levelFor(p, "memory", "harder")).toBe(3);
    expect(levelFor(p, "memory", "easier")).toBe(1);
  });

  it("every third win earns a sticker", () => {
    let p = EMPTY_PROGRESS;
    const got: (string | null)[] = [];
    for (let i = 0; i < 6; i++) {
      const r = recordWin(p, i % 2 ? "a" : "b", 1);
      got.push(r.sticker);
      p = r.progress;
    }
    expect(got.filter(Boolean)).toHaveLength(2);
    expect(p.stickers).toHaveLength(2);
  });

  it("normalizes a broken blob", () => {
    expect(normalizeProgress("x")).toEqual(EMPTY_PROGRESS);
    expect(normalizeProgress({ stars: -3, games: { race: { level: 99 } } }).games.race.level).toBe(10);
  });
});

describe("unlocks", () => {
  it("names what opened and what is next", () => {
    expect(unlockedBetween(0, 3).map((u) => u.item.id)).toContain("fire-truck");
    expect(nextUnlock(0)?.item.stars).toBeGreaterThan(0);
  });
});

describe("age shelves", () => {
  it("every age has a star game first and every game is on a shelf", () => {
    expect(featuredFor("baby").id).toBe("balloons");
    expect(featuredFor("toddler").id).toBe("race");
    expect(featuredFor("kid").id).toBe("race");
    for (const g of ARCADE) expect(g.ages.length).toBeGreaterThan(0);
    expect(libraryFor("baby").some((g) => g.id === "messages")).toBe(true);
    expect(libraryFor("baby").some((g) => g.id === "faces")).toBe(true);
    expect(libraryFor("toddler").some((g) => g.id === "faces")).toBe(true);
    expect(libraryFor("kid").some((g) => g.id === "faces")).toBe(true);
  });
});
