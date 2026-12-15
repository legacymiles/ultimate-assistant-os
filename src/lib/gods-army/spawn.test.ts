// ---------------------------------------------------------------------------
// Where you come back on after a death.
//
// The old rule picked the pad furthest from the nearest live enemy, which on
// every map is the far corner of your own base: you then ran the length of the
// map before you saw anybody. These hold the new rule to both halves of its
// job — come back near the fighting, but never inside it.
// ---------------------------------------------------------------------------

import { describe, expect, it } from "vitest";
import { createMatch, spawnPad, type Actor, type MatchState } from "./engine";
import { MAPS, gameMap } from "./maps";
import { navPath } from "./nav";

function match(mapId: string): MatchState {
  return createMatch({
    seed: `spawn-${mapId}`,
    modeId: "t4v4",
    mapId,
    you: { name: "You", fighterId: "tiger" },
    others: ["bear", "shark", "gnome", "rhino", "mantis", "penguin", "werewolf"].map((id, i) => ({
      name: `B${i}`,
      fighterId: id,
    })),
  });
}

/** Everyone but you, parked in their own base, out of the way. */
function parkEnemies(s: MatchState, at: { x: number; z: number }) {
  for (const a of s.actors) {
    if (a.you) continue;
    if (a.team === s.actors.find((o) => o.you)!.team) {
      a.alive = false;
      continue;
    }
    a.alive = true;
    a.pos = { x: at.x, z: at.z };
    a.y = 0;
  }
}

describe("respawn pads", () => {
  for (const m of MAPS) {
    it(`${m.id}: comes back on walkable ground you can leave`, () => {
      const s = match(m.id);
      const me = s.actors.find((a) => a.you)!;
      parkEnemies(s, m.spawns[1][0]);
      const pad = spawnPad(s, me, m);
      // Reachable both ways: a pad you cannot walk off is a trap.
      expect(navPath(m, pad, m.spawns[0][0])).not.toBeNull();
      expect(navPath(m, pad, m.spawns[1][0])).not.toBeNull();
      expect(Math.abs(pad.x)).toBeLessThan(m.size / 2);
      expect(Math.abs(pad.z)).toBeLessThan(m.size / 2);
    });

    it(`${m.id}: with the enemy at home, you come back ahead of your own base`, () => {
      const s = match(m.id);
      const me = s.actors.find((a) => a.you)!;
      const home = m.spawns[1][0];
      parkEnemies(s, home);
      const pad = spawnPad(s, me, m);
      const toFight = Math.hypot(pad.x - home.x, pad.z - home.z);
      // The furthest base pad is what the old rule always chose.
      const worst = Math.max(...m.spawns[0].map((p) => Math.hypot(p.x - home.x, p.z - home.z)));
      expect(toFight).toBeLessThan(worst);
    });

    it(`${m.id}: never on top of a live enemy`, () => {
      const s = match(m.id);
      const me = s.actors.find((a) => a.you)!;
      const foes = s.actors.filter((a) => !a.you && a.team !== me.team);
      // Scatter the enemy over the middle of the map, where the push pads are.
      const mid = (k: number) => ({ x: Math.cos(k) * m.size * 0.16, z: Math.sin(k) * m.size * 0.16 });
      foes.forEach((a: Actor, i: number) => {
        a.alive = true;
        a.pos = mid((i / foes.length) * Math.PI * 2);
        a.y = 0;
      });
      const pad = spawnPad(s, me, m);
      for (const f of foes) expect(Math.hypot(pad.x - f.pos.x, pad.z - f.pos.z)).toBeGreaterThan(8);
    });
  }

  it("falls back to the far pad when the whole map is covered", () => {
    const m = gameMap("alley");
    const s = match("alley");
    const me = s.actors.find((a) => a.you)!;
    const foes = s.actors.filter((a) => !a.you && a.team !== me.team);
    // One enemy on each of your own base pads: nothing is safe anywhere.
    foes.forEach((a: Actor, i: number) => {
      a.alive = true;
      a.pos = { ...m.spawns[0][i % m.spawns[0].length] };
      a.y = 0;
    });
    const pad = spawnPad(s, me, m);
    // It still answers, and it answers with the roomiest pad it has.
    const near = Math.min(...foes.map((f) => Math.hypot(pad.x - f.pos.x, pad.z - f.pos.z)));
    for (const p of m.spawns[0]) {
      const alt = Math.min(...foes.map((f) => Math.hypot(p.x - f.pos.x, p.z - f.pos.z)));
      expect(near).toBeGreaterThanOrEqual(alt - 1e-6);
    }
  });
});
