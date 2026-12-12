// ---------------------------------------------------------------------------
// God's Army — the player record.
//
// One synced blob: who you are, what you own, your three squad presets, your
// friends, your crew and whether people may invite you. Pure reducers, so the
// panels never mutate state by hand and the tests can drive the whole thing.
// ---------------------------------------------------------------------------

import { CALLSIGNS, STARTER_IDS } from "./roster";
import { SHOP_BY_ID, payout, type MatchResult, type ShopItem } from "./economy";

export const PROFILE_KEY = "gods-army:v1";

export interface Loadout {
  name: string;
  fighterId: string;
  weaponId: string | null;
  skinId: string | null;
}

export interface Friend {
  id: string;
  name: string;
  callsign: string;
  /** Minutes since they were last in a match. */
  lastSeen: number;
  online: boolean;
  crew: boolean;
}

export interface Crew {
  name: string;
  tag: string;
  motto: string;
  members: number;
}

export interface Stats {
  matches: number;
  wins: number;
  losses: number;
  ties: number;
  kills: number;
  deaths: number;
  damage: number;
  mvps: number;
  bestStreak: number;
}

export interface Profile {
  handle: string;
  callsign: string;
  /** 0-11, picks the avatar mark. */
  emblem: number;
  coins: number;
  owned: string[];
  unlockedFighters: string[];
  squads: Loadout[];
  activeSquad: number;
  friends: Friend[];
  crew: Crew | null;
  /** The toggle: off means nobody can pull you into a lobby. */
  invitesOpen: boolean;
  /** Object URL is per-session; only the name survives a reload. */
  trackName: string | null;
  stats: Stats;
}

const EMPTY_STATS: Stats = {
  matches: 0,
  wins: 0,
  losses: 0,
  ties: 0,
  kills: 0,
  deaths: 0,
  damage: 0,
  mvps: 0,
  bestStreak: 0,
};

const SEED_FRIENDS: Friend[] = [
  { id: "f1", name: "WILLIE", callsign: "Son Of The Highest", lastSeen: 0, online: true, crew: true },
  { id: "f2", name: "whoo_tang", callsign: "The Percolator", lastSeen: 3, online: true, crew: true },
  { id: "f3", name: "Forestreeves", callsign: "Scott Free", lastSeen: 12, online: true, crew: false },
  { id: "f4", name: "1TypeUDie", callsign: "ICU", lastSeen: 48, online: false, crew: true },
  { id: "f5", name: "ThatBeMii", callsign: "Boo Boo The Fool", lastSeen: 90, online: false, crew: false },
  { id: "f6", name: "FlatDollars", callsign: "Munny Hunny", lastSeen: 210, online: false, crew: true },
  { id: "f7", name: "RocketBoy", callsign: "Justin Case", lastSeen: 6, online: true, crew: false },
  { id: "f8", name: "ScareCrow", callsign: "Terrifying", lastSeen: 400, online: false, crew: false },
];

export function newProfile(handle = "Recruit"): Profile {
  return {
    handle,
    callsign: CALLSIGNS[0],
    emblem: 3,
    coins: 650,
    owned: [],
    unlockedFighters: [...STARTER_IDS],
    squads: [
      { name: "Squad I", fighterId: "werewolf", weaponId: null, skinId: null },
      { name: "Squad II", fighterId: "bear", weaponId: null, skinId: null },
      { name: "Squad III", fighterId: "mantis", weaponId: null, skinId: null },
    ],
    activeSquad: 0,
    friends: SEED_FRIENDS,
    crew: { name: "God's Army", tag: "GA", motto: "Holy to us. Something else to them.", members: 6 },
    invitesOpen: true,
    trackName: null,
    stats: { ...EMPTY_STATS },
  };
}

