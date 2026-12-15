// ---------------------------------------------------------------------------
// God's Army — the bots.
//
// They go through the same `Input` a human does, so there is nothing a bot can
// do that a player cannot. They hunt, take cover-to-cover routes, lead their
// shots, strafe while firing, back off when hurt, and spend their ability when
// it would actually land.
// ---------------------------------------------------------------------------

import {
  dist2,
  hasLineOfSight,
  type Actor,
  type Input,
  type MatchState,
} from "./engine";
import { BARRIER_H, gameMap, type Block, type GameMap } from "./maps";
import { fighter } from "./roster";
import { objectiveGoal } from "./objectives";
import { navStep } from "./nav";
import { hash01 } from "./killfeed";

/** 0 = clumsy, 1 = sharp. Adventure mode winds this up as the clock runs. */
export interface BotSkill {
  /** Seconds before it reacts to a new target. */
  reaction: number;
  /** Radians of aim error. */
  spread: number;
  /** How much of the target's velocity it leads. */
  lead: number;
  /** HP fraction it retreats at. */
  caution: number;
}

export function skillAt(level: number): BotSkill {
  const k = Math.max(0, Math.min(1, level));
  return {
    reaction: 0.42 - 0.3 * k,
    spread: 0.16 - 0.12 * k,
    lead: 0.3 + 0.6 * k,
    caution: 0.3 + 0.12 * k,
  };
}

export const DEFAULT_SKILL = skillAt(0.55);

function wobble(state: MatchState, a: Actor, salt: string, period = 2): number {
  return hash01(`${state.seed}${a.id}${salt}${Math.floor(state.t / period)}`) * 2 - 1;
}

