// ---------------------------------------------------------------------------
// God's Army — the lobby: finding a game, and agreeing to start one.
//
// Two things live here, and both are pure so they can be tested without a
// network and drawn the same way on every screen in the room:
//
//   OPEN GAMES — the list anyone sees without a code. A room's host announces
//   itself on one shared presence channel (net.ts `announceRoom`), so the list
//   is exactly the rooms whose host is connected RIGHT NOW. Nothing is stored,
//   so there is no such thing as a stale row to clean up: close the tab and the
//   game leaves the list by itself. `openGames` is what turns those raw
//   announcements into the list on screen — newest first, full and in-progress
//   games last, and anything older than the stale window dropped in case a
//   browser was suspended mid-tab rather than closed.
//
//   STARTING — the owner's rule, 2026-12-16: "majority rules for starting a
//   game. so if there is 2 ppl and 1 says start then it starts." So the host
//   does NOT own the start button. Everyone gets one, and the match begins the
//   moment half the room or more has pressed it: 1 of 2, 2 of 3, 2 of 4. One
//   person alone is a majority of one, which is what makes "open a room and
//   play" work while you wait for anyone to turn up.
//
// Pure: no React, no fetch, no storage, no clock of its own (every function
// that needs the time takes it).
// ---------------------------------------------------------------------------

import type { Member } from "./net";
import { gameMode, type ModeId } from "./modes";

/** A room announcing itself to everyone browsing the lobby. */
export interface OpenGame {
  /** The room code — what `joinRoom` takes. */
  code: string;
  /** The host's name, as the list shows it. */
  host: string;
  modeId: ModeId;
  mapId: string;
  /** Real people in the room (bots are never counted). */
  players: number;
  /** Seats for people in this mode, both teams. */
  max: number;
  /** True once the match is running: joiners come in for the next round. */
  playing: boolean;
  /** Whether empty seats get bots. Shown so nobody joins a game expecting 4v4. */
  bots: boolean;
  /** When the host last said anything, ms since the epoch. */
  at: number;
}

/**
 * How long an announcement is trusted.
 *
 * Presence removes a room the instant its host disconnects, so this is only a
 * guard for the case it does not cover: a laptop that sleeps with the tab open,
 * whose socket survives long enough to leave a game nobody is in.
 *
 * Ten minutes, not two, because of what the refresh costs. Supabase presence
 * keeps one entry per `track()` call and APPENDS rather than replacing —
 * measured on 2026-12-16: six tracks in six seconds left five entries for one
 * key — and every entry is re-broadcast to every browser on every sync. A
 * 25-second heartbeat would therefore grow the room's payload all evening and
 * end as the lag it was meant to prevent. The host re-announces only when
 * something about the room actually changes, plus once every four minutes to
 * keep this window open, so a long night costs about fifteen entries an hour
 * instead of a hundred and forty.
 */
export const STALE_MS = 600_000;

/** Seats for real people in a mode — what the lobby counts "3 / 6" against. */
export function seatsFor(modeId: ModeId): number {
  const mode = gameMode(modeId);
  return mode.freeForAll ? Math.max(2, mode.perTeam * 6) : mode.perTeam * 2;
}

/** A game nobody can join: it is full, or it is already being played. */
export function isJoinable(g: OpenGame): boolean {
  return !g.playing && g.players < g.max;
}

/** Why a row's Join is off, in the words the row prints. "" when it is on. */
export function joinBlockedBecause(g: OpenGame): string {
  if (g.playing) return "In a match";
  if (g.players >= g.max) return "Full";
  return "";
}

/**
 * The list on screen: fresh announcements only, joinable games first, then the
 * fullest, then the newest. Rooms you are already in are dropped — "join" on
 * the room you are sitting in is a button that cannot do anything.
 */
