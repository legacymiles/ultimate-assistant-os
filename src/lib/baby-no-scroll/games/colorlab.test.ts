import { describe, expect, it } from "vitest";
import {
  EMPTY_MIX,
  PICTURES,
  TIER_PALE,
  TIER_SHADES,
  TIER_THREE,
  TIER_TWO,
  addDrop,
  bottlesFor,
  boxesOverlap,
  challengeFor,
  challengePool,
  circleBox,
  colorName,
  isMissDrop,
  labLayout,
  matches,
  mixColor,
  mixDistance,
  mixOf,
  nextNeeded,
  reserved,
  starsForDrops,
  targetRegions,
  tolerance,
  toddlerPicture,
  type RGB,
} from "./colorlab";

const hueOf = (c: RGB) => {
  const [r, g, b] = c.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  let h: number;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  return (h * 60 + 360) % 360;
};
const light = (c: RGB) => (Math.max(...c) + Math.min(...c)) / 510;

describe("mixing like paint, not light", () => {
  it("an empty flask has no colour", () => {
    expect(mixColor(EMPTY_MIX)).toBeNull();
  });

  it("red + yellow = orange, yellow + blue = green, red + blue = purple", () => {
    const orange = mixColor(mixOf({ red: 1, yellow: 1 }))!;
    const green = mixColor(mixOf({ yellow: 1, blue: 1 }))!;
    const purple = mixColor(mixOf({ red: 1, blue: 1 }))!;
    expect(hueOf(orange)).toBeGreaterThan(18);
    expect(hueOf(orange)).toBeLessThan(45);
    expect(hueOf(green)).toBeGreaterThan(90);
    expect(hueOf(green)).toBeLessThan(160);
    expect(hueOf(purple)).toBeGreaterThan(260);
    expect(hueOf(purple)).toBeLessThan(320);
  });

  it("proportion matters, not the count", () => {
    expect(mixColor(mixOf({ red: 2, yellow: 2 }))).toEqual(mixColor(mixOf({ red: 1, yellow: 1 })));
  });

  it("more red pulls orange toward red", () => {
    const orange = mixColor(mixOf({ red: 1, yellow: 1 }))!;
    const redder = mixColor(mixOf({ red: 3, yellow: 1 }))!;
    expect(hueOf(redder)).toBeLessThan(hueOf(orange));
  });

  it("all three make a dark brown", () => {
    const brown = mixColor(mixOf({ red: 1, yellow: 1, blue: 1 }))!;
    expect(light(brown)).toBeLessThan(0.35);
  });

  it("white only lightens, and keeps the hue", () => {
    const red = mixColor(mixOf({ red: 1 }))!;
    const pink = mixColor(mixOf({ red: 1, white: 1 }))!;
    const pale = mixColor(mixOf({ red: 1, white: 3 }))!;
    expect(light(pink)).toBeGreaterThan(light(red));
    expect(light(pale)).toBeGreaterThan(light(pink));
    expect(Math.abs(hueOf(pink) - hueOf(red))).toBeLessThan(15);
    expect(mixColor(mixOf({ white: 2 }))![0]).toBeGreaterThan(240);
  });
});

describe("names", () => {
  it("says what a child would say", () => {
    expect(colorName(EMPTY_MIX)).toBe("");
    expect(colorName(mixOf({ red: 1 }))).toBe("red");
    expect(colorName(mixOf({ red: 1, yellow: 1 }))).toBe("orange");
    expect(colorName(mixOf({ red: 3, yellow: 2 }))).toBe("orange");
    expect(colorName(mixOf({ red: 2, yellow: 1 }))).toBe("red orange");
    expect(colorName(mixOf({ yellow: 1, blue: 2 }))).toBe("blue green");
    expect(colorName(mixOf({ red: 1, blue: 1 }))).toBe("purple");
    expect(colorName(mixOf({ red: 1, yellow: 1, blue: 1 }))).toBe("brown");
    expect(colorName(mixOf({ red: 1, white: 1 }))).toBe("pink");
    expect(colorName(mixOf({ blue: 1, white: 2 }))).toBe("light blue");
    expect(colorName(mixOf({ yellow: 1, blue: 1, white: 1 }))).toBe("light green");
    expect(colorName(mixOf({ white: 1 }))).toBe("white");
  });

  it("every challenge is named and the name matches its own mix", () => {
    for (const c of [...TIER_TWO, ...TIER_THREE, ...TIER_SHADES, ...TIER_PALE]) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(colorName(c.recipe)).toBe(c.name);
    }
  });
});

