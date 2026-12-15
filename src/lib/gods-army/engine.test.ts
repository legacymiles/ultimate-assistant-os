import { describe, expect, it } from "vitest";
import {
  createMatch,
  stepMatch,
  standings,
  outcomeFor,
  scaleFor,
  hasLineOfSight,
  formatDamage,
  you,
  type Input,
  type MatchState,
} from "./engine";
import { botInputs } from "./bots";
import { adornmentFor, nameFor, paletteFor, skinFor } from "./vision";
import { gameMap, zoneAt } from "./maps";
import { fighter, ROSTER } from "./roster";
import { phraseFor, streakFor, KILL_PHRASES, OUTCOME_COPY } from "./killfeed";
import { buy, newProfile, normalise, rankFor, recordMatch, setSquad } from "./profile";
import { applyWeapon, payout, shopItems, SHOP_BY_ID } from "./economy";
import { weaponOf } from "./engine";
import { snapshot } from "./net";

const hold: Input = { mx: 0, mz: 0, aim: 0, fire: false, ability: false };

function match(over: Partial<Parameters<typeof createMatch>[0]> = {}): MatchState {
  return createMatch({
    seed: "test-seed",
    modeId: "t3v3",
    mapId: "megamart",
    you: { name: "You", fighterId: "werewolf" },
    others: [
      { name: "Ally", fighterId: "bear" },
      { name: "Foe A", fighterId: "tiger" },
      { name: "Foe B", fighterId: "mantis" },
    ],
    ...over,
  });
}

/** Run n seconds of match at a fixed step. */
function run(s: MatchState, seconds: number, inputs: () => Record<string, Input> = () => ({})) {
  const dt = 1 / 30;
  for (let i = 0; i < Math.ceil(seconds / dt); i++) stepMatch(s, dt, inputs());
}

describe("faction vision — the core mechanic", () => {
  it("shows your own side as holy and the other side as fallen", () => {
    expect(skinFor(0, 0)).toBe("holy");
    expect(skinFor(0, 1)).toBe("fallen");
    expect(skinFor(1, 1)).toBe("holy");
  });

  it("is symmetric: each side is the demon to the other", () => {
    expect(skinFor(0, 1)).toBe(skinFor(1, 0));
  });

  it("gives everyone but you a demon skin in free for all", () => {
    expect(skinFor(2, 2, true)).toBe("holy");
    expect(skinFor(2, 5, true)).toBe("fallen");
  });

  it("renames Jesus to Satan only for the other team", () => {
    expect(nameFor("jesus", "holy")).toBe("Jesus");
    expect(nameFor("jesus", "fallen")).toBe("Satan");
  });

  it("leaves every other fighter's name alone on both sides", () => {
    for (const f of ROSTER) {
      if (f.id === "jesus") continue;
      expect(nameFor(f.id, "holy")).toBe(nameFor(f.id, "fallen"));
    }
  });

  it("gives a halo to allies and horns to enemies", () => {
    expect(adornmentFor("bear", "holy")).toMatchObject({ halo: true, horns: false, motes: "light" });
    expect(adornmentFor("bear", "fallen")).toMatchObject({ halo: false, horns: true, motes: "ember" });
  });

  it("never returns the same palette for both skins", () => {
    for (const f of ROSTER) {
      expect(paletteFor(f.id, "holy").coat).not.toBe(paletteFor(f.id, "fallen").coat);
    }
  });
});

describe("the match", () => {
  it("holds everyone still until the deploy ring finishes", () => {
    const s = match();
    expect(s.phase).toBe("deploy");
    run(s, 1);
    expect(s.phase).toBe("deploy");
    run(s, 2.5);
    expect(s.phase).toBe("live");
  });

  it("puts you on your chosen spawn pad", () => {
    const s = match({ youSpawn: 2 });
    const map = gameMap("megamart");
    expect(you(s).pos).toEqual(map.spawns[0][2]);
  });

  it("splits sides so nobody is on a team of their own in 3v3", () => {
    const s = match();
    const teams = new Set(s.actors.map((a) => a.team));
    expect(teams.size).toBe(2);
  });

  it("gives every fighter in free for all their own side", () => {
    const s = match({ modeId: "ffa" });
    expect(new Set(s.actors.map((a) => a.team)).size).toBe(s.actors.length);
  });

  it("runs the clock down and ends on time", () => {
    const s = match({ modeId: "t3v3" });
    run(s, 4);
    s.clock = 0.5;
    run(s, 1);
    expect(s.phase).toBe("over");
  });

  it("names a winner, or a tie when the scores match", () => {
    const s = match();
    run(s, 4);
    s.score = [5, 5];
    s.clock = 0;
    run(s, 0.1);
    expect(s.winner).toBe("tie");
    expect(OUTCOME_COPY[outcomeFor(s, 0)].title).toBe("PLOT TWIST");
  });

  it("calls the match for the side in front", () => {
    const s = match();
    run(s, 4);
    s.score = [9, 2];
    s.clock = 0;
    run(s, 0.1);
    expect(s.winner).toBe(0);
    expect(outcomeFor(s, 0)).toBe("victory");
    expect(outcomeFor(s, 1)).toBe("defeat");
  });

  it("picks an MVP once it is over", () => {
    const s = match();
    run(s, 4);
    s.actors[1].kills = 9;
    s.clock = 0;
    run(s, 0.1);
    expect(s.mvpId).toBe(s.actors[1].id);
  });
});

