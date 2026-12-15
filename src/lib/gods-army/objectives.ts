// ---------------------------------------------------------------------------
// God's Army: objective modes. Pure, like the engine.
//
//   Domination (dom): three zones, A near one spawn, B in the middle, C near
//     the other. Stand in one with nobody from the other side and it turns
//     yours; every held zone scores a point a second. First to the limit.
//   Capture the Flag (ctf): each side has a flag at home. Touch theirs and you
//     carry it; get it home while yours is at home and it is a capture. Kill
//     a carrier and the flag drops; touch your own dropped flag to send it
//     home, or it walks home by itself after 20 s.
//
// Kills score nothing in these modes; the objective is the score.
// ---------------------------------------------------------------------------

import { baseOf, type Block, type GameMap } from "./maps";

export type ObjectiveKind = "dom" | "ctf";

export interface Zone {
  id: "A" | "B" | "C";
  x: number;
  z: number;
  r: number;
  /** Team that holds it, or null while neutral. */
  owner: number | null;
  /** -1..1: how far team 1 (negative) or team 0 (positive) has taken it. */
  progress: number;
  /** Both sides stand in it: nobody gains. */
  contested: boolean;
}

export interface Flag {
  team: number;
  home: { x: number; z: number };
  x: number;
  z: number;
  y: number;
  /** Actor id carrying it. */
  carrier: string | null;
  /** When it was dropped in the field (state.t), or null when home or carried. */
  droppedAt: number | null;
}

export interface Objectives {
  kind: ObjectiveKind;
  zones: Zone[];
  flags: Flag[];
  /** Domination scores once a second: time of the next tick. */
  nextTick: number;
}

/** The bits of an actor this module reads, so it does not import the engine. */
export interface ObjActor {
  id: string;
  team: number;
  alive: boolean;
  pos: { x: number; z: number };
  y: number;
}

export interface ObjEvent {
  text: string;
  team: number;
}

export const ZONE_RADIUS = 4.2;
/** Seconds for one fighter to take a neutral zone; two take it in half that, three in a third. */
export const CAPTURE_SECONDS = 6;
export const FLAG_TOUCH = 1.7;
export const FLAG_RETURN_SECONDS = 20;

/** Is a disc of radius r at (x, z) on open ground (nothing to stand in, no slab overhead)? */
export function openGround(x: number, z: number, r: number, blocks: Block[], size: number): boolean {
  const lim = size / 2 - r - 1;
  if (Math.abs(x) > lim || Math.abs(z) > lim) return false;
  for (const b of blocks) {
    if (b.h < 0.3) continue;
    if (baseOf(b) > 3.2) continue;
    if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) return false;
  }
  return true;
}

