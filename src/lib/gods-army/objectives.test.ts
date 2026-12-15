import { describe, expect, it } from "vitest";
import { createMatch, stepMatch, type MatchState } from "./engine";
import { botInputs } from "./bots";
import { MAPS, gameMap } from "./maps";
import {
  CAPTURE_SECONDS,
  FLAG_RETURN_SECONDS,
  createObjectives,
  openGround,
  stepObjectives,
  type ObjActor,
} from "./objectives";

const dt = 1 / 30;
const actor = (id: string, team: number, x: number, z: number): ObjActor => ({ id, team, alive: true, pos: { x, z }, y: 0 });

function run(obj: ReturnType<typeof createObjectives>, actors: ObjActor[], score: number[], from: number, seconds: number) {
  const events: string[] = [];
  let t = from;
  for (let i = 0; i < Math.round(seconds / dt); i += 1) {
    t += dt;
    for (const e of stepObjectives(obj, actors, score, t, dt)) events.push(`${e.text}:${e.team}`);
  }
  return { t, events };
}

describe("objective layout", () => {
  for (const m of MAPS) {
    it(`${m.id}: three zones and two flags on open ground, A on team 0's side`, () => {
      const dom = createObjectives("dom", m);
      expect(dom.zones.map((z) => z.id)).toEqual(["A", "B", "C"]);
      for (const z of dom.zones) expect(openGround(z.x, z.z, 1.2, m.blocks, m.size)).toBe(true);
      const s0 = m.spawns[0][0];
      const dA = Math.hypot(dom.zones[0].x - s0.x, dom.zones[0].z - s0.z);
      const dC = Math.hypot(dom.zones[2].x - s0.x, dom.zones[2].z - s0.z);
      expect(dA).toBeLessThan(dC);
      const ctf = createObjectives("ctf", m);
      expect(ctf.flags).toHaveLength(2);
      for (const f of ctf.flags) expect(openGround(f.home.x, f.home.z, 0.8, m.blocks, m.size)).toBe(true);
      // The two flags are well apart.
      expect(Math.hypot(ctf.flags[0].x - ctf.flags[1].x, ctf.flags[0].z - ctf.flags[1].z)).toBeGreaterThan(m.size * 0.45);
    });
  }
});

describe("Domination", () => {
  it("one fighter takes a neutral zone in CAPTURE_SECONDS, then it scores a point a second", () => {
    const obj = createObjectives("dom", gameMap("megamart"));
    const b = obj.zones[1];
    const score = [0, 0];
    const me = actor("a", 0, b.x, b.z);
    const half = run(obj, [me], score, 0, CAPTURE_SECONDS * 0.9);
    expect(b.owner).toBeNull();
    const done = run(obj, [me], score, half.t, CAPTURE_SECONDS * 0.2);
    expect(b.owner).toBe(0);
    expect(done.events).toContain("B taken:0");
    const before = score[0];
    run(obj, [], score, done.t, 5);
    expect(score[0] - before).toBeGreaterThanOrEqual(4);
    expect(score[1]).toBe(0);
  });

  it("two fighters take it twice as fast; both sides inside means nobody gains", () => {
    const obj = createObjectives("dom", gameMap("zoo"));
    const a = obj.zones[0];
    run(obj, [actor("a", 1, a.x, a.z), actor("b", 1, a.x + 1, a.z)], [0, 0], 0, CAPTURE_SECONDS / 2 + 0.1);
    expect(a.owner).toBe(1);
    const c = obj.zones[2];
    run(obj, [actor("a", 0, c.x, c.z), actor("b", 1, c.x, c.z + 1)], [0, 0], 0, CAPTURE_SECONDS * 2);
    expect(c.owner).toBeNull();
    expect(c.contested).toBe(true);
    expect(c.progress).toBe(0);
  });

  it("taking a held zone back goes through neutral first", () => {
    const obj = createObjectives("dom", gameMap("fort"));
    const b = obj.zones[1];
    run(obj, [actor("a", 0, b.x, b.z)], [0, 0], 0, CAPTURE_SECONDS + 0.2);
    expect(b.owner).toBe(0);
    const back = run(obj, [actor("e", 1, b.x, b.z)], [0, 0], 10, CAPTURE_SECONDS + 0.2);
    expect(back.events).toContain("B is neutral:1");
    expect(b.owner).toBeNull();
    run(obj, [actor("e", 1, b.x, b.z)], [0, 0], 20, CAPTURE_SECONDS + 0.2);
    expect(b.owner).toBe(1);
  });
});