describe("shooting and damage", () => {
  it("spends ammo, then reloads instead of firing dry", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    const w = weaponOf(me);
    me.pos = { x: 5.5, z: -10 };
    const firing = (): Record<string, Input> => ({ you: { ...hold, fire: true } });

    // Hold the trigger until the magazine is gone.
    run(s, w.magazine / w.rate + 0.05, firing);
    expect(me.ammo).toBe(0);
    expect(me.reloadAt).toBeGreaterThan(0);

    // It reloads on its own and carries on.
    run(s, w.reload + 0.3, firing);
    expect(me.ammo).toBeGreaterThan(0);
    expect(me.reloadAt).toBe(0);
  });

  it("hurts an enemy standing in front of you and not a teammate", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    const ally = s.actors.find((a) => a.team === me.team && !a.you)!;
    const foe = s.actors.find((a) => a.team !== me.team)!;

    // Aisle 7 is a clear lane the whole length of MegaMart.
    me.pos = { x: 5.5, z: -6 };
    ally.pos = { x: 5.5, z: -3 };
    foe.pos = { x: 5.5, z: 0 };
    const before = foe.hp;
    const allyBefore = ally.hp;
    run(s, 1.2, () => ({ you: { ...hold, aim: 0, fire: true } }));

    expect(foe.hp).toBeLessThan(before);
    expect(ally.hp).toBe(allyBefore);
  });

  it("counts a kill, scores it and writes the feed", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    const foe = s.actors.find((a) => a.team !== me.team)!;
    me.pos = { x: 5.5, z: -5 };
    foe.pos = { x: 5.5, z: 0 };
    foe.hp = 1;
    run(s, 1, () => ({ you: { ...hold, aim: 0, fire: true } }));

    expect(me.kills).toBe(1);
    expect(s.score[me.team]).toBe(1);
    expect(s.feed[0].victim).toBe(foe.name);
    expect(KILL_PHRASES).toContain(s.feed[0].phrase as (typeof KILL_PHRASES)[number]);
  });

  it("brings the dead back after the mode's respawn delay", () => {
    const s = match();
    run(s, 4);
    const foe = s.actors.find((a) => a.team !== you(s).team)!;
    foe.hp = 1;
    const me = you(s);
    me.pos = { x: 5.5, z: -5 };
    foe.pos = { x: 5.5, z: 0 };
    run(s, 1, () => ({ you: { ...hold, aim: 0, fire: true } }));
    expect(foe.alive).toBe(false);
    run(s, 6);
    expect(foe.alive).toBe(true);
    expect(foe.hp).toBe(foe.maxHp);
  });

  it("never respawns anyone in Offer You Can't Refuse", () => {
    const s = match({ modeId: "offer" });
    run(s, 4);
    const foe = s.actors.find((a) => a.team !== you(s).team)!;
    foe.hp = 0;
    foe.alive = false;
    foe.respawnAt = s.t;
    run(s, 12);
    expect(foe.alive).toBe(false);
  });

  it("ends elimination once one side is wiped out", () => {
    const s = match({
      modeId: "offer",
      others: [{ name: "Foe", fighterId: "tiger" }],
    });
    run(s, 4);
    const foe = s.actors.find((a) => a.team !== you(s).team)!;
    foe.alive = false;
    run(s, 0.2);
    expect(s.phase).toBe("over");
    expect(s.winner).toBe(you(s).team);
  });

  it("formats damage the way the HUD shows it", () => {
    expect(formatDamage(420)).toBe("420");
    expect(formatDamage(1500)).toBe("1.5k");
  });
});

