// The bots are the match. If they jam against a shelf the whole game is a
// walk through an empty store, which is exactly what shipped the first time:
// four of six fighters dealt literally zero damage in a full minute. These
// tests run a real match and measure it, so that cannot come back quietly.

import { describe, expect, it } from "vitest";
import { createMatch, stepMatch, type MatchState } from "./engine";
import { botInputs, botInput, skillAt } from "./bots";

function run(seconds: number, mapId = "megamart"): MatchState {
  const s = createMatch({
    modeId: "t3v3",
    mapId,
    seed: `fight-${mapId}`,
    you: { name: "Recruit", fighterId: "werewolf" },
    others: [
      { name: "Mary Christmas", fighterId: "bigfoot" },
      { name: "Justin Case", fighterId: "tiger" },
      { name: "Munny Hunny", fighterId: "gnome" },
      { name: "ICU", fighterId: "bear" },
      { name: "Love Bug", fighterId: "tarantula" },
    ],
  });
  for (let i = 0; i < 60 * seconds; i += 1) {
    stepMatch(s, 1 / 60, botInputs(s, skillAt(0.55)));
  }
  return s;
}

describe("bots fight", () => {
  it("every bot gets into the fight inside a minute", () => {
    const s = run(60);
    const bots = s.actors.filter((a) => a.bot);
    expect(bots).toHaveLength(5);
    for (const b of bots) {
      expect(b.damage, `${b.name} never landed a shot`).toBeGreaterThan(0);
    }
  });

  it("a minute of 3v3 produces kills, not a stalemate", () => {
    const s = run(60);
    expect(s.score[0] + s.score[1]).toBeGreaterThanOrEqual(2);
  });

  it("nobody is left standing in the same spot they spawned on", () => {
    const s = createMatch({
      modeId: "t3v3",
      mapId: "megamart",
      seed: "move",
      you: { name: "Recruit", fighterId: "werewolf" },
      others: [
        { name: "a", fighterId: "bigfoot" },
        { name: "b", fighterId: "tiger" },
        { name: "c", fighterId: "gnome" },
        { name: "d", fighterId: "bear" },
        { name: "e", fighterId: "tarantula" },
      ],
    });
    const start = s.actors.map((a) => ({ ...a.pos }));
    for (let i = 0; i < 60 * 20; i += 1) {
      stepMatch(s, 1 / 60, botInputs(s, skillAt(0.55)));
    }
    s.actors.forEach((a, i) => {
      if (!a.bot) return;
      const gone = Math.hypot(a.pos.x - start[i].x, a.pos.z - start[i].z);
      expect(gone, `${a.name} never left its pad`).toBeGreaterThan(3);
    });
  });

  it("a bot walled in slides instead of grinding into the wall", () => {
    const s = run(0.1);
    const bot = s.actors.find((a) => a.bot)!;
    const foe = s.actors.find((a) => a.bot && a.team !== bot.team)!;
    // Put it hard against the north wall with its target straight through it.
    bot.pos = { x: 0, z: -30.5 };
    foe.pos = { x: 0, z: -40 };
    bot.botTargetId = foe.id;
    bot.botMark = { x: 0, z: -30.5 };
    bot.botCheckAt = s.t;
    // One check marks it stuck, the next input comes out sideways.
    botInput(s, bot, skillAt(0.55));
    s.t += 0.6;
    bot.botCheckAt = s.t;
    const stuck = botInput(s, bot, skillAt(0.55));
    expect(Math.abs(stuck.mx)).toBeGreaterThan(0.5);
  });

  it("works on an open map too", () => {
    const s = run(45, "paradise");
    expect(s.actors.filter((a) => a.bot && a.damage > 0).length).toBeGreaterThanOrEqual(4);
  });
});

describe("bots move like players", () => {
  it("vault the waist-high cover in their way instead of sliding along it", () => {
    let vaults = 0;
    for (const mapId of ["paradise", "zoo", "alley", "megamart"]) {
      const s = createMatch({
        modeId: "t3v3",
        mapId,
        seed: `vault-${mapId}`,
        you: { name: "Recruit", fighterId: "werewolf" },
        others: [
          { name: "A", fighterId: "tiger" },
          { name: "B", fighterId: "bear" },
          { name: "C", fighterId: "mantis" },
        ],
      });
      for (let i = 0; i < 60 * 40; i += 1) {
        stepMatch(s, 1 / 60, botInputs(s, skillAt(0.55)));
        for (const a of s.actors) if (a.bot && a.vaulting && s.t < a.mantleUntil && s.t - (a.mantleUntil - 0.5) < 1 / 60) vaults += 1;
      }
    }
    expect(vaults).toBeGreaterThan(0);
  });
});
