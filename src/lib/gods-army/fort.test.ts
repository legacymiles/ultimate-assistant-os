import { describe, expect, it } from "vitest";
import { ceilingAt, createMatch, floorAt, stepMatch, you, type Input, type MatchState } from "./engine";
import { baseOf, gameMap } from "./maps";
import { levelPath } from "./bots";

// Fort Zion is the first map with floors above floors: stairs, an upper
// gallery, catwalks, a tunnel. These walk a real fighter through the sim,
// so a step too tall or a ceiling too low fails here, not in a match.

const map = gameMap("fort");

function fortMatch(fighterId = "bigfoot"): MatchState {
  const s = createMatch({
    seed: "fort",
    modeId: "t3v3",
    mapId: "fort",
    you: { name: "You", fighterId },
    others: [
      { name: "Ally", fighterId: "bear" },
      { name: "Foe", fighterId: "tiger" },
    ],
  });
  // Past the countdown, everyone else out of the way.
  const dt = 1 / 60;
  for (let i = 0; i < 3.2 * 60; i++) stepMatch(s, dt, {});
  for (const a of s.actors) if (a.id !== s.youId) a.pos = { x: 40, z: 40 * (a.team ? 1 : -1) };
  return s;
}

/** Walk `you` through the points in order; return the highest it stood and where it ended. */
function walk(s: MatchState, points: { x: number; z: number }[], seconds = 30) {
  const me = you(s);
  const dt = 1 / 60;
  let k = 0;
  let top = me.y;
  for (let i = 0; i < seconds * 60 && k < points.length; i++) {
    const p = points[k];
    const dx = p.x - me.pos.x;
    const dz = p.z - me.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) {
      k += 1;
      continue;
    }
    const input: Input = { mx: dx / d, mz: dz / d, aim: Math.atan2(dx, dz), fire: false, ability: false };
    me.shieldUntil = 0;
    me.hp = me.maxHp;
    stepMatch(s, dt, { you: input });
    top = Math.max(top, me.y);
  }
  return { reached: k >= points.length, top, at: { ...me.pos }, y: me.y };
}

describe("Fort Zion", () => {
  it("climbs every staircase to the level it promises, tallest fighter included", () => {
    for (const stair of map.stairs ?? []) {
      const s = fortMatch("bigfoot");
      const me = you(s);
      me.pos = { ...stair.path[0] };
      me.y = 0;
      const r = walk(s, stair.path);
      expect(r.reached, `stair to ${stair.y} from ${JSON.stringify(stair.path[0])}`).toBe(true);
      expect(r.y).toBeCloseTo(stair.y, 1);
    }
  });

  it("walks back down the same stairs", () => {
    const stair = map.stairs![0];
    const s = fortMatch("werewolf");
    const me = you(s);
    me.pos = { ...stair.path[stair.path.length - 1] };
    me.y = stair.y;
    const r = walk(s, [...stair.path].reverse());
    expect(r.reached, JSON.stringify(r)).toBe(true);
    // Let it land off the last step.
    for (let i = 0; i < 30; i++) stepMatch(s, 1 / 60, {});
    expect(me.y).toBeLessThan(0.05);
  });

  it("lets the tallest fighter run the length of a tunnel underneath its roof", () => {
    const s = fortMatch("bigfoot");
    const me = you(s);
    me.pos = { x: -22, z: -16 };
    const r = walk(s, [{ x: -22, z: 16 }]);
    expect(r.reached).toBe(true);
    expect(r.top).toBeLessThan(0.5);
    // And the roof is really over it.
    expect(ceilingAt(-22, 0, 3, map.blocks)).toBeCloseTo(3.8, 1);
  });

  it("stops a jump at the ceiling instead of passing through the upper floor", () => {
    const s = fortMatch("gnome");
    const me = you(s);
    me.pos = { x: -5, z: 0.5 };
    const dt = 1 / 60;
    let top = 0;
    for (let i = 0; i < 90; i++) {
      stepMatch(s, dt, { you: { mx: 0, mz: 0, aim: 0, fire: false, ability: false, jump: i === 0 } });
      top = Math.max(top, me.y);
    }
    expect(top).toBeGreaterThan(0.5);
    expect(me.y).toBeLessThan(0.5);
  });

  it("has open floor at every spawn and a ceiling over no spawn", () => {
    for (const team of map.spawns) {
      for (const p of team) {
        expect(floorAt(p.x, p.z, 0, map.blocks)).toBe(0);
        expect(ceilingAt(p.x, p.z, 3, map.blocks)).toBe(Infinity);
      }
    }
  });

  it("gives every raised slab enough headroom over the floor below it for the tallest fighter", () => {
    for (const b of map.blocks) {
      const base = baseOf(b);
      if (base <= 0 || b.kind === "pillar") continue;
      // The highest thing standing under the middle of it.
      const under = Math.max(
        0,
        ...map.blocks
          .filter((o) => o !== b && o.h <= base + 0.01 && Math.abs(b.x - o.x) < o.w / 2 && Math.abs(b.z - o.z) < o.d / 2)
          .map((o) => o.h),
      );
      // Either something stands under it (a wall, a stack) or a fighter fits.
      if (under < base - 0.5) expect(base - under, `slab at ${b.x},${b.z}`).toBeGreaterThanOrEqual(3.4);
    }
  });

  it("sends a bot up the stairs when its target is on the gallery, and down again after", () => {
    const s = fortMatch();
    const bot = s.actors.find((a) => a.id !== s.youId)!;
    const target = you(s);
    bot.pos = { x: 14, z: -10 };
    bot.y = 0;
    target.pos = { x: 0, z: -1 };
    target.y = 4;
    const step = levelPath(bot, target, false, 15, map);
    expect(step).not.toBeNull();
    // To the foot of a flight that arrives at the gallery.
    const feet = (map.stairs ?? []).filter((x) => Math.abs(x.y - 4) < 1).map((x) => x.path[0]);
    expect(feet.some((f) => f.x === step!.x && f.z === step!.z)).toBe(true);
    // A bot already up there with its target below and out of sight heads down.
    bot.pos = { x: 0, z: -1 };
    bot.y = 4;
    target.y = 0;
    target.pos = { x: 20, z: -30 };
    expect(levelPath(bot, target, false, 30, map)).not.toBeNull();
  });
});
