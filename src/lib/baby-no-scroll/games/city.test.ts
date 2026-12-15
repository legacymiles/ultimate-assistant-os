import { describe, expect, it } from "vitest";
import {
  E,
  N,
  S,
  W,
  cellKey,
  cityLevel,
  countBuildings,
  dropTarget,
  hasRoadLoop,
  isoLayout,
  largestRoad,
  newQueue,
  nextRoadStep,
  noteMilestones,
  parseCity,
  pickWish,
  pumpMilestones,
  roadMask,
  roadShape,
  serializeCity,
  structuralMilestones,
  suggestCell,
  toGrid,
  toScreen,
  TOP_CLEAR,
  type Cells,
  type PieceKind,
} from "./city";

function city(list: [number, number, PieceKind][]): Cells {
  return new Map(list.map(([x, y, k]) => [cellKey(x, y), k]));
}
const roads = (list: [number, number][]) => city(list.map(([x, y]) => [x, y, "road"]));

describe("levels", () => {
  it("starts with six kinds on a small island and grows", () => {
    expect(cityLevel(1).kinds).toHaveLength(6);
    expect(cityLevel(1).kinds[0]).toBe("road");
    expect(cityLevel(1).size).toBe(5);
    expect(cityLevel(5).kinds).toHaveLength(10);
    expect(cityLevel(10).size).toBe(9);
    expect(cityLevel(3).wishes).toBe(false);
    expect(cityLevel(4).wishes).toBe(true);
  });
  it("never shrinks as the level rises, and clamps silly input", () => {
    for (let l = 2; l <= 10; l++) {
      expect(cityLevel(l).size).toBeGreaterThanOrEqual(cityLevel(l - 1).size);
      expect(cityLevel(l).kinds.length).toBeGreaterThanOrEqual(cityLevel(l - 1).kinds.length);
    }
    expect(cityLevel(0).level).toBe(1);
    expect(cityLevel(99).level).toBe(10);
    expect(cityLevel(Number.NaN).level).toBe(1);
  });
});

describe("road autotile", () => {
  it("joins neighbours by itself", () => {
    const c = roads([
      [1, 1],
      [2, 1],
      [1, 2],
    ]);
    expect(roadMask(c, 1, 1)).toBe(E | S);
    expect(roadShape(roadMask(c, 1, 1))).toBe("corner");
    expect(roadShape(roadMask(c, 2, 1))).toBe("end");
  });
  it("names every shape", () => {
    expect(roadShape(0)).toBe("dot");
    expect(roadShape(N | S)).toBe("straight");
    expect(roadShape(E | W)).toBe("straight");
    expect(roadShape(N | E)).toBe("corner");
    expect(roadShape(N | E | S)).toBe("tee");
    expect(roadShape(N | E | S | W)).toBe("cross");
  });
  it("ignores buildings next to a road", () => {
    const c = city([
      [1, 1, "road"],
      [2, 1, "house"],
    ]);
    expect(roadMask(c, 1, 1)).toBe(0);
  });
});

describe("cars follow the road graph", () => {
  const line = roads([
    [0, 0],
    [1, 0],
    [2, 0],
  ]);
  it("keeps going forward", () => {
    expect(nextRoadStep(line, { x: 1, y: 0 }, { x: 0, y: 0 }, 0.5)).toEqual({ x: 2, y: 0 });
  });
  it("turns back only at a dead end", () => {
    expect(nextRoadStep(line, { x: 2, y: 0 }, { x: 1, y: 0 }, 0.9)).toEqual({ x: 1, y: 0 });
  });
  it("has nowhere to go on a lone tile", () => {
    expect(nextRoadStep(roads([[3, 3]]), { x: 3, y: 3 }, null, 0.2)).toBeNull();
  });
  it("picks any branch at a crossing but never the way it came", () => {
    const cross = roads([
      [1, 1],
      [1, 0],
      [2, 1],
      [1, 2],
      [0, 1],
    ]);
    const seen = new Set<string>();
    for (let r = 0; r < 1; r += 0.05) {
      const n = nextRoadStep(cross, { x: 1, y: 1 }, { x: 0, y: 1 }, r);
      expect(n).not.toBeNull();
      if (n) seen.add(cellKey(n.x, n.y));
    }
    expect(seen.has(cellKey(0, 1))).toBe(false);
    expect(seen.size).toBe(3);
  });
});

describe("loops and counts", () => {
  it("finds a loop only when the road closes", () => {
    const u = roads([
      [0, 0],
      [1, 0],
      [2, 0],
      [2, 1],
      [2, 2],
      [1, 2],
      [0, 2],
      [0, 1],
    ]);
    expect(hasRoadLoop(u)).toBe(true);
    u.delete(cellKey(0, 1));
    expect(hasRoadLoop(u)).toBe(false);
    expect(largestRoad(u)).toBe(7);
  });
  it("counts buildings, not trees", () => {
    const c = city([
      [0, 0, "house"],
      [1, 0, "tree"],
      [2, 0, "school"],
      [3, 0, "pond"],
    ]);
    expect(countBuildings(c)).toBe(2);
  });
});