/** The open spot nearest (x, z), searching outward in rings. */
export function nearestOpen(x: number, z: number, r: number, map: GameMap): { x: number; z: number } {
  if (openGround(x, z, r, map.blocks, map.size)) return { x, z };
  for (let ring = 1; ring <= 30; ring += 1) {
    const d = ring * 0.8;
    const n = 8 + ring * 2;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      if (openGround(px, pz, r, map.blocks, map.size)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

function centroid(pts: { x: number; z: number }[]): { x: number; z: number } {
  const n = pts.length || 1;
  return { x: pts.reduce((s, p) => s + p.x, 0) / n, z: pts.reduce((s, p) => s + p.z, 0) / n };
}

/** Lay the objectives out on a map, from where the two sides spawn. */
export function createObjectives(kind: ObjectiveKind, map: GameMap): Objectives {
  const s0 = centroid(map.spawns[0]);
  const s1 = centroid(map.spawns[1]);
  const lerp = (t: number) => ({ x: s0.x + (s1.x - s0.x) * t, z: s0.z + (s1.z - s0.z) * t });
  if (kind === "dom") {
    const ids = ["A", "B", "C"] as const;
    const zones = [0.24, 0.5, 0.76].map((t, i) => {
      const p = nearestOpen(lerp(t).x, lerp(t).z, ZONE_RADIUS * 0.55, map);
      return { id: ids[i], x: p.x, z: p.z, r: ZONE_RADIUS, owner: null, progress: 0, contested: false };
    });
    return { kind, zones, flags: [], nextTick: 1 };
  }
  // In the base, a step in front of the spawn: the run is the whole map, through
  // the defenders, not a dash across the middle.
  const flags = [0.03, 0.97].map((t, team) => {
    const p = nearestOpen(lerp(t).x, lerp(t).z, 1.4, map);
    return { team, home: { ...p }, x: p.x, z: p.z, y: 0, carrier: null, droppedAt: null };
  });
  return { kind, zones: [], flags, nextTick: 0 };
}

const near = (a: ObjActor, x: number, z: number, r: number) =>
  Math.hypot(a.pos.x - x, a.pos.z - z) <= r && Math.abs(a.y) < 3.5;

/**
 * Advance the objectives one step. Adds to `score` in place and returns what
 * happened, for the announcer. `t` is match time in seconds.
 */
export function stepObjectives(obj: Objectives, actors: ObjActor[], score: number[], t: number, dt: number): ObjEvent[] {
  const events: ObjEvent[] = [];
  if (obj.kind === "dom") {
    for (const z of obj.zones) {
      let a0 = 0;
      let a1 = 0;
      for (const a of actors) {
        if (!a.alive || !near(a, z.x, z.z, z.r)) continue;
        if (a.team === 0) a0 += 1;
        else a1 += 1;
      }
      z.contested = a0 > 0 && a1 > 0;
      if (z.contested || (a0 === 0 && a1 === 0)) continue;
      const dir = a0 > 0 ? 1 : -1;
      const n = Math.min(3, a0 + a1);
      z.progress = Math.max(-1, Math.min(1, z.progress + (dir * n * dt) / CAPTURE_SECONDS));
      const team = dir > 0 ? 0 : 1;
      // Pulling a held zone back to the middle makes it neutral; all the way makes it yours.
      if (z.owner !== null && z.owner !== team && z.progress * dir >= 0) {
        z.owner = null;
        events.push({ text: `${z.id} is neutral`, team });
      }
      if (z.owner !== team && Math.abs(z.progress) >= 1) {
        z.owner = team;
        events.push({ text: `${z.id} taken`, team });
      }
    }
    if (t >= obj.nextTick) {
      obj.nextTick = Math.floor(t) + 1;
      for (const z of obj.zones) if (z.owner !== null) score[z.owner] = (score[z.owner] ?? 0) + 1;
    }
    return events;
  }

  // Capture the Flag.
  const byId = new Map(actors.map((a) => [a.id, a]));
  for (const f of obj.flags) {
    const carrier = f.carrier ? byId.get(f.carrier) : undefined;
    if (f.carrier && (!carrier || !carrier.alive)) {
      // The carrier fell: the flag drops where they did.
      f.carrier = null;
      f.droppedAt = t;
      events.push({ text: "Flag dropped", team: f.team });
    }
    if (f.carrier && carrier) {
      f.x = carrier.pos.x;
      f.z = carrier.pos.z;
      f.y = carrier.y;
      continue;
    }
    const atHome = f.droppedAt === null;
    if (!atHome && t - (f.droppedAt ?? t) >= FLAG_RETURN_SECONDS) {
      sendHome(f);
      events.push({ text: "Flag returned", team: f.team });
      continue;
    }
    for (const a of actors) {
      if (!a.alive || !near(a, f.x, f.z, FLAG_TOUCH)) continue;
      if (a.team === f.team) {
        if (!atHome) {
          sendHome(f);
          events.push({ text: "Flag returned", team: f.team });
          break;
        }
        continue;
      }
      // An enemy picks it up (nobody carries two).
      if (obj.flags.some((o) => o.carrier === a.id)) continue;
      f.carrier = a.id;
      f.droppedAt = null;
      events.push({ text: "Flag taken", team: a.team });
      break;
    }
  }
  // A carrier reaching their own flag, while it is at home, captures.
  for (const f of obj.flags) {
    if (!f.carrier) continue;
    const a = byId.get(f.carrier);
    if (!a) continue;
    const own = obj.flags.find((o) => o.team === a.team);
    if (!own || own.carrier || own.droppedAt !== null) continue;
    if (!near(a, own.home.x, own.home.z, FLAG_TOUCH + 0.6)) continue;
    score[a.team] = (score[a.team] ?? 0) + 1;
    sendHome(f);
    events.push({ text: "Flag captured", team: a.team });
  }
  return events;
}

function sendHome(f: Flag): void {
  f.carrier = null;
  f.droppedAt = null;
  f.x = f.home.x;
  f.z = f.home.z;
  f.y = 0;
}

/** Where a bot on `team` should be heading for the objective, or null. */
export function objectiveGoal(obj: Objectives, a: ObjActor, salt: number): { x: number; z: number } | null {
  if (obj.kind === "dom") {
    // The nearest zone that is not ours (or is being fought over); spread out a little by salt.
    const wanted = obj.zones
      .filter((z) => z.owner !== a.team || z.contested)
      .map((z) => ({ z, d: Math.hypot(z.x - a.pos.x, z.z - a.pos.z) + (salt * 7) % 9 }))
      .sort((p, q) => p.d - q.d);
    const z = wanted[0]?.z ?? obj.zones[Math.floor(salt * 3) % 3];
    return z ? { x: z.x, z: z.z } : null;
  }
  const mine = obj.flags.find((f) => f.team === a.team);
  const theirs = obj.flags.find((f) => f.team !== a.team);
  if (!mine || !theirs) return null;
  // Carrying: run it home.
  if (theirs.carrier === a.id) return { ...mine.home };
  // Ours is lying in the field: go and return it.
  if (mine.droppedAt !== null) return { x: mine.x, z: mine.z };
  // Ours is being carried: chase the carrier.
  if (mine.carrier) return { x: mine.x, z: mine.z };
  // Otherwise most go for theirs; one in three escorts our carrier or holds home.
  if (theirs.carrier && salt > 0.66) return { x: theirs.x, z: theirs.z };
  if (salt > 0.82) return { ...mine.home };
  return { x: theirs.x, z: theirs.z };
}

/** An objective event in the viewer's words: "We took B", "They have our flag". */
export function objectiveLine(text: string, team: number, viewerTeam: number): string {
  const ours = team === viewerTeam;
  const zone = /^([ABC]) (taken|is neutral)$/.exec(text);
  if (zone) {
    if (zone[2] === "taken") return ours ? `We took ${zone[1]}` : `They took ${zone[1]}`;
    return ours ? `${zone[1]} neutralised` : `We lost ${zone[1]}`;
  }
  switch (text) {
    case "Flag taken":
      return ours ? "We have their flag" : "They have our flag";
    case "Flag dropped":
      return ours ? "Their thief is down: get our flag back" : "We dropped their flag";
    case "Flag returned":
      return ours ? "Our flag is home" : "Their flag is back home";
    case "Flag captured":
      return ours ? "We captured their flag" : "They captured our flag";
    default:
      return text;
  }
}
