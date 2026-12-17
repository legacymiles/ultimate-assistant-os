import { describe, expect, it } from "vitest";
import {
  STALE_MS,
  isJoinable,
  joinBlockedBecause,
  openGames,
  seating,
  seatsFor,
  startBlockedBecause,
  startVote,
  votesNeeded,
  type OpenGame,
} from "./lobby";
import type { Member } from "./net";

const NOW = 1_700_000_000_000;

function game(patch: Partial<OpenGame> = {}): OpenGame {
  return {
    code: "AB12",
    host: "Willie",
    modeId: "t3v3",
    mapId: "zoo",
    players: 1,
    max: 6,
    playing: false,
    bots: true,
    at: NOW,
    ...patch,
  };
}

function member(id: string, ready = false): Member {
  return { id, name: id, fighterId: "bear", team: 0, host: false, ready };
}

describe("starting a match", () => {
  // The owner's rule, 2026-12-16: "if there is 2 ppl and 1 says start then it
  // starts". Half the room, rounded up — never "more than half".
  it("needs half the room, rounded up", () => {
    expect(votesNeeded(1)).toBe(1);
    expect(votesNeeded(2)).toBe(1);
    expect(votesNeeded(3)).toBe(2);
    expect(votesNeeded(4)).toBe(2);
    expect(votesNeeded(5)).toBe(3);
    expect(votesNeeded(6)).toBe(3);
  });

  it("starts when one of two people presses Start", () => {
    const v = startVote([member("a", true), member("b")]);
    expect(v.votes).toBe(1);
    expect(v.needed).toBe(1);
    expect(v.go).toBe(true);
  });

  it("holds at one of three, and goes at two", () => {
    const one = startVote([member("a", true), member("b"), member("c")]);
    expect(one.go).toBe(false);
    expect(one.line).toBe("1 of 2 ready · 3 in the room");

    const two = startVote([member("a", true), member("b", true), member("c")]);
    expect(two.go).toBe(true);
    expect(two.line).toBe("Starting…");
  });

  it("lets one person alone start", () => {
    expect(startVote([member("a", true)]).go).toBe(true);
    expect(startVote([member("a")]).go).toBe(false);
  });

  it("treats an empty room as the player's own, so offline still plays", () => {
    expect(startVote([], true).go).toBe(true);
    expect(startVote([], false).go).toBe(false);
    expect(startVote([], false).line).toBe("Press Start when you're ready");
  });

  it("only blocks a people-only match that has nobody to play against", () => {
    expect(startBlockedBecause([member("a")], true)).toBe("");
    expect(startBlockedBecause([member("a")], false)).toContain("Waiting for someone");
    expect(startBlockedBecause([member("a"), member("b")], false)).toBe("");
  });
});

describe("the list of open games", () => {
  it("drops an announcement older than the stale window", () => {
    const rows = [game({ code: "AAAA" }), game({ code: "BBBB", at: NOW - STALE_MS - 1 })];
    expect(openGames(rows, NOW).map((g) => g.code)).toEqual(["AAAA"]);
  });

  it("never lists the room you are already in", () => {
    const rows = [game({ code: "AAAA" }), game({ code: "BBBB" })];
    expect(openGames(rows, NOW, "AAAA").map((g) => g.code)).toEqual(["BBBB"]);
  });

  it("keeps one row per code, the newest", () => {
    const rows = [game({ code: "AAAA", players: 1, at: NOW - 5000 }), game({ code: "AAAA", players: 3, at: NOW })];
    const out = openGames(rows, NOW);
    expect(out).toHaveLength(1);
    expect(out[0].players).toBe(3);
  });

  it("puts joinable games first, fullest first within those", () => {
    const rows = [
      game({ code: "FULL", players: 6, max: 6 }),
      game({ code: "ONE", players: 1 }),
      game({ code: "PLAY", playing: true }),
      game({ code: "FOUR", players: 4 }),
    ];
    expect(openGames(rows, NOW).map((g) => g.code)).toEqual(["FOUR", "ONE", "FULL", "PLAY"]);
  });

  it("says why a row cannot be joined", () => {
    expect(joinBlockedBecause(game())).toBe("");
    expect(joinBlockedBecause(game({ playing: true }))).toBe("In a match");
    expect(joinBlockedBecause(game({ players: 6, max: 6 }))).toBe("Full");
    expect(isJoinable(game())).toBe(true);
    expect(isJoinable(game({ players: 6, max: 6 }))).toBe(false);
  });

  it("counts both teams' seats for a mode", () => {
    expect(seatsFor("t3v3")).toBe(6);
    expect(seatsFor("t4v4")).toBe(8);
    expect(seatsFor("ffa")).toBeGreaterThanOrEqual(2);
  });
});

describe("seating", () => {
  it("splits people between the sides and fills the rest with bots", () => {
    const s = seating([member("a"), member("b"), member("c")], "t3v3", true);
    expect(s.people.map((p) => p.team)).toEqual([0, 1, 0]);
    // Side 0 has two people, side 1 has one: 1 bot and 2 bots fill a 3v3.
    expect(s.bots).toEqual([1, 2]);
    expect(s.perTeam).toBe(3);
  });

  it("with bots off, the teams are only as big as the people here", () => {
    const s = seating([member("a"), member("b"), member("c")], "t3v3", false);
    expect(s.bots).toEqual([0, 0]);
    expect(s.perTeam).toBe(2);
  });

  it("seats one person alone against a full side of bots", () => {
    const s = seating([member("a")], "t3v3", true);
    expect(s.people).toEqual([{ id: "a", team: 0 }]);
    expect(s.bots).toEqual([2, 3]);
  });
});
