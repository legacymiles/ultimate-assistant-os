import { describe, expect, it } from "vitest";
import { bodyTop, createMatch, headFrom, muzzleHeight, stepMatch, weaponOf, you, type Input, type MatchState } from "./engine";
import { falloff, primaryFor, spreadOf, timeToKill, WEAPON_IDS, WEAPON_TABLE, weaponWith } from "./weapons";
import { ROSTER } from "./roster";
import { gameMap } from "./maps";

const hold: Input = { mx: 0, mz: 0, aim: 0, fire: false, ability: false };

function match(over: Partial<Parameters<typeof createMatch>[0]> = {}): MatchState {
  return createMatch({
    seed: "weapons",
    modeId: "t3v3",
    mapId: "megamart",
    you: { name: "You", fighterId: "werewolf" },
    others: [
      { name: "Ally", fighterId: "bear" },
      { name: "Foe", fighterId: "tiger" },
    ],
    ...over,
  });
}

function run(s: MatchState, seconds: number, inputs: () => Record<string, Input> = () => ({})) {
  const dt = 1 / 60;
  for (let i = 0; i < Math.ceil(seconds / dt); i++) stepMatch(s, dt, inputs());
}

/** You and the foe alone in a clear lane, everyone else far away. */
function duel(over: Partial<Parameters<typeof createMatch>[0]> = {}, dist = 12) {
  const s = match(over);
  run(s, 3.2);
  const me = you(s);
  const foe = s.actors.find((a) => a.team !== me.team)!;
  for (const a of s.actors) if (a !== me && a !== foe) a.pos = { x: -40, z: -40 };
  // Find a lane on the map with nothing between the two.
  const map = gameMap(s.mapId);
  // Clear from 6 m behind you (where a camera sits) to just past the foe.
  const clear = (x: number) =>
    !map.blocks.some(
      (b) => b.h > 0.3 && Math.abs(x - b.x) < b.w / 2 + 1.4 && b.z + b.d / 2 > -dist / 2 - 6 && b.z - b.d / 2 < dist / 2 + 1,
    );
  let lane = 0;
  for (let x = -map.size / 2 + 3; x < map.size / 2 - 3; x += 0.5) {
    if (clear(x)) {
      lane = x;
      break;
    }
  }
  me.pos = { x: lane, z: -dist / 2 };
  foe.pos = { x: lane, z: dist / 2 };
  me.shieldUntil = 0;
  foe.shieldUntil = 0;
  return { s, me, foe };
}

describe("weapon table", () => {
  it("has six classes and every fighter carries one", () => {
    expect(WEAPON_IDS).toEqual(["rifle", "smg", "shotgun", "sniper", "pistol", "heavy"]);
    for (const f of ROSTER) expect(WEAPON_TABLE[primaryFor(f.id)]).toBeTruthy();
  });

  it("is fast: automatic guns fire 10+ a second and bullets fly 250+ m/s", () => {
    for (const id of ["rifle", "smg", "heavy"] as const) expect(WEAPON_TABLE[id].rate).toBeGreaterThanOrEqual(10);
    for (const w of Object.values(WEAPON_TABLE)) expect(w.speed).toBeGreaterThanOrEqual(250);
  });

  it("kills an average fighter in about a second with a rifle, two pumps with a shotgun", () => {
    expect(timeToKill(WEAPON_TABLE.rifle, 1300, 10)).toBeLessThan(1);
    expect(timeToKill(WEAPON_TABLE.smg, 1300, 8)).toBeLessThan(1);
    const pump = WEAPON_TABLE.shotgun.damage * WEAPON_TABLE.shotgun.pellets;
    expect(pump * 2).toBeGreaterThan(1300);
  });

  it("drops off with range: a shotgun is useless far away, a sniper is not", () => {
    expect(falloff(WEAPON_TABLE.shotgun, 25)).toBeLessThan(0.3);
    expect(falloff(WEAPON_TABLE.sniper, 100)).toBe(1);
    for (const w of Object.values(WEAPON_TABLE)) {
      expect(falloff(w, 0)).toBe(1);
      expect(falloff(w, w.far + 10)).toBeCloseTo(w.min);
    }
  });

  it("a sniper headshot drops the toughest fighter; a body shot does not", () => {
    const toughest = Math.max(...ROSTER.map((f) => f.hp));
    const w = WEAPON_TABLE.sniper;
    expect(w.damage * w.head).toBeGreaterThanOrEqual(toughest);
    expect(w.damage).toBeLessThan(toughest);
  });

  it("aiming down the sights tightens every gun; moving and jumping open it", () => {
    for (const w of Object.values(WEAPON_TABLE)) {
      const still = { aim: 0, moving: 0, air: false, bloom: 0, crouch: false };
      expect(spreadOf(w, { ...still, aim: 1 })).toBeLessThan(spreadOf(w, still));
      expect(spreadOf(w, { ...still, moving: 1 })).toBeGreaterThan(spreadOf(w, still));
      expect(spreadOf(w, { ...still, air: true })).toBeGreaterThan(spreadOf(w, still));
    }
  });

  it("folds the shop's mods onto the primary, never the sidearm", () => {
    expect(weaponWith("rifle", { damage: 1.5 }).damage).toBe(225);
    expect(weaponWith("pistol", { damage: 1.5 }).damage).toBe(WEAPON_TABLE.pistol.damage);
  });
});