export function openGames(rows: OpenGame[], now: number, mine?: string | null): OpenGame[] {
  const fresh = rows.filter((g) => g.code && g.code !== mine && now - g.at < STALE_MS);
  // One row per code: a host that reconnects can briefly announce twice.
  const byCode = new Map<string, OpenGame>();
  for (const g of fresh) {
    const seen = byCode.get(g.code);
    if (!seen || g.at > seen.at) byCode.set(g.code, g);
  }
  return [...byCode.values()].sort((a, b) => {
    const ja = isJoinable(a) ? 0 : 1;
    const jb = isJoinable(b) ? 0 : 1;
    if (ja !== jb) return ja - jb;
    if (a.players !== b.players) return b.players - a.players;
    return b.at - a.at;
  });
}

/**
 * How many presses start the match: half the room, rounded up.
 *
 * 1 of 1, 1 of 2, 2 of 3, 2 of 4, 3 of 5. The owner's example is the 1-of-2
 * case, which is why this is "half or more" rather than "more than half".
 */
export function votesNeeded(people: number): number {
  return Math.max(1, Math.ceil(people / 2));
}

export interface StartVote {
  /** People who have pressed Start. */
  votes: number;
  /** People in the room. */
  people: number;
  needed: number;
  /** True when the match should begin. */
  go: boolean;
  /** The line under the button: "1 of 2 ready" / "Starting…". */
  line: string;
}

/**
 * Where the room's start vote stands.
 *
 * An empty member list is the offline room (Supabase unconfigured, or the
 * channel still connecting): one player, their own vote, so pressing Start
 * always works rather than hanging on a room that will never have anyone in it.
 */
export function startVote(members: Member[], meVoted = false): StartVote {
  const people = Math.max(1, members.length);
  const votes = members.length === 0 ? (meVoted ? 1 : 0) : members.filter((m) => m.ready).length;
  const needed = votesNeeded(people);
  const go = votes >= needed;
  return {
    votes,
    people,
    needed,
    go,
    line: go
      ? "Starting…"
      : people === 1
        ? "Press Start when you're ready"
        : `${votes} of ${needed} ready · ${people} in the room`,
  };
}

/**
 * Whether this room can start at all, with a plain reason when it cannot.
 *
 * With bots off a match needs two real people, because a one-sided fight is
 * not a game. That is the only thing the room is stopped from doing — picking
 * bots is always allowed, including alone.
 */
export function startBlockedBecause(members: Member[], bots: boolean): string {
  if (bots) return "";
  const people = Math.max(1, members.length);
  if (people < 2) return "Waiting for someone to join — or switch bots back on to play now.";
  return "";
}

/**
 * Who sits where when the match starts.
 *
 * Real people take their seats first, in the order the room has them, split
 * evenly between the sides; bots fill what is left when the room wants them.
 * With bots off the teams are only as big as the people present, so three
 * friends play 2v1 rather than waiting for a fourth.
 */
export interface Seating {
  /** Real people, in order, with the side each plays on. */
  people: { id: string; team: number }[];
  /** How many bots each side gets. */
  bots: number[];
  /** Fighters per side once everyone is seated. */
  perTeam: number;
}

export function seating(members: Member[], modeId: ModeId, wantBots: boolean): Seating {
  const mode = gameMode(modeId);
  const list = members.length ? members : [];
  const people = list.map((m, i) => ({ id: m.id, team: mode.freeForAll ? i : i % 2 }));

  if (wantBots) {
    const perTeam = mode.perTeam;
    const sides = mode.freeForAll ? 1 : 2;
    const bots: number[] = [];
    for (let t = 0; t < sides; t++) {
      const here = people.filter((p) => (mode.freeForAll ? true : p.team === t)).length;
      bots.push(Math.max(0, (mode.freeForAll ? perTeam * 6 : perTeam) - here));
    }
    return { people, bots, perTeam };
  }

  // People only: the sides are as even as the room allows.
  const sides = mode.freeForAll ? 1 : 2;
  const biggest = mode.freeForAll
    ? people.length
    : Math.max(1, ...[0, 1].map((t) => people.filter((p) => p.team === t).length));
  return { people, bots: new Array(sides).fill(0), perTeam: biggest };
}