describe("Capture the Flag", () => {
  it("grab theirs, carry it home while yours is home: a capture", () => {
    const obj = createObjectives("ctf", gameMap("fort"));
    const [mine, theirs] = obj.flags;
    const score = [0, 0];
    const me = actor("me", 0, theirs.x, theirs.z);
    run(obj, [me], score, 0, 0.1);
    expect(theirs.carrier).toBe("me");
    // Walk home: the flag follows.
    me.pos = { x: (mine.home.x + theirs.home.x) / 2, z: (mine.home.z + theirs.home.z) / 2 };
    run(obj, [me], score, 1, 0.1);
    expect(theirs.x).toBeCloseTo(me.pos.x);
    me.pos = { ...mine.home };
    const r = run(obj, [me], score, 2, 0.1);
    expect(score).toEqual([1, 0]);
    expect(r.events).toContain("Flag captured:0");
    expect(theirs.carrier).toBeNull();
    expect(theirs.x).toBeCloseTo(theirs.home.x);
  });

  it("no capture while your own flag is away", () => {
    const obj = createObjectives("ctf", gameMap("zoo"));
    const [mine, theirs] = obj.flags;
    const score = [0, 0];
    const me = actor("me", 0, theirs.x, theirs.z);
    const thief = actor("thief", 1, mine.x, mine.z);
    run(obj, [me, thief], score, 0, 0.1);
    expect(mine.carrier).toBe("thief");
    me.pos = { ...mine.home };
    thief.pos = { x: 0, z: 0 };
    run(obj, [me, thief], score, 1, 0.5);
    expect(score).toEqual([0, 0]);
  });

  it("a dead carrier drops it; a teammate's touch returns it, or it walks home in 20 s", () => {
    const obj = createObjectives("ctf", gameMap("megamart"));
    const [, theirs] = obj.flags;
    const me = actor("me", 0, theirs.x, theirs.z);
    run(obj, [me], [0, 0], 0, 0.1);
    me.pos = { x: theirs.x + 6, z: theirs.z };
    run(obj, [me], [0, 0], 0.2, 0.1);
    me.alive = false;
    const d = run(obj, [me], [0, 0], 0.4, 0.1);
    expect(d.events).toContain("Flag dropped:1");
    expect(theirs.droppedAt).not.toBeNull();
    // Their own fighter touches it: home at once.
    const owner = actor("o", 1, theirs.x, theirs.z);
    run(obj, [me, owner], [0, 0], 1, 0.1);
    expect(theirs.droppedAt).toBeNull();
    expect(theirs.x).toBeCloseTo(theirs.home.x);
    // Dropped again, nobody near: it goes home by itself.
    me.alive = true;
    me.pos = { x: theirs.x, z: theirs.z };
    run(obj, [me], [0, 0], 2, 0.1);
    me.pos = { x: theirs.home.x + 8, z: theirs.home.z };
    run(obj, [me], [0, 0], 2.2, 0.1);
    me.alive = false;
    const later = run(obj, [me], [0, 0], 3, FLAG_RETURN_SECONDS + 0.5);
    expect(later.events).toContain("Flag returned:1");
  });
});

describe("bots play the objective", () => {
  function match(modeId: "dom" | "ctf", mapId: string): MatchState {
    return createMatch({
      seed: `obj-${modeId}-${mapId}`,
      modeId,
      mapId,
      you: { name: "You", fighterId: "werewolf" },
      others: [
        { name: "A1", fighterId: "bear", team: 0 },
        { name: "A2", fighterId: "tiger", team: 0 },
        { name: "A3", fighterId: "mantis", team: 0 },
        { name: "B1", fighterId: "rhino", team: 1 },
        { name: "B2", fighterId: "shark", team: 1 },
        { name: "B3", fighterId: "penguin", team: 1 },
        { name: "B4", fighterId: "gnome", team: 1 },
      ],
    });
  }

  it("Domination on MegaMart: zones get taken and points come only from holding them", () => {
    const s = match("dom", "megamart");
    // "You" is a bot here too, so both sides are four.
    s.actors.find((a) => a.id === s.youId)!.bot = true;
    for (let i = 0; i < 90 * 30 && s.phase !== "over"; i += 1) stepMatch(s, dt, botInputs(s));
    expect(s.obj!.zones.some((z) => z.owner !== null)).toBe(true);
    expect(s.score[0] + s.score[1]).toBeGreaterThan(10);
    const kills = s.actors.reduce((n, a) => n + a.kills, 0);
    // Kills are not the score.
    expect(s.score[0] + s.score[1]).not.toBe(kills);
  }, 60_000);

  it("Capture the Flag on the Zoo: a bot gets its hands on the enemy flag", () => {
    const s = match("ctf", "zoo");
    s.actors.find((a) => a.id === s.youId)!.bot = true;
    let taken = false;
    for (let i = 0; i < 150 * 30 && s.phase !== "over" && !taken; i += 1) {
      stepMatch(s, dt, botInputs(s));
      taken = s.obj!.flags.some((f) => f.carrier !== null) || s.score.some((n) => n > 0);
    }
    expect(taken).toBe(true);
  }, 60_000);
});

describe("bots can find their way", () => {
  for (const m of MAPS) {
    it(`${m.id}: a ground path from each spawn to the other, every zone and both flags`, async () => {
      const { navPath } = await import("./nav");
      const dom = createObjectives("dom", m);
      const ctf = createObjectives("ctf", m);
      const targets = [...m.spawns[1], ...dom.zones, ...ctf.flags.map((f) => f.home)];
      for (const from of [m.spawns[0][0], m.spawns[1][0]]) {
        for (const to of targets) {
          const p = navPath(m, from, to);
          expect(p, `${m.id}: (${from.x},${from.z}) to (${to.x.toFixed(1)},${to.z.toFixed(1)})`).not.toBeNull();
          const end = p![p!.length - 1];
          expect(Math.hypot(end.x - to.x, end.z - to.z)).toBeLessThan(3);
        }
      }
    });
  }
});

describe("objective lines", () => {
  it("speaks from the viewer's side", async () => {
    const { objectiveLine } = await import("./objectives");
    expect(objectiveLine("B taken", 0, 0)).toBe("We took B");
    expect(objectiveLine("B taken", 1, 0)).toBe("They took B");
    expect(objectiveLine("A is neutral", 1, 0)).toBe("We lost A");
    expect(objectiveLine("Flag taken", 1, 0)).toBe("They have our flag");
    expect(objectiveLine("Flag captured", 0, 0)).toBe("We captured their flag");
    expect(objectiveLine("Clean up in aisle 7.", 0, 0)).toBe("Clean up in aisle 7.");
  });
});
