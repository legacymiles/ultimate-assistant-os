// ---------------------------------------------------------------------------
// Animal Rescue — the rules, with no canvas in sight.
//
// A toddler drags each wandering animal to its home. What "its home" means is
// the whole difficulty curve, and it changes in three steps because those are
// three different things a one-to-three-year-old learns:
//
//   levels 1–3   COLOUR       a red puppy goes to the red house. The first
//                             thing a toddler can match, and the first level
//                             only uses two colours that cannot be confused.
//   levels 4–7   ENVIRONMENT  the fish goes to the pond, the bird to the nest.
//                             Knowing where an animal lives — the colours are
//                             natural now, so colour no longer gives it away.
//   levels 8–10  SHAPE        every house looks the same; only the mark on
//                             the door matches the tag on the animal's collar.
//
// From level 6 one extra "decoy" home belongs to nobody, so the last animal is
// not a free gimme. Homes shrink a little and sit further away as levels rise.
//
// One trap the environment rule has to avoid: a pond (fish), open water (duck)
// and a lily pad (frog) are all blue-and-wet, and a two-year-old cannot be
// asked to tell them apart. So a round holds AT MOST ONE water animal or water
// home, decoys included. Tested.
//
// The screen layout lives here too, because "is any home bigger than 90 px and
// out of the corners the parent's lock uses?" is a question a test can answer.
// ---------------------------------------------------------------------------

export type AnimalKind = "puppy" | "kitten" | "duck" | "frog" | "bunny" | "piglet" | "fish" | "bird";
export const ANIMALS: readonly AnimalKind[] = ["puppy", "kitten", "duck", "frog", "bunny", "piglet", "fish", "bird"];

export type MatchMode = "colour" | "environment" | "shape";

export type HomeKind = "house" | "doghouse" | "basket" | "pond" | "water" | "lilypad" | "burrow" | "mud" | "nest";

/** Where each animal really lives. */
export const NATURAL_HOME: Readonly<Record<AnimalKind, HomeKind>> = {
  puppy: "doghouse",
  kitten: "basket",
  duck: "water",
  frog: "lilypad",
  bunny: "burrow",
  piglet: "mud",
  fish: "pond",
  bird: "nest",
};

/** The animals whose homes are all blue and wet — never two in one round. */
export const WATER_ANIMALS: readonly AnimalKind[] = ["fish", "duck", "frog"];
const isWater = (k: AnimalKind) => WATER_ANIMALS.includes(k);

/** The natural coat of each animal, used outside colour levels. */
export const NATURAL_HUE: Readonly<Record<AnimalKind, number>> = {
  puppy: 30,
  kitten: 22,
  duck: 50,
  frog: 110,
  bunny: 0,
  piglet: 345,
  fish: 18,
  bird: 205,
};

export type Mark = "circle" | "square" | "triangle" | "star" | "heart" | "diamond";
export const MARKS: readonly Mark[] = ["circle", "square", "triangle", "star", "heart", "diamond"];

export interface Colour {
  name: string;
  hue: number;
}

/** Colours a toddler can name and tell apart, most distinct first. */
export const COLOURS: readonly Colour[] = [
  { name: "red", hue: 2 },
  { name: "blue", hue: 212 },
  { name: "yellow", hue: 50 },
  { name: "green", hue: 125 },
  { name: "purple", hue: 278 },
  { name: "orange", hue: 26 },
  { name: "pink", hue: 325 },
];

/** Shape-level homes are all one warm cottage colour, so only the mark differs. */
export const COTTAGE_HUE = 28;

export interface RescueSpec {
  level: number;
  /** Animals to bring home. */
  count: number;
  mode: MatchMode;
  /** Extra homes that belong to nobody. */
  decoys: number;
  /** Home size multiplier: big at the start. */
  homeScale: number;
  /** Homes sit lower, closer to the animals. */
  close: boolean;
  /** Wander speed multiplier. */
  wander: number;
  /** Drop radius as a fraction of the home size (always ≥ 0.6). */
  snap: number;
}

export const clampLevel = (level: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(level) ? level : 1)));

