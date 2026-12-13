// ---------------------------------------------------------------------------
// God's Army — accounts. Pure rules, shared by the routes and the browser.
//
// A signed-in player's record lives in public.gods_army_players (see the
// migration); a signed-out player's lives on their device exactly as before.
// Everything here is pure so the tests can drive it:
//
//   · sanitizeProfile — the server never stores what the browser sent as-is.
//     Ids are checked against the real roster and shop, numbers are clamped,
//     strings are trimmed. A modified client can still lie about its own
//     Faith (the match runs in the browser), but it cannot store junk.
//   · pickSeed — the first time a player signs in, their account starts from
//     whichever copy has the most progress: this device's guest record, the
//     account's old app_state copy, or a fresh one. Nobody loses a grind.
//   · roleFor — owner comes from the server's owner list or the stored role;
//     never from anything the browser says.
//   · economyOf / dashboardTotals — what the owner's dashboard shows.
// ---------------------------------------------------------------------------

import { CALLSIGNS, ROSTER, STARTER_IDS } from "./roster";
import { SHOP_BY_ID } from "./economy";
import { newProfile, normalise, rankFor, type Profile, type Stats } from "./profile";
import { isPlan, type PlanId } from "./plan";

export type Role = "player" | "owner";

export const STARTING_FAITH = newProfile().coins;
export const MAX_FAITH = 10_000_000;
export const HANDLE_MAX = 18;
export const INVITES_PER_DAY = 10;

const FIGHTER_IDS = new Set<string>(ROSTER.map((r) => r.id));
const CALLSIGN_SET = new Set<string>(CALLSIGNS);

function int(v: unknown, max = Number.MAX_SAFE_INTEGER): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : 0;
  return Math.max(0, Math.min(max, n));
}

