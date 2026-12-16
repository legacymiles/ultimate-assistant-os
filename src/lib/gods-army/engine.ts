// ---------------------------------------------------------------------------
// God's Army — the match simulation.
//
// Pure except for the clock it is handed: `createMatch` builds a state,
// `stepMatch(state, dt, inputs)` advances it. The renderer only reads. Bots,
// local players and remote players all go in through the same `Input`, so
// there is exactly one set of rules and nothing can diverge.
// ---------------------------------------------------------------------------

import { ROSTER, fighter, sizeOf, type Fighter } from "./roster";
import { baseOf, gameMap, zoneAt, type Block, type GameMap } from "./maps";
import { gameMode, type GameMode, type ModeId } from "./modes";
import { createObjectives, stepObjectives, type Objectives } from "./objectives";
import { hash01, intercomLine, phraseFor, streakFor } from "./killfeed";
import { primaryFor, spreadOf, weaponWith, type Weapon, type WeaponId, type WeaponMods } from "./weapons";
import { clearLine, navSnap } from "./nav";
import type { Skin } from "./vision";

export interface Vec {
  x: number;
  z: number;
}

export interface Input {
  /** Desired move direction, already normalised by the caller. */
  mx: number;
  mz: number;
  /** Radians. Where the fighter is looking. */
  aim: number;
  fire: boolean;
  ability: boolean;
  /** Jump — Space, or the chevron button on a phone. One-shot. */
  jump?: boolean;
  /** Held: sprint (Shift). Only forward-ish, and it stops you firing. */
  sprint?: boolean;
  /** Held or toggled: crouch (C / Ctrl). Slower, lower, harder to hit. */
  crouch?: boolean;
  /** Look up (+) or down (-), radians. Shots follow it when nothing is locked. */
  pitch?: number;
  /** Reload now (R). One-shot. */
  reload?: boolean;
  /** Held: aiming down the sights (right mouse). Tighter cone, slower walk. */
  ads?: boolean;
  /** Switch to this weapon slot (0 primary, 1 sidearm). One-shot. */
  slot?: number;
}

/** A real jump: about 1.45 m at the top, 0.73 s in the air. Clears low cover. */
export const JUMP_SPEED = 8;
export const GRAVITY = 22;
/** Ready again this long after landing — enough to stop bunny-hopping. */
export const JUMP_COOLDOWN = 0.3;
/** Air control: a jump keeps the run's speed but steers far less. */
export const JUMP_CARRY = 1;
export const SPRINT = 1.5;
export const CROUCH = 0.5;
/** Ledges this low are walked up, not bumped into. */
export const STEP_UP = 0.45;
/** Mid-air, a ledge within this of your feet is climbed onto. */
export const MANTLE_REACH = 1.5;
export const MANTLE_TIME = 0.45;
/**
 * Waist-high cover with open floor behind it is vaulted, not climbed: one arc
 * from this side to the far side, momentum kept — how every console shooter
 * does it. Climbing on top and stepping off read as clumsy.
 */
export const VAULT_TIME = 0.5;
/** Only cover this deep along your run is vaulted; deeper is climbed onto. */
export const VAULT_DEPTH = 2.6;
/** Ground and air acceleration, m/s² — starts and stops are eased, not instant. */
const ACCEL_GROUND = 48;
const ACCEL_AIR = 12;

export const NO_INPUT: Input = { mx: 0, mz: 0, aim: 0, fire: false, ability: false };

export interface Actor {
  id: string;
  name: string;
  fighterId: string;
  team: number;
  bot: boolean;
  /** The local player, if any. */
  you: boolean;
  pos: Vec;
  vel: Vec;
  /** Facing, radians. */
  yaw: number;
  /** Height off the floor — a boost jump or Ascend leaves it. */
  y: number;
  /** Vertical speed while a boost jump is in the air. */
  vy: number;
  /** Match time the next jump is allowed. */
  jumpReadyAt: number;
  /** Movement state the renderer animates: crouched, sprinting, standing on something. */
  crouch: boolean;
  sprint: boolean;
  grounded: boolean;
  /** Height of whatever is under the feet (0 = the floor, a crate top otherwise). */
  floorY: number;
  /** Match time of the last take-off and landing, for the jump/land clips. */
  jumpAt: number;
  landAt: number;
  /** While in the future the fighter is climbing onto a ledge. */
  mantleUntil: number;
  mantleFrom: { x: number; z: number; y: number };
  mantleTo: { x: number; z: number; y: number };
  /** The current climb is a vault over (true) or a climb onto (false). */
  vaulting: boolean;
  /** Top of the cover being vaulted, for the arc. */
  vaultTop: number;
  /** Run speed to give back when a vault lands. */
  vaultSpeed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Match time it comes back at. */
  respawnAt: number;
  kills: number;
  deaths: number;
  damage: number;
  assists: number;
  /** Rounds in the weapon that is out. */
  ammo: number;
  reloadAt: number;
  nextShotAt: number;
  /** Primary and sidearm, the slot that is out, and the rounds left in each. */
  weapons: WeaponId[];
  slot: number;
  mags: number[];
  /** Raising a weapon after a switch: no shots until then. */
  equipUntil: number;
  /** Extra cone from holding the trigger, radians; settles when you stop. */
  bloom: number;
  /** Down the sights right now (the HUD and the camera read it). */
  ads: boolean;
  /** Your own pick of primary and the shop's mods on it (you only). */
  pick: WeaponId | null;
  mods: WeaponMods | null;
  /** Stats for the result screen. */
  heads: number;
  shotsFired: number;
  shotsHit: number;
  abilityReadyAt: number;
  abilityUntil: number;
  /** Set while somebody else's Concentration is running. */
  slowUntil: number;
  snaredUntil: number;
  shieldUntil: number;
  frenzyUntil: number;
  cloakUntil: number;
  flyUntil: number;
  chargeUntil: number;
  /** Consecutive kills without dying, for the centre-screen callouts. */
  streak: number;
  lastKillAt: number;
  lastHitBy: string | null;
  lastHitAt: number;
  /** Squad Battle: the fighters this player brings, in deploy order. squad[squadLost] is the one on the field. */
  squad: string[];
  /** How many of the squad have fallen this round. */
  squadLost: number;
  /** Bot scratch space — kept here so the sim stays the only source of truth. */
  botTargetId: string | null;
  botRepathAt: number;
  botStrafe: number;
  /** Where it was at the last stuck check, and when the next one is due. */
  botMark: Vec;
  botCheckAt: number;
  /** While this is in the future the bot slides along whatever it walked into. */
  botSlideUntil: number;
}

export interface Shot {
  id: number;
  owner: string;
  team: number;
  x: number;
  z: number;
  y: number;
  dx: number;
  dz: number;
  speed: number;
  damage: number;
  /** Seconds left before it expires. */
  life: number;
  /** Judgment and Freight Train pass through bodies. */
  pierce: boolean;
  /** Set when it died on cover, so the renderer can throw sparks there. */
  hitWall?: boolean;
  /** Climb per metre travelled: shots go up to a fighter on a crate. */
  dy?: number;
  /** The weapon it came from, for the tracer, the falloff and the head bonus. */
  w?: WeaponId;
  /** Metres travelled so far. */
  trav?: number;
  /** Head multiplier, near/far falloff of the gun that fired it. */
  head?: number;
  /** Full damage to `near` m, `min` of it by `far` m. */
  fall?: [number, number, number];
}

/** Where a shot landed: sparks on cover, a burst of light or embers on a body. */
export interface Impact {
  id: number;
  x: number;
  y: number;
  z: number;
  kind: "wall" | "body";
  /** The shooter's team, so the burst takes their side's colour. */
  team: number;
  /** Fighter that was hit (body only), for the hit flash. */
  target?: string;
  /** Who fired it, so the shooter's HUD can draw a hit marker. */
  owner?: string;
  /** A hit in the head band. */
  head?: boolean;
  at: number;
}

export interface Pop {
  id: number;
  text: string;
  x: number;
  z: number;
  y: number;
  at: number;
  kind: "damage" | "crit" | "heal";
}