export function botInput(
  state: MatchState,
  a: Actor,
  skill: BotSkill = DEFAULT_SKILL,
): Input {
  const map = gameMap(state.mapId);
  const f = fighter(a.fighterId);

  // Re-target every so often, or when the current one dies.
  const current = a.botTargetId
    ? (state.actors.find((o) => o.id === a.botTargetId) ?? null)
    : null;
  let target = current && current.alive && current.team !== a.team ? current : null;

  if (!target || state.t >= a.botRepathAt) {
    a.botRepathAt = state.t + 0.6 + hash01(`${a.id}${Math.floor(state.t)}`) * 0.7;
    let best: Actor | null = null;
    let bestScore = -Infinity;
    for (const o of state.actors) {
      if (!o.alive || o.team === a.team || o.id === a.id) continue;
      if (state.t < o.cloakUntil) continue;
      const d = Math.sqrt(dist2(a.pos, o.pos));
      const seen = hasLineOfSight(a, o, map);
      // Prefer close and visible; a hurt target is worth walking to.
      const score = -d + (seen ? 18 : 0) + (1 - o.hp / o.maxHp) * 14;
      if (score > bestScore) {
        bestScore = score;
        best = o;
      }
    }
    target = best;
    a.botTargetId = best?.id ?? null;
    a.botStrafe = wobble(state, a, "strafe", 1.6) > 0 ? 1 : -1;
  }

  // Objective modes: where the zone or flag this bot cares about is.
  const goal = state.obj ? objectiveGoal(state.obj, a, hash01(a.id)) : null;
  const carrying = !!state.obj?.flags.some((fl) => fl.carrier === a.id);

  if (!target && goal) {
    const way = a.y < 1 ? navStep(map, a.id, a.pos, goal, state.t) : goal;
    const gx = way.x - a.pos.x;
    const gz = way.z - a.pos.z;
    const gl = Math.hypot(gx, gz);
    const ang = Math.atan2(gx, gz);
    const there = gl < 2;
    return { mx: there ? 0 : gx / (gl || 1), mz: there ? 0 : gz / (gl || 1), aim: ang, fire: false, ability: false, sprint: !there };
  }
  if (!target) {
    // Nothing to shoot: drift toward the middle so matches do not stall.
    const ang = Math.atan2(-a.pos.x, -a.pos.z);
    a.botMark = { x: a.pos.x, z: a.pos.z };
    a.botCheckAt = state.t + 0.5;
    return { mx: Math.sin(ang), mz: Math.cos(ang), aim: ang, fire: false, ability: false };
  }

  const dx = target.pos.x - a.pos.x;
  const dz = target.pos.z - a.pos.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const seen = hasLineOfSight(a, target, map);

  // Aim: lead the target, then miss by a little on purpose.
  const flight = dist / 58;
  const ax = dx + target.vel.x * flight * skill.lead;
  const az = dz + target.vel.z * flight * skill.lead;
  const err = wobble(state, a, "aim", 0.35) * skill.spread;
  const aim = Math.atan2(ax, az) + err;

  const reacted = state.t - a.lastHitAt > -1 && state.t > skill.reaction;
  const inRange = dist < f.range * 0.92;
  const fire = seen && inRange && reacted && a.reloadAt <= 0;

  // Movement: close in, hold a firing distance, or back off when hurt.
  const hurt = a.hp / a.maxHp < skill.caution;
  const ideal = f.range * 0.55;
  let mx: number;
  let mz: number;

  if (hurt && seen) {
    // Retreat, but keep facing them.
    mx = -dx / dist;
    mz = -dz / dist;
  } else if (!seen || dist > ideal * 1.25) {
    // Out of sight on the ground floor: walk the way round, not into the wall between.
    if (!seen && a.y < 1 && target.y < 1) {
      const way = navStep(map, a.id, a.pos, target.pos, state.t);
      const wl = Math.hypot(way.x - a.pos.x, way.z - a.pos.z) || 1;
      mx = (way.x - a.pos.x) / wl;
      mz = (way.z - a.pos.z) / wl;
    } else {
      mx = dx / dist;
      mz = dz / dist;
    }
  } else if (dist < ideal * 0.6) {
    mx = -dx / dist;
    mz = -dz / dist;
  } else {
    mx = 0;
    mz = 0;
  }

  // Strafe sideways while shooting so they are not stationary targets.
  if (seen) {
    const sx = -dz / dist;
    const sz = dx / dist;
    mx += sx * a.botStrafe * 0.85;
    mz += sz * a.botStrafe * 0.85;
  }

  // The objective comes first unless a fight is right in front of them; a
  // flag carrier always runs for home and shoots on the way.
  let onGoal = false;
  if (goal && (carrying || !seen || dist > 14)) {
    const gl = Math.hypot(goal.x - a.pos.x, goal.z - a.pos.z);
    const way = a.y < 1 ? navStep(map, a.id, a.pos, goal, state.t) : goal;
    const wl = Math.hypot(way.x - a.pos.x, way.z - a.pos.z) || 1;
    if (gl > 2.2) {
      mx = (way.x - a.pos.x) / wl;
      mz = (way.z - a.pos.z) / wl;
      onGoal = true;
    } else if (!seen) {
      // Standing in the zone: hold it.
      mx = 0;
      mz = 0;
    }
  }

  // Up or down a level: a target on a floor above (or a bot stranded up top
  // with nothing in sight) walks the map's stairs instead of standing
  // underneath. The path is followed point by point.
  const climb = onGoal ? null : levelPath(a, target, seen, dist, map);
  if (climb) {
    const cx = climb.x - a.pos.x;
    const cz = climb.z - a.pos.z;
    const cl = Math.hypot(cx, cz) || 1;
    mx = cx / cl;
    mz = cz / cl;
  }

  // Bots have no pathfinding, so without this they walk straight into a shelf
  // and stand there for the whole match: a measured 3v3 had four of six
  // fighters deal literally zero damage. If a bot that wants to move has not
  // actually moved, it slides along whatever it hit until it comes free.
  if (state.t >= a.botCheckAt) {
    const gone = Math.hypot(a.pos.x - a.botMark.x, a.pos.z - a.botMark.z);
    if (gone < 0.5 && (mx !== 0 || mz !== 0)) {
      a.botSlideUntil = state.t + 1.1;
      a.botStrafe = -a.botStrafe;
    }
    a.botMark = { x: a.pos.x, z: a.pos.z };
    a.botCheckAt = state.t + 0.5;
  }
  if (state.t < a.botSlideUntil) {
    // Turn the desired heading a quarter turn and hug the obstacle.
    const sx = -mz;
    const sz = mx;
    mx = sx * a.botStrafe;
    mz = sz * a.botStrafe;
  }

  const len = Math.hypot(mx, mz);
  if (len > 1) {
    mx /= len;
    mz /= len;
  }

  // Low cover in the way: vault it, the way a player would, instead of
  // sliding along it. Anything taller still gets the slide above.
  const moving = Math.hypot(mx, mz) > 0.3;
  const jump = moving && a.grounded && lowCoverAhead(a, mx, mz, map.blocks);
  // Far away and nothing to shoot: sprint there. Holding a fight: crouch
  // now and then (a smaller target), switching every couple of seconds.
  const sprint = (!seen && dist > 16 && !hurt) || (onGoal && !seen);
  const crouch = seen && fire && mx * mx + mz * mz < 0.9 && wobble(state, a, "crouch", 2.2) > 0.35;

  return { mx, mz, aim, fire, ability: wantsAbility(state, a, target, dist, seen), jump, sprint, crouch };
}

