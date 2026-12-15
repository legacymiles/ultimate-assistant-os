// ---------------------------------------------------------------------------
// The camera rig and the world-to-screen pass the DOM HUD draws on.
//
// Directly behind and above, the way the reference footage frames a mech: you
// see your own fighter from behind at about a fifth of the screen height,
// bottom-centre, the reticle sits ahead of it, and the camera never ends up inside
// cover or outside the arena wall (both have happened — the second rendered
// the whole arena as fog).
// ---------------------------------------------------------------------------

import { Matrix, Vector3, type Scene, type UniversalCamera } from "./bjs";
import { blockAt, ceilingAt, type MatchState } from "@/lib/gods-army/engine";
import type { GameMap } from "@/lib/gods-army/maps";
import type { Overlay } from "../Arena";

export interface RigState {
  lastHp: number;
  shake: number;
  /** Smoothed boom length, so a pull-in on collision eases back out. */
  back: number;
  high: number;
  /** Your own recoil: kicks the view up a touch per shot and settles. */
  kick: number;
  /** The eased boom end before the player's look swings it (NaN until the first frame). */
  px: number;
  py: number;
  pz: number;
}

export function newRig(): RigState {
  return { lastHp: 99999, shake: 0, back: 7.5, high: 3.9, kick: 0, px: NaN, py: NaN, pz: NaN };
}

/**
 * Boom for the screen shape, in fighter-heights so a 1.9 m gnome and a 3.9 m
 * bigfoot sit the same size on screen. Measured off the reference clips: the
 * mech sits bottom-centre at about a fifth of the screen's height, the camera
 * roughly 1.5 heights up and 3 heights back, looking slightly down the lane.
 * A portrait phone stands further back.
 */
/**
 * Where your own fighter sits down the screen: 0 top, 1 bottom. 0.71 is what
 * the reference clips measure, and what the verified wide-screen framing gave
 * before the camera learned to hold it at every boom length.
 */
export const FRAME_AT = 0.71;

export function framing(aspect: number, size = 2.6) {
  const h = Math.max(2, size);
  if (aspect < 0.8) return { fov: 1.25, back: 3.4 * h, high: 1.75 * h, aim: 0.5 * h };
  if (aspect < 1.4) return { fov: 1.08, back: 3.1 * h, high: 1.6 * h, aim: 0.5 * h };
  return { fov: 0.95, back: 2.9 * h, high: 1.5 * h, aim: 0.5 * h };
}