describe("cover", () => {
  it("blocks sight through a shelf and allows it down an open aisle", () => {
    const s = match();
    const map = gameMap("megamart");
    const a = s.actors[0];
    const b = s.actors[1];
    a.pos = { x: -5.5, z: -20 };
    b.pos = { x: -5.5, z: 20 };
    expect(hasLineOfSight(a, b, map)).toBe(true);

    // Across the aisles at z = -10, every shelf run is solid.
    a.pos = { x: -6, z: -10 };
    b.pos = { x: 6, z: -10 };
    expect(hasLineOfSight(a, b, map)).toBe(false);

    // The cross-aisles at z = +-14 run the width of the store, side to side.
    for (const z of [-14, 14]) {
      a.pos = { x: -28, z };
      b.pos = { x: 28, z };
      expect(hasLineOfSight(a, b, map), `cross-aisle at z = ${z}`).toBe(true);
    }
  });

  it("keeps fighters inside the arena", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    run(s, 6, () => ({ you: { ...hold, mz: 1, aim: 0 } }));
    expect(Math.abs(me.pos.z)).toBeLessThanOrEqual(gameMap("megamart").size / 2);
  });

  it("does not let a fighter walk through a shelf", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    me.pos = { x: -6.5, z: -10 };
    run(s, 2, () => ({ you: { ...hold, mx: 1, aim: Math.PI / 2 } }));
    // The shelf run centred on x = 0 is 2.2 wide, so it stops short of it.
    expect(me.pos.x).toBeLessThan(-1.1);
  });
});

describe("abilities", () => {
  it("Concentration slows everybody except the fighter who used it", () => {
    const s = match({ you: { name: "You", fighterId: "mantis" }, others: [{ name: "Foe", fighterId: "tiger" }] });
    run(s, 4);
    const me = you(s);
    me.fighterId = "jesus";
    // Force the time-slow ability on directly.
    s.slowOwner = me.id;
    me.abilityUntil = s.t + 3;
    expect(scaleFor(s, me)).toBe(1);
    expect(scaleFor(s, s.actors[1])).toBeLessThan(1);
  });

  it("puts the ability on cooldown and will not fire it twice", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    run(s, 0.1, () => ({ you: { ...hold, ability: true } }));
    const readyAt = me.abilityReadyAt;
    expect(readyAt).toBeGreaterThan(s.t);
    run(s, 0.5, () => ({ you: { ...hold, ability: true } }));
    expect(me.abilityReadyAt).toBe(readyAt);
  });

  it("Chill Pill cuts incoming damage", () => {
    const s = match({ you: { name: "You", fighterId: "bear" } });
    run(s, 4);
    const me = you(s);
    const foe = s.actors.find((a) => a.team !== me.team)!;
    me.pos = { x: 5.5, z: 0 };
    foe.pos = { x: 5.5, z: 6 };

    const shoot = () => ({ [foe.id]: { ...hold, aim: Math.PI, fire: true } });
    // The same burst, once bare and once behind Chill Pill.
    const t0 = s.t;
    me.shieldUntil = 0;
    let before = me.hp;
    run(s, 0.4, shoot);
    const bare = before - me.hp;
    me.hp = me.maxHp;
    foe.nextShotAt = 0;
    foe.ammo = weaponOf(foe).magazine;
    foe.reloadAt = 0;
    me.shieldUntil = s.t + 5;
    before = me.hp;
    run(s, 0.4, shoot);
    const withShield = before - me.hp;

    expect(bare).toBeGreaterThan(0);
    expect(withShield).toBeGreaterThan(0);
    // A quarter of the damage means a fighter survives far longer.
    expect(withShield).toBeLessThan(bare * 0.4);
    void t0;
  });

  it("Hop Of Faith actually moves the fighter", () => {
    const s = match({ you: { name: "You", fighterId: "kangaroo" } });
    run(s, 4);
    const me = you(s);
    me.pos = { x: 5.5, z: -12 };
    me.abilityReadyAt = 0;
    run(s, 0.1, () => ({ you: { ...hold, aim: 0, ability: true } }));
    expect(me.pos.z).toBeGreaterThan(-5);
  });
});

describe("MegaMart's intercom", () => {
  it("names the aisle somebody died in", () => {
    const map = gameMap("megamart");
    expect(zoneAt(map, 5.5, 0)).toBe("7");
    expect(zoneAt(map, -27.5, 10)).toBe("1");
  });

  it("announces a kill in an aisle", () => {
    const s = match({ mapId: "megamart" });
    run(s, 4);
    const me = you(s);
    const foe = s.actors.find((a) => a.team !== me.team)!;
    me.pos = { x: 5.5, z: -4 };
    foe.pos = { x: 5.5, z: 1 };
    foe.hp = 1;
    run(s, 1, () => ({ you: { ...hold, aim: 0, fire: true } }));
    expect(s.announcements[0]?.text).toBe("Clean up in aisle 7.");
  });

  it("stays quiet on every other map", () => {
    const s = match({ mapId: "woods" });
    run(s, 4);
    const me = you(s);
    const foe = s.actors.find((a) => a.team !== me.team)!;
    me.pos = { x: 0, z: 0 };
    foe.pos = { x: 0, z: 5 };
    foe.hp = 1;
    run(s, 1, () => ({ you: { ...hold, aim: 0, fire: true } }));
    expect(s.announcements).toHaveLength(0);
  });
});

