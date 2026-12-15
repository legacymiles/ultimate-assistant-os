// ---------------------------------------------------------------------------
// God's Army — the guns.
//
// Six classes, each with its own feel: how fast it fires, how hard it hits,
// how far before the damage drops off, how much it climbs, how wide it sprays
// from the hip and how tight it gets down the sights. Every fighter carries a
// primary that suits them (the shop's mods fold on top) and a sidearm, and
// switches between them with 1 / 2, the mouse wheel or the weapon panel.
//
// Numbers are tuned against the roster's health (860 to 1850): a rifle drops
// an average fighter in under a second of steady body hits, a headshot from a
// sniper drops anyone, a shotgun is two pumps up close and useless at range.
// Pure: the sim and the HUD read the same table, so the crosshair the player
// sees is the spread the shot actually uses.
// ---------------------------------------------------------------------------

export type WeaponId = "rifle" | "smg" | "shotgun" | "sniper" | "pistol" | "heavy";

export interface Weapon {
  id: WeaponId;
  /** What the HUD calls it. */
  name: string;
  /** The class, in plain words. */
  kind: string;
  /** Shots per second. */
  rate: number;
  /** Body damage per pellet at close range. */
  damage: number;
  pellets: number;
  /** Damage multiplier for a hit in the head band. */
  head: number;
  /** Full damage up to `near` metres, down to `min` of it by `far`. */
  near: number;
  far: number;
  min: number;
  /** A shot dies after this many metres. */
  range: number;
  /** Metres a second. Fast enough to feel instant, slow enough to see the tracer. */
  speed: number;
  magazine: number;
  /** Seconds to reload, and to raise the weapon after a switch. */
  reload: number;
  equip: number;
  /** Cone half-angle, radians: from the hip, down the sights, extra while moving. */
  hip: number;
  ads: number;
  move: number;
  /** Bloom: each shot widens the cone this much, up to `bloomMax`, recovering at `recover`/s. */
  bloom: number;
  bloomMax: number;
  recover: number;
  /** Recoil the camera takes per shot, radians up, and up to this much sideways. */
  kick: number;
  kickSide: number;
  /** Field of view multiplier down the sights (lower = more zoom). */
  zoom: number;
  /** Run speed while it is out. */
  mobility: number;
}

export const WEAPON_TABLE: Record<WeaponId, Weapon> = {
  rifle: {
    id: "rifle", name: "Seraph AR", kind: "Assault rifle",
    rate: 10, damage: 150, pellets: 1, head: 1.6, near: 26, far: 60, min: 0.65, range: 80, speed: 320,
    magazine: 30, reload: 1.9, equip: 0.45,
    hip: 0.045, ads: 0.008, move: 0.03, bloom: 0.006, bloomMax: 0.05, recover: 0.16,
    kick: 0.011, kickSide: 0.006, zoom: 0.72, mobility: 1,
  },
  smg: {
    id: "smg", name: "Hornet SMG", kind: "Submachine gun",
    rate: 14, damage: 112, pellets: 1, head: 1.4, near: 14, far: 38, min: 0.55, range: 55, speed: 300,
    magazine: 36, reload: 1.6, equip: 0.35,
    hip: 0.04, ads: 0.016, move: 0.012, bloom: 0.005, bloomMax: 0.045, recover: 0.2,
    kick: 0.008, kickSide: 0.009, zoom: 0.82, mobility: 1.08,
  },
  shotgun: {
    id: "shotgun", name: "Judgment 12", kind: "Shotgun",
    rate: 1.3, damage: 105, pellets: 10, head: 1.25, near: 7, far: 20, min: 0.15, range: 30, speed: 260,
    magazine: 6, reload: 2.4, equip: 0.5,
    hip: 0.085, ads: 0.06, move: 0.01, bloom: 0, bloomMax: 0, recover: 1,
    kick: 0.05, kickSide: 0.012, zoom: 0.85, mobility: 1,
  },
  sniper: {
    id: "sniper", name: "Longinus", kind: "Sniper rifle",
    rate: 0.9, damage: 1050, pellets: 1, head: 2, near: 120, far: 160, min: 0.9, range: 160, speed: 520,
    magazine: 5, reload: 2.6, equip: 0.7,
    hip: 0.11, ads: 0.0, move: 0.06, bloom: 0, bloomMax: 0, recover: 1,
    kick: 0.06, kickSide: 0.01, zoom: 0.3, mobility: 0.92,
  },
  pistol: {
    id: "pistol", name: "Halo .45", kind: "Sidearm",
    rate: 6, damage: 210, pellets: 1, head: 1.6, near: 16, far: 40, min: 0.6, range: 50, speed: 300,
    magazine: 12, reload: 1.2, equip: 0.25,
    hip: 0.03, ads: 0.01, move: 0.012, bloom: 0.012, bloomMax: 0.04, recover: 0.3,
    kick: 0.016, kickSide: 0.004, zoom: 0.8, mobility: 1.1,
  },
  heavy: {
    id: "heavy", name: "Brimstone LMG", kind: "Heavy machine gun",
    rate: 11, damage: 165, pellets: 1, head: 1.4, near: 24, far: 55, min: 0.6, range: 70, speed: 300,
    magazine: 90, reload: 3.8, equip: 0.8,
    hip: 0.06, ads: 0.018, move: 0.04, bloom: 0.004, bloomMax: 0.06, recover: 0.12,
    kick: 0.009, kickSide: 0.01, zoom: 0.75, mobility: 0.86,
  },
};