export function updateCamera(
  cam: UniversalCamera,
  rig: RigState,
  s: MatchState,
  map: GameMap,
  yaw: number,
  dt: number,
  aspect: number,
  size = 2.6,
  look: { pitch?: number; aim?: number; zoom?: number; scoped?: boolean } = {},
) {
  const me = s.actors.find((a) => a.id === s.youId);
  if (!me) return;
  const base = framing(aspect, size);
  const aim = Math.max(0, Math.min(1, look.aim ?? 0));
  const lookPitch = look.pitch ?? 0;
  // Aiming pulls the camera in onto the right shoulder and narrows the lens,
  // the way every console third-person shooter does it.
  // The gun sets how far the lens closes: a rifle a little, a sniper a lot.
  const zoom = look.zoom ?? 0.76;
  const f = {
    ...base,
    fov: base.fov * (1 - (1 - zoom) * aim),
    back: base.back * (1 - 0.45 * aim),
    high: base.high * (1 - 0.3 * aim),
  };
  const minBack = f.back * 0.45;
  if (Math.abs(cam.fov - f.fov) > 0.001) cam.fov = f.fov;

  // Dead centre from directly behind (the reference clips); over the right
  // shoulder while aiming. Screen-right in this right-handed scene is
  // (-cos yaw, sin yaw), so a positive side moves the camera to the right.
  // Scoped, the camera goes to the eye: no shoulder in the way of a 40 m shot.
  const side = look.scoped ? 0 : -aim * 0.36 * Math.max(2, size);
  const limit = map.size / 2 - 1.1;
  // A boom the wall won't let extend keeps its DISTANCE by going up instead of
  // closing in: spawning in a corner used to give either a camera above the
  // fighter's head (it fell off the bottom of the screen) or a close-up of its
  // back. The reach is the full boom's distance, and height makes up whatever
  // the ground plan cannot.
  const reach = Math.hypot(f.back, f.high);
  // Capped, or a boom blocked at a corner climbs to a near top-down view.
  const riseFor = (b: number) =>
    Math.max(f.aim * 0.7, Math.min(f.high * 1.35, Math.sqrt(Math.max(0, reach * reach - b * b)))) + me.y * 0.75;
  let back = f.back;
  let high = riseFor(back);
  // March the boom in until the camera is inside the arena and clear of cover.
  let cx = me.pos.x;
  let cz = me.pos.z;
  for (let i = 0; i < 9; i += 1) {
    cx = me.pos.x - Math.sin(yaw) * back + Math.cos(yaw) * side;
    cz = me.pos.z - Math.cos(yaw) * back - Math.sin(yaw) * side;
    const inside = Math.abs(cx) < limit && Math.abs(cz) < limit;
    if (inside && !boomBlocked(me.pos.x, me.pos.z, me.y + 1.6, cx, cz, me.y + high, map.blocks)) break;
    back -= f.back * 0.09;
    high = riseFor(back);
    if (back < minBack) {
      back = minBack;
      high = riseFor(minBack);
      break;
    }
  }
  // Ease the boom: snap in fast (never clip), ease out slow (no pumping).
  const kIn = 1 - Math.pow(0.0005, dt);
  const kOut = 1 - Math.pow(0.08, dt);
  rig.back += (back - rig.back) * (back < rig.back ? kIn : kOut);
  rig.high += (high - rig.high) * kOut;

  // The boom's length and height ease (a collision pull-in never jerks the
  // view) and its height follows a jump softly; its heading never lags your
  // turn, or a fast flick swings the camera into the fighter.
  const follow = 1 - Math.pow(0.0008, dt);
  if (!Number.isFinite(rig.py)) rig.py = me.y + rig.high;
  rig.py += (me.y + rig.high - rig.py) * follow;

  // Then the player's own look swings the whole rig, instantly, around a
  // pivot in the fighter's middle: looking up drops the camera behind and
  // below, looking down lifts it. The pivot keeps its place on screen
  // (FRAME_AT), so your fighter never slides out of shot when you aim at a
  // rooftop or your recoil climbs, the way every third-person shooter orbits.
  rig.kick = Math.max(0, rig.kick - dt * 10);
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const B = Math.max(0.1, rig.back);
  const S = side;
  const pivotY = me.y + f.aim;
  const E = rig.py - pivotY;
  const R = Math.hypot(B, E);
  const theta = lookPitch + rig.kick * 0.012;
  const a2 = Math.max(-1.15, Math.min(1.3, Math.atan2(E, B) - theta));
  // Under the floor, the boom shortens along the same line instead of
  // sinking: the camera comes in close at the fighter's feet.
  const minY = me.y + 0.45;
  let R2 = R;
  if (a2 < 0 && pivotY + R * Math.sin(a2) < minY) R2 = Math.max(R * 0.3, (pivotY - minY) / -Math.sin(a2));
  // The swung camera must still see the fighter: looking up drops it low,
  // where a crate or a shelf can stand between the two. Pull it in along the
  // same line until nothing does, so the angle (and the aim) never changes.
  const at = (r: number) => ({
    x: Math.max(-limit, Math.min(limit, me.pos.x - fx * r * Math.cos(a2) + Math.cos(yaw) * S)),
    y: pivotY + r * Math.sin(a2),
    z: Math.max(-limit, Math.min(limit, me.pos.z - fz * r * Math.cos(a2) - Math.sin(yaw) * S)),
  });
  let c = at(R2);
  for (let i = 0; i < 10 && boomBlocked(me.pos.x, me.pos.z, pivotY, c.x, c.z, c.y, map.blocks); i += 1) {
    R2 = Math.max(R * 0.22, R2 * 0.84);
    c = at(R2);
  }
  const B2 = R2 * Math.cos(a2);
  const E2 = R2 * Math.sin(a2);
  const p = cam.position;
  p.x = c.x;
  p.y = c.y;
  p.z = c.z;
  // Under a slab (tunnel, ground floor, under a catwalk) the camera stays
  // beneath the ceiling instead of looking down through it.
  const roof = Math.min(ceilingAt(me.pos.x, me.pos.z, me.y + 0.5, map.blocks), ceilingAt(p.x, p.z, me.y + 0.5, map.blocks));
  if (p.y > roof - 0.3) p.y = Math.max(me.y + 0.6, roof - 0.3);

  // Hit shake: small, fast, decays in a quarter second.
  if (me.hp < rig.lastHp) rig.shake = Math.min(1, rig.shake + 0.55);
  rig.lastHp = me.hp;
  rig.shake = Math.max(0, rig.shake - dt * 4);
  const sh = rig.shake * rig.shake * 0.12;
  const jx = sh ? (Math.random() - 0.5) * sh : 0;
  const jy = sh ? (Math.random() - 0.5) * sh : 0;

  // Look at the pivot, then turn so it lands on FRAME_AT of the screen.
  const offAxis = Math.atan(2 * Math.tan(cam.fov / 2) * (FRAME_AT - 0.5));
  const pitch = Math.atan2(E2, Math.max(0.1, B2)) - offAxis;
  const L = 20;
  cam.setTarget(
    new Vector3(
      p.x + fx * L + Math.cos(yaw) * side * 0.45 + jx,
      p.y - Math.tan(pitch) * L + jy,
      p.z + fz * L - Math.sin(yaw) * side * 0.45,
    ),
  );
}