describe("callouts", () => {
  it("fires DOUBLE KILL at two in a row and nothing at one", () => {
    expect(streakFor(1)).toBeNull();
    expect(streakFor(2)?.text).toBe("DOUBLE KILL");
    expect(streakFor(5)?.text).toBe("HUMILIATION");
  });

  it("picks a phrase from the client's list, and the same one for the same kill", () => {
    const a = phraseFor("seed-kill-1");
    expect(KILL_PHRASES).toContain(a);
    expect(phraseFor("seed-kill-1")).toBe(a);
  });
});

describe("bots", () => {
  it("produce an input for every living bot and none for the player", () => {
    const s = match();
    run(s, 4);
    const inputs = botInputs(s);
    expect(Object.keys(inputs)).toHaveLength(3);
    expect(inputs.you).toBeUndefined();
  });

  it("aim at an enemy they can see", () => {
    const s = match();
    run(s, 4);
    const bot = s.actors.find((a) => a.bot)!;
    const foe = s.actors.find((a) => a.team !== bot.team)!;
    bot.pos = { x: 0, z: -6 };
    foe.pos = { x: 0, z: 0 };
    bot.botRepathAt = 0;
    const input = botInputs(s)[bot.id];
    expect(Math.abs(input.aim)).toBeLessThan(0.5);
  });

  it("actually fight: somebody scores inside a minute", () => {
    const s = match({ mapId: "alley" });
    run(s, 4);
    run(s, 60, () => botInputs(s));
    const total = s.actors.reduce((n, a) => n + a.kills, 0);
    expect(total).toBeGreaterThan(0);
  });

  it("leave a match in a finishable state", () => {
    const s = match({ mapId: "alley" });
    run(s, 4);
    run(s, 215, () => botInputs(s));
    expect(s.phase).toBe("over");
    expect(standings(s)[0].kills).toBeGreaterThanOrEqual(standings(s)[3].kills);
  });
});

describe("the player record", () => {
  it("starts with the free fighters and nothing else", () => {
    const p = newProfile();
    expect(p.unlockedFighters.length).toBeGreaterThan(3);
    expect(p.unlockedFighters).not.toContain("jesus");
  });

  it("buys what you can afford and refuses what you cannot", () => {
    let p = newProfile();
    p = { ...p, coins: 1000 };
    const cheap = shopItems().find((i) => i.cost <= 1000)!;
    const bought = buy(p, cheap.id);
    expect(bought.ok).toBe(true);
    expect(bought.profile.coins).toBe(1000 - cheap.cost);

    const broke = buy({ ...p, coins: 0 }, cheap.id);
    expect(broke.ok).toBe(false);
    expect(broke.reason).toContain("more Faith");
  });

  it("will not sell you the same thing twice", () => {
    let p = { ...newProfile(), coins: 9000 };
    const item = SHOP_BY_ID["s-holiday"];
    p = buy(p, item.id).profile;
    const again = buy(p, item.id);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe("Already yours.");
  });

  it("pays out a match and banks it", () => {
    const p = newProfile();
    const r = { kills: 6, deaths: 1, damage: 4200, won: true, tied: false, mvp: true, seconds: 180 };
    const { profile, payout: pay } = recordMatch(p, r, 3);
    expect(pay.total).toBeGreaterThan(0);
    expect(profile.coins).toBe(p.coins + pay.total);
    expect(profile.stats.wins).toBe(1);
    expect(profile.stats.kills).toBe(6);
    expect(profile.stats.bestStreak).toBe(3);
  });

  it("pays more for a win than a loss", () => {
    const base = { kills: 3, deaths: 2, damage: 1000, mvp: false, seconds: 120 };
    const win = payout({ ...base, won: true, tied: false }).total;
    const loss = payout({ ...base, won: false, tied: false }).total;
    expect(win).toBeGreaterThan(loss);
  });

  it("keeps three squad presets and edits only the one you name", () => {
    const p = setSquad(newProfile(), 1, { fighterId: "shark" });
    expect(p.squads[1].fighterId).toBe("shark");
    expect(p.squads[0].fighterId).toBe("werewolf");
    expect(p.squads).toHaveLength(3);
  });

  it("survives an old or broken saved blob", () => {
    expect(normalise(null).handle).toBe("Recruit");
    expect(normalise({ handle: "Willie", squads: [] }).squads).toHaveLength(3);
    expect(normalise({ unlockedFighters: ["jesus"] }).unlockedFighters).toContain("werewolf");
  });

  it("ranks you up on lifetime kills", () => {
    expect(rankFor(0).name).toBe("Recruit");
    expect(rankFor(1500).name).toBe("Son Of The Highest");
    expect(rankFor(1500).next).toBeNull();
    expect(rankFor(30).into).toBeGreaterThan(0);
  });

  it("folds a weapon's mods onto the fighter", () => {
    const f = fighter("werewolf");
    const hot = applyWeapon(f, SHOP_BY_ID["w-surgery"]);
    expect(hot.damage).toBeGreaterThan(f.damage);
    expect(hot.fireRate).toBeLessThan(f.fireRate);
    expect(applyWeapon(f, null)).toBe(f);
  });
});

