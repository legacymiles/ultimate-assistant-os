// ---------------------------------------------------------------------------
// God's Army — the match simulation.
//
// Pure except for the clock it is handed: `createMatch` builds a state,
// `stepMatch(state, dt, inputs)` advances it. The renderer only reads. Bots,
// local players and remote players all go in through the same `Input`, so
// there is exactly one set of rules and nothing can diverge.
// ---------------------------------------------------------------------------

import { fighter, type Fighter } from "./roster";
import { gameMap, zoneAt, type Block, type GameMap } from "./maps";
import { gameMode, type GameMode, type ModeId } from "./modes";
import { hash01, intercomLine, phraseFor, streakFor } from "./killfeed";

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
}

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
  /** Height off the floor — only Ascend leaves it. */
  y: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Match time it comes back at. */
  respawnAt: number;
  kills: number;
  deaths: number;
  damage: number;
  assists: number;
  ammo: number;
  reloadAt: number;
  nextShotAt: number;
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
  victim: string;
  victimTeam: number;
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
  mvpId: string | null;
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
  /** Spawn pad index you picked on the deploy screen. */
  youSpawn?: number;
}

const ACTOR_RADIUS = 0.75;
const SHOT_RADIUS = 0.3;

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
    abilityReadyAt: 0,
    abilityUntil: 0,
    slowUntil: 0,
    snaredUntil: 0,
    shieldUntil: 0,
    frenzyUntil: 0,
    cloakUntil: 0,
    flyUntil: 0,
    chargeUntil: 0,
    streak: 0,
    lastKillAt: -99,
    lastHitBy: null,
    lastHitAt: -99,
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

  return {
    seed,
    modeId: opts.modeId,
    mapId: opts.mapId,
    t: 0,
    clock: mode.duration,
    phase: "deploy",
    deployIn: 3,
    actors,
    shots: [],
    pops: [],
    feed: [],
    callouts: [],
    announcements: [],
    score: Array.from({ length: teams }, () => 0),
    winner: null,
    slowOwner: null,
    nextId: 1,
    youId: "you",
    mvpId: null,
  };
}

// --- geometry ---------------------------------------------------------------

/** Push a circle out of every block it overlaps, one axis at a time. */
function resolve(pos: Vec, prev: Vec, r: number, blocks: Block[]): void {
  for (const b of blocks) {
    const hw = b.w / 2 + r;
    const hd = b.d / 2 + r;
    const dx = pos.x - b.x;
    const dz = pos.z - b.z;
    if (Math.abs(dx) >= hw || Math.abs(dz) >= hd) continue;
    // Separate along whichever axis we entered from.
    const pdx = prev.x - b.x;
    const pdz = prev.z - b.z;
    const wasOutX = Math.abs(pdx) >= hw;
    const wasOutZ = Math.abs(pdz) >= hd;
    if (wasOutX && !wasOutZ) {
      pos.x = b.x + Math.sign(dx || 1) * hw;
    } else if (wasOutZ && !wasOutX) {
      pos.z = b.z + Math.sign(dz || 1) * hd;
    } else {
      // Corner or spawned inside: take the shallower push.
      const ox = hw - Math.abs(dx);
      const oz = hd - Math.abs(dz);
      if (ox < oz) pos.x = b.x + Math.sign(dx || 1) * hw;
      else pos.z = b.z + Math.sign(dz || 1) * hd;
    }
  }
}