export interface FeedEntry {
  id: number;
  killer: string;
  killerTeam: number;
  /** Which fighter did it, so the feed can show its face and its colour. */
  killerFighter: string;
  victim: string;
  victimTeam: number;
  victimFighter: string;
  phrase: string;
  at: number;
}

export interface Callout {
  id: number;
  text: string;
  sub: string;
  at: number;
}

export interface Announcement {
  id: number;
  text: string;
  at: number;
  /** Whose good news it is, for an objective event (the HUD colours it). */
  team?: number;
}

export interface MatchState {
  seed: string;
  modeId: ModeId;
  mapId: string;
  /** Seconds elapsed. */
  t: number;
  /** Seconds of match left. */
  clock: number;
  phase: "deploy" | "live" | "over";
  /** Counts down before the match opens. */
  deployIn: number;
  actors: Actor[];
  shots: Shot[];
  pops: Pop[];
  /** Recent hits, kept half a second for the renderer's sparks and flashes. */
  impacts: Impact[];
  feed: FeedEntry[];
  callouts: Callout[];
  announcements: Announcement[];
  score: number[];
  /** Index of the winning team, or "tie". */
  winner: number | "tie" | null;
  /** Who is running Concentration right now, if anyone. */
  slowOwner: string | null;
  nextId: number;
  /** The local player's actor id. */
  youId: string;
  /** The host you enlisted in. Every surface draws from this, never from a hard-coded holy. */
  youSide: Skin;
  mvpId: string | null;
  /** Squad Battle rounds. round is 1-based; roundWins is per team; 0 rounds = a single match. */
  round: number;
  rounds: number;
  roundWins: number[];
  /** Seconds a round runs for. */
  roundSeconds: number;
  /** How the last round ended, for the banner. */
  lastRound: { n: number; winner: number | "tie"; at: number } | null;
  /** Domination zones or the two flags; null in the kill modes. */
  obj: Objectives | null;
}

export interface MatchOptions {
  seed?: string;
  modeId: ModeId;
  mapId: string;
  you: { name: string; fighterId: string };
  /** Everyone else. Bots unless `bot: false`. */
  others: { name: string; fighterId: string; bot?: boolean; team?: number }[];
  /** Which side you deploy on. */
  youTeam?: number;
  /** The host you enlisted in: your squad is drawn in it, the enemy in its opposite. */
  youSide?: Skin;
  /** Spawn pad index you picked on the deploy screen. */
  youSpawn?: number;
  /** Squad Battle: your five, in deploy order (defaults to your pick plus four others). */
  youSquad?: string[];
  /** Override the mode's clock (seconds per round) — a short round for playtests. */
  roundSeconds?: number;
  /** Your primary weapon, if not the fighter's own, and the shop's mods on it. */
  youWeapon?: WeaponId;
  youMods?: WeaponMods | null;
}

/** Abilities hit on the scale of a burst of rifle fire, not one old-style shot. */
const ABILITY_POWER = 4;

/** Spawn protection: a fresh fighter takes a quarter damage for this long. */
export const SPAWN_SHIELD = 2;

/** A squad: the fighter picked first, then others chosen from the roster by the seed. */
export function squadFor(fighterId: string, key: string, size: number): string[] {
  const rest = ROSTER.map((f) => f.id)
    .filter((id) => id !== fighterId)
    .map((id) => ({ id, k: hash01(`${key}:${id}`) }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.id);
  return [fighterId, ...rest].slice(0, Math.max(1, size));
}

const ACTOR_RADIUS = 0.75;
const SHOT_RADIUS = 0.3;
/** Body band above the feet: standing 0..2.8 m, crouched 0..1.75 m; the top of it is the head. */
export const BODY_TOP = 2.8;
export const BODY_TOP_CROUCH = 1.75;
export const HEAD_FROM = 1.95;
export const HEAD_FROM_CROUCH = 1.22;
/** Muzzle height off the feet, scaled to the fighter's size. */
export function muzzleHeight(a: { y: number; crouch: boolean; fighterId?: string }): number {
  return a.y + (a.crouch ? 0.85 : 1.25) * (a.fighterId ? sizeOf(a.fighterId) : 1);
}

/** Top of a fighter's body band above its feet: the head is the top of it. */
export function bodyTop(a: { crouch: boolean; fighterId: string }): number {
  return (a.crouch ? BODY_TOP_CROUCH : BODY_TOP) * sizeOf(a.fighterId);
}

/** Where the head starts above the feet. */
export function headFrom(a: { crouch: boolean; fighterId: string }): number {
  return (a.crouch ? HEAD_FROM_CROUCH : HEAD_FROM) * sizeOf(a.fighterId);
}

/** The weapon a fighter has out, with its mods. */
export function weaponOf(a: Actor): Weapon {
  const id = a.weapons[a.slot] ?? "rifle";
  return weaponWith(id, a.slot === 0 ? a.mods : null);
}

function loadout(a: Actor): void {
  a.weapons = [a.pick ?? primaryFor(a.fighterId), "pistol"];
  a.mags = a.weapons.map((id, i) => weaponWith(id, i === 0 ? a.mods : null).magazine);
  a.slot = 0;
  a.ammo = a.mags[0];
  a.reloadAt = 0;
  a.bloom = 0;
  a.equipUntil = 0;
}

function makeActor(
  id: string,
  name: string,
  fighterId: string,
  team: number,
  bot: boolean,
  you: boolean,
  pos: Vec,
): Actor {
  const f = fighter(fighterId);
  return {
    id,
    name,
    fighterId,
    team,
    bot,
    you,
    pos: { ...pos },
    vel: { x: 0, z: 0 },
    yaw: 0,
    y: 0,
    hp: f.hp,
    maxHp: f.hp,
    alive: true,
    respawnAt: 0,
    kills: 0,
    deaths: 0,
    damage: 0,
    assists: 0,
    ammo: f.magazine,
    reloadAt: 0,
    nextShotAt: 0,
    weapons: [primaryFor(fighterId), "pistol"],
    slot: 0,
    mags: [0, 0],
    equipUntil: 0,
    bloom: 0,
    ads: false,
    pick: null,
    mods: null,
    heads: 0,
    shotsFired: 0,
    shotsHit: 0,
    abilityReadyAt: 0,
    abilityUntil: 0,
    slowUntil: 0,
    snaredUntil: 0,
    shieldUntil: 0,
    frenzyUntil: 0,
    cloakUntil: 0,
    flyUntil: 0,
    chargeUntil: 0,
    vy: 0,
    jumpReadyAt: 0,
    crouch: false,
    sprint: false,
    grounded: true,
    floorY: 0,
    jumpAt: -9,
    landAt: -9,
    mantleUntil: 0,
    mantleFrom: { x: 0, z: 0, y: 0 },
    mantleTo: { x: 0, z: 0, y: 0 },
    vaulting: false,
    vaultTop: 0,
    vaultSpeed: 0,
    streak: 0,
    lastKillAt: -99,
    lastHitBy: null,
    lastHitAt: -99,
    squad: [fighterId],
    squadLost: 0,
    botTargetId: null,
    botRepathAt: 0,
    botStrafe: 1,
    botMark: { ...pos },
    botCheckAt: 0,
    botSlideUntil: 0,
  };
}

export function createMatch(opts: MatchOptions): MatchState {
  const seed = opts.seed ?? `ga-${Date.now()}`;
  const mode = gameMode(opts.modeId);
  const map = gameMap(opts.mapId);
  const youTeam = opts.youTeam ?? 0;

  const actors: Actor[] = [];
  const spawnIndex = [0, 0];

  const nextSpawn = (team: number, forced?: number): Vec => {
    const pads = map.spawns[team % 2];
    const i = forced ?? spawnIndex[team % 2]++;
    return pads[i % pads.length];
  };

  const you = makeActor(
    "you",
    opts.you.name || "You",
    opts.you.fighterId,
    mode.freeForAll ? 0 : youTeam,
    false,
    true,
    nextSpawn(youTeam, opts.youSpawn),
  );
  you.pick = opts.youWeapon ?? null;
  you.mods = opts.youMods ?? null;
  actors.push(you);

  opts.others.forEach((o, i) => {
    const team = mode.freeForAll ? i + 1 : (o.team ?? (i % 2 === 0 ? 1 - youTeam : youTeam));
    actors.push(
      makeActor(
        `p${i}`,
        o.name,
        o.fighterId,
        team,
        o.bot !== false,
        false,
        nextSpawn(team),
      ),
    );
  });

  const teams = Math.max(...actors.map((a) => a.team)) + 1;

  if (mode.squad) {
    for (const a of actors) {
      const given = a.you ? opts.youSquad : undefined;
      a.squad = given && given.length ? given.slice(0, mode.squad) : squadFor(a.fighterId, `${seed}:${a.id}`, mode.squad);
      a.fighterId = a.squad[0];
    }
  }
  for (const a of actors) loadout(a);
  const roundSeconds = opts.roundSeconds && opts.roundSeconds > 0 ? opts.roundSeconds : mode.duration;

  return {
    seed,
    modeId: opts.modeId,
    mapId: opts.mapId,
    t: 0,
    clock: roundSeconds,
    phase: "deploy",
    deployIn: 3,
    actors,
    shots: [],
    pops: [],
    impacts: [],
    feed: [],
    callouts: [],
    announcements: [],
    score: Array.from({ length: teams }, () => 0),
    winner: null,
    slowOwner: null,
    nextId: 1,
    youId: "you",
    youSide: opts.youSide ?? "holy",
    mvpId: null,
    round: 1,
    rounds: mode.rounds ?? 0,
    roundWins: Array.from({ length: teams }, () => 0),
    roundSeconds,
    lastRound: null,
    obj: mode.objective ? createObjectives(mode.objective, gameMap(opts.mapId)) : null,
  };
}

// --- geometry ---------------------------------------------------------------

/**
 * Push a circle out of every block too tall to step onto from `feet`.
 * Closest point on the box, so a corner slides you round it instead of
 * popping you to whichever side is shallower — that flip, every frame, was
 * the "lagging through a wall" people saw. Two passes settle a circle wedged
 * between two blocks.
 */
function collide(pos: Vec, r: number, feet: number, blocks: Block[], head = feet + BODY_TOP): boolean {
  let hit = false;
  for (let pass = 0; pass < 2; pass += 1) {
    for (const b of blocks) {
      if (b.h <= feet + STEP_UP) continue;
      // A slab overhead (catwalk, upper floor, tunnel roof) is walked under.
      if (baseOf(b) >= head) continue;
      const hx = b.w / 2;
      const hz = b.d / 2;
      const cx = Math.max(b.x - hx, Math.min(b.x + hx, pos.x));
      const cz = Math.max(b.z - hz, Math.min(b.z + hz, pos.z));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        pos.x = cx + (dx / d) * r;
        pos.z = cz + (dz / d) * r;
      } else {
        // Centre inside the box (only a spawn or a respawn can do that).
        const ox = hx - Math.abs(pos.x - b.x);
        const oz = hz - Math.abs(pos.z - b.z);
        if (ox < oz) pos.x = b.x + Math.sign(pos.x - b.x || 1) * (hx + r);
        else pos.z = b.z + Math.sign(pos.z - b.z || 1) * (hz + r);
      }
    }
  }
  return hit;
}