/** Old blobs keep working when the shape grows. */
export function normalise(raw: unknown): Profile {
  const base = newProfile();
  if (!raw || typeof raw !== "object") return base;
  const p = raw as Partial<Profile>;
  return {
    ...base,
    ...p,
    squads: Array.isArray(p.squads) && p.squads.length === 3 ? p.squads : base.squads,
    friends: Array.isArray(p.friends) && p.friends.length ? p.friends : base.friends,
    unlockedFighters: Array.isArray(p.unlockedFighters)
      ? Array.from(new Set([...STARTER_IDS, ...p.unlockedFighters]))
      : base.unlockedFighters,
    owned: Array.isArray(p.owned) ? p.owned : [],
    stats: { ...EMPTY_STATS, ...(p.stats ?? {}) },
  };
}

export function owns(p: Profile, itemId: string): boolean {
  const item = SHOP_BY_ID[itemId];
  if (item?.kind === "fighter" && item.fighterId) {
    return p.unlockedFighters.includes(item.fighterId);
  }
  return p.owned.includes(itemId);
}

export function hasFighter(p: Profile, fighterId: string): boolean {
  return p.unlockedFighters.includes(fighterId);
}

export interface BuyResult {
  profile: Profile;
  ok: boolean;
  reason?: string;
}

export function buy(p: Profile, itemId: string): BuyResult {
  const item: ShopItem | undefined = SHOP_BY_ID[itemId];
  if (!item) return { profile: p, ok: false, reason: "No such item." };
  if (owns(p, itemId)) return { profile: p, ok: false, reason: "Already yours." };
  if (p.coins < item.cost) {
    return { profile: p, ok: false, reason: `Needs ${item.cost - p.coins} more Faith.` };
  }
  const next: Profile = { ...p, coins: p.coins - item.cost };
  if (item.kind === "fighter" && item.fighterId) {
    next.unlockedFighters = [...p.unlockedFighters, item.fighterId];
  } else {
    next.owned = [...p.owned, itemId];
  }
  return { profile: next, ok: true };
}

export function setSquad(p: Profile, index: number, patch: Partial<Loadout>): Profile {
  const squads = p.squads.map((s, i) => (i === index ? { ...s, ...patch } : s));
  return { ...p, squads };
}

export function activeLoadout(p: Profile): Loadout {
  return p.squads[p.activeSquad] ?? p.squads[0];
}

export function recordMatch(p: Profile, r: MatchResult, streak: number): {
  profile: Profile;
  payout: ReturnType<typeof payout>;
} {
  const pay = payout(r);
  const stats: Stats = {
    matches: p.stats.matches + 1,
    wins: p.stats.wins + (r.won ? 1 : 0),
    losses: p.stats.losses + (!r.won && !r.tied ? 1 : 0),
    ties: p.stats.ties + (r.tied ? 1 : 0),
    kills: p.stats.kills + r.kills,
    deaths: p.stats.deaths + r.deaths,
    damage: p.stats.damage + r.damage,
    mvps: p.stats.mvps + (r.mvp ? 1 : 0),
    bestStreak: Math.max(p.stats.bestStreak, streak),
  };
  return { profile: { ...p, coins: p.coins + pay.total, stats }, payout: pay };
}

export function kd(s: Stats): string {
  if (s.deaths === 0) return s.kills.toFixed(2);
  return (s.kills / s.deaths).toFixed(2);
}

export function winRate(s: Stats): number {
  if (s.matches === 0) return 0;
  return Math.round((s.wins / s.matches) * 100);
}

/** Rank from lifetime kills — purely cosmetic, purely free. */
export const RANKS = [
  { at: 0, name: "Recruit" },
  { at: 25, name: "Footman" },
  { at: 75, name: "Watchman" },
  { at: 150, name: "Centurion" },
  { at: 300, name: "Captain Of The Host" },
  { at: 600, name: "Archangel" },
  { at: 1200, name: "Son Of The Highest" },
];

export function rankFor(kills: number): { name: string; next: number | null; into: number } {
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (kills >= RANKS[k].at) i = k;
  const next = RANKS[i + 1] ?? null;
  const into = next ? (kills - RANKS[i].at) / (next.at - RANKS[i].at) : 1;
  return { name: RANKS[i].name, next: next?.at ?? null, into };
}