export function rescueSpec(levelIn: number): RescueSpec {
  const level = clampLevel(levelIn);
  const mode: MatchMode = level <= 3 ? "colour" : level <= 7 ? "environment" : "shape";
  const COUNT = [2, 3, 3, 3, 4, 3, 4, 3, 4, 4];
  return {
    level,
    count: COUNT[level - 1],
    mode,
    decoys: level >= 6 ? 1 : 0,
    homeScale: 1.12 - (level - 1) * 0.03,
    close: level <= 2,
    wander: 0.6 + (level - 1) * 0.07,
    snap: Math.max(0.62, 0.8 - (level - 1) * 0.02),
  };
}

export interface AnimalPlan {
  kind: AnimalKind;
  hue: number;
  /** The spoken colour name at colour levels. */
  colour: string | null;
  /** Collar tag at shape levels. */
  mark: Mark | null;
  /** Index into the round's homes. */
  home: number;
}

export interface HomePlan {
  kind: HomeKind;
  hue: number;
  colour: string | null;
  mark: Mark | null;
  decoy: boolean;
}

export interface RescueRound {
  spec: RescueSpec;
  animals: AnimalPlan[];
  homes: HomePlan[];
}

type Rng = () => number;

function shuffle<T>(xs: readonly T[], rng: Rng): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Distinct animal kinds, at most one from the water group across `total` picks. */
function pickKinds(total: number, rng: Rng): AnimalKind[] {
  const out: AnimalKind[] = [];
  let water = false;
  for (const k of shuffle(ANIMALS, rng)) {
    if (out.length >= total) break;
    if (isWater(k)) {
      if (water) continue;
      water = true;
    }
    out.push(k);
  }
  return out;
}

export function planRescue(level: number, rng: Rng = Math.random): RescueRound {
  const spec = rescueSpec(level);
  const n = spec.count;
  const total = n + spec.decoys;
  // Kinds for animals AND decoys come from one pick, so the water rule covers both.
  const kinds = pickKinds(total, rng);
  const animalKinds = kinds.slice(0, n);
  const decoyKinds = kinds.slice(n);

  const homesOrdered: HomePlan[] = [];
  const animals: AnimalPlan[] = [];

  if (spec.mode === "colour") {
    // The first two levels only use the four primaries; later ones the full box.
    const pool = spec.level <= 2 ? COLOURS.slice(0, 4) : COLOURS;
    const colours = shuffle(pool, rng).slice(0, total);
    animalKinds.forEach((kind, i) => {
      const c = colours[i];
      animals.push({ kind, hue: c.hue, colour: c.name, mark: null, home: i });
      homesOrdered.push({ kind: "house", hue: c.hue, colour: c.name, mark: null, decoy: false });
    });
    for (let i = n; i < total; i++) {
      const c = colours[i];
      homesOrdered.push({ kind: "house", hue: c.hue, colour: c.name, mark: null, decoy: true });
    }
  } else if (spec.mode === "environment") {
    animalKinds.forEach((kind, i) => {
      animals.push({ kind, hue: NATURAL_HUE[kind], colour: null, mark: null, home: i });
      homesOrdered.push({ kind: NATURAL_HOME[kind], hue: NATURAL_HUE[kind], colour: null, mark: null, decoy: false });
    });
    for (const kind of decoyKinds) {
      homesOrdered.push({ kind: NATURAL_HOME[kind], hue: NATURAL_HUE[kind], colour: null, mark: null, decoy: true });
    }
  } else {
    const marks = shuffle(MARKS, rng).slice(0, total);
    animalKinds.forEach((kind, i) => {
      animals.push({ kind, hue: NATURAL_HUE[kind], colour: null, mark: marks[i], home: i });
      homesOrdered.push({ kind: "house", hue: COTTAGE_HUE, colour: null, mark: marks[i], decoy: false });
    });
    for (let i = n; i < total; i++) {
      homesOrdered.push({ kind: "house", hue: COTTAGE_HUE, colour: null, mark: marks[i], decoy: true });
    }
  }

  // Shuffle the homes along the row, so an animal is never simply "the one
  // under its house". With two animals, insist on a swap.
  let order = shuffle(homesOrdered.map((_, i) => i), rng);
  if (n === 2 && spec.decoys === 0 && order[0] === 0) order = [1, 0];
  const homes = order.map((i) => homesOrdered[i]);
  for (const a of animals) a.home = order.indexOf(a.home);
  return { spec, animals, homes };
}