describe("milestones", () => {
  it("reads the city", () => {
    const c = city([
      [0, 0, "road"],
      [1, 0, "road"],
      [2, 0, "road"],
      [0, 1, "house"],
      [1, 1, "house"],
      [2, 1, "shop"],
      [3, 1, "house"],
      [4, 1, "house"],
    ]);
    const m = structuralMilestones(c);
    expect(m).toContain("road");
    expect(m).toContain("b5");
    expect(m).not.toContain("b10");
    expect(m).not.toContain("loop");
  });
  it("keeps counting past ten in fives", () => {
    const list: [number, number, PieceKind][] = [];
    for (let i = 0; i < 21; i++) list.push([i % 7, Math.floor(i / 7), "house"]);
    const m = structuralMilestones(city(list));
    expect(m).toEqual(expect.arrayContaining(["b5", "b10", "b15", "b20"]));
    expect(m).not.toContain("b25");
  });
  it("spaces cheers at least 20 s apart and never repeats one", () => {
    let q = newQueue();
    q = noteMilestones(q, ["road"]);
    let r = pumpMilestones(q, 5);
    expect(r.fire).toBe("road");
    q = noteMilestones(r.q, ["loop", "road"]);
    r = pumpMilestones(q, 15);
    expect(r.fire).toBeNull();
    r = pumpMilestones(r.q, 25.5);
    expect(r.fire).toBe("loop");
    expect(noteMilestones(r.q, ["road", "loop"])).toBe(r.q);
  });
  it("does not cheer for a loaded city", () => {
    const q = noteMilestones(newQueue(), ["road", "b5"], true);
    expect(q.done).toEqual(["road", "b5"]);
    expect(pumpMilestones(q, 100).fire).toBeNull();
  });
  it("lets old news go: at most two waiting", () => {
    const q = noteMilestones(newQueue(), ["a", "b", "c", "d"]);
    expect(q.pending).toEqual(["c", "d"]);
  });
});

describe("dropping", () => {
  const empty: Cells = new Map();
  it("snaps to the tile under the finger", () => {
    expect(dropTarget(empty, 5, 2.4, 3.6)).toEqual({ kind: "cell", x: 2, y: 3 });
  });
  it("snaps a sloppy drop just off the edge back on", () => {
    expect(dropTarget(empty, 5, -0.3, 2.5)).toEqual({ kind: "cell", x: 0, y: 2 });
  });
  it("is off the island well past the edge", () => {
    expect(dropTarget(empty, 5, 6.2, 2)).toEqual({ kind: "off" });
  });
  it("slides to a free neighbour when the tile is taken", () => {
    const c = city([[2, 2, "house"]]);
    const r = dropTarget(c, 5, 2.5, 2.5);
    expect(r.kind).toBe("cell");
    if (r.kind === "cell") expect(cellKey(r.x, r.y)).not.toBe(cellKey(2, 2));
  });
  it("can drop back on the tile it came from", () => {
    const c = city([[2, 2, "house"]]);
    expect(dropTarget(c, 5, 2.5, 2.5, cellKey(2, 2))).toEqual({ kind: "cell", x: 2, y: 2 });
  });
  it("bounces when everything near is full", () => {
    const full: Cells = new Map();
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) full.set(cellKey(x, y), "tree");
    expect(dropTarget(full, 3, 1.5, 1.5)).toEqual({ kind: "bounce" });
  });
  it("suggests extending a road", () => {
    const c = roads([
      [0, 0],
      [1, 0],
    ]);
    const s = suggestCell(c, 5, "road");
    expect(s).not.toBeNull();
    if (s) expect(roadMask(c, s.x, s.y)).not.toBe(0);
  });
});

describe("projection", () => {
  it("round-trips", () => {
    const L = isoLayout(1024, 768, 7, 640);
    const p = toScreen(L, 3.25, 1.75);
    const g = toGrid(L, p.x, p.y);
    expect(g.gx).toBeCloseTo(3.25, 6);
    expect(g.gy).toBeCloseTo(1.75, 6);
  });
  it("keeps the island below the home bubble and above the tray", () => {
    for (const [w, h] of [
      [390, 844],
      [1024, 768],
      [1366, 1024],
      [844, 390],
    ]) {
      for (const size of [5, 9]) {
        const trayTop = h - 128;
        const L = isoLayout(w, h, size, trayTop);
        expect(L.oy).toBeGreaterThanOrEqual(TOP_CLEAR);
        const bottom = toScreen(L, size, size).y;
        expect(bottom).toBeLessThanOrEqual(trayTop);
        expect(toScreen(L, 0, size).x).toBeGreaterThanOrEqual(0);
        expect(toScreen(L, size, 0).x).toBeLessThanOrEqual(w);
      }
    }
  });
});

describe("saving", () => {
  it("round-trips and drops session-only milestones", () => {
    const c = city([
      [1, 2, "house"],
      [3, 4, "road"],
    ]);
    const back = parseCity(serializeCity(c, ["road", "e:rocket"]));
    expect([...back.cells]).toEqual([...c]);
    expect(back.done).toEqual(["road"]);
  });
  it("survives garbage", () => {
    expect(parseCity(null).cells.size).toBe(0);
    expect(parseCity("{nope").cells.size).toBe(0);
    const r = parseCity(JSON.stringify({ cells: [[1, 1, "house"], [2, 2, "castle"], ["a", 1, "tree"], [1.5, 1, "tree"]], done: [3, "b5"] }));
    expect(r.cells.size).toBe(1);
    expect(r.done).toEqual(["b5"]);
  });
});

describe("wishes", () => {
  it("asks for what the town has least of, never a road", () => {
    const c = city([
      [0, 0, "house"],
      [1, 0, "tree"],
    ]);
    const w = pickWish(["road", "house", "tree", "park"], c, 0.5);
    expect(w).toBe("park");
  });
});
