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
import { nameFor, skinFor } from "./vision";
import { CREST, ROSTER, crestOf } from "./roster";
import { HEADS, POSTER_BODIES, headAsset, posterBody } from "./assets";
import { existsSync } from "node:fs";
import { join } from "node:path";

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

// ---------------------------------------------------------------------------
// The host you enlist in — the deploy screen's Angel / Demon switch used to be
// a preview, so picking Demon still spawned you as an angel.
// ---------------------------------------------------------------------------

describe("the host you enlist in", () => {
  it("defaults to the holy host", () => {
    const s = createMatch({ modeId: "t3v3", mapId: "megamart", you: { name: "You", fighterId: "shark" }, others: [] });
    expect(s.youSide).toBe("holy");
    expect(skinFor(0, 0, false, s.youSide)).toBe("holy");
    expect(skinFor(0, 1, false, s.youSide)).toBe("fallen");
  });

  it("draws your own squad as demons and the enemy as angels when you enlist with the fallen", () => {
    const s = createMatch({
      modeId: "t3v3",
      mapId: "megamart",
      you: { name: "You", fighterId: "shark" },
      others: [],
      youSide: "fallen",
    });
    expect(s.youSide).toBe("fallen");
    const you = s.actors.find((a) => a.you)!;
    expect(skinFor(you.team, you.team, false, s.youSide)).toBe("fallen");
    expect(skinFor(you.team, 1 - you.team, false, s.youSide)).toBe("holy");
  });

  it("keeps the two sides opposite whichever host you join", () => {
    for (const side of ["holy", "fallen"] as const) {
      expect(skinFor(0, 0, false, side)).not.toBe(skinFor(0, 1, false, side));
      expect(skinFor(0, 1, false, side)).toBe(skinFor(1, 0, false, side));
    }
  });

  it("renames the Son of the Highest only to the side that sees Him as fallen", () => {
    expect(nameFor("jesus", skinFor(0, 0, false, "holy"))).toBe("Jesus");
    expect(nameFor("jesus", skinFor(0, 0, false, "fallen"))).not.toBe("Jesus");
  });
});

// ---------------------------------------------------------------------------
// Crests — the owner's "the praying mantis does not look like it is shown".
// ---------------------------------------------------------------------------

describe("crests", () => {
  it("gives every fighter on the roster a crest decision", () => {
    for (const r of ROSTER) expect(CREST).toHaveProperty(r.id);
  });

  it("gives the Son of the Highest no animal crest — He has the halo", () => {
    expect(crestOf("jesus")).toBe("none");
  });

  it("names the crest that makes each animal readable", () => {
    expect(crestOf("mantis")).toBe("antennae");
    expect(crestOf("shark")).toBe("fin");
    expect(crestOf("rhino")).toBe("hornNose");
    expect(crestOf("bigfoot")).toBe("tusks");
  });

  it("falls back to none for a fighter nobody has filled in", () => {
    expect(crestOf("not-a-fighter")).toBe("none");
  });

  it("gives every fighter but one a crest, so no two share a silhouette by default", () => {
    const kinds = ROSTER.map((r) => crestOf(r.id)).filter((k) => k !== "none");
    expect(kinds.length).toBe(ROSTER.length - 1);
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});

describe("real heads", () => {
  it("hands back the placement for a fighter that has one made", () => {
    const h = headAsset("mantis");
    expect(h).toBeDefined();
    expect(h?.file).toBe("heads/mantis.glb");
  });

  it("keeps the path relative, because the loader adds the asset root", () => {
    for (const h of Object.values(HEADS)) expect(h.file.startsWith("/")).toBe(false);
  });

  it("gives nothing for a name that is not a fighter", () => {
    expect(headAsset("not-a-fighter")).toBeUndefined();
  });

  it("covers every fighter on the roster", () => {
    // Each head is built from that fighter's own poster, so nobody is left
    // wearing a borrowed animal: a velociraptor once stood in for the mantis,
    // a panda for the bear, a bull for the rhino, a fox for the tiger.
    for (const f of ROSTER) {
      expect(headAsset(f.id), `${f.id} has no head`).toBeDefined();
    }
  });

  it("gates every head, because Hunyuan3D made them all", () => {
    // A gated head is withheld in the EU, the UK and South Korea, where
    // Hunyuan3D's licence does not reach, and the fighter wears its baked-in
    // helmet there instead. Shipping one ungated would be the licence breach.
    for (const [id, h] of Object.entries(HEADS)) {
      expect(h.gated, `${id} is not gated`).toBe(true);
    }
  });

  it("sits every head on a real fighter, at a sane size", () => {
    for (const [id, h] of Object.entries(HEADS)) {
      expect(ROSTER.some((r) => r.id === id)).toBe(true);
      expect(h.tall).toBeGreaterThan(0.08);
      expect(h.tall).toBeLessThan(0.45);
      expect(Math.abs(h.rise)).toBeLessThanOrEqual(2);
      expect(h.turn % 90).toBe(0);
    }
  });
});

describe("poster bodies (the copy at /apps/gods-army/poster)", () => {
  it("gives the bear a whole body on both sides", () => {
    expect(posterBody("bear", "holy")?.file).toBe("fighters/bear/holy.gltf");
    expect(posterBody("bear", "fallen")?.file).toBe("fighters/bear/fallen.gltf");
  });

  it("gives nothing to a fighter not built yet, so it keeps its soldier", () => {
    expect(posterBody("not-a-fighter", "holy")).toBeUndefined();
  });

  it("only lists fighters on the roster", () => {
    for (const id of Object.keys(POSTER_BODIES)) expect(ROSTER.some((f) => f.id === id), id).toBe(true);
  });

  it("ships every file it points at", () => {
    const root = join(process.cwd(), "public/game-studio/assets");
    for (const [id, sides] of Object.entries(POSTER_BODIES)) {
      for (const s of Object.values(sides)) {
        expect(existsSync(join(root, s.file)), `${id} ${s.file}`).toBe(true);
        expect(existsSync(join(root, s.moves)), `${id} ${s.moves}`).toBe(true);
      }
    }
  });
});