/**
 * Move by (dx, dz) in steps no longer than a third of the body's radius, so
 * nothing — a 9 m leap, a charge, a lag spike — can carry a fighter through a
 * wall between two checks.
 */
function sweep(a: Actor, dx: number, dz: number, blocks: Block[]): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (ACTOR_RADIUS / 3)));
  let hit = false;
  for (let i = 0; i < n; i += 1) {
    a.pos.x += dx / n;
    a.pos.z += dz / n;
    if (collide(a.pos, ACTOR_RADIUS, a.y, blocks, a.y + bodyTop(a))) hit = true;
  }
  return hit;
}

/** The highest surface under a body at (x, z) that feet at `y` can stand on. */
export function floorAt(x: number, z: number, y: number, blocks: Block[]): number {
  let g = 0;
  const r = ACTOR_RADIUS * 0.6;
  for (const b of blocks) {
    if (b.h > y + STEP_UP || b.h <= g) continue;
    if (Math.abs(x - b.x) > b.w / 2 + r || Math.abs(z - b.z) > b.d / 2 + r) continue;
    g = b.h;
  }
  return g;
}

/**
 * The underside of the lowest slab above a body at (x, z) whose head starts
 * at or below it: a jump under a catwalk stops there instead of passing up
 * through it. Infinity when the sky is open.
 */
export function ceilingAt(x: number, z: number, head: number, blocks: Block[]): number {
  let c = Infinity;
  const r = ACTOR_RADIUS * 0.6;
  for (const b of blocks) {
    const base = baseOf(b);
    if (base <= 0 || base < head - 0.05 || base >= c) continue;
    if (Math.abs(x - b.x) > b.w / 2 + r || Math.abs(z - b.z) > b.d / 2 + r) continue;
    c = base;
  }
  return c;
}

/** A ledge just ahead that a fighter in the air could climb onto, or null. */
function ledgeAhead(a: Actor, dirX: number, dirZ: number, blocks: Block[]): Block | null {
  const px = a.pos.x + dirX * (ACTOR_RADIUS + 0.35);
  const pz = a.pos.z + dirZ * (ACTOR_RADIUS + 0.35);
  for (const b of blocks) {
    if (b.h <= a.y + STEP_UP || b.h > a.y + MANTLE_REACH) continue;
    // Overhead: you pass under it rather than climb it.
    if (baseOf(b) > a.y + 0.3) continue;
    if (Math.abs(px - b.x) > b.w / 2 || Math.abs(pz - b.z) > b.d / 2) continue;
    return b;
  }
  return null;
}

/**
 * Where a vault over `b` would land, running along (dirX, dirZ) from `a`, or
 * null when the cover is too deep or the far side is not open floor.
 */
function vaultLanding(a: Actor, b: Block, dirX: number, dirZ: number, blocks: Block[]): { x: number; z: number; y: number } | null {
  const exitX = dirX > 1e-3 ? (b.x + b.w / 2 - a.pos.x) / dirX : dirX < -1e-3 ? (b.x - b.w / 2 - a.pos.x) / dirX : Infinity;
  const exitZ = dirZ > 1e-3 ? (b.z + b.d / 2 - a.pos.z) / dirZ : dirZ < -1e-3 ? (b.z - b.d / 2 - a.pos.z) / dirZ : Infinity;
  const exit = Math.min(exitX, exitZ);
  if (!Number.isFinite(exit) || exit > VAULT_DEPTH + ACTOR_RADIUS + 0.6) return null;
  const reach = exit + ACTOR_RADIUS + 0.3;
  const x = a.pos.x + dirX * reach;
  const z = a.pos.z + dirZ * reach;
  const y = floorAt(x, z, b.h, blocks);
  // Land on the ground (or a step) below the cover, never inside something.
  if (y > b.h - STEP_UP) return null;
  const probe = { ...a, pos: { x, z }, y } as Actor;
  if (collide(probe.pos, ACTOR_RADIUS, y, blocks)) return null;
  return { x, z, y };
}

/** Is this point inside cover? The camera uses it to stay out of walls. */
export function blockAt(x: number, z: number, y: number, blocks: Block[]): boolean {
  for (const b of blocks) {
    if (y > b.h || y < baseOf(b)) continue;
    if (Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2) return true;
  }
  return false;
}

/**
 * The first thing a ray meets: cover, a fighter (not `ignore`), or the floor.
 * Distance along the ray, or `maxDist` if nothing. Used for the crosshair:
 * the renderer casts from the camera through the middle of the screen.
 */