/** Is this point inside cover? The camera uses it to stay out of walls. */
export function blockAt(x: number, z: number, y: number, blocks: Block[]): boolean {
  for (const b of blocks) {
    if (y > b.h) continue;
    if (Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2) return true;
  }
  return false;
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

  const prev = { ...a.pos };
  a.vel.x = mx * speed;
  a.vel.z = mz * speed;
  a.pos.x += a.vel.x * dt;
  a.pos.z += a.vel.z * dt;

  // Ascend floats over cover; everything else collides with it.
  const flying = state.t < a.flyUntil;
  a.y = flying ? Math.min(4.2, a.y + dt * 7) : Math.max(0, a.y - dt * 9);
  if (!flying || a.y < 3.2) resolve(a.pos, prev, ACTOR_RADIUS, map.blocks);

  const lim = map.size / 2 - 1;
  a.pos.x = Math.max(-lim, Math.min(lim, a.pos.x));
  a.pos.z = Math.max(-lim, Math.min(lim, a.pos.z));

  // Freight Train flattens whatever it reaches.
  if (state.t < a.chargeUntil) {
    for (const o of state.actors) {
      if (o.id === a.id || !o.alive || o.team === a.team) continue;
      if (dist2(a.pos, o.pos) < 3.2 * 3.2) {
        damage(state, a, o, f.damage * 1.4, true);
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
  if (a.reloadAt > 0) {
    a.reloadAt -= dt;
    if (a.reloadAt <= 0) {
      a.reloadAt = 0;
      a.ammo = f.magazine;
    }
    return;
  }
  if (!input.fire || state.t < a.nextShotAt) return;
  if (a.ammo <= 0) {
    a.reloadAt = f.reload;
    return;
  }

  const rate = f.fireRate * (state.t < a.frenzyUntil ? 2 : 1);
  a.nextShotAt = state.t + 1 / rate;
  a.ammo -= 1;
  if (a.ammo <= 0) a.reloadAt = f.reload;

  // Firing breaks Scott Free.
  if (state.t < a.cloakUntil) a.cloakUntil = state.t;

  const spread = (hash01(`${state.seed}${a.id}${a.ammo}${Math.floor(state.t * 60)}`) - 0.5) * 0.07;
  const ang = a.yaw + spread;
  state.shots.push({
    id: state.nextId++,
    owner: a.id,
    team: a.team,
    x: a.pos.x + Math.sin(ang) * 1.1,
    z: a.pos.z + Math.cos(ang) * 1.1,
    y: a.y + 1.25,
    dx: Math.sin(ang),
    dz: Math.cos(ang),
    speed: 58,
    damage: f.damage,
    life: f.range / 58,
    pierce: false,
  });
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
      const prev = { ...a.pos };
      a.pos.x += Math.sin(a.yaw) * 9;
      a.pos.z += Math.cos(a.yaw) * 9;
      const lim = map.size / 2 - 1;
      a.pos.x = Math.max(-lim, Math.min(lim, a.pos.x));
      a.pos.z = Math.max(-lim, Math.min(lim, a.pos.z));
      resolve(a.pos, prev, ACTOR_RADIUS, map.blocks);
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
        if (dist2(a.pos, o.pos) < 11 * 11) damage(state, a, o, f.damage * 1.1, true);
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
        if (diff < 0.6) damage(state, a, o, f.damage * 1.6, true);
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
    const owner = state.actors.find((a) => a.id === s.owner);
    const scale = owner ? scaleFor(state, owner) : 1;
    const sdt = dt * scale;
    const step = s.speed * sdt;
    s.x += s.dx * step;
    s.z += s.dz * step;
    s.life -= sdt;
    if (s.life <= 0) continue;

    if (blockAt(s.x, s.z, s.y, map.blocks)) {
      s.life = 0;
      continue;
    }
    if (Math.abs(s.x) > map.size / 2 || Math.abs(s.z) > map.size / 2) {
      s.life = 0;
      continue;
    }

    for (const o of state.actors) {
      if (!o.alive || o.id === s.owner) continue;
      if (!mode.freeForAll && o.team === s.team) continue;
      if (mode.freeForAll && o.team === s.team) continue;
      const dy = Math.abs(o.y + 1.2 - s.y);
      if (dy > 1.6) continue;
      const r = ACTOR_RADIUS + SHOT_RADIUS;
      if (dist2({ x: s.x, z: s.z }, o.pos) > r * r) continue;
      if (owner) damage(state, owner, o, s.damage, false);
      if (!s.pierce) s.life = 0;
      break;
    }
  }
}

function damage(
  state: MatchState,
  from: Actor,
  to: Actor,
  amount: number,
  crit: boolean,
): void {
  if (!to.alive) return;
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
    kind: crit ? "crit" : "damage",
  });

  if (to.hp <= 0) kill(state, from, to);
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
  victim.cloakUntil = 0;
  victim.flyUntil = 0;
  victim.chargeUntil = 0;
  if (state.slowOwner === victim.id) state.slowOwner = null;

  killer.kills += 1;
  if (state.t - killer.lastKillAt < 6) killer.streak += 1;
  else killer.streak = 1;
  killer.lastKillAt = state.t;
  state.score[killer.team] = (state.score[killer.team] ?? 0) + 1;

  state.feed.push({
    id: state.nextId++,
    killer: killer.name,
    killerTeam: killer.team,
    victim: victim.name,
    victimTeam: victim.team,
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

function respawn(state: MatchState, a: Actor, map: GameMap, mode: GameMode): void {
  const f = fighter(a.fighterId);
  const pads = map.spawns[a.team % 2];
  // Spawn on the pad furthest from the nearest live enemy.
  let best = pads[0];
  let bestScore = -1;
  for (const pad of pads) {
    let near = Infinity;
    for (const o of state.actors) {
      if (!o.alive || o.team === a.team) continue;
      near = Math.min(near, dist2(pad, o.pos));
    }
    if (near > bestScore) {
      bestScore = near;
      best = pad;
    }
  }
  a.pos = { ...best };
  a.vel = { x: 0, z: 0 };
  a.y = 0;
  a.hp = f.hp;
  a.maxHp = f.hp;
  a.alive = true;
  a.ammo = f.magazine;
  a.reloadAt = 0;
  a.slowUntil = 0;
  a.snaredUntil = 0;
  a.shieldUntil = 0;
  a.frenzyUntil = 0;
  a.cloakUntil = 0;
  a.flyUntil = 0;
  a.chargeUntil = 0;
  void mode;
}

function prune(state: MatchState): void {
  state.shots = state.shots.filter((s) => s.life > 0);
  state.pops = state.pops.filter((p) => state.t - p.at < 1.1);
  state.feed = state.feed.filter((f) => state.t - f.at < 7).slice(-6);
  state.callouts = state.callouts.filter((c) => state.t - c.at < 2.4);
  state.announcements = state.announcements.filter((a) => state.t - a.at < 4.5);
}

function checkEnd(state: MatchState, mode: GameMode): void {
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
