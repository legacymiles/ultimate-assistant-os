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
    const f = fighter(me.fighterId);
    me.pos = { x: 5.5, z: -10 };
    const firing = (): Record<string, Input> => ({ you: { ...hold, fire: true } });

    // Hold the trigger until the magazine is gone.
    run(s, f.magazine / f.fireRate + 1, firing);
    expect(me.ammo).toBe(0);
    expect(me.reloadAt).toBeGreaterThan(0);

    // It reloads on its own and carries on.
    run(s, f.reload + 0.3, firing);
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

    const shielded = { ...me };
    me.shieldUntil = s.t + 5;
    const before = me.hp;
    run(s, 1.5, () => ({ [foe.id]: { ...hold, aim: Math.PI, fire: true } }));
    const withShield = before - me.hp;

    expect(withShield).toBeGreaterThan(0);
    // A quarter of the damage means a fighter survives far longer.
    expect(withShield).toBeLessThan(fighter(foe.fighterId).damage * 1.5);
    void shielded;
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