export function rayHit(
  state: MatchState,
  map: GameMap,
  o: { x: number; y: number; z: number },
  d: { x: number; y: number; z: number },
  maxDist: number,
  ignore?: string,
  minDist = 0,
): { dist: number; actor: string | null } {
  let best = maxDist;
  let who: string | null = null;
  // Floor.
  if (d.y < -1e-4) {
    const t = -o.y / d.y;
    if (t > minDist && t < best) best = t;
  }
  // Cover: an upright box from the floor to its top.
  for (const b of map.blocks) {
    let t0 = minDist;
    let t1 = best;
    const slab = (oo: number, dd: number, lo: number, hi: number) => {
      if (Math.abs(dd) < 1e-6) return oo >= lo && oo <= hi;
      let a1 = (lo - oo) / dd;
      let a2 = (hi - oo) / dd;
      if (a1 > a2) [a1, a2] = [a2, a1];
      t0 = Math.max(t0, a1);
      t1 = Math.min(t1, a2);
      return t0 <= t1;
    };
    if (!slab(o.x, d.x, b.x - b.w / 2, b.x + b.w / 2)) continue;
    if (!slab(o.z, d.z, b.z - b.d / 2, b.z + b.d / 2)) continue;
    if (!slab(o.y, d.y, baseOf(b), b.h)) continue;
    if (t0 < best) best = t0;
  }
  // Fighters: upright cylinders.
  for (const a of state.actors) {
    if (!a.alive || a.id === ignore) continue;
    const px = o.x - a.pos.x;
    const pz = o.z - a.pos.z;
    const qa = d.x * d.x + d.z * d.z;
    if (qa < 1e-8) continue;
    const qb = 2 * (px * d.x + pz * d.z);
    const qc = px * px + pz * pz - ACTOR_RADIUS * ACTOR_RADIUS;
    const disc = qb * qb - 4 * qa * qc;
    if (disc < 0) continue;
    const t = (-qb - Math.sqrt(disc)) / (2 * qa);
    if (t <= minDist || t >= best) continue;
    const y = o.y + d.y * t - a.y;
    if (y < 0 || y > bodyTop(a)) continue;
    best = t;
    who = a.id;
  }
  return { dist: best, actor: who };
}

/** Heading and climb from a fighter's muzzle to a point, for shots aimed at the crosshair. */
export function aimAt(a: Actor, p: { x: number; y: number; z: number }): { yaw: number; pitch: number } | null {
  const dx = p.x - a.pos.x;
  const dz = p.z - a.pos.z;
  const flat = Math.hypot(dx, dz);
  // Too close to the body to give a stable heading.
  if (flat < 2.2) return null;
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(p.y - muzzleHeight(a), flat) };
}

/** Can `a` see `b`? Stepped ray against cover, at chest height. */
export function hasLineOfSight(a: Actor, b: Actor, map: GameMap): boolean {
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001) return true;
  const steps = Math.min(48, Math.ceil(dist / 1.1));
  const y = Math.max(a.y, b.y) + 1.2;
  for (let i = 1; i < steps; i++) {
    const f = i / steps;
    if (blockAt(a.pos.x + dx * f, a.pos.z + dz * f, y, map.blocks)) return false;
  }
  return true;
}

// --- time scale -------------------------------------------------------------

/**
 * Concentration slows everybody but its owner. Returned per actor so the
 * caster keeps full speed, full fire rate and full cooldown recovery.
 */
export function scaleFor(state: MatchState, a: Actor): number {
  if (!state.slowOwner) return 1;
  if (state.slowOwner === a.id) return 1;
  return 0.3;
}

// --- the step ---------------------------------------------------------------

export function stepMatch(
  state: MatchState,
  dtRaw: number,
  inputs: Record<string, Input>,
): void {
  const dt = Math.min(dtRaw, 0.05);
  const map = gameMap(state.mapId);
  const mode = gameMode(state.modeId);

  if (state.phase === "deploy") {
    state.deployIn -= dt;
    if (state.deployIn <= 0) {
      state.phase = "live";
      state.deployIn = 0;
      for (const a of state.actors) if (a.alive) a.shieldUntil = state.t + SPAWN_SHIELD;
    }
    return;
  }
  if (state.phase === "over") return;

  state.t += dt;
  state.clock = Math.max(0, state.clock - dt);

  // Concentration expires.
  if (state.slowOwner) {
    const owner = state.actors.find((a) => a.id === state.slowOwner);
    if (!owner || !owner.alive || owner.abilityUntil <= state.t) state.slowOwner = null;
  }

  for (const a of state.actors) {
    const f = fighter(a.fighterId);
    const scale = scaleFor(state, a);
    const adt = dt * scale;

    if (!a.alive) {
      if (mode.respawn > 0 && state.t >= a.respawnAt) respawn(state, a, map, mode);
      continue;
    }

    const input = inputs[a.id] ?? NO_INPUT;
    moveActor(state, a, f, input, adt, map);
    fireActor(state, a, f, input, adt);
    runAbility(state, a, f, input);
  }

  stepShots(state, dt, map, mode);
  if (state.obj) {
    for (const e of stepObjectives(state.obj, state.actors, state.score, state.t, dt)) {
      state.announcements.push({ id: state.nextId++, text: e.text, at: state.t, team: e.team });
    }
  }
  prune(state);
  checkEnd(state, mode);
}