describe("shooting in a match", () => {
  it("gives each fighter their primary and a sidearm, and the shop's weapon really applies", () => {
    const s = match({ youMods: { damage: 1.5 } });
    const me = you(s);
    expect(me.weapons).toEqual(["rifle", "pistol"]);
    expect(weaponOf(me).damage).toBe(225);
    const sniper = match({ you: { name: "You", fighterId: "kangaroo" } });
    expect(you(sniper).weapons[0]).toBe("sniper");
    const picked = match({ youWeapon: "shotgun" });
    expect(you(picked).weapons[0]).toBe("shotgun");
  });

  it("switches weapons: each keeps its own magazine and the new one has to come up first", () => {
    const { s, me } = duel();
    run(s, 0.3, () => ({ you: { ...hold, fire: true } }));
    const rifleLeft = me.ammo;
    expect(rifleLeft).toBeLessThan(30);
    run(s, 1 / 60, () => ({ you: { ...hold, slot: 1 } }));
    expect(weaponOf(me).id).toBe("pistol");
    expect(me.ammo).toBe(12);
    // Still raising it: the trigger does nothing yet.
    run(s, 0.1, () => ({ you: { ...hold, fire: true } }));
    expect(me.ammo).toBe(12);
    run(s, 0.4, () => ({ you: { ...hold, fire: true } }));
    expect(me.ammo).toBeLessThan(12);
    run(s, 1 / 60, () => ({ you: { ...hold, slot: 0 } }));
    expect(me.ammo).toBe(rifleLeft);
  });

  it("lands hits at 40 m — fast bullets never skip through a body", () => {
    const { s, me, foe } = duel({}, 40);
    const before = foe.hp;
    run(s, 0.6, () => ({ you: { ...hold, aim: 0, fire: true, ads: true } }));
    expect(foe.hp).toBeLessThan(before);
    expect(me.shotsHit).toBeGreaterThan(0);
  });

  it("sizes the target to the fighter: a gnome's head is low, bigfoot's is high", () => {
    const gnome = { crouch: false, fighterId: "gnome" };
    const wolf = { crouch: false, fighterId: "werewolf" };
    const big = { crouch: false, fighterId: "bigfoot" };
    expect(bodyTop(wolf)).toBeCloseTo(2.8);
    expect(bodyTop(gnome)).toBeLessThan(2.1);
    expect(bodyTop(big)).toBeGreaterThan(3.1);
    expect(headFrom(gnome)).toBeLessThan(headFrom(wolf));
    expect(muzzleHeight({ y: 0, ...gnome })).toBeLessThan(muzzleHeight({ y: 0, ...wolf }));
  });

  it("aim assist forgives a player 3 degrees off at 25 m from the hip; a bot gets no such help", () => {
    const off = 0.06; // 1.5 m wide of the body's middle at 25 m
    const human = duel({}, 25);
    run(human.s, 0.8, () => ({ you: { ...hold, aim: off, fire: true } }));
    expect(human.me.shotsHit).toBeGreaterThan(0);

    const bot = duel({}, 25);
    bot.me.bot = true;
    run(bot.s, 0.8, () => ({ you: { ...hold, aim: off, fire: true } }));
    expect(bot.me.shotsHit).toBeLessThan(human.me.shotsHit);
  });

  it("pays a headshot more than a body shot, and says so", () => {
    const body = duel();
    run(body.s, 1 / 60 + 0.001, () => ({ you: { ...hold, aim: 0, pitch: 0.02, fire: true, ads: true } }));
    run(body.s, 0.05);
    const bodyHit = body.foe.maxHp - body.foe.hp;

    const head = duel();
    // Aim at the middle of this foe's head (it scales with the fighter's size), 12 m away.
    const mid = (headFrom(head.foe) + bodyTop(head.foe)) / 2;
    const pitch = Math.atan((mid - muzzleHeight(head.me)) / 12);
    run(head.s, 1 / 60 + 0.001, () => ({ you: { ...hold, aim: 0, pitch, fire: true, ads: true } }));
    run(head.s, 0.05);
    const headHit = head.foe.maxHp - head.foe.hp;

    expect(bodyHit).toBeGreaterThan(0);
    expect(headHit).toBeGreaterThan(bodyHit * 1.4);
    expect(head.me.heads).toBe(1);
  });

  it("a shotgun shreds up close and barely scratches at range", () => {
    const near = duel({ youWeapon: "shotgun" }, 5);
    run(near.s, 1 / 60 + 0.001, () => ({ you: { ...hold, aim: 0, fire: true } }));
    run(near.s, 0.1);
    const far = duel({ youWeapon: "shotgun" }, 26);
    run(far.s, 1 / 60 + 0.001, () => ({ you: { ...hold, aim: 0, fire: true } }));
    run(far.s, 0.2);
    const nearHit = near.foe.maxHp - near.foe.hp;
    const farHit = far.foe.maxHp - far.foe.hp;
    expect(nearHit).toBeGreaterThan(500);
    expect(farHit).toBeLessThan(nearHit * 0.35);
  });

  it("holding the trigger empties a 30-round rifle in about three seconds", () => {
    const { s, me } = duel();
    run(s, 2.9, () => ({ you: { ...hold, fire: true } }));
    expect(me.ammo).toBeLessThanOrEqual(1);
  });
});

describe("the crosshair ray", () => {
  it("finds the fighter under it and aims your shot at their head from the muzzle", async () => {
    const { rayHit, aimAt } = await import("./engine");
    const { s, me, foe } = duel();
    // A camera 3.5 m up and 4 m behind you, looking at the foe's head.
    const cam = { x: me.pos.x + 0.8, y: 3.5, z: me.pos.z - 4 };
    const head = { x: foe.pos.x, y: 2.35, z: foe.pos.z };
    const len = Math.hypot(head.x - cam.x, head.y - cam.y, head.z - cam.z);
    const d = { x: (head.x - cam.x) / len, y: (head.y - cam.y) / len, z: (head.z - cam.z) / len };
    const hit = rayHit(s, gameMap(s.mapId), cam, d, 200, me.id, 4.5);
    expect(hit.actor).toBe(foe.id);
    const p = { x: cam.x + d.x * hit.dist, y: cam.y + d.y * hit.dist, z: cam.z + d.z * hit.dist };
    const aim = aimAt(me, p)!;
    run(s, 1 / 60 + 0.001, () => ({ you: { ...hold, aim: aim.yaw, pitch: aim.pitch, fire: true, ads: true } }));
    run(s, 0.06);
    expect(me.heads).toBe(1);
  });
});
