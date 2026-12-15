// ---------------------------------------------------------------------------
// The Kids Arcade — three age groups and the games each one gets.
//
// A child does not grow by settings, they grow by months, and a game that was
// perfect at ten months is boring at twenty. So the arcade is three shelves:
//
//   Babies   0–1   cause and effect: every touch is correct (the original games)
//   Toddlers 1–3   goals: drag it there, match it, count it, and win
//   Kids     3–6   real games: levels, steering, building, unlockables
//
// A game can sit on more than one shelf (the camera and the messages game are
// on all three and change with the age). Pure data, tested: no DOM.
// ---------------------------------------------------------------------------

import type { GameId } from "./types";

export type AgeGroup = "baby" | "toddler" | "kid";

export interface AgeInfo {
  id: AgeGroup;
  label: string;
  range: string;
  /** Four words a parent reads on the age card. */
  line: string;
  /** The shelf's own colour world. Each age has a personality; the system is shared. */
  hue: number;
  hue2: number;
}

export const AGE_GROUPS: readonly AgeInfo[] = [
  { id: "baby", label: "Babies", range: "0–1 years", line: "Colours, sounds, big happy touches", hue: 330, hue2: 280 },
  { id: "toddler", label: "Toddlers", range: "1–3 years", line: "Drag it, match it, win it", hue: 38, hue2: 12 },
  { id: "kid", label: "Kids", range: "3–6 years", line: "Race, build, solve, unlock", hue: 205, hue2: 250 },
];

export function ageInfo(id: AgeGroup): AgeInfo {
  return AGE_GROUPS.find((a) => a.id === id) ?? AGE_GROUPS[0];
}

/** The new games the arcade adds on top of the original eleven. */
export type NewGameId =
  | "race"
  | "rescue"
  | "shapes"
  | "memory"
  | "count"
  | "messages"
  | "turbo"
  | "catcher"
  | "puzzle"
  | "colorlab"
  | "city"
  | "musicmaker"
  | "blast"
  | "dash"
  | "fishing"
  | "sort"
  | "tower"
  | "popup";

export type ArcadeId = GameId | NewGameId;

export interface ArcadeGame {
  id: ArcadeId;
  name: string;
  /** One short line on the poster. A child cannot read it; the parent can. */
  tagline: string;
  ages: readonly AgeGroup[];
  hue: number;
  /** The game puts the child's own character on screen. */
  character?: boolean;
  /** Shown as a ribbon on the poster. */
  ribbon?: "New" | "Star game";
  /**
   * Win-based games report wins and earn stars; the baby toys never fail and
   * never score, so they only count plays.
   */
  scored: boolean;
}