describe("the roster and maps hold together", () => {
  it("has no duplicate ids", () => {
    expect(new Set(ROSTER.map((f) => f.id)).size).toBe(ROSTER.length);
  });

  it("gives every fighter an ability, a build and both palettes", () => {
    for (const f of ROSTER) {
      expect(f.ability).toBeTruthy();
      expect(f.build.body).toHaveLength(3);
      expect(f.holy.coat).toMatch(/^#/);
      expect(f.fallen.coat).toMatch(/^#/);
      expect(f.hp).toBeGreaterThan(0);
    }
  });

  it("gives every map two sets of spawns inside its own walls", () => {
    for (const id of ["megamart", "zoo", "paradise", "woods", "halloween", "alley"]) {
      const m = gameMap(id);
      expect(m.spawns).toHaveLength(2);
      for (const side of m.spawns) {
        expect(side.length).toBeGreaterThanOrEqual(4);
        for (const p of side) {
          expect(Math.abs(p.x)).toBeLessThan(m.size / 2);
          expect(Math.abs(p.z)).toBeLessThan(m.size / 2);
        }
      }
    }
  });

  it("does not spawn anybody inside a wall", () => {
    for (const id of ["megamart", "zoo", "paradise", "woods", "halloween", "alley"]) {
      const m = gameMap(id);
      for (const side of m.spawns) {
        for (const p of side) {
          const inside = m.blocks.some(
            (b) => Math.abs(p.x - b.x) < b.w / 2 + 0.8 && Math.abs(p.z - b.z) < b.d / 2 + 0.8,
          );
          expect(`${id} ${p.x},${p.z} clear: ${!inside}`).toBe(`${id} ${p.x},${p.z} clear: true`);
        }
      }
    }
  });
});

describe("the wire format", () => {
  it("carries everything the other side has to draw", () => {
    const s = match();
    run(s, 6, () => botInputs(s));
    const snap = snapshot(s);
    expect(snap.actors).toHaveLength(s.actors.length);
    expect(snap.actors[0]).toHaveProperty("fl");
    expect(snap.score).toEqual(s.score);
    expect(snap.phase).toBe(s.phase);
  });

  it("rounds positions so a snapshot stays small", () => {
    const s = match();
    run(s, 5, () => botInputs(s));
    const text = JSON.stringify(snapshot(s));
    expect(text.length).toBeLessThan(9000);
  });
});

describe("boost jump — the chevron button in the reference footage", () => {
  it("leaves the floor, peaks around a metre and a half, and lands", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    let peak = 0;
    stepMatch(s, 1 / 30, { you: { ...hold, jump: true } });
    for (let i = 0; i < 45; i++) {
      stepMatch(s, 1 / 30, { you: hold });
      peak = Math.max(peak, me.y);
    }
    expect(peak).toBeGreaterThan(1.2);
    expect(peak).toBeLessThan(2.2);
    expect(me.y).toBe(0);
    expect(me.vy).toBe(0);
  });

  it("is ready again a moment after landing, not on the landing frame", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    stepMatch(s, 1 / 30, { you: { ...hold, jump: true } });
    run(s, 0.9, () => ({ you: hold }));
    expect(me.y).toBe(0);
    run(s, 0.4, () => ({ you: hold }));
    stepMatch(s, 1 / 30, { you: { ...hold, jump: true } });
    run(s, 0.1, () => ({ you: hold }));
    expect(me.y).toBeGreaterThan(0.3);
  });

  it("is ignored mid-air", () => {
    const s = match();
    run(s, 4);
    const me = you(s);
    stepMatch(s, 1 / 30, { you: { ...hold, jump: true } });
    run(s, 0.2, () => ({ you: hold }));
    const vy = me.vy;
    stepMatch(s, 1 / 30, { you: { ...hold, jump: true } });
    expect(me.vy).toBeLessThan(vy);
  });
});

// --- Squad Battle (reference ref-2 @32 and @53) ------------------------------

import { fightersLeft, lockTarget, squadFor, SPAWN_SHIELD } from "./engine";