/** Does this animal belong in this home? */
export function belongs(round: RescueRound, animal: number, home: number): boolean {
  const a = round.animals[animal];
  const h = round.homes[home];
  if (!a || !h || h.decoy) return false;
  switch (round.spec.mode) {
    case "colour":
      return a.colour !== null && a.colour === h.colour;
    case "environment":
      return NATURAL_HOME[a.kind] === h.kind;
    case "shape":
      return a.mark !== null && a.mark === h.mark;
  }
}

/** 3 stars with no wrong drops, 2 with a couple, 1 otherwise. */
export function rescueStars(mistakes: number): 1 | 2 | 3 {
  return mistakes <= 0 ? 3 : mistakes <= 2 ? 2 : 1;
}

/** Wrong drops in one round before the arcade is told the child is floundering. */
export const STRUGGLE_AFTER = 4;

// --- layout -------------------------------------------------------------------

export interface HomeBox {
  /** Centre of the home's footprint, on the ground. */
  x: number;
  y: number;
  /** Width ≈ height of the drawn home. */
  size: number;
}

/** The areas the arcade owns: four 110 px corners and the 180 x 96 top centre. */
export function inReserved(x: number, y: number, r: number, w: number, h: number): boolean {
  const C = 110;
  const left = x - r < C;
  const right = x + r > w - C;
  const top = y - r < C;
  const bottom = y + r > h - C;
  if ((left || right) && (top || bottom)) return true;
  if (y - r < 96 && Math.abs(x - w / 2) < 90 + r) return true;
  return false;
}

/**
 * Homes in one row (landscape) or two staggered rows (portrait with more than
 * three homes). Each home's top stays below y = 110, which keeps it out of the
 * top corners and the go-home bubble whatever its x.
 */
export function layoutHomes(n: number, w: number, h: number, scale: number, close: boolean): HomeBox[] {
  const portrait = w < h * 0.95;
  const rows = portrait && n > 3 ? 2 : 1;
  const perRow = Math.ceil(n / rows);
  const usable = w - 48;
  const byWidth = (usable / perRow) * (rows === 2 ? 0.92 : 0.86);
  const byScreen = Math.min(w, h) * (portrait ? 0.3 : 0.32) * scale;
  const byHeight = rows === 2 ? (h * 0.5 - 130) / 2 : h * 0.36;
  const size = Math.max(90, Math.min(byWidth, byScreen, Math.max(byHeight, 90), 220));

  const boxes: HomeBox[] = [];
  const firstGround = rows === 2
    ? Math.max(114 + size, h * 0.26)
    : Math.max(114 + size, Math.min(h * (close ? 0.5 : 0.44), h - size * 1.1 - 40));
  for (let r = 0; r < rows; r++) {
    const inRow = r === 0 ? perRow : n - perRow;
    const ground = firstGround + r * (size * 1.02 + 10);
    let spacing = usable / inRow;
    if (close || inRow <= 2) spacing = Math.min(spacing, size * 1.75);
    const span = spacing * (inRow - 1);
    // A shorter second row centres itself, so it sits between the homes above
    // it like seats in a theatre and never hides behind one.
    for (let i = 0; i < inRow; i++) {
      boxes.push({ x: w / 2 - span / 2 + i * spacing, y: ground, size });
    }
  }
  return boxes;
}

/** The meadow the animals wander in: below the lowest home row. */
export function meadowBand(w: number, h: number, homes: readonly HomeBox[], animalR: number) {
  const lowest = homes.reduce((m, b) => Math.max(m, b.y), 0);
  const y0 = Math.min(lowest + animalR * 1.1 + 12, h - animalR * 1.3 - 12);
  const y1 = Math.max(y0, h - animalR * 1.1 - 16);
  return { x0: animalR + 16, x1: w - animalR - 16, y0, y1 };
}