export const ARCADE: readonly ArcadeGame[] = [
  // --- toddler stars -------------------------------------------------------
  { id: "race", name: "Race to the Finish", tagline: "Drag the car to the crown!", ages: ["toddler", "kid"], hue: 12, character: true, ribbon: "Star game", scored: true },
  { id: "rescue", name: "Animal Rescue", tagline: "Take every animal home", ages: ["toddler"], hue: 140, scored: true, ribbon: "New" },
  { id: "shapes", name: "Shape Builder", tagline: "Fit the shapes in place", ages: ["toddler", "kid"], hue: 265, scored: true, ribbon: "New" },
  { id: "memory", name: "Memory Adventure", tagline: "Find the matching pairs", ages: ["toddler", "kid"], hue: 300, scored: true, ribbon: "New" },
  { id: "count", name: "Hungry Monster", tagline: "Count the snacks, feed the monster", ages: ["toddler"], hue: 95, character: false, scored: true, ribbon: "New" },
  { id: "sort", name: "Tidy Time", tagline: "Put every toy in the right bin", ages: ["toddler", "kid"], hue: 25, scored: true, ribbon: "New" },
  { id: "tower", name: "Block Tower", tagline: "Tap to drop, reach the clouds", ages: ["toddler", "kid"], hue: 210, character: true, scored: true, ribbon: "New" },
  // --- kids ----------------------------------------------------------------
  { id: "turbo", name: "Turbo Track", tagline: "Steer, collect stars, beat the level", ages: ["kid"], hue: 200, character: true, ribbon: "Star game", scored: true },
  { id: "puzzle", name: "Puzzle Adventure", tagline: "Solve a puzzle, open a new world", ages: ["kid"], hue: 175, scored: true, ribbon: "New" },
  { id: "city", name: "Build a City", tagline: "Roads, houses, cars — your town", ages: ["kid"], hue: 48, scored: false, ribbon: "New" },
  { id: "catcher", name: "Star Catcher", tagline: "Catch the falling stars", ages: ["kid"], hue: 230, character: true, scored: true, ribbon: "New" },
  { id: "colorlab", name: "Color Lab", tagline: "Mix colours, paint the world", ages: ["toddler", "kid"], hue: 320, scored: false, ribbon: "New" },
  { id: "musicmaker", name: "Music Maker", tagline: "Make a song that loops", ages: ["kid"], hue: 280, scored: false, ribbon: "New" },
  { id: "blast", name: "Space Blasters", tagline: "Pop the bubbles, fill the row", ages: ["kid"], hue: 260, character: true, scored: true, ribbon: "New" },
  { id: "dash", name: "Dino Dash", tagline: "Tap to jump, ride to the flag", ages: ["toddler", "kid"], hue: 150, character: true, scored: true, ribbon: "New" },
  // --- every age -----------------------------------------------------------
  { id: "messages", name: "Message Friends", tagline: "Send a message to a friend", ages: ["baby", "toddler", "kid"], hue: 190, scored: false, ribbon: "New" },
  { id: "faces", name: "Silly Faces", tagline: "Magic mirror filters", ages: ["baby", "toddler", "kid"], hue: 28, scored: false },
  { id: "fishing", name: "Fishing Friends", tagline: "Drop the line, the fish come to you", ages: ["baby", "toddler"], hue: 198, character: true, scored: true, ribbon: "New" },
  { id: "popup", name: "Pop-Up Pals", tagline: "Tap the animals popping up", ages: ["baby", "toddler"], hue: 110, scored: true, ribbon: "New" },
  // --- the original baby games -------------------------------------------
  { id: "balloons", name: "Balloon Pop", tagline: "Pop the glossy balloons", ages: ["baby", "toddler"], hue: 330, scored: false },
  { id: "music", name: "Musical Playroom", tagline: "Six toy instruments", ages: ["baby", "toddler"], hue: 265, scored: false },
  { id: "bubbles", name: "Bubbles", tagline: "Rainbow bubbles go bloop", ages: ["baby"], hue: 195, scored: false },
  { id: "fireworks", name: "Fireworks", tagline: "Tap the sky, light it up", ages: ["baby", "toddler"], hue: 250, scored: false },
  { id: "jelly", name: "Jelly Friends", tagline: "Squish and fling", ages: ["baby"], hue: 310, scored: false },
  { id: "aquarium", name: "Aquarium", tagline: "Feed the fish", ages: ["baby", "toddler"], hue: 185, scored: false },
  { id: "zoom", name: "Zoom Zoom", tagline: "Beep beep, here comes a bus", ages: ["baby", "toddler"], hue: 42, scored: false },
  { id: "peekaboo", name: "Peekaboo", tagline: "Who is hiding?", ages: ["baby", "toddler"], hue: 135, scored: false },
  { id: "sparkle", name: "Finger Paint", tagline: "Paint with light", ages: ["baby", "toddler"], hue: 190, scored: false },
  { id: "eggs", name: "Hide and Seek", tagline: "Crack the eggs open", ages: ["baby", "toddler"], hue: 35, scored: false },
];

/** Every game the arcade knows, by id. */
export function arcadeGame(id: ArcadeId): ArcadeGame | undefined {
  return ARCADE.find((g) => g.id === id);
}

/**
 * The shelf for an age, in the order it is shown: the star game first, then
 * the new games, then everything else in catalogue order.
 */
export function libraryFor(age: AgeGroup): ArcadeGame[] {
  const shelf = ARCADE.filter((g) => g.ages.includes(age));
  const rank = (g: ArcadeGame) =>
    g.id === STAR[age] ? -1 : g.ribbon === "Star game" ? 0 : g.ribbon === "New" ? 1 : 2;
  return shelf
    .map((g, i) => ({ g, i }))
    .sort((a, b) => rank(a.g) - rank(b.g) || a.i - b.i)
    .map((x) => x.g);
}

/**
 * Each shelf's headline game. Babies lead with a toy that cannot be got wrong;
 * toddlers and kids lead with the race, the arcade's star.
 */
const STAR: Record<AgeGroup, ArcadeId> = { baby: "balloons", toddler: "race", kid: "race" };

/** The game whose poster stands for the age on the welcome screen's age card. */
export const AGE_CARD: Record<AgeGroup, ArcadeId> = { baby: "balloons", toddler: "race", kid: "turbo" };

/** The game on the big hero poster with the START button. */
export function featuredFor(age: AgeGroup): ArcadeGame {
  return libraryFor(age)[0];
}

export function isAgeGroup(v: unknown): v is AgeGroup {
  return v === "baby" || v === "toddler" || v === "kid";
}