function squadMatch(roundSeconds?: number): MatchState {
  return createMatch({
    seed: "squad-seed",
    modeId: "squad",
    mapId: "zoo",
    you: { name: "You", fighterId: "bear" },
    youSquad: ["bear", "shark", "tiger", "gnome", "jesus"],
    others: [
      { name: "Ally", fighterId: "werewolf" },
      { name: "Foe A", fighterId: "rhino" },
      { name: "Foe B", fighterId: "mantis" },
      { name: "Ally 2", fighterId: "penguin" },
      { name: "Foe C", fighterId: "kangaroo" },
    ],
    roundSeconds,
  });
}

/** Kill `victimId` with real shots: `killerId` stands 3 m away facing it and fires. */
function shootDown(s: MatchState, killerId: string, victimId: string) {
  const killer = s.actors.find((a) => a.id === killerId)!;
  const victim = s.actors.find((a) => a.id === victimId)!;
  for (let i = 0; i < 600 && !killer.alive; i++) stepMatch(s, 1 / 60, {});
  // Count deaths, not "alive": the kill that ends a round revives everyone at once.
  const before = victim.deaths;
  for (let i = 0; i < 240 && victim.deaths === before; i++) {
    killer.hp = killer.maxHp;
    victim.hp = Math.min(victim.hp, 1);
    victim.shieldUntil = 0;
    killer.pos = { x: victim.pos.x, z: victim.pos.z - 3 };
    killer.yaw = 0;
    killer.reloadAt = 0;
    killer.ammo = Math.max(killer.ammo, 1);
    stepMatch(s, 1 / 60, { [killerId]: { ...hold, aim: 0, fire: true } });
  }
  expect(victim.deaths).toBe(before + 1);
}

describe("Squad Battle — five fighters, one life each, best of three", () => {
  it("gives every player a squad of five, led by the fighter they picked", () => {
    const s = squadMatch();
    expect(you(s).squad).toEqual(["bear", "shark", "tiger", "gnome", "jesus"]);
    for (const a of s.actors) {
      expect(a.squad).toHaveLength(5);
      expect(new Set(a.squad).size).toBe(5);
      expect(a.fighterId).toBe(a.squad[0]);
    }
    expect(s.rounds).toBe(3);
    expect(fightersLeft(s, 0)).toBe(15);
  });

  it("squadFor is deterministic and never repeats a fighter", () => {
    expect(squadFor("tiger", "k", 5)).toEqual(squadFor("tiger", "k", 5));
    expect(squadFor("tiger", "k", 5)[0]).toBe("tiger");
    expect(new Set(squadFor("tiger", "k", 5)).size).toBe(5);
  });

  it("deploys the next fighter of the squad when one falls, with spawn protection", () => {
    const s = squadMatch();
    run(s, 4);
    const foe = s.actors.find((a) => a.team !== you(s).team)!;
    shootDown(s, "you", foe.id);
    expect(foe.squadLost).toBe(1);
    run(s, 3);
    expect(foe.alive).toBe(true);
    expect(foe.fighterId).toBe(foe.squad[1]);
    expect(foe.shieldUntil).toBeGreaterThan(s.t);
    expect(foe.shieldUntil - s.t).toBeLessThanOrEqual(SPAWN_SHIELD);
  });

  it("ends the round when a side runs out of fighters and starts the next", () => {
    const s = squadMatch();
    run(s, 4);
    const foes = s.actors.filter((a) => a.team !== you(s).team);
    for (let guard = 0; guard < 200 && !s.lastRound; guard++) {
      const foe = foes.find((f) => f.alive);
      if (foe) shootDown(s, "you", foe.id);
      else run(s, 0.5);
    }
    expect(s.lastRound?.winner).toBe(you(s).team);
    expect(s.roundWins[you(s).team]).toBe(1);
    expect(s.round).toBe(2);
    expect(s.phase).toBe("deploy");
    for (const a of s.actors) {
      expect(a.squadLost).toBe(0);
      expect(a.alive).toBe(true);
      expect(a.fighterId).toBe(a.squad[0]);
    }
  });

  it("decides a round on the clock by fighters left, and two rounds take the match", () => {
    const s = squadMatch(20);
    run(s, 4);
    const foe = s.actors.find((a) => a.team !== you(s).team)!;
    shootDown(s, "you", foe.id);
    run(s, 30);
    expect(s.lastRound?.n).toBe(1);
    expect(s.lastRound?.winner).toBe(you(s).team);
    run(s, 4);
    shootDown(s, "you", foe.id);
    run(s, 30);
    expect(s.phase).toBe("over");
    expect(s.winner).toBe(you(s).team);
    expect(outcomeFor(s, you(s).team)).toBe("victory");
  });

  it("carries the squad and the rounds in the online snapshot", () => {
    const s = squadMatch();
    const snap = snapshot(s);
    expect(snap.rd).toBe(1);
    expect(snap.actors[0].qs).toHaveLength(5);
  });
});