export const WEAPON_IDS = Object.keys(WEAPON_TABLE) as WeaponId[];

/** What each fighter carries first; everyone also has the sidearm. */
export const PRIMARY: Record<string, WeaponId> = {
  werewolf: "rifle",
  tiger: "rifle",
  shark: "rifle",
  mantis: "smg",
  gnome: "smg",
  tarantula: "smg",
  bigfoot: "shotgun",
  rhino: "shotgun",
  bear: "heavy",
  penguin: "heavy",
  kangaroo: "sniper",
  demonbat: "sniper",
  jesus: "sniper",
};

export function primaryFor(fighterId: string): WeaponId {
  return PRIMARY[fighterId] ?? "rifle";
}

/** The shop's mods, as multipliers. */
export interface WeaponMods {
  damage?: number;
  fireRate?: number;
  range?: number;
  magazine?: number;
}

/** A weapon with the shop's mods folded on. The sidearm is never modded. */
export function weaponWith(id: WeaponId, mods?: WeaponMods | null): Weapon {
  const w = WEAPON_TABLE[id];
  if (!mods || id === "pistol") return w;
  return {
    ...w,
    damage: Math.round(w.damage * (mods.damage ?? 1)),
    rate: +(w.rate * (mods.fireRate ?? 1)).toFixed(2),
    range: Math.round(w.range * (mods.range ?? 1)),
    far: Math.round(w.far * (mods.range ?? 1)),
    near: Math.round(w.near * (mods.range ?? 1)),
    magazine: Math.max(1, Math.round(w.magazine * (mods.magazine ?? 1))),
  };
}

/** Damage per pellet at a distance: flat to `near`, easing down to `min` by `far`. */
export function falloff(w: Weapon, dist: number): number {
  if (dist <= w.near) return 1;
  if (dist >= w.far) return w.min;
  const t = (dist - w.near) / (w.far - w.near);
  return 1 - (1 - w.min) * t * t * (3 - 2 * t);
}

/**
 * The cone a shot leaves in, radians. `aim` is 0 hip to 1 fully down the
 * sights; moving and being in the air widen it, bloom stacks while you hold
 * the trigger. Crouching tightens it.
 */
export function spreadOf(
  w: Weapon,
  s: { aim: number; moving: number; air: boolean; bloom: number; crouch: boolean },
): number {
  const base = w.hip + (w.ads - w.hip) * Math.max(0, Math.min(1, s.aim));
  let cone = base + w.move * Math.max(0, Math.min(1, s.moving)) + s.bloom;
  if (s.air) cone += 0.05;
  if (s.crouch) cone *= 0.8;
  return cone;
}

/** Time to kill a target of `hp` with body shots at `dist`, seconds — for the HUD and the tests. */
export function timeToKill(w: Weapon, hp: number, dist: number): number {
  const perShot = w.damage * w.pellets * falloff(w, dist);
  const shots = Math.ceil(hp / perShot);
  const reloads = Math.floor((shots - 1) / w.magazine);
  return (shots - 1) / w.rate + reloads * w.reload;
}