function text(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  // No control characters; one line; trimmed.
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Whatever the browser sent, made into a record that is safe to store. */
export function sanitizeProfile(raw: unknown): Profile {
  const p = normalise(raw);
  const base = newProfile();
  const unlocked = Array.from(new Set([...STARTER_IDS, ...p.unlockedFighters.filter((id) => FIGHTER_IDS.has(id))]));
  const owned = Array.from(new Set(p.owned.filter((id) => typeof id === "string" && SHOP_BY_ID[id] && SHOP_BY_ID[id].kind !== "fighter")));
  const squads = p.squads.slice(0, 3).map((s, i) => ({
    name: text(s?.name, 24) || base.squads[i].name,
    fighterId: FIGHTER_IDS.has(s?.fighterId) ? s.fighterId : base.squads[i].fighterId,
    weaponId: s?.weaponId && SHOP_BY_ID[s.weaponId]?.kind === "weapon" ? s.weaponId : null,
    skinId: s?.skinId && SHOP_BY_ID[s.skinId]?.kind === "skin" ? s.skinId : null,
  }));
  const stats: Stats = {
    matches: int(p.stats.matches),
    wins: int(p.stats.wins),
    losses: int(p.stats.losses),
    ties: int(p.stats.ties),
    kills: int(p.stats.kills),
    deaths: int(p.stats.deaths),
    damage: int(p.stats.damage),
    mvps: int(p.stats.mvps),
    bestStreak: int(p.stats.bestStreak, 1000),
  };
  return {
    handle: text(p.handle, HANDLE_MAX) || base.handle,
    callsign: CALLSIGN_SET.has(p.callsign) ? p.callsign : base.callsign,
    emblem: int(p.emblem, 11),
    coins: int(p.coins, MAX_FAITH),
    owned,
    unlockedFighters: unlocked,
    squads,
    activeSquad: int(p.activeSquad, 2),
    friends: (Array.isArray(p.friends) ? p.friends : base.friends).slice(0, 100).map((f) => ({
      id: text(f?.id, 40) || "f",
      name: text(f?.name, 24),
      callsign: text(f?.callsign, 40),
      lastSeen: int(f?.lastSeen),
      online: Boolean(f?.online),
      crew: Boolean(f?.crew),
    })),
    crew: p.crew
      ? {
          name: text(p.crew.name, 32) || "Crew",
          tag: text(p.crew.tag, 4).toUpperCase() || "GA",
          motto: text(p.crew.motto, 80),
          members: int(p.crew.members, 1000),
        }
      : null,
    invitesOpen: Boolean(p.invitesOpen),
    trackName: p.trackName ? text(p.trackName, 120) || null : null,
    stats,
  };
}

/** The columns pulled out of the record so the dashboard can sort and total. */
export function columnsOf(p: Profile) {
  return {
    handle: p.handle,
    callsign: p.callsign,
    faith: p.coins,
    matches: p.stats.matches,
    wins: p.stats.wins,
    kills: p.stats.kills,
    rank: rankFor(p.stats.kills).name,
  };
}

/** How far a record has got — used to pick which copy an account starts from. */
export function progressOf(p: Profile): number {
  const extra = p.unlockedFighters.length - STARTER_IDS.length + p.owned.length;
  return p.stats.matches * 1000 + extra * 100 + Math.floor(p.coins / 10);
}

/**
 * The first time an account is created, start from the copy with the most
 * progress. Unknown or empty candidates are skipped; nothing at all gives a
 * fresh record.
 */
export function pickSeed(candidates: unknown[]): Profile {
  let best: Profile | null = null;
  for (const c of candidates) {
    if (!c || typeof c !== "object") continue;
    const p = sanitizeProfile(c);
    if (!best || progressOf(p) > progressOf(best)) best = p;
  }
  return best ?? newProfile();
}

/** Owner from the server's list of owner emails, or from the stored role. */
export function roleFor(email: string | null | undefined, stored: unknown, ownerEmails: readonly string[]): Role {
  const e = (email ?? "").trim().toLowerCase();
  if (e && ownerEmails.includes(e)) return "owner";
  return stored === "owner" ? "owner" : "player";
}

/** True when the owner role comes from the server's env, not the table. */
export function ownerBySetting(email: string | null | undefined, ownerEmails: readonly string[]): boolean {
  const e = (email ?? "").trim().toLowerCase();
  return Boolean(e) && ownerEmails.includes(e);
}

export function planOf(v: unknown): PlanId {
  return isPlan(v) ? v : "free";
}

/** A record wiped back to a fresh one. The handle and callsign stay theirs. */
export function resetRecord(p: Profile): Profile {
  const fresh = newProfile(p.handle);
  return { ...fresh, callsign: p.callsign };
}

// --- the owner's dashboard ---------------------------------------------------

export interface Economy {
  /** Faith in their pocket now. */
  held: number;
  /** Faith they have spent in the shop (worked out from what they own). */
  spent: number;
  /** Faith they have earned in matches: now + spent − what everyone starts with. */
  earned: number;
}

export function economyOf(p: Profile): Economy {
  let spent = 0;
  for (const id of p.owned) spent += SHOP_BY_ID[id]?.cost ?? 0;
  for (const f of p.unlockedFighters) {
    if (STARTER_IDS.includes(f)) continue;
    spent += SHOP_BY_ID[`f-${f}`]?.cost ?? 0;
  }
  const held = p.coins;
  return { held, spent, earned: Math.max(0, held + spent - STARTING_FAITH) };
}

export interface PlayerRow {
  userId: string;
  email: string;
  handle: string;
  callsign: string;
  role: Role;
  plan: PlanId;
  faith: number;
  matches: number;
  wins: number;
  kills: number;
  rank: string;
  createdAt: string;
  updatedAt: string;
  economy: Economy;
}

export interface DashboardTotals {
  players: number;
  activeWeek: number;
  newWeek: number;
  matches: number;
  roomsOpened: number;
  invitesSent: number;
  faithHeld: number;
  faithSpent: number;
  faithEarned: number;
}

export function dashboardTotals(
  rows: Pick<PlayerRow, "matches" | "createdAt" | "updatedAt" | "economy">[],
  events: { roomsOpened: number; invitesSent: number },
  now = Date.now(),
): DashboardTotals {
  const week = 7 * 24 * 3600 * 1000;
  let matches = 0;
  let activeWeek = 0;
  let newWeek = 0;
  let faithHeld = 0;
  let faithSpent = 0;
  let faithEarned = 0;
  for (const r of rows) {
    matches += r.matches;
    if (now - Date.parse(r.updatedAt) < week) activeWeek++;
    if (now - Date.parse(r.createdAt) < week) newWeek++;
    faithHeld += r.economy.held;
    faithSpent += r.economy.spent;
    faithEarned += r.economy.earned;
  }
  return {
    players: rows.length,
    activeWeek,
    newWeek,
    matches,
    roomsOpened: events.roomsOpened,
    invitesSent: events.invitesSent,
    faithHeld,
    faithSpent,
    faithEarned,
  };
}

// --- crew invites ------------------------------------------------------------

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

export function validInviteEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

/** Room codes are four characters from the game's own alphabet. */
export function validRoomCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const c = v.trim().toUpperCase();
  return /^[A-HJ-NP-Z2-9]{4}$/.test(c) ? c : null;
}
