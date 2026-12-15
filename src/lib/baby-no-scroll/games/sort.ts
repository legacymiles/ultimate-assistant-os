// ---------------------------------------------------------------------------
// Tidy Time — the pure half: the bins, the toys and what belongs where.
//
// Toys are scattered on a bedroom floor and there are bins along the bottom.
// Drag a toy into the bin that matches it. That is the whole game, and it is
// the first "rule" game most children ever understand.
//
// What the match IS grows with the level, which is the point:
//   1–4   colour: the red toy goes in the red bin
//   5–7   shape: the round things go in the round bin, whatever colour
//   8–10  kind:  the animals go with the animals, the vehicles with the vehicles
//
// Kindness rules:
//   - A toy in the wrong bin is not lost and is not a mistake with a cost: the
//     bin shakes its head and the toy hops back to the floor.
//   - The bins are huge and the drop test is generous — anywhere over the bin
//     counts, and a toy let go near one is nudged in.
//   - Nothing is timed. The round ends when the floor is clear.
//
// Pure: no DOM, no randomness that is not handed in. Tested.
// ---------------------------------------------------------------------------

export type SortBy = "colour" | "shape" | "kind";

/** Every toy the game can draw. The component's painter covers all of them. */
export const TOYS = [
  "ball", "block", "duck", "car", "teddy", "ring", "star", "bus", "bunny", "drum", "boat", "cat",
] as const;
export type ToyId = (typeof TOYS)[number];

export type ToyShape = "round" | "square" | "star";
export type ToyKind = "animal" | "vehicle" | "plaything";

export const TOY_SHAPE: Record<ToyId, ToyShape> = {
  ball: "round", block: "square", duck: "round", car: "square", teddy: "round", ring: "round",
  star: "star", bus: "square", bunny: "round", drum: "round", boat: "square", cat: "round",
};

export const TOY_KIND: Record<ToyId, ToyKind> = {
  ball: "plaything", block: "plaything", duck: "animal", car: "vehicle", teddy: "animal",
  ring: "plaything", star: "plaything", bus: "vehicle", bunny: "animal", drum: "plaything",
  boat: "vehicle", cat: "animal",
};

/** The colours a toy and a bin can be, as hues. */
export const SORT_HUES = [2, 38, 128, 200, 275, 320] as const;

export interface SortLevel {
  level: number;
  by: SortBy;
  /** How many bins stand along the bottom. */
  bins: number;
  /** How many toys are on the floor. */
  toys: number;
  /** Wrong drops in one round that count as a struggle. */
  struggleAt: number;
  /** A toy let go within this many bin-widths of a bin is nudged into it. */
  snap: number;
}

const clampLevel = (n: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(n) ? n : 1)));

export function sortLevel(level: number): SortLevel {
  const l = clampLevel(level);
  return {
    level: l,
    by: l <= 4 ? "colour" : l <= 7 ? "shape" : "kind",
    bins: l <= 1 ? 2 : l <= 3 ? 3 : l <= 6 ? 3 : 4,
    toys: 4 + Math.min(8, Math.floor((l - 1) * 0.9) + 1),
    struggleAt: 5,
    snap: l <= 3 ? 0.75 : 0.4,
  };
}

/** A bin: what it accepts, and the colour it is painted. */
export interface Bin {
  /** The value a toy must have to belong here. */
  value: string;
  hue: number;
}

/**
 * The bins for a level. Colour rounds get coloured bins; shape and kind rounds
 * get bins labelled by a big drawn symbol, each in its own colour so a child
 * can still tell them apart at a glance.
 */
export function binsFor(L: SortLevel, rnd: () => number): Bin[] {
  if (L.by === "colour") {
    const hues = shuffle(SORT_HUES.slice(), rnd).slice(0, L.bins);
    return hues.map((hue) => ({ value: String(hue), hue }));
  }
  const values: string[] = L.by === "shape" ? ["round", "square", "star"] : ["animal", "vehicle", "plaything"];
  const picked = shuffle(values, rnd).slice(0, Math.min(L.bins, values.length));
  return picked.map((value, i) => ({ value, hue: SORT_HUES[(i * 2) % SORT_HUES.length] }));
}

export interface Toy {
  id: ToyId;
  hue: number;
}

/**
 * The toys on the floor. Every bin is guaranteed at least one toy, so no bin
 * is ever decoration, and the rest are spread over the bins evenly.
 */
export function toysFor(L: SortLevel, bins: readonly Bin[], rnd: () => number): Toy[] {
  const out: Toy[] = [];
  for (let i = 0; i < L.toys; i++) {
    const bin = bins[i % bins.length];
    out.push(toyForBin(L, bin, rnd));
  }
  return shuffle(out, rnd);
}

function toyForBin(L: SortLevel, bin: Bin, rnd: () => number): Toy {
  if (L.by === "colour") {
    return { id: TOYS[Math.floor(rnd() * TOYS.length)], hue: Number(bin.value) };
  }
  const matching = TOYS.filter((t) => (L.by === "shape" ? TOY_SHAPE[t] : TOY_KIND[t]) === bin.value);
  const id = matching.length ? matching[Math.floor(rnd() * matching.length)] : TOYS[0];
  return { id, hue: SORT_HUES[Math.floor(rnd() * SORT_HUES.length)] };
}

/** Does this toy belong in this bin? */
export function belongs(L: SortLevel, toy: Toy, bin: Bin): boolean {
  if (L.by === "colour") return String(toy.hue) === bin.value;
  if (L.by === "shape") return TOY_SHAPE[toy.id] === bin.value;
  return TOY_KIND[toy.id] === bin.value;
}

/** What the game says out loud when a round starts. */
export function instruction(L: SortLevel): string {
  if (L.by === "colour") return "Put every toy in the bin that matches its colour!";
  if (L.by === "shape") return "Round things with round, squares with squares!";
  return "Animals with animals, cars with cars!";
}

export function shuffle<T>(xs: readonly T[], rnd: () => number): T[] {
  const out = xs.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** 3 stars for a tidy-up with no wrong bins, 2 for a few, 1 for finishing. */
export function starsFor(wrong: number): 1 | 2 | 3 {
  return wrong === 0 ? 3 : wrong <= 3 ? 2 : 1;
}
