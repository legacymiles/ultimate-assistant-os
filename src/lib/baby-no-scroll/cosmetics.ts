// ---------------------------------------------------------------------------
// Everything a child can wear, drive or race through — and how many stars it
// takes to unlock. One catalogue, so the character studio, the race game and
// the sticker book all agree on what exists.
//
// Unlocks are by total stars ever earned, never spent: a reward a child loses
// by "buying" something is not a reward. Nothing costs money, nothing expires,
// and a lot is free from the start so the first minute already has choices.
// ---------------------------------------------------------------------------

export interface Cosmetic<Id extends string = string> {
  id: Id;
  name: string;
  /** Total stars needed. 0 = free from the start. */
  stars: number;
  hue: number;
}

export type CharacterId = "me" | "bear" | "bunny" | "robot" | "dino" | "kitty" | "puppy" | "unicorn";
export type OutfitId = "tee" | "racer" | "hero" | "astronaut" | "princess" | "pirate" | "dino-suit" | "wizard";
export type HatId = "none" | "crown" | "cap" | "helmet" | "party" | "flower" | "wizard" | "bow";
export type AccessoryId = "none" | "glasses" | "star-glasses" | "cape" | "bowtie" | "wand" | "medal" | "wings";
export type CarId = "red-racer" | "bubble-car" | "fire-truck" | "monster" | "police" | "taxi" | "rocket" | "ice-cream";
export type TrackId = "meadow" | "beach" | "candy" | "snow" | "space" | "jungle";

export const CHARACTERS: readonly Cosmetic<CharacterId>[] = [
  { id: "me", name: "Me!", stars: 0, hue: 30 },
  { id: "bear", name: "Teddy", stars: 0, hue: 25 },
  { id: "bunny", name: "Bunny", stars: 0, hue: 330 },
  { id: "puppy", name: "Puppy", stars: 0, hue: 35 },
  { id: "kitty", name: "Kitty", stars: 6, hue: 280 },
  { id: "robot", name: "Robot", stars: 12, hue: 200 },
  { id: "dino", name: "Dino", stars: 20, hue: 120 },
  { id: "unicorn", name: "Unicorn", stars: 35, hue: 300 },
];

export const OUTFITS: readonly Cosmetic<OutfitId>[] = [
  { id: "tee", name: "Play clothes", stars: 0, hue: 205 },
  { id: "racer", name: "Racing suit", stars: 0, hue: 0 },
  { id: "hero", name: "Superhero", stars: 4, hue: 220 },
  { id: "princess", name: "Royal gown", stars: 8, hue: 320 },
  { id: "pirate", name: "Pirate", stars: 14, hue: 15 },
  { id: "astronaut", name: "Astronaut", stars: 22, hue: 210 },
  { id: "dino-suit", name: "Dino suit", stars: 30, hue: 110 },
  { id: "wizard", name: "Wizard robe", stars: 45, hue: 265 },
];

export const HATS: readonly Cosmetic<HatId>[] = [
  { id: "none", name: "No hat", stars: 0, hue: 0 },
  { id: "crown", name: "Crown", stars: 0, hue: 46 },
  { id: "cap", name: "Cap", stars: 0, hue: 200 },
  { id: "party", name: "Party hat", stars: 3, hue: 320 },
  { id: "helmet", name: "Race helmet", stars: 7, hue: 10 },
  { id: "flower", name: "Flower crown", stars: 10, hue: 330 },
  { id: "bow", name: "Big bow", stars: 16, hue: 340 },
  { id: "wizard", name: "Wizard hat", stars: 40, hue: 265 },
];

export const ACCESSORIES: readonly Cosmetic<AccessoryId>[] = [
  { id: "none", name: "Nothing", stars: 0, hue: 0 },
  { id: "glasses", name: "Funny glasses", stars: 0, hue: 200 },
  { id: "star-glasses", name: "Star glasses", stars: 5, hue: 50 },
  { id: "bowtie", name: "Bow tie", stars: 9, hue: 0 },
  { id: "cape", name: "Hero cape", stars: 13, hue: 0 },
  { id: "medal", name: "Gold medal", stars: 18, hue: 46 },
  { id: "wand", name: "Magic wand", stars: 26, hue: 290 },
  { id: "wings", name: "Fairy wings", stars: 38, hue: 190 },
];

export const CARS: readonly Cosmetic<CarId>[] = [
  { id: "red-racer", name: "Red Racer", stars: 0, hue: 2 },
  { id: "bubble-car", name: "Bubble Car", stars: 0, hue: 195 },
  { id: "fire-truck", name: "Fire Truck", stars: 3, hue: 8 },
  { id: "taxi", name: "Taxi", stars: 6, hue: 48 },
  { id: "police", name: "Police Car", stars: 10, hue: 220 },
  { id: "ice-cream", name: "Ice Cream Van", stars: 15, hue: 320 },
  { id: "monster", name: "Monster Truck", stars: 24, hue: 110 },
  { id: "rocket", name: "Rocket Car", stars: 34, hue: 270 },
];

export const TRACKS: readonly Cosmetic<TrackId>[] = [
  { id: "meadow", name: "Sunny Meadow", stars: 0, hue: 110 },
  { id: "beach", name: "Sandy Beach", stars: 0, hue: 45 },
  { id: "candy", name: "Candy Land", stars: 5, hue: 330 },
  { id: "snow", name: "Snowy Hills", stars: 12, hue: 200 },
  { id: "jungle", name: "Jungle", stars: 20, hue: 140 },
  { id: "space", name: "Outer Space", stars: 30, hue: 260 },
];

export type CosmeticKind = "character" | "outfit" | "hat" | "accessory" | "car" | "track";

export const CATALOGUE: Record<CosmeticKind, readonly Cosmetic[]> = {
  character: CHARACTERS,
  outfit: OUTFITS,
  hat: HATS,
  accessory: ACCESSORIES,
  car: CARS,
  track: TRACKS,
};

export interface Unlock {
  kind: CosmeticKind;
  item: Cosmetic;
}

/** Is this item open at this many stars? */
export function isOpen(item: Cosmetic, stars: number): boolean {
  return stars >= item.stars;
}

/** What opened between two star totals — for the "You unlocked…" moment. */
export function unlockedBetween(before: number, after: number): Unlock[] {
  const out: Unlock[] = [];
  for (const kind of Object.keys(CATALOGUE) as CosmeticKind[]) {
    for (const item of CATALOGUE[kind]) {
      if (item.stars > before && item.stars <= after) out.push({ kind, item });
    }
  }
  return out.sort((a, b) => a.item.stars - b.item.stars);
}

/** The next thing to look forward to, so a child always has a goal in sight. */
export function nextUnlock(stars: number): Unlock | null {
  let best: Unlock | null = null;
  for (const kind of Object.keys(CATALOGUE) as CosmeticKind[]) {
    for (const item of CATALOGUE[kind]) {
      if (item.stars > stars && (!best || item.stars < best.item.stars)) best = { kind, item };
    }
  }
  return best;
}