function moveActor(
  state: MatchState,
  a: Actor,
  f: Fighter,
  input: Input,
  dt: number,
  map: GameMap,
): void {
  a.yaw = input.aim;

  let speed = f.speed;
  if (state.t < a.snaredUntil) speed *= 0.18;
  if (state.t < a.slowUntil) speed *= 0.5;
  if (state.t < a.chargeUntil) speed *= 2.4;
  if (state.t < a.flyUntil) speed *= 1.15;
  if (a.y > 0.05 && state.t >= a.flyUntil) speed *= JUMP_CARRY;

  let mx = input.mx;
  let mz = input.mz;
  if (state.t < a.chargeUntil) {
    // A charge commits: you go where you are pointing.
    mx = Math.sin(a.yaw);
    mz = Math.cos(a.yaw);
  }
  const len = Math.hypot(mx, mz);
  if (len > 1) {
    mx /= len;
    mz /= len;
  }

  // Climbing onto a ledge: a short scripted arc, nothing else moves you.
  if (state.t < a.mantleUntil) {
    if (a.vaulting) {
      // One smooth arc over the top: hands on the cover at the middle.
      // Time at the END of this step, so the last step lands exactly.
      const k = Math.min(1, 1 - (a.mantleUntil - state.t - dt) / VAULT_TIME);
      const ease = k * k * (3 - 2 * k);
      const base = a.mantleFrom.y + (a.mantleTo.y - a.mantleFrom.y) * k;
      const peak = a.vaultTop + 0.3;
      const lift = Math.max(0, peak - Math.max(a.mantleFrom.y, a.mantleTo.y));
      a.y = base + Math.sin(Math.PI * k) * lift;
      a.pos.x = a.mantleFrom.x + (a.mantleTo.x - a.mantleFrom.x) * ease;
      a.pos.z = a.mantleFrom.z + (a.mantleTo.z - a.mantleFrom.z) * ease;
      a.vy = 0;
      a.grounded = false;
      a.floorY = a.mantleTo.y;
      const dx = a.mantleTo.x - a.mantleFrom.x;
      const dz = a.mantleTo.z - a.mantleFrom.z;
      const dl = Math.hypot(dx, dz) || 1;
      a.vel.x = (dx / dl) * a.vaultSpeed;
      a.vel.z = (dz / dl) * a.vaultSpeed;
      if (k >= 1) {
        a.y = a.mantleTo.y;
        a.grounded = true;
        a.landAt = state.t;
        a.jumpReadyAt = state.t + JUMP_COOLDOWN;
        a.mantleUntil = 0;
        a.vaulting = false;
      }
      return;
    }
    const k = 1 - (a.mantleUntil - state.t) / MANTLE_TIME;
    const up = Math.min(1, k / 0.6);
    const over = Math.max(0, (k - 0.35) / 0.65);
    a.y = a.mantleFrom.y + (a.mantleTo.y - a.mantleFrom.y) * up;
    a.pos.x = a.mantleFrom.x + (a.mantleTo.x - a.mantleFrom.x) * over;
    a.pos.z = a.mantleFrom.z + (a.mantleTo.z - a.mantleFrom.z) * over;
    a.vel.x = 0;
    a.vel.z = 0;
    a.vy = 0;
    a.floorY = a.mantleTo.y;
    a.grounded = false;
    if (k >= 1) {
      a.y = a.mantleTo.y;
      a.grounded = true;
      a.landAt = state.t;
      a.mantleUntil = 0;
      a.vaulting = false;
    }
    return;
  }

  // Crouch and sprint. Sprint is forward only and drops your weapon.
  a.crouch = !!input.crouch && a.grounded;
  const moving = Math.hypot(mx, mz) > 0.2;
  const forward = mx * Math.sin(a.yaw) + mz * Math.cos(a.yaw);
  a.sprint = !!input.sprint && !a.crouch && moving && forward > 0.55 && a.grounded;
  if (a.sprint) speed *= SPRINT;
  if (a.crouch) speed *= CROUCH;

  // Ease toward the wanted velocity: a run builds up and a stop settles.
  const wantX = mx * speed;
  const wantZ = mz * speed;
  const acc = (a.grounded ? ACCEL_GROUND : ACCEL_AIR) * (state.t < a.chargeUntil ? 3 : 1);
  const dvx = wantX - a.vel.x;
  const dvz = wantZ - a.vel.z;
  const dv = Math.hypot(dvx, dvz);
  const maxDv = acc * dt;
  if (dv <= maxDv) {
    a.vel.x = wantX;
    a.vel.z = wantZ;
  } else {
    a.vel.x += (dvx / dv) * maxDv;
    a.vel.z += (dvz / dv) * maxDv;
  }

  // Ascend floats up; everything else jumps and falls.
  const flying = state.t < a.flyUntil;
  if (flying) {
    a.vy = 0;
    a.y = Math.min(4.2, a.y + dt * 7);
    a.grounded = false;
  } else if (input.jump && a.grounded && state.t >= a.jumpReadyAt) {
    a.vy = JUMP_SPEED;
    a.grounded = false;
    a.jumpAt = state.t;
    a.crouch = false;
  }

  const bumped = sweep(a, a.vel.x * dt, a.vel.z * dt, map.blocks);

  // Mid-air into a ledge you can reach: climb it.
  if (!a.grounded && !flying && moving && (bumped || a.vy < 2)) {
    const ml = Math.hypot(mx, mz) || 1;
    const ledge = ledgeAhead(a, mx / ml, mz / ml, map.blocks);
    const over = ledge ? vaultLanding(a, ledge, mx / ml, mz / ml, map.blocks) : null;
    if (ledge && over) {
      a.mantleFrom = { x: a.pos.x, z: a.pos.z, y: a.y };
      a.mantleTo = over;
      a.vaulting = true;
      a.vaultTop = ledge.h;
      a.vaultSpeed = Math.max(speed * 0.85, Math.hypot(a.vel.x, a.vel.z));
      a.mantleUntil = state.t + VAULT_TIME;
      a.vy = 0;
      return;
    }
    if (ledge) {
      a.vaulting = false;
      const inX = a.pos.x + (mx / ml) * (ACTOR_RADIUS + 0.6);
      const inZ = a.pos.z + (mz / ml) * (ACTOR_RADIUS + 0.6);
      a.mantleFrom = { x: a.pos.x, z: a.pos.z, y: a.y };
      a.mantleTo = {
        x: Math.max(ledge.x - ledge.w / 2 + 0.3, Math.min(ledge.x + ledge.w / 2 - 0.3, inX)),
        z: Math.max(ledge.z - ledge.d / 2 + 0.3, Math.min(ledge.z + ledge.d / 2 - 0.3, inZ)),
        y: ledge.h,
      };
      a.mantleUntil = state.t + MANTLE_TIME;
      a.vy = 0;
      return;
    }
  }

  // Gravity, and what you land on.
  const floor = floorAt(a.pos.x, a.pos.z, a.y, map.blocks);
  a.floorY = floor;
  if (!flying) {
    if (a.y > floor + 0.001 || a.vy > 0) {
      a.vy -= GRAVITY * dt;
      const top = bodyTop(a);
      const roof = a.vy > 0 ? ceilingAt(a.pos.x, a.pos.z, a.y + top, map.blocks) : Infinity;
      a.y += a.vy * dt;
      // Head on a slab: the jump ends there.
      if (a.y + top > roof) {
        a.y = Math.max(floor, roof - top);
        a.vy = 0;
      }
      if (a.y <= floor) {
        a.y = floor;
        if (!a.grounded) {
          a.landAt = state.t;
          a.jumpReadyAt = state.t + JUMP_COOLDOWN;
        }
        a.vy = 0;
        a.grounded = true;
      } else {
        a.grounded = false;
      }
    } else {
      // Walked up a short step.
      a.y = floor;
      a.vy = 0;
      a.grounded = true;
    }
  }

  const lim = map.size / 2 - 1;
  a.pos.x = Math.max(-lim, Math.min(lim, a.pos.x));
  a.pos.z = Math.max(-lim, Math.min(lim, a.pos.z));

  // Freight Train flattens whatever it reaches.
  if (state.t < a.chargeUntil) {
    for (const o of state.actors) {
      if (o.id === a.id || !o.alive || o.team === a.team) continue;
      if (dist2(a.pos, o.pos) < 3.2 * 3.2) {
        damage(state, a, o, f.damage * ABILITY_POWER * 1.4, true);
        a.chargeUntil = 0;
        break;
      }
    }
  }
}

