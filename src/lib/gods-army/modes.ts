// ---------------------------------------------------------------------------
// God's Army — the eight modes.
// ---------------------------------------------------------------------------

import type { ObjectiveKind } from "./objectives";

export type ModeId = "ffa" | "t3v3" | "t4v4" | "adventure" | "offer" | "squad" | "dom" | "ctf";

export interface GameMode {
  id: ModeId;
  name: string;
  tagline: string;
  /** Fighters per side. FFA puts everyone on their own side-of-one. */
  perTeam: number;
  /** Seconds. */
  duration: number;
  /** Kills that end it early. 0 = run the clock. */
  scoreLimit: number;
  /** Seconds before you come back. 0 = you do not. */
  respawn: number;
  /** Everyone for themselves. */
  freeForAll: boolean;
  /** Last side standing wins, clock or no clock. */
  elimination: boolean;
  /** Fighters each player brings; each gets one life and the next deploys when it falls. */
  squad?: number;
  /** Rounds in the match (best of). A round ends when a side runs out of fighters or the clock does. */
  rounds?: number;
  /** An objective mode: the objective is the score and kills add nothing to it. */
  objective?: ObjectiveKind;
  blurb: string;
}

export const MODES: GameMode[] = [
  {
    id: "ffa",
    name: "Free For All",
    tagline: "Everyone is the other team",
    perTeam: 1,
    duration: 180,
    scoreLimit: 12,
    respawn: 4,
    freeForAll: true,
    elimination: false,
    blurb:
      "Six fighters, no friends. Everybody reads as demonic to everybody else — " +
      "the only halo on the map is yours.",
  },
  {
    id: "t3v3",
    name: "3v3",
    tagline: "The standard match",
    perTeam: 3,
    duration: 210,
    scoreLimit: 14,
    respawn: 5,
    freeForAll: false,
    elimination: false,
    blurb: "Three a side, rolling respawns, first to fourteen or the clock decides.",
  },
  {
    id: "t4v4",
    name: "4v4",
    tagline: "Bigger, louder",
    perTeam: 4,
    duration: 240,
    scoreLimit: 18,
    respawn: 5,
    freeForAll: false,
    elimination: false,
    blurb: "Four a side. More bodies, more angles, more going on than you can watch.",
  },
  {
    id: "adventure",
    name: "Team Up Adventure",
    tagline: "You and your squad against the horde",
    perTeam: 3,
    duration: 300,
    scoreLimit: 0,
    respawn: 8,
    freeForAll: false,
    elimination: false,
    blurb:
      "Your side is real players and allied bots; the other side keeps coming and " +
      "keeps getting stronger. Survive the clock together.",
  },
  {
    id: "offer",
    name: "Offer You Can't Refuse",
    tagline: "One life. That is the offer.",
    perTeam: 4,
    duration: 240,
    scoreLimit: 0,
    respawn: 0,
    freeForAll: false,
    elimination: true,
    blurb:
      "No respawn, no second chance, no coming back. Last side with anybody " +
      "breathing takes it.",
  },
];

MODES.push({
  id: "squad",
  name: "Squad Battle",
  tagline: "Five fighters, one life each, best of three",
  perTeam: 3,
  duration: 100,
  scoreLimit: 0,
  respawn: 2.5,
  freeForAll: false,
  elimination: false,
  squad: 5,
  rounds: 3,
  blurb:
    "Bring a squad of five. Every fighter gets one life — when one falls the next " +
    "deploys. Run the other side out of fighters to take the round; two rounds takes it.",
});

MODES.push(
  {
    id: "dom",
    name: "Domination",
    tagline: "Hold the ground",
    perTeam: 4,
    duration: 300,
    scoreLimit: 150,
    respawn: 5,
    freeForAll: false,
    elimination: false,
    objective: "dom",
    blurb:
      "Three zones — A, B, C. Stand in one with nobody from their side and it turns yours. " +
      "Every zone you hold scores a point a second; first to 150.",
  },
  {
    id: "ctf",
    name: "Capture the Flag",
    tagline: "Take theirs. Keep yours.",
    perTeam: 4,
    duration: 360,
    scoreLimit: 3,
    respawn: 6,
    freeForAll: false,
    elimination: false,
    objective: "ctf",
    blurb:
      "Run into their base, grab the flag, bring it home while yours is still there. " +
      "Kill a carrier and the flag drops. Three captures takes it.",
  },
);

export const MODES_BY_ID: Record<ModeId, GameMode> = Object.fromEntries(
  MODES.map((m) => [m.id, m]),
) as Record<ModeId, GameMode>;

export function gameMode(id: ModeId): GameMode {
  return MODES_BY_ID[id] ?? MODES[1];
}
