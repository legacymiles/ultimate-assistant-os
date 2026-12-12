// ---------------------------------------------------------------------------
// God's Army — coins, the shop and what a match pays.
//
// Everything here is earned by playing. There are no prices in money, no
// paywall and nothing to buy with a card — the client asked for a free game,
// so the only currency is Faith, and the only way to get it is to turn up.
// ---------------------------------------------------------------------------

import { ROSTER, type Fighter } from "./roster";

export type ShopKind = "fighter" | "skin" | "weapon" | "callsign";

export interface ShopItem {
  id: string;
  kind: ShopKind;
  name: string;
  blurb: string;
  cost: number;
  /** Fighter it belongs to, for skins and weapons. */
  fighterId?: string;
  /** Hex, for skins. */
  tint?: string;
  /** Weapon stat deltas, as multipliers. */
  mods?: { damage?: number; fireRate?: number; range?: number; magazine?: number };
}

export const WEAPONS: ShopItem[] = [
  {
    id: "w-mechdonalds",
    kind: "weapon",
    name: "Mechdonalds",
    blurb: "Serves fast. Fire rate up a third, damage down a tenth.",
    cost: 700,
    mods: { fireRate: 1.33, damage: 0.9 },
  },
  {
    id: "w-surgery",
    kind: "weapon",
    name: "Surgery",
    blurb: "Slow, precise, and it hurts. Damage up a half, rate down a third.",
    cost: 900,
    mods: { damage: 1.5, fireRate: 0.66 },
  },
  {
    id: "w-icu",
    kind: "weapon",
    name: "ICU",
    blurb: "Reach across the whole map. Range up by half.",
    cost: 800,
    mods: { range: 1.5, damage: 0.95 },
  },
  {
    id: "w-percolator",
    kind: "weapon",
    name: "The Percolator",
    blurb: "Double magazine. Keeps going long after theirs is empty.",
    cost: 650,
    mods: { magazine: 2 },
  },
  {
    id: "w-munny",
    kind: "weapon",
    name: "Munny Hunny",
    blurb: "Everything up a little. Costs the most for a reason.",
    cost: 1400,
    mods: { damage: 1.12, fireRate: 1.12, range: 1.1 },
  },
];

export const SKINS: ShopItem[] = [
  {
    id: "s-holiday",
    kind: "skin",
    name: "Mary Holiday",
    blurb: "Gold leaf over white. Reads as a stained-glass window.",
    cost: 400,
    tint: "#ffd25e",
  },
  {
    id: "s-christmas",
    kind: "skin",
    name: "Mary Christmas",
    blurb: "Deep green and silver. Quietly expensive.",
    cost: 400,
    tint: "#3fd68a",
  },
  {
    id: "s-lalaland",
    kind: "skin",
    name: "Lala Land",
    blurb: "Hot pink and violet. Subtlety is not the point.",
    cost: 550,
    tint: "#ff4fd8",
  },
  {
    id: "s-butterface",
    kind: "skin",
    name: "Butter Face",
    blurb: "All cream, one very bad decision at the front.",
    cost: 350,
    tint: "#ffe9a8",
  },
  {
    id: "s-homie",
    kind: "skin",
    name: "Homie The Clown",
    blurb: "Greasepaint and bad intentions.",
    cost: 600,
    tint: "#ff5e3a",
  },
  {
    id: "s-plottwist",
    kind: "skin",
    name: "Plot Twist",
    blurb: "Half angel, half the other thing. Both teams get confused.",
    cost: 1100,
    tint: "#b026ff",
  },
];

export function fighterItems(): ShopItem[] {
  return ROSTER.filter((f) => f.unlock > 0).map((f: Fighter) => ({
    id: `f-${f.id}`,
    kind: "fighter" as const,
    name: f.name,
    blurb: f.blurb,
    cost: f.unlock,
    fighterId: f.id,
  }));
}

export function shopItems(): ShopItem[] {
  return [...fighterItems(), ...WEAPONS, ...SKINS];
}

export const SHOP_BY_ID: Record<string, ShopItem> = Object.fromEntries(
  shopItems().map((i) => [i.id, i]),
);

// --- what a match pays ------------------------------------------------------

export interface MatchResult {
  kills: number;
  deaths: number;
  damage: number;
  won: boolean;
  tied: boolean;
  mvp: boolean;
  /** Seconds survived / played. */
  seconds: number;
}

export interface Payout {
  total: number;
  lines: { label: string; amount: number }[];
}

/**
 * Deliberately generous and deliberately flat: showing up pays, winning pays
 * a bit more, and nothing pays enough that a long session feels compulsory.
 */
export function payout(r: MatchResult): Payout {
  const lines: { label: string; amount: number }[] = [];
  const add = (label: string, amount: number) => {
    if (amount > 0) lines.push({ label, amount });
  };

  add("Match played", 40);
  add("Eliminations", r.kills * 15);
  add("Damage dealt", Math.floor(r.damage / 400) * 5);
  if (r.won) add("Victory", 120);
  else if (r.tied) add("Plot Twist", 60);
  if (r.mvp) add("MVP", 80);
  if (r.kills >= 5) add("Terrifying", 45);
  if (r.deaths === 0 && r.seconds > 60) add("Untouched", 70);

  return { total: lines.reduce((n, l) => n + l.amount, 0), lines };
}

export function canAfford(coins: number, item: ShopItem): boolean {
  return coins >= item.cost;
}

/** Weapon mods folded onto a fighter's base numbers. */
export function applyWeapon(f: Fighter, weapon?: ShopItem | null): Fighter {
  if (!weapon?.mods) return f;
  const m = weapon.mods;
  return {
    ...f,
    damage: Math.round(f.damage * (m.damage ?? 1)),
    fireRate: +(f.fireRate * (m.fireRate ?? 1)).toFixed(2),
    range: Math.round(f.range * (m.range ?? 1)),
    magazine: Math.round(f.magazine * (m.magazine ?? 1)),
  };
}