function fireActor(
  state: MatchState,
  a: Actor,
  f: Fighter,
  input: Input,
  dt: number,
): void {
  let w = weaponOf(a);
  a.ads = !!input.ads && !a.sprint && state.t >= a.mantleUntil;
  a.bloom = Math.max(0, a.bloom - w.recover * dt);

  // Switching: the other gun comes up, its own magazine with it.
  if (input.slot != null && input.slot !== a.slot && a.weapons[input.slot]) {
    a.mags[a.slot] = a.ammo;
    a.slot = input.slot;
    a.ammo = a.mags[a.slot];
    a.reloadAt = 0;
    a.bloom = 0;
    w = weaponOf(a);
    a.equipUntil = state.t + w.equip;
    if (a.ammo <= 0) a.reloadAt = w.reload;
    return;
  }

  if (a.reloadAt > 0) {
    a.reloadAt -= dt;
    if (a.reloadAt <= 0) {
      a.reloadAt = 0;
      a.ammo = w.magazine;
      a.mags[a.slot] = a.ammo;
    }
    return;
  }
  if (input.reload && a.ammo < w.magazine) {
    a.reloadAt = w.reload;
    return;
  }
  // Sprinting lowers the weapon; mid-climb the hands are busy; a fresh weapon is still coming up.
  if (!input.fire || state.t < a.nextShotAt || state.t < a.equipUntil || a.sprint || state.t < a.mantleUntil) return;
  if (a.ammo <= 0) {
    a.reloadAt = w.reload;
    return;
  }

  const period = 1 / (w.rate * (state.t < a.frenzyUntil ? 1.5 : 1));
  // Carry the remainder so a 14-round-a-second gun really fires 14 at a 60 Hz step.
  a.nextShotAt = (state.t - a.nextShotAt < period ? a.nextShotAt : state.t) + period;
  a.ammo -= 1;
  a.mags[a.slot] = a.ammo;
  if (a.ammo <= 0) a.reloadAt = w.reload;

  // Firing breaks Scott Free.
  if (state.t < a.cloakUntil) a.cloakUntil = state.t;

  const moving = Math.min(1, Math.hypot(a.vel.x, a.vel.z) / Math.max(1, f.speed));
  let cone = spreadOf(w, { aim: a.ads ? 1 : 0, moving, air: !a.grounded, bloom: a.bloom, crouch: a.crouch });
  if (a.bot) cone += 0.014;
  a.bloom = Math.min(w.bloomMax, a.bloom + w.bloom);

  const muzzleY = muzzleHeight(a);
  let yaw = a.yaw;
  let slope = Math.tan(Math.max(-0.6, Math.min(0.6, input.pitch ?? 0)));

  // Aim assist: a shot that would just miss a body is pulled onto it. Where
  // on the body is left to the player, so a head stays a head.
  const lock = lockTarget(state, a);
  if (lock && lock.dist <= w.range) {
    const o = lock.target;
    const dist = lock.dist;
    // Widens with distance, as an angle: about 4 degrees from the hip and 2
    // down the sights — the console-shooter "magnetism" that makes a mouse or
    // a thumb feel accurate. Never so wide a shot bends round cover: the lock
    // already needs a clear line. Players get more than bots: the owner asked
    // for shooting to feel easy, and a bot that never misses is no fun.
    const assist = a.bot ? (a.ads ? 0.35 : 0.65) : Math.max(a.ads ? 0.5 : 0.9, dist * (a.ads ? 0.035 : 0.07));
    let dyaw = Math.atan2(o.pos.x - a.pos.x, o.pos.z - a.pos.z) - yaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    if (Math.abs(Math.sin(dyaw)) * dist < ACTOR_RADIUS + assist) {
      const keep = Math.asin(Math.min(1, (ACTOR_RADIUS * 0.45) / dist));
      if (Math.abs(dyaw) > keep) yaw += Math.sign(dyaw) * (Math.abs(dyaw) - keep);
    }
    const top = bodyTop(o);
    const reach = muzzleY + slope * dist;
    const lo = o.y + 0.35;
    const hi = o.y + top - 0.12;
    if (reach > lo - assist * 2 && reach < hi + assist * 1.5) slope = (Math.max(lo, Math.min(hi, reach)) - muzzleY) / dist;
  }

  for (let p = 0; p < w.pellets; p += 1) {
    a.shotsFired += 1;
    const k = `${state.seed}${a.id}${a.shotsFired}`;
    // Two hashes summed lean toward the middle of the cone, like a real spread.
    const ry = (hash01(`${k}y`) + hash01(`${k}Y`) - 1) * cone;
    const rp = (hash01(`${k}p`) + hash01(`${k}P`) - 1) * cone;
    const ang = yaw + ry;
    state.shots.push({
      id: state.nextId++,
      owner: a.id,
      team: a.team,
      x: a.pos.x + Math.sin(ang) * 1.1,
      z: a.pos.z + Math.cos(ang) * 1.1,
      y: muzzleY,
      dy: slope + rp,
      dx: Math.sin(ang),
      dz: Math.cos(ang),
      speed: w.speed,
      damage: w.damage,
      life: w.range / w.speed,
      pierce: false,
      w: w.id,
      trav: 1.1,
      head: w.head,
      fall: [w.near, w.far, w.min],
    });
  }
}

function runAbility(state: MatchState, a: Actor, f: Fighter, input: Input): void {
  if (!input.ability || state.t < a.abilityReadyAt) return;
  const ab = f.ability;
  a.abilityReadyAt = state.t + abilityCooldown(f);
  a.abilityUntil = state.t + abilityDuration(f);

  switch (ab) {
    case "timeslow":
      state.slowOwner = a.id;
      break;
    case "charge":
      a.chargeUntil = a.abilityUntil;
      break;
    case "leap": {
      // A real displacement, not a speed buff: clears cover.
      const map = gameMap(state.mapId);
      // Swept, so a wall stops the leap instead of being skipped over.
      sweep(a, Math.sin(a.yaw) * 9, Math.cos(a.yaw) * 9, map.blocks);
      const lim = map.size / 2 - 1;
      a.pos.x = Math.max(-lim, Math.min(lim, a.pos.x));
      a.pos.z = Math.max(-lim, Math.min(lim, a.pos.z));
      break;
    }
    case "cloak":
      a.cloakUntil = a.abilityUntil;
      break;
    case "bulwark":
      a.shieldUntil = a.abilityUntil;
      break;
    case "frenzy":
      a.frenzyUntil = a.abilityUntil;
      break;
    case "flight":
      a.flyUntil = a.abilityUntil;
      break;
    case "howl":
      for (const o of state.actors) {
        if (o.team === a.team || !o.alive) continue;
        if (dist2(a.pos, o.pos) < 14 * 14) o.slowUntil = a.abilityUntil;
      }
      push(state, a, "TERRIFYING");
      break;
    case "snare":
      for (const o of state.actors) {
        if (o.team === a.team || !o.alive) continue;
        if (dist2(a.pos, o.pos) < 9 * 9) o.snaredUntil = a.abilityUntil;
      }
      break;
    case "dive": {
      // Surface behind the nearest enemy.
      const target = nearestEnemy(state, a);
      if (target) {
        a.pos.x = target.pos.x - Math.sin(target.yaw) * 4;
        a.pos.z = target.pos.z - Math.cos(target.yaw) * 4;
      }
      a.cloakUntil = a.abilityUntil;
      break;
    }
    case "quake":
      for (const o of state.actors) {
        if (o.team === a.team || !o.alive) continue;
        if (o.y > 2) continue; // flying is above it
        if (dist2(a.pos, o.pos) < 11 * 11) damage(state, a, o, f.damage * ABILITY_POWER * 1.1, true);
      }
      break;
    case "judgment": {
      // Everything in a cone in front burns.
      for (const o of state.actors) {
        if (o.team === a.team || !o.alive) continue;
        const dx = o.pos.x - a.pos.x;
        const dz = o.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 17) continue;
        const ang = Math.atan2(dx, dz);
        let diff = Math.abs(ang - a.yaw);
        while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);
        if (diff < 0.6) damage(state, a, o, f.damage * ABILITY_POWER * 1.6, true);
      }
      break;
    }
  }
}

export function abilityCooldown(f: Fighter): number {
  // Imported lazily to keep this module free of a cycle.
  const table: Record<string, number> = {
    timeslow: 26,
    charge: 14,
    leap: 11,
    cloak: 22,
    bulwark: 20,
    frenzy: 18,
    flight: 16,
    howl: 19,
    snare: 15,
    dive: 17,
    quake: 16,
    judgment: 21,
  };
  return table[f.ability] ?? 16;
}

export function abilityDuration(f: Fighter): number {
  const table: Record<string, number> = {
    timeslow: 4,
    charge: 1.6,
    leap: 1.2,
    cloak: 5,
    bulwark: 5,
    frenzy: 5,
    flight: 6,
    howl: 4,
    snare: 4,
    dive: 3,
    quake: 0,
    judgment: 1.4,
  };
  return table[f.ability] ?? 3;
}