/** The next stair waypoint for a bot changing level, or null to fight where it stands. */
export function levelPath(a: Actor, target: Actor, seen: boolean, dist: number, map: GameMap): { x: number; z: number } | null {
  if (!map.stairs?.length) return null;
  const up = target.y - a.y > 1.5 && (!seen || dist > 22);
  const down = a.y - target.y > 1.5 && !seen;
  if (!up && !down) return null;
  // Up: a stair that arrives at the target's level. Down: the one we are on.
  const level = up ? target.y : a.y;
  let best: { x: number; z: number }[] | null = null;
  let bestD = Infinity;
  for (const s of map.stairs) {
    if (Math.abs(s.y - level) > 1) continue;
    const path = up ? s.path : [...s.path].reverse();
    const d = Math.hypot(path[0].x - a.pos.x, path[0].z - a.pos.z) + Math.hypot(path[path.length - 1].x - target.pos.x, path[path.length - 1].z - target.pos.z);
    if (d < bestD) {
      bestD = d;
      best = path;
    }
  }
  if (!best) return null;
  // The nearest point on the path; once there, the one after it.
  let i = 0;
  let nd = Infinity;
  best.forEach((p, k) => {
    const d = Math.hypot(p.x - a.pos.x, p.z - a.pos.z);
    if (d < nd) {
      nd = d;
      i = k;
    }
  });
  if (nd < 1.3) i += 1;
  // Still on the ground below the flight: to the foot, then onto the first step.
  if (up && a.y < level - 3.4) i = Math.hypot(best[0].x - a.pos.x, best[0].z - a.pos.z) < 1.3 ? 1 : 0;
  // Walked off the end: the path is done.
  return i < best.length ? best[i] : null;
}

/** A block between knee and waist height within a stride of where `a` is heading. */
export function lowCoverAhead(a: Actor, mx: number, mz: number, blocks: Block[]): boolean {
  const l = Math.hypot(mx, mz) || 1;
  for (const reach of [1.1, 1.8]) {
    const px = a.pos.x + (mx / l) * reach;
    const pz = a.pos.z + (mz / l) * reach;
    for (const b of blocks) {
      if (b.h > a.y + BARRIER_H + 0.3 || b.h <= a.y + 0.45 || (b.y ?? 0) > a.y + 0.3) continue;
      if (Math.abs(px - b.x) <= b.w / 2 && Math.abs(pz - b.z) <= b.d / 2) return true;
    }
  }
  return false;
}

function wantsAbility(
  state: MatchState,
  a: Actor,
  target: Actor,
  dist: number,
  seen: boolean,
): boolean {
  if (state.t < a.abilityReadyAt) return false;
  const f = fighter(a.fighterId);
  const hurt = a.hp / a.maxHp < 0.45;

  switch (f.ability) {
    case "bulwark":
      return hurt && seen;
    case "cloak":
      return hurt;
    case "dive":
      return dist > 14 && !seen;
    case "charge":
      return seen && dist < 18 && dist > 5;
    case "leap":
      return !seen && dist < 18;
    case "flight":
      return seen && dist < 26;
    case "quake":
      return dist < 10;
    case "judgment":
      return seen && dist < 16;
    case "howl":
      return dist < 13;
    case "snare":
      return seen && dist < 9;
    case "frenzy":
      return seen && dist < f.range * 0.8;
    case "timeslow":
      return seen && dist < 22;
    default:
      return seen;
  }
}

/** Gathers inputs for every bot in the match. */
export function botInputs(
  state: MatchState,
  skill: BotSkill = DEFAULT_SKILL,
  /** Per-team override — Team Up Adventure escalates the enemy side. */
  perTeam?: Record<number, BotSkill>,
): Record<string, Input> {
  const out: Record<string, Input> = {};
  for (const a of state.actors) {
    if (!a.bot || !a.alive) continue;
    out[a.id] = botInput(state, a, perTeam?.[a.team] ?? skill);
  }
  return out;
}