const tmp = new Vector3();

/**
 * Where the player's own fighter lands on screen, 0 (top) to 1 (bottom), or
 * null when it is off screen. A third-person game where you cannot see your
 * own fighter is broken, and a corner spawn did exactly that once, so the
 * playtest checks this every run.
 */
export function youOnScreen(
  scene: Scene,
  cam: UniversalCamera,
  s: MatchState,
  height: number,
  width: number,
  heightPx: number,
): number | null {
  const me = s.actors.find((a) => a.id === s.youId);
  if (!me || !me.alive) return null;
  const vp = cam.viewport.toGlobal(width, heightPx);
  const v = Vector3.ProjectToRef(
    new Vector3(me.pos.x, me.y + height * 0.5, me.pos.z),
    Matrix.IdentityReadOnly,
    scene.getTransformMatrix(),
    vp,
    tmp,
  );
  if (v.z < 0 || v.z > 1) return null;
  if (v.x < 0 || v.x > width || v.y < 0 || v.y > heightPx) return null;
  return v.y / heightPx;
}

/** Project nameplates and damage numbers into CSS pixels for the HUD. */
export function projectOverlay(
  scene: Scene,
  cam: UniversalCamera,
  o: Overlay,
  s: MatchState,
  viewerTeam: number,
  dt: number,
  width: number,
  height: number,
  plateHeight: (fighterId: string) => number,
) {
  const engine = scene.getEngine();
  const vp = cam.viewport.toGlobal(width, height);
  const transform = scene.getTransformMatrix();
  const id = Matrix.IdentityReadOnly;
  const project = (x: number, y: number, z: number) => {
    const v = Vector3.ProjectToRef(new Vector3(x, y, z), id, transform, vp, tmp);
    const behind = v.z < 0 || v.z > 1;
    return {
      x: v.x,
      y: v.y,
      off: behind || v.x < -width * 0.1 || v.x > width * 1.1 || v.y < -height * 0.1 || v.y > height * 1.1,
      depth: v.z,
    };
  };
  void engine;

  o.plates = [];
  for (const a of s.actors) {
    if (!a.alive || a.you) continue;
    if (s.t < a.cloakUntil && a.team !== viewerTeam) continue;
    o.plates.push({ id: a.id, ...project(a.pos.x, a.y + plateHeight(a.fighterId), a.pos.z) });
  }
  o.pops = s.pops.map((p) => ({
    id: String(p.id),
    ...project(p.x, p.y + (s.t - p.at) * 1.6, p.z),
    text: p.text,
    kind: p.kind,
    age: s.t - p.at,
  }));
  const me = s.actors.find((a) => a.id === s.youId);
  if (me && me.hp < (o as Overlay & { _hp?: number })._hp!) o.hurt = 1;
  (o as Overlay & { _hp?: number })._hp = me?.hp ?? 0;
  o.hurt = Math.max(0, o.hurt - dt * 2.2);
}

/**
 * Is anything between the fighter's head and the camera? Checking only the
 * camera's own point let a crate sit between the two, and the whole screen
 * became the side of a box. Samples the boom, with a little clearance so the
 * near plane never grazes a wall either.
 */
function boomBlocked(hx: number, hz: number, hy: number, cx: number, cz: number, cy: number, blocks: GameMap["blocks"]): boolean {
  const pad = 0.35;
  for (let i = 2; i <= 10; i += 1) {
    const t = i / 10;
    const x = hx + (cx - hx) * t;
    const z = hz + (cz - hz) * t;
    const y = hy + (cy - hy) * t;
    if (blockAt(x, z, y, blocks) || blockAt(x + pad, z, y, blocks) || blockAt(x - pad, z, y, blocks) || blockAt(x, z + pad, y, blocks) || blockAt(x, z - pad, y, blocks)) return true;
  }
  return false;
}