function stepShots(
  state: MatchState,
  dt: number,
  map: GameMap,
  mode: GameMode,
): void {
  for (const s of state.shots) {
    if (s.life <= 0) continue;
    const owner = state.actors.find((a) => a.id === s.owner);
    const scale = owner ? scaleFor(state, owner) : 1;
    const sdt = dt * scale;
    // Bullets move several metres a tick; walls AND bodies are checked every
    // 40 cm of it, so nothing is skipped over.
    const step = s.speed * sdt;
    const n = Math.max(1, Math.ceil(step / 0.4));
    let done = false;
    for (let i = 0; i < n && !done; i += 1) {
      s.x += (s.dx * step) / n;
      s.z += (s.dz * step) / n;
      s.y += ((s.dy ?? 0) * step) / n;
      s.trav = (s.trav ?? 0) + step / n;
      if (s.y < 0.05 || blockAt(s.x, s.z, s.y, map.blocks)) {
        s.hitWall = true;
        s.life = 0;
        state.impacts.push({ id: state.nextId++, x: s.x, y: Math.max(0.05, s.y), z: s.z, kind: "wall", team: s.team, owner: s.owner, at: state.t });
        done = true;
        break;
      }
      if (Math.abs(s.x) > map.size / 2 || Math.abs(s.z) > map.size / 2 || (s.trav ?? 0) > s.speed * 4) {
        s.life = 0;
        done = true;
        break;
      }
      for (const o of state.actors) {
        if (!o.alive || o.id === s.owner) continue;
        if (o.team === s.team) continue;
        // A crouched body is a smaller, lower target; the top of the band is the head.
        const rel = s.y - o.y;
        const top = bodyTop(o);
        if (rel < 0 || rel > top) continue;
        const r = ACTOR_RADIUS + SHOT_RADIUS;
        if (dist2({ x: s.x, z: s.z }, o.pos) > r * r) continue;
        const head = rel >= headFrom(o);
        const [near, far, min] = s.fall ?? [99, 100, 1];
        const t = (s.trav ?? 0) <= near ? 0 : Math.min(1, ((s.trav ?? 0) - near) / Math.max(0.1, far - near));
        const fall = 1 - (1 - min) * t * t * (3 - 2 * t);
        if (owner) {
          owner.shotsHit += 1;
          damage(state, owner, o, s.damage * fall * (head ? (s.head ?? 1.5) : 1), false, head);
        }
        state.impacts.push({ id: state.nextId++, x: s.x, y: s.y, z: s.z, kind: "body", team: s.team, target: o.id, owner: s.owner, head, at: state.t });
        if (!s.pierce) {
          s.life = 0;
          done = true;
        }
        break;
      }
    }
    if (!done) s.life -= sdt;
    void mode;
  }
}

function damage(
  state: MatchState,
  from: Actor,
  to: Actor,
  amount: number,
  crit: boolean,
  head = false,
): void {
  if (!to.alive) return;
  if (head) from.heads += 1;
  let dealt = amount;
  if (state.t < to.shieldUntil) dealt *= 0.25;
  dealt = Math.round(dealt);
  to.hp -= dealt;
  from.damage += dealt;
  to.lastHitBy = from.id;
  to.lastHitAt = state.t;

  state.pops.push({
    id: state.nextId++,
    text: formatDamage(dealt),
    x: to.pos.x,
    z: to.pos.z,
    y: to.y + 2.2,
    at: state.t,
    kind: crit || head ? "crit" : "damage",
  });

  if (to.hp <= 0) {
    if (head) {
      state.pops.push({ id: state.nextId++, text: "HEADSHOT", x: to.pos.x, z: to.pos.z, y: to.y + 3.1, at: state.t, kind: "crit" });
    }
    kill(state, from, to);
  }
}