describe("soft lock-on — brackets on the enemy in the aim cone", () => {
  it("locks the enemy straight ahead and says when it is in range", () => {
    const s = squadMatch();
    run(s, 4);
    const me = you(s);
    const foe = s.actors.find((a) => a.team !== me.team)!;
    foe.pos = { x: me.pos.x, z: me.pos.z + 5 };
    me.yaw = 0;
    for (const o of s.actors) if (o !== me && o !== foe) o.pos = { x: me.pos.x + 40, z: me.pos.z - 40 };
    const lock = lockTarget(s, me);
    expect(lock?.target.id).toBe(foe.id);
    expect(lock?.inRange).toBe(true);
    me.yaw = Math.PI;
    expect(lockTarget(s, me)).toBeNull();
  });
});

// --- movement: walk, sprint, crouch, jump over, climb onto, never through ----

import { floorAt, SPRINT, CROUCH } from "./engine";
import { BARRIER_H, MAPS } from "./maps";

/** Put you somewhere on the map, standing still, facing `aim`. */
function place(s: MatchState, x: number, z: number) {
  const me = you(s);
  me.pos = { x, z };
  me.vel = { x: 0, z: 0 };
  me.y = 0;
  me.vy = 0;
  me.grounded = true;
  return me;
}
const go = (aim: number, extra: Partial<Input> = {}): Input => ({
  ...hold,
  aim,
  mx: Math.sin(aim),
  mz: Math.cos(aim),
  ...extra,
});