describe("challenges", () => {
  it("progress from two colours to three to shades with white", () => {
    expect(challengePool(1)).toBe(TIER_TWO);
    expect(challengePool(4)).toBe(TIER_THREE);
    expect(challengePool(6).every((c) => c.recipe.white > 0)).toBe(true);
    expect(challengePool(10).length).toBeGreaterThan(challengePool(6).length);
    for (let l = 1; l < 10; l++) expect(tolerance(l + 1)).toBeLessThanOrEqual(tolerance(l));
  });

  it("white is on the shelf before any challenge needs it", () => {
    for (let l = 1; l <= 10; l++) {
      const shelf = bottlesFor("kid", l);
      for (const c of challengePool(l)) {
        for (const p of ["red", "yellow", "blue", "white"] as const) if (c.recipe[p] > 0) expect(shelf).toContain(p);
      }
    }
    expect(bottlesFor("kid", 2)).not.toContain("white");
    expect(bottlesFor("kid", 3)).toContain("white");
    expect(bottlesFor("toddler", 1)).toEqual(["red", "yellow", "blue"]);
  });

  it("matching is by proportion with a tolerance, and stray paint never matches", () => {
    const orange = mixOf({ red: 1, yellow: 1 });
    expect(matches(mixOf({ red: 2, yellow: 2 }), orange, 0.15)).toBe(true);
    expect(matches(mixOf({ red: 3, yellow: 2 }), orange, 0.15)).toBe(true);
    expect(matches(mixOf({ red: 2, yellow: 1 }), orange, 0.15)).toBe(false);
    expect(matches(mixOf({ red: 1 }), orange, 0.15)).toBe(false);
    expect(matches(mixOf({ red: 3, yellow: 3, blue: 1 }), orange, 0.15)).toBe(false);
    expect(matches(EMPTY_MIX, orange, 0.15)).toBe(false);
  });

  it("the recipe itself always matches at every level", () => {
    for (let l = 1; l <= 10; l++) {
      for (const c of challengePool(l)) expect(matches(c.recipe, c.recipe, tolerance(l))).toBe(true);
    }
  });

  it("every challenge is reachable by following the hint", () => {
    for (let l = 1; l <= 10; l++) {
      for (const c of challengePool(l)) {
        let m = EMPTY_MIX;
        let steps = 0;
        while (!matches(m, c.recipe, tolerance(l)) && steps < 20) {
          const nx = nextNeeded(m, c.recipe);
          m = nx === "drain" ? EMPTY_MIX : addDrop(m, nx);
          steps++;
        }
        expect(matches(m, c.recipe, tolerance(l))).toBe(true);
      }
    }
  });

  it("the hint says drain when a stray paint is in", () => {
    expect(nextNeeded(mixOf({ blue: 1 }), mixOf({ red: 1, yellow: 1 }))).toBe("drain");
    expect(nextNeeded(mixOf({ red: 1 }), mixOf({ red: 1, yellow: 1 }))).toBe("yellow");
  });

  it("a drop away from the target is a miss", () => {
    const target = mixOf({ red: 1, yellow: 1 });
    expect(isMissDrop(EMPTY_MIX, mixOf({ red: 1 }), target)).toBe(false);
    expect(isMissDrop(mixOf({ red: 1 }), mixOf({ red: 1, blue: 1 }), target)).toBe(true);
    expect(isMissDrop(mixOf({ red: 1 }), mixOf({ red: 2 }), target)).toBe(false);
    expect(isMissDrop(mixOf({ red: 1, yellow: 1 }), mixOf({ red: 2, yellow: 1 }), target)).toBe(true);
    expect(mixDistance(EMPTY_MIX, target)).toBe(2);
  });

  it("stars by drops used", () => {
    const t = mixOf({ red: 1, yellow: 1 });
    expect(starsForDrops(2, t)).toBe(3);
    expect(starsForDrops(4, t)).toBe(2);
    expect(starsForDrops(9, t)).toBe(1);
  });

  it("picks a challenge from the level's pool", () => {
    const c = challengeFor(4, () => 0.99);
    expect(TIER_THREE).toContain(c);
  });
});

describe("pictures", () => {
  it("each picture has a background and at least five paintable parts", () => {
    for (const p of PICTURES) {
      expect(p.regions[0].bg).toBe(true);
      expect(targetRegions(p).length).toBeGreaterThanOrEqual(5);
      expect(new Set(p.regions.map((r) => r.id)).size).toBe(p.regions.length);
    }
  });

  it("toddlers start on the simpler pictures", () => {
    expect([0, 1]).toContain(toddlerPicture(1));
    expect([0, 1]).toContain(toddlerPicture(3));
    expect([2, 3]).toContain(toddlerPicture(5));
  });
});

describe("layout", () => {
  const SCREENS: [number, number][] = [
    [1024, 768],
    [768, 1024],
    [1280, 800],
    [390, 844],
    [844, 390],
    [360, 640],
    [1366, 1024],
  ];
  for (const [w, h] of SCREENS) {
    for (const k of [3, 4]) {
      it(`${w}x${h} with ${k} bottles: nothing touchable in the reserved squares`, () => {
        const l = labLayout(w, h, k);
        const res = reserved(w, h);
        const touchable = [...l.bottles, circleBox(l.flask), circleBox(l.drain), l.card];
        for (const b of touchable) {
          for (const r of res) expect(boxesOverlap(b, r)).toBe(false);
          expect(b.x).toBeGreaterThanOrEqual(0);
          expect(b.y).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w).toBeLessThanOrEqual(w);
          expect(b.y + b.h).toBeLessThanOrEqual(h);
        }
        // The flask (with its neck) does not sit on the card or the bottles.
        const flaskBox = { x: l.flask.x - l.flask.r, y: l.flask.y - l.flask.r * 1.75, w: l.flask.r * 2, h: l.flask.r * 2.75 };
        expect(boxesOverlap(flaskBox, l.card)).toBe(false);
        for (const b of l.bottles) expect(boxesOverlap(flaskBox, b)).toBe(false);
        expect(boxesOverlap(circleBox(l.drain), l.card)).toBe(false);
        // Big enough to hit.
        expect(l.drain.r * 2).toBeGreaterThanOrEqual(88);
        expect(l.card.w).toBeGreaterThan(140);
      });
    }
  }
});