export function formatDamage(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`;
}

function kill(state: MatchState, killer: Actor, victim: Actor): void {
  const mode = gameMode(state.modeId);
  const map = gameMap(state.mapId);

  victim.alive = false;
  victim.hp = 0;
  victim.deaths += 1;
  victim.streak = 0;
  victim.respawnAt = state.t + mode.respawn;
  if (mode.squad) {
    victim.squadLost += 1;
    // The last of the squad stays down until the round is over.
    if (victim.squadLost >= victim.squad.length) victim.respawnAt = Infinity;
  }
  victim.cloakUntil = 0;
  victim.flyUntil = 0;
  victim.chargeUntil = 0;
  if (state.slowOwner === victim.id) state.slowOwner = null;

  killer.kills += 1;
  if (state.t - killer.lastKillAt < 6) killer.streak += 1;
  else killer.streak = 1;
  killer.lastKillAt = state.t;
  // In an objective mode the objective is the score.
  if (!mode.objective) state.score[killer.team] = (state.score[killer.team] ?? 0) + 1;

  state.feed.push({
    id: state.nextId++,
    killer: killer.name,
    killerTeam: killer.team,
    killerFighter: killer.fighterId,
    victim: victim.name,
    victimTeam: victim.team,
    victimFighter: victim.fighterId,
    phrase: phraseFor(`${state.seed}${killer.id}${victim.id}${killer.kills}`),
    at: state.t,
  });

  if (killer.you) {
    const s = streakFor(killer.streak);
    if (s) state.callouts.push({ id: state.nextId++, text: s.text, sub: s.sub, at: state.t });
  }

  // MegaMart's intercom.
  if (map.gimmick === "aisles") {
    const line = intercomLine(zoneAt(map, victim.pos.x, victim.pos.z));
    if (line) state.announcements.push({ id: state.nextId++, text: line, at: state.t });
  }
}

/** How close a live enemy may be to a pad before it is unsafe to come back on. */
const SPAWN_SAFE = 17;
/** An enemy further than this cannot see far enough to punish the pad. */
const SPAWN_SIGHT = 42;

const pushPadCache = new Map<string, [{ x: number; z: number }[], { x: number; z: number }[]]>();

/**
 * Forward pads: open ground a third and a half of the way to the enemy base,
 * three abreast. Respawning only on the base pads sent you to the quietest
 * corner of the map after every death — measured at twelve seconds of running
 * before you saw anybody — which is what made the match feel slow and empty.
 * These are only used when nothing hostile is near them or looking at them.
 */
function pushPads(map: GameMap, team: number): { x: number; z: number }[] {
  let hit = pushPadCache.get(map.id);
  if (!hit) {
    const mid = (ps: { x: number; z: number }[]) => ({
      x: ps.reduce((n, p) => n + p.x, 0) / ps.length,
      z: ps.reduce((n, p) => n + p.z, 0) / ps.length,
    });
    const ends = [mid(map.spawns[0]), mid(map.spawns[1])];
    const made: { x: number; z: number }[][] = [[], []];
    for (let t = 0; t < 2; t += 1) {
      const from = ends[t];
      const to = ends[1 - t];
      const len = Math.hypot(to.x - from.x, to.z - from.z) || 1;
      const dx = (to.x - from.x) / len;
      const dz = (to.z - from.z) / len;
      for (const f of [0.32, 0.46]) {
        for (const side of [-1, 0, 1]) {
          const wide = side * Math.min(11, map.size * 0.17);
          const p = navSnap(map, { x: from.x + dx * len * f - dz * wide, z: from.z + dz * len * f + dx * wide });
          // Keep them apart, and never let one drift past halfway.
          if (!p) continue;
          if (Math.hypot(p.x - to.x, p.z - to.z) < len * 0.45) continue;
          if (made[t].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 5)) continue;
          made[t].push(p);
        }
      }
    }
    hit = [made[0], made[1]];
    pushPadCache.set(map.id, hit);
  }
  return hit[team % 2];
}

/**
 * Where to come back on: the pad nearest the fighting that no live enemy is
 * standing on top of or looking at. With every pad unsafe it falls back to the
 * old rule, the one furthest from the nearest enemy.
 */
export function spawnPad(state: MatchState, a: Actor, map: GameMap): { x: number; z: number } {
  const base = map.spawns[a.team % 2];
  const pads = [...base, ...pushPads(map, a.team)];
  const foes = state.actors.filter((o) => o.alive && o.team !== a.team);
  // The middle of the live enemies is where the match is actually happening.
  const focus = foes.length
    ? { x: foes.reduce((n, o) => n + o.pos.x, 0) / foes.length, z: foes.reduce((n, o) => n + o.pos.z, 0) / foes.length }
    : { x: 0, z: 0 };
  let safe: { x: number; z: number } | null = null;
  let safeScore = Infinity;
  let far = base[0];
  let farScore = -1;
  for (const pad of pads) {
    let near = Infinity;
    let seen = false;
    for (const o of foes) {
      const d = Math.hypot(pad.x - o.pos.x, pad.z - o.pos.z);
      if (d < near) near = d;
      if (d < SPAWN_SIGHT && clearLine(map, pad, o.pos)) seen = true;
    }
    if (near > farScore) {
      farScore = near;
      far = pad;
    }
    if (near < SPAWN_SAFE || seen) continue;
    const toFight = Math.hypot(pad.x - focus.x, pad.z - focus.z);
    if (toFight < safeScore) {
      safeScore = toFight;
      safe = pad;
    }
  }
  return safe ?? far;
}

function respawn(state: MatchState, a: Actor, map: GameMap, mode: GameMode): void {
  if (mode.squad && a.squadLost < a.squad.length) {
    a.fighterId = a.squad[a.squadLost];
    if (a.you) {
      state.callouts.push({ id: state.nextId++, text: "DEPLOYING", sub: `${fighter(a.fighterId).name} · ${a.squad.length - a.squadLost} left`, at: state.t });
    }
  }
  const f = fighter(a.fighterId);
  a.pos = { ...spawnPad(state, a, map) };
  a.vel = { x: 0, z: 0 };
  a.y = 0;
  a.vy = 0;
  a.grounded = true;
  a.floorY = 0;
  a.crouch = false;
  a.sprint = false;
  a.mantleUntil = 0;
  a.vaulting = false;
  a.hp = f.hp;
  a.maxHp = f.hp;
  a.alive = true;
  loadout(a);
  a.slowUntil = 0;
  a.snaredUntil = 0;
  a.shieldUntil = state.t + SPAWN_SHIELD;
  a.frenzyUntil = 0;
  a.cloakUntil = 0;
  a.flyUntil = 0;
  a.chargeUntil = 0;
  a.abilityUntil = 0;
}

function prune(state: MatchState): void {
  state.shots = state.shots.filter((s) => s.life > 0);
  state.pops = state.pops.filter((p) => state.t - p.at < 1.1);
  state.impacts = state.impacts.filter((p) => state.t - p.at < 0.5);
  state.feed = state.feed.filter((f) => state.t - f.at < 7).slice(-6);
  state.callouts = state.callouts.filter((c) => state.t - c.at < 2.4);
  state.announcements = state.announcements.filter((a) => state.t - a.at < 4.5);
}

/** Fighters a team still has: the one on the field plus the ones waiting. */
export function fightersLeft(state: MatchState, team: number): number {
  let n = 0;
  for (const a of state.actors) if (a.team === team) n += Math.max(0, a.squad.length - a.squadLost);
  return n;
}

function checkRound(state: MatchState, mode: GameMode): void {
  const teams = state.score.length;
  const left = Array.from({ length: teams }, (_, t) => fightersLeft(state, t));
  const out = left.some((n) => n === 0);
  if (!out && state.clock > 0) return;

  const top = Math.max(...left);
  const leaders = left.map((n, i) => ({ n, i })).filter((e) => e.n === top).map((e) => e.i);
  const winner: number | "tie" = leaders.length === 1 ? leaders[0] : "tie";
  if (winner !== "tie") state.roundWins[winner] += 1;
  state.lastRound = { n: state.round, winner, at: state.t };

  const need = Math.floor(state.rounds / 2) + 1;
  const best = Math.max(...state.roundWins);
  if (best >= need || state.round >= state.rounds) {
    const champs = state.roundWins.map((w, i) => ({ w, i })).filter((e) => e.w === best).map((e) => e.i);
    finish(state, champs.length === 1 ? champs[0] : "tie");
    return;
  }

  // Next round: everybody back on a pad with a fresh squad, after the banner.
  state.round += 1;
  state.clock = state.roundSeconds;
  state.phase = "deploy";
  state.deployIn = 3.5;
  state.shots = [];
  const map = gameMap(state.mapId);
  const padAt = [0, 0];
  for (const a of state.actors) {
    a.squadLost = 0;
    a.fighterId = a.squad[0];
    respawn(state, a, map, mode);
    const pads = map.spawns[a.team % 2];
    a.pos = { ...pads[padAt[a.team % 2]++ % pads.length] };
    a.botMark = { ...a.pos };
    a.abilityReadyAt = 0;
    a.streak = 0;
  }
}

function finish(state: MatchState, winner: number | "tie"): void {
  state.phase = "over";
  state.winner = winner;
  let mvp = state.actors[0];
  for (const a of state.actors) {
    if (a.kills > mvp.kills || (a.kills === mvp.kills && a.damage > mvp.damage)) mvp = a;
  }
  state.mvpId = mvp.id;
}

function checkEnd(state: MatchState, mode: GameMode): void {
  if (mode.squad && state.rounds > 0) {
    checkRound(state, mode);
    return;
  }
  const teams = state.score.length;
  const aliveByTeam = Array.from({ length: teams }, () => 0);
  for (const a of state.actors) if (a.alive) aliveByTeam[a.team] += 1;

  let done = false;
  if (state.clock <= 0) done = true;
  if (mode.scoreLimit > 0 && state.score.some((s) => s >= mode.scoreLimit)) done = true;
  if (mode.elimination && aliveByTeam.filter((n) => n > 0).length <= 1) done = true;
  if (!done) return;

  state.phase = "over";
  const top = Math.max(...state.score);
  const leaders = state.score
    .map((s, i) => ({ s, i }))
    .filter((e) => e.s === top)
    .map((e) => e.i);

  if (mode.elimination) {
    const standing = aliveByTeam
      .map((n, i) => ({ n, i }))
      .filter((e) => e.n > 0)
      .map((e) => e.i);
    state.winner = standing.length === 1 ? standing[0] : leaders.length === 1 ? leaders[0] : "tie";
  } else {
    state.winner = leaders.length === 1 ? leaders[0] : "tie";
  }

  // MVP: most kills, damage breaks the tie.
  let mvp = state.actors[0];
  for (const a of state.actors) {
    if (a.kills > mvp.kills || (a.kills === mvp.kills && a.damage > mvp.damage)) mvp = a;
  }
  state.mvpId = mvp.id;
}

// --- helpers the bots and the HUD share -------------------------------------

export function dist2(a: Vec, b: Vec): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

export function nearestEnemy(state: MatchState, a: Actor): Actor | null {
  let best: Actor | null = null;
  let bestD = Infinity;
  for (const o of state.actors) {
    if (!o.alive || o.team === a.team || o.id === a.id) continue;
    if (state.t < o.cloakUntil) continue;
    const d = dist2(a.pos, o.pos);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

/**
 * Soft lock-on: the enemy nearest the aim line inside a cone in front of the
 * fighter, if it can be seen. The HUD draws brackets, the distance and IN RANGE.
 */
export function lockTarget(state: MatchState, a: Actor): { target: Actor; dist: number; inRange: boolean } | null {
  if (!a.alive) return null;
  const w = weaponOf(a);
  const map = gameMap(state.mapId);
  const fx = Math.sin(a.yaw);
  const fz = Math.cos(a.yaw);
  let best: { target: Actor; dist: number; inRange: boolean } | null = null;
  let bestScore = Infinity;
  for (const o of state.actors) {
    if (!o.alive || o.id === a.id || o.team === a.team || state.t < o.cloakUntil) continue;
    const dx = o.pos.x - a.pos.x;
    const dz = o.pos.z - a.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01 || dist > w.range * 1.2) continue;
    const off = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / dist)));
    if (off > LOCK_CONE) continue;
    if (!hasLineOfSight(a, o, map)) continue;
    const score = off * 10 + dist * 0.05;
    if (score < bestScore) {
      bestScore = score;
      best = { target: o, dist, inRange: dist <= w.far };
    }
  }
  return best;
}

/** Half-angle of the lock-on cone, radians (about 20 degrees). */
export const LOCK_CONE = 0.35;

export function you(state: MatchState): Actor {
  return state.actors.find((a) => a.id === state.youId) ?? state.actors[0];
}

function push(state: MatchState, a: Actor, text: string): void {
  state.pops.push({
    id: state.nextId++,
    text,
    x: a.pos.x,
    z: a.pos.z,
    y: a.y + 2.8,
    at: state.t,
    kind: "heal",
  });
}

/** Scoreboard rows, best first. */
export function standings(state: MatchState): Actor[] {
  return [...state.actors].sort(
    (a, b) => b.kills - a.kills || b.damage - a.damage || a.deaths - b.deaths,
  );
}

/** The outcome from the local player's side. */
export function outcomeFor(state: MatchState, team: number): "victory" | "defeat" | "tie" {
  if (state.winner === "tie" || state.winner === null) return "tie";
  return state.winner === team ? "victory" : "defeat";
}