describe("movement — third person, like the reference clips", () => {
  it("sprints faster than it runs, and crawls when crouched", () => {
    const speedOf = (extra: Partial<Input>) => {
      const s = match({ mapId: "paradise" });
      run(s, 4);
      const me = place(s, -20, -20);
      run(s, 0.5, () => ({ you: go(0, extra) }));
      return Math.hypot(me.vel.x, me.vel.z);
    };
    const runV = speedOf({});
    expect(speedOf({ sprint: true })).toBeCloseTo(runV * SPRINT, 1);
    expect(speedOf({ crouch: true })).toBeCloseTo(runV * CROUCH, 1);
  });

  it("eases into a run instead of jumping to full speed", () => {
    const s = match({ mapId: "paradise" });
    run(s, 4);
    const me = place(s, -20, -20);
    stepMatch(s, 1 / 60, { you: go(0) });
    const first = Math.hypot(me.vel.x, me.vel.z);
    run(s, 0.5, () => ({ you: go(0) }));
    expect(first).toBeLessThan(Math.hypot(me.vel.x, me.vel.z) * 0.3);
  });

  it("cannot shoot while sprinting", () => {
    const s = match({ mapId: "paradise" });
    run(s, 4);
    const me = place(s, -20, -20);
    const before = s.shots.length;
    run(s, 0.5, () => ({ you: go(0, { sprint: true, fire: true }) }));
    expect(me.sprint).toBe(true);
    expect(s.shots.filter((x) => x.owner === "you").length).toBe(before);
  });

  it("is stopped by cover it does not jump at", () => {
    // The Zoo's centre rock: 10 x 10, 2.4 m tall, so its near face is z = -5.
    const s = match({ mapId: "zoo" });
    run(s, 4);
    const me = place(s, 0, -9);
    run(s, 2, () => ({ you: go(0) }));
    expect(me.y).toBe(0);
    expect(me.pos.z).toBeLessThan(-5);
  });

  it("jumps up onto low cover and stands on it", () => {
    // Paradise's centre rock: 14 x 14 and 1.2 m tall.
    const s = match({ mapId: "paradise" });
    run(s, 4);
    const me = place(s, -2.5, -10);
    stepMatch(s, 1 / 60, { you: go(0, { jump: true }) });
    run(s, 1.2, () => ({ you: go(0) }));
    expect(me.pos.z).toBeGreaterThan(-7);
    expect(me.y).toBeCloseTo(1.2, 2);
    expect(me.grounded).toBe(true);
  });

  it("climbs onto a ledge it jumps into, if the top is within reach", () => {
    const s = match({ mapId: "zoo" });
    run(s, 4);
    const me = place(s, 0, -7);
    stepMatch(s, 1 / 60, { you: go(0, { jump: true }) });
    let climbed = false;
    for (let i = 0; i < 90; i++) {
      stepMatch(s, 1 / 60, { you: go(0) });
      if (s.t < me.mantleUntil) climbed = true;
    }
    expect(climbed).toBe(true);
    expect(me.y).toBeCloseTo(2.4, 2);
    expect(floorAt(me.pos.x, me.pos.z, me.y, gameMap("zoo").blocks)).toBeCloseTo(2.4, 2);
  });

  it("never passes through a wall, even on a 9 m leap", () => {
    // The Zoo's south-west wall: x -23..-9, z -17..-15, 4.2 m tall.
    const s = match({ mapId: "zoo", you: { name: "You", fighterId: "mantis" } });
    run(s, 4);
    const me = place(s, -16, -19);
    me.abilityReadyAt = 0;
    stepMatch(s, 1 / 60, { you: go(0, { ability: true }) });
    run(s, 1, () => ({ you: go(0) }));
    expect(me.pos.z).toBeLessThan(-15);
  });

  it("slides round a corner without snapping to the far side", () => {
    const s = match({ mapId: "zoo" });
    run(s, 4);
    const me = place(s, -8, -19);
    const aim = Math.atan2(-1, 1); // diagonally into the wall's end
    let last = { ...me.pos };
    let biggest = 0;
    for (let i = 0; i < 120; i++) {
      stepMatch(s, 1 / 60, { you: go(aim) });
      biggest = Math.max(biggest, Math.hypot(me.pos.x - last.x, me.pos.z - last.z));
      last = { ...me.pos };
      const inside = Math.abs(me.pos.x + 16) < 7 && Math.abs(me.pos.z + 16) < 1;
      expect(inside).toBe(false);
    }
    expect(biggest).toBeLessThan(0.3);
  });

  it("does not shoot through a wall", () => {
    const s = match({ mapId: "zoo" });
    run(s, 4);
    const me = place(s, -16, -19);
    const foe = s.actors.find((a) => a.team !== me.team)!;
    foe.pos = { x: -16, z: -13 };
    foe.y = 0;
    const hp = foe.hp;
    const ammo = me.ammo;
    run(s, 1.5, () => ({ you: { ...hold, aim: 0, fire: true } }));
    expect(me.ammo).toBeLessThan(ammo);
    expect(foe.hp).toBe(hp);
  });

  it("jumps clean over waist-high cover at a run, and lands on the far side", () => {
    // Paradise's west barrier: x -12..-8, z 11.4..12.6, 1.1 m tall.
    const s = match({ mapId: "paradise" });
    run(s, 4);
    const me = place(s, -10, 6);
    let jumped = false;
    let peak = 0;
    for (let i = 0; i < 150; i++) {
      const jump = !jumped && me.pos.z > 10;
      if (jump) jumped = true;
      stepMatch(s, 1 / 60, { you: go(0, { jump }) });
      peak = Math.max(peak, me.y);
    }
    expect(jumped).toBe(true);
    expect(peak).toBeGreaterThan(1.1);
    expect(me.pos.z).toBeGreaterThan(13);
    expect(me.y).toBe(0);
  });

  it("is stopped by waist-high cover it walks into without jumping", () => {
    const s = match({ mapId: "paradise" });
    run(s, 4);
    const me = place(s, -10, 8);
    run(s, 1.5, () => ({ you: go(0) }));
    expect(me.pos.z).toBeLessThan(11.4);
  });
});

describe("waist-high cover on every map", () => {
  for (const m of MAPS) {
    it(`${m.name}: mirrored, clear of other cover and of spawns`, () => {
      const low = m.blocks.filter((b) => b.kind === "barrier");
      expect(low.length).toBeGreaterThanOrEqual(4);
      expect(low.length % 2).toBe(0);
      for (const b of low) {
        expect(b.h).toBe(BARRIER_H);
        expect(low.some((o) => o.x === -b.x && o.z === -b.z)).toBe(true);
        expect(Math.abs(b.x) + b.w / 2).toBeLessThan(m.size / 2 - 1);
        expect(Math.abs(b.z) + b.d / 2).toBeLessThan(m.size / 2 - 1);
        for (const o of m.blocks) {
          if (o === b) continue;
          const gapX = Math.abs(o.x - b.x) - (o.w + b.w) / 2;
          const gapZ = Math.abs(o.z - b.z) - (o.d + b.d) / 2;
          expect(Math.max(gapX, gapZ), `${m.id} barrier at ${b.x},${b.z} touches ${o.kind} at ${o.x},${o.z}`).toBeGreaterThan(0.9);
        }
        for (const team of m.spawns) {
          for (const sp of team) {
            const dx = Math.max(0, Math.abs(sp.x - b.x) - b.w / 2);
            const dz = Math.max(0, Math.abs(sp.z - b.z) - b.d / 2);
            expect(Math.hypot(dx, dz)).toBeGreaterThan(2.5);
          }
        }
      }
    });
  }
});
