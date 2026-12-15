// ---------------------------------------------------------------------------
// Shots, flashes, impacts and deaths — the part of a shooter you feel.
//
// Tracers are thin instances of one glowing bolt per side (yours gold, theirs
// red), rebuilt every frame from the sim's shot list and tilted along the
// shot's climb: one draw call each no matter how many are in the air.
//
// Impacts come from the sim's own `impacts` list (where a shot actually died),
// not from guessing at vanished shots:
//   - cover: a spray of sparks, a puff of dust and a scorch mark left on the
//     face that was hit, glowing for a moment and fading over a few seconds;
//   - a body: the Faction Vision answer to "what does it look like when you
//     hit them". A fighter that reads holy to you sheds gold light and white
//     feathers; one that reads demonic spits embers and a gout of smoke.
// Your own shots also throw a real light from the muzzle, so a firefight
// lights up the room.
//
// Particles come from small round-robin pools so a burst never steals another
// burst's emitter, and every pool shrinks on the "Fast" graphics setting.
// ---------------------------------------------------------------------------

import {
  Color3,
  Color4,
  DynamicTexture,
  Matrix,
  MeshBuilder,
  ParticleSystem,
  PointLight,
  Quaternion,
  StandardMaterial,
  Vector3,
  type Mesh,
  type Scene,
} from "./bjs";
import type { Impact, MatchState, Shot } from "@/lib/gods-army/engine";
import type { Block } from "@/lib/gods-army/maps";
import type { WeaponId } from "@/lib/gods-army/weapons";

/** Per gun: flash size, how many flash sprites, smoke puff, tracer width and length cap. */
const GUN_FX: Record<WeaponId, { flash: number; sprites: number; smoke: number; width: number; len: number; brass: number }> = {
  rifle: { flash: 1.0, sprites: 6, smoke: 1, width: 0.8, len: 7, brass: 1 },
  smg: { flash: 0.8, sprites: 5, smoke: 1, width: 0.65, len: 6, brass: 1 },
  shotgun: { flash: 1.7, sprites: 10, smoke: 5, width: 0.55, len: 4, brass: 1 },
  sniper: { flash: 1.6, sprites: 9, smoke: 4, width: 1.7, len: 11, brass: 1 },
  pistol: { flash: 0.7, sprites: 4, smoke: 1, width: 0.6, len: 5, brass: 1 },
  heavy: { flash: 1.2, sprites: 7, smoke: 2, width: 1.0, len: 7, brass: 1 },
};

/** A brass casing: a short bright bar. */
const brass = (ctx: CanvasRenderingContext2D) => {
  const g = ctx.createLinearGradient(20, 0, 44, 0);
  g.addColorStop(0, "rgba(140,95,30,1)");
  g.addColorStop(0.5, "rgba(255,215,120,1)");
  g.addColorStop(1, "rgba(150,100,35,1)");
  ctx.fillStyle = g;
  ctx.fillRect(22, 26, 20, 12);
};

/** A four-point muzzle star. */
const star = (ctx: CanvasRenderingContext2D) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,240,200,0.9)");
  g.addColorStop(1, "rgba(255,200,120,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 === 0 ? 31 : 9;
    ctx.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
};

type Skin = "holy" | "fallen";

function canvasTexture(scene: Scene, name: string, draw: (ctx: CanvasRenderingContext2D) => void) {
  const t = new DynamicTexture(name, { width: 64, height: 64 }, scene, false);
  const ctx = t.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 64, 64);
  draw(ctx);
  t.update();
  t.hasAlpha = true;
  return t;
}

const dot = (ctx: CanvasRenderingContext2D) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.65)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
};

/** A soft white feather: vane either side of a quill. */
const feather = (ctx: CanvasRenderingContext2D) => {
  ctx.translate(32, 32);
  ctx.rotate(-0.6);
  const g = ctx.createLinearGradient(-26, 0, 26, 0);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.25, "rgba(255,255,255,0.95)");
  g.addColorStop(1, "rgba(255,255,255,0.85)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-26, 0);
  ctx.quadraticCurveTo(0, -13, 26, -2);
  ctx.quadraticCurveTo(0, 11, -26, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,240,210,0.9)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-28, 1);
  ctx.lineTo(26, -1);
  ctx.stroke();
};

/** A ragged puff for smoke and dust. */
const puff = (ctx: CanvasRenderingContext2D) => {
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    const x = 32 + Math.cos(a) * 10;
    const y = 32 + Math.sin(a) * 10;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 18);
    g.addColorStop(0, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
};

/** A scorch: dark burnt ring with a hot core that the material fades. */
const scorch = (ctx: CanvasRenderingContext2D) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, "rgba(255,190,90,1)");
  g.addColorStop(0.18, "rgba(90,40,10,0.95)");
  g.addColorStop(0.55, "rgba(15,10,8,0.75)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
};

function bolt(scene: Scene, name: string, color: Color3): Mesh {
  const m = MeshBuilder.CreateCylinder(name, { diameterTop: 0.07, diameterBottom: 0.15, height: 2.2, tessellation: 6 }, scene);
  m.rotation.x = Math.PI / 2;
  m.bakeCurrentTransformIntoVertices();
  const mat = new StandardMaterial(`${name}Mat`, scene);
  mat.emissiveColor = color.scale(2.6);
  mat.diffuseColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.disableLighting = true;
  m.material = mat;
  m.isPickable = false;
  m.alwaysSelectAsActiveMesh = true;
  m.metadata = { glow: true };
  return m;
}

interface Decal {
  mesh: Mesh;
  mat: StandardMaterial;
  born: number;
}

const GOLD = new Color3(1, 0.82, 0.38);
const EMBER = new Color3(1, 0.32, 0.06);
const HOLY_SPARK = new Color3(1, 0.8, 0.35);
const FALLEN_SPARK = new Color3(1, 0.3, 0.1);

export class Fx {
  private ally: Mesh;
  private enemy: Mesh;
  private allyBuf = new Float32Array(16 * 256);
  private enemyBuf = new Float32Array(16 * 256);
  private done = new Set<number>();
  private sparks: ParticleSystem[] = [];
  private dust: ParticleSystem[] = [];
  private bursts: ParticleSystem[] = [];
  private flashes: ParticleSystem[] = [];
  private light: ParticleSystem[] = [];
  private feathers: ParticleSystem[] = [];
  private embers: ParticleSystem[] = [];
  private smoke: ParticleSystem[] = [];
  private casings: ParticleSystem[] = [];
  private gunSmoke: ParticleSystem[] = [];
  private headPops: ParticleSystem[] = [];
  private decals: Decal[] = [];
  private di = 0;
  private n: Record<string, number> = {};
  private tmpM = Matrix.Identity();
  private q = new Quaternion();
  private scl = new Vector3(1, 1, 1);
  private pos = new Vector3();
  private muzzle: PointLight;
  private muzzleLevel = 0;

  constructor(
    scene: Scene,
    quality: "high" | "low",
    private blocks: Block[] = [],
  ) {
    const high = quality === "high";
    this.ally = bolt(scene, "boltAlly", new Color3(1, 0.78, 0.3));
    this.enemy = bolt(scene, "boltEnemy", new Color3(1, 0.22, 0.1));
    this.ally.thinInstanceSetBuffer("matrix", this.allyBuf, 16, false);
    this.enemy.thinInstanceSetBuffer("matrix", this.enemyBuf, 16, false);
    this.ally.thinInstanceCount = 0;
    this.enemy.thinInstanceCount = 0;

    const dotTex = canvasTexture(scene, "fxDot", dot);
    const featherTex = canvasTexture(scene, "fxFeather", feather);
    const puffTex = canvasTexture(scene, "fxPuff", puff);
    const scorchTex = canvasTexture(scene, "fxScorch", scorch);
    const brassTex = canvasTexture(scene, "fxBrass", brass);
    const starTex = canvasTexture(scene, "fxStar", star);

    const make = (name: string, cap: number, tex = dotTex, additive = true) => {
      const ps = new ParticleSystem(name, cap, scene);
      ps.particleTexture = tex;
      ps.blendMode = additive ? ParticleSystem.BLENDMODE_ADD : ParticleSystem.BLENDMODE_STANDARD;
      ps.emitter = Vector3.Zero();
      ps.manualEmitCount = 0;
      ps.minEmitPower = 2;
      ps.maxEmitPower = 7;
      ps.gravity = new Vector3(0, -9, 0);
      ps.start();
      return ps;
    };
    const pools = high ? 8 : 4;
    for (let i = 0; i < pools; i += 1) {
      const s = make(`spark${i}`, 48);
      s.minSize = 0.04;
      s.maxSize = 0.14;
      s.minLifeTime = 0.12;
      s.maxLifeTime = 0.4;
      s.minEmitPower = 4;
      s.maxEmitPower = 10;
      this.sparks.push(s);

      const f = make(`flash${i}`, 24, starTex);
      f.minSize = 0.55;
      f.maxSize = 1.25;
      f.minLifeTime = 0.035;
      f.maxLifeTime = 0.075;
      f.minAngularSpeed = 0;
      f.maxAngularSpeed = 0;
      f.minInitialRotation = 0;
      f.maxInitialRotation = Math.PI;
      f.minEmitPower = 0;
      f.maxEmitPower = 0.3;
      f.gravity = Vector3.Zero();
      this.flashes.push(f);
    }
    for (let i = 0; i < (high ? 6 : 3); i += 1) {
      const d = make(`dust${i}`, 18, puffTex, false);
      d.minSize = 0.3;
      d.maxSize = 0.8;
      d.minLifeTime = 0.4;
      d.maxLifeTime = 0.9;
      d.minEmitPower = 0.4;
      d.maxEmitPower = 1.4;
      d.gravity = new Vector3(0, 0.6, 0);
      d.color1 = new Color4(0.55, 0.5, 0.45, 0.55);
      d.color2 = new Color4(0.4, 0.37, 0.34, 0.45);
      d.colorDead = new Color4(0.3, 0.3, 0.3, 0);
      this.dust.push(d);

      // Holy hit: a flare of gold light and a handful of feathers that drift.
      const l = make(`holyLight${i}`, 36);
      l.minSize = 0.15;
      l.maxSize = 0.5;
      l.minLifeTime = 0.18;
      l.maxLifeTime = 0.45;
      l.minEmitPower = 2;
      l.maxEmitPower = 6;
      l.gravity = new Vector3(0, 2, 0);
      this.color(l, GOLD);
      this.light.push(l);
      const fe = make(`feather${i}`, 14, featherTex, false);
      fe.minSize = 0.18;
      fe.maxSize = 0.32;
      fe.minLifeTime = 0.9;
      fe.maxLifeTime = 1.6;
      fe.minEmitPower = 1;
      fe.maxEmitPower = 3;
      fe.minAngularSpeed = -4;
      fe.maxAngularSpeed = 4;
      fe.gravity = new Vector3(0, -1.6, 0);
      fe.color1 = new Color4(1, 1, 1, 1);
      fe.color2 = new Color4(1, 0.95, 0.82, 1);
      fe.colorDead = new Color4(1, 0.95, 0.8, 0);
      this.feathers.push(fe);

      // Fallen hit: embers that fall and a smoke gout that rises.
      const em = make(`ember${i}`, 40);
      em.minSize = 0.05;
      em.maxSize = 0.16;
      em.minLifeTime = 0.35;
      em.maxLifeTime = 0.9;
      em.minEmitPower = 2;
      em.maxEmitPower = 7;
      em.gravity = new Vector3(0, -5, 0);
      this.color(em, EMBER);
      this.embers.push(em);
      const sm = make(`smoke${i}`, 16, puffTex, false);
      sm.minSize = 0.4;
      sm.maxSize = 1.1;
      sm.minLifeTime = 0.6;
      sm.maxLifeTime = 1.2;
      sm.minEmitPower = 0.4;
      sm.maxEmitPower = 1.2;
      sm.gravity = new Vector3(0, 1.6, 0);
      sm.color1 = new Color4(0.12, 0.08, 0.07, 0.75);
      sm.color2 = new Color4(0.25, 0.1, 0.06, 0.6);
      sm.colorDead = new Color4(0.05, 0.05, 0.05, 0);
      this.smoke.push(sm);
    }
    for (let i = 0; i < (high ? 6 : 3); i += 1) {
      // Brass out of the right side of the gun, bouncing off the floor.
      const c = make(`brass${i}`, 24, brassTex, false);
      c.minSize = 0.07;
      c.maxSize = 0.1;
      c.minLifeTime = 0.5;
      c.maxLifeTime = 0.8;
      c.minEmitPower = 2.5;
      c.maxEmitPower = 4;
      c.minAngularSpeed = -18;
      c.maxAngularSpeed = 18;
      c.gravity = new Vector3(0, -16, 0);
      c.color1 = new Color4(1, 0.86, 0.5, 1);
      c.color2 = new Color4(0.9, 0.7, 0.35, 1);
      c.colorDead = new Color4(0.6, 0.45, 0.2, 0);
      this.casings.push(c);
      // A breath of smoke off the barrel.
      const g = make(`gunSmoke${i}`, 20, puffTex, false);
      g.minSize = 0.25;
      g.maxSize = 0.6;
      g.minLifeTime = 0.35;
      g.maxLifeTime = 0.8;
      g.minEmitPower = 0.3;
      g.maxEmitPower = 1;
      g.gravity = new Vector3(0, 1.2, 0);
      g.color1 = new Color4(0.8, 0.78, 0.74, 0.35);
      g.color2 = new Color4(0.6, 0.6, 0.6, 0.25);
      g.colorDead = new Color4(0.5, 0.5, 0.5, 0);
      this.gunSmoke.push(g);
      // Headshot: a hard flash of light and a ring of sparks.
      const h = make(`head${i}`, 60, starTex);
      h.minSize = 0.2;
      h.maxSize = 0.9;
      h.minLifeTime = 0.12;
      h.maxLifeTime = 0.35;
      h.minEmitPower = 3;
      h.maxEmitPower = 9;
      h.gravity = new Vector3(0, -2, 0);
      this.headPops.push(h);
    }
    for (let i = 0; i < 3; i += 1) {
      const b = make(`burst${i}`, high ? 180 : 70);
      b.minSize = 0.1;
      b.maxSize = 0.5;
      b.minLifeTime = 0.5;
      b.maxLifeTime = 1.4;
      b.minEmitPower = 1;
      b.maxEmitPower = 6;
      b.gravity = new Vector3(0, 2.5, 0);
      this.bursts.push(b);
    }

    // Scorch marks on cover, a fixed pool recycled oldest-first.
    for (let i = 0; i < (high ? 48 : 20); i += 1) {
      const m = MeshBuilder.CreatePlane(`scorch${i}`, { size: 0.55 }, scene);
      const mat = new StandardMaterial(`scorchMat${i}`, scene);
      mat.diffuseTexture = scorchTex;
      mat.useAlphaFromDiffuseTexture = true;
      mat.emissiveTexture = scorchTex;
      mat.emissiveColor = new Color3(0, 0, 0);
      mat.specularColor = Color3.Black();
      mat.zOffset = -2;
      mat.backFaceCulling = false;
      m.material = mat;
      m.isPickable = false;
      m.setEnabled(false);
      this.decals.push({ mesh: m, mat, born: -1 });
    }

    // One muzzle light for your own gun: a firefight lights the room.
    this.muzzle = new PointLight("muzzleLight", Vector3.Zero(), scene);
    this.muzzle.diffuse = new Color3(1, 0.78, 0.45);
    this.muzzle.specular = new Color3(1, 0.7, 0.4);
    this.muzzle.range = 9;
    this.muzzle.intensity = 0;
  }

  private pick(pool: ParticleSystem[], key: string) {
    const i = (this.n[key] = ((this.n[key] ?? -1) + 1) % pool.length);
    return pool[i];
  }

  private color(ps: ParticleSystem, c: Color3) {
    ps.color1 = new Color4(c.r, c.g, c.b, 1);
    ps.color2 = new Color4(Math.min(1, c.r + 0.2), Math.min(1, c.g + 0.2), c.b, 1);
    ps.colorDead = new Color4(c.r * 0.3, c.g * 0.2, 0, 0);
  }

  private emit(pool: ParticleSystem[], key: string, x: number, y: number, z: number, count: number, tint?: Color3) {
    const ps = this.pick(pool, key);
    (ps.emitter as Vector3).set(x, y, z);
    if (tint) this.color(ps, tint);
    ps.manualEmitCount = count;
  }

  /**
   * A muzzle flash at a weapon's tip, sized to the gun; a breath of smoke and
   * a casing kicked out to the right. Your own also lights the scene.
   */
  flash(at: Vector3, ally: boolean, yours = false, gun: WeaponId = "rifle", yaw = 0) {
    const g = GUN_FX[gun] ?? GUN_FX.rifle;
    const f = this.pick(this.flashes, "flash");
    (f.emitter as Vector3).copyFrom(at);
    this.color(f, ally ? new Color3(1, 0.85, 0.45) : new Color3(1, 0.35, 0.15));
    f.minSize = 0.5 * g.flash;
    f.maxSize = 1.2 * g.flash;
    f.manualEmitCount = g.sprites;
    const sm = this.pick(this.gunSmoke, "gunSmoke");
    (sm.emitter as Vector3).copyFrom(at);
    sm.manualEmitCount = g.smoke * 2;
    const c = this.pick(this.casings, "brass");
    (c.emitter as Vector3).set(at.x - Math.sin(yaw) * 0.6, at.y + 0.05, at.z - Math.cos(yaw) * 0.6);
    // Screen-right in this scene is (-cos yaw, sin yaw): brass flies out right and up.
    c.direction1 = new Vector3(-Math.cos(yaw) * 1.0, 1.1, Math.sin(yaw) * 1.0 - Math.cos(yaw) * 0.3);
    c.direction2 = new Vector3(-Math.cos(yaw) * 0.6, 1.6, Math.sin(yaw) * 0.6 - Math.cos(yaw) * 0.1);
    c.manualEmitCount = g.brass;
    if (yours) {
      this.muzzle.position.copyFrom(at);
      this.muzzleLevel = Math.min(1.8, 0.8 + g.flash * 0.6);
    }
  }

  /** Light bursting upward for a holy fighter, embers and smoke for a fallen one. */
  death(at: Vector3, holy: boolean) {
    const b = this.pick(this.bursts, "burst");
    (b.emitter as Vector3).copyFrom(at);
    this.color(b, holy ? new Color3(1, 0.88, 0.5) : new Color3(1, 0.25, 0.05));
    b.gravity = new Vector3(0, holy ? 3 : 1.2, 0);
    b.manualEmitCount = b.getCapacity();
    if (holy) this.emit(this.feathers, "feather", at.x, at.y, at.z, 14);
    else this.emit(this.smoke, "smoke", at.x, at.y, at.z, 16);
  }

  /** Leave a scorch on the face of cover nearest the hit, or on the floor. */
  private scorchAt(p: Impact, now: number) {
    const d = this.decals[this.di++ % this.decals.length];
    let nx = 0;
    let ny = 1;
    let nz = 0;
    let x = p.x;
    let y = p.y;
    let z = p.z;
    if (p.y > 0.12) {
      // Find the block it hit and the face it is closest to.
      let best: Block | null = null;
      let bestD = Infinity;
      for (const b of this.blocks) {
        if (p.y > b.h + 0.2 || p.y < (b.y ?? 0) - 0.2) continue;
        const dx = Math.max(0, Math.abs(p.x - b.x) - b.w / 2);
        const dz = Math.max(0, Math.abs(p.z - b.z) - b.d / 2);
        const dd = dx * dx + dz * dz;
        if (dd < bestD) {
          bestD = dd;
          best = b;
        }
      }
      if (!best || bestD > 1) return;
      const faces = [
        { d: Math.abs(p.x - (best.x - best.w / 2)), n: [-1, 0, 0], at: () => (x = best!.x - best!.w / 2 - 0.02) },
        { d: Math.abs(p.x - (best.x + best.w / 2)), n: [1, 0, 0], at: () => (x = best!.x + best!.w / 2 + 0.02) },
        { d: Math.abs(p.z - (best.z - best.d / 2)), n: [0, 0, -1], at: () => (z = best!.z - best!.d / 2 - 0.02) },
        { d: Math.abs(p.z - (best.z + best.d / 2)), n: [0, 0, 1], at: () => (z = best!.z + best!.d / 2 + 0.02) },
        { d: Math.abs(p.y - best.h), n: [0, 1, 0], at: () => (y = best!.h + 0.02) },
      ].sort((a, b) => a.d - b.d);
      faces[0].at();
      [nx, ny, nz] = faces[0].n;
    } else {
      y = 0.03;
    }
    d.mesh.position.set(x, y, z);
    // A plane faces -z by default; turn it to face out of the surface.
    d.mesh.lookAt(new Vector3(x - nx, y - ny, z - nz));
    d.mesh.rotate(new Vector3(0, 0, 1), Math.random() * Math.PI * 2);
    d.mesh.scaling.setAll(0.7 + Math.random() * 0.6);
    d.mesh.setEnabled(true);
    d.born = now;
  }

  update(
    s: MatchState,
    viewerTeam: number,
    freeForAll: boolean,
    dt = 1 / 60,
    /** How a fighter reads to the viewer, so its hits shed light or embers. */
    skinOf: (actorId: string) => Skin | null = () => null,
    /** Told about every body hit, so the fighter can flash. */
    onBodyHit?: (actorId: string, impact: Impact) => void,
  ) {
    const now = performance.now() / 1000;
    let na = 0;
    let ne = 0;
    for (const sh of s.shots as Shot[]) {
      if (sh.life <= 0 && !sh.hitWall) continue;
      const mine = freeForAll ? sh.owner === s.youId : sh.team === viewerTeam;
      const buf = mine ? this.allyBuf : this.enemyBuf;
      const i = mine ? na++ : ne++;
      if (i >= 256) continue;
      const yaw = Math.atan2(sh.dx, sh.dz);
      // Tilted along the shot's climb (positive pitch points a +z bolt down).
      const pitch = -Math.atan(sh.dy ?? 0);
      Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, this.q);
      // A fast round is a streak: as long as a frame of its flight, capped
      // per gun and never longer than the distance it has actually flown.
      const g = GUN_FX[sh.w ?? "rifle"] ?? GUN_FX.rifle;
      const len = Math.max(1.4, Math.min(g.len, (sh.speed || 180) / 60 * 1.5, (sh.trav ?? g.len) * 0.9));
      const sz = len / 2.2;
      this.scl.set(g.width, g.width, sz);
      // The head of the streak sits on the bullet; the tail trails behind it.
      const back = len / 2;
      this.pos.set(sh.x - sh.dx * back, (sh.y || 1.2) - (sh.dy ?? 0) * back, sh.z - sh.dz * back);
      Matrix.ComposeToRef(this.scl, this.q, this.pos, this.tmpM);
      this.tmpM.copyToArray(buf, i * 16);
    }
    this.ally.thinInstanceBufferUpdated("matrix");
    this.enemy.thinInstanceBufferUpdated("matrix");
    this.ally.thinInstanceCount = Math.min(256, na);
    this.enemy.thinInstanceCount = Math.min(256, ne);

    // New hits since last frame.
    const live = new Set<number>();
    for (const p of s.impacts ?? []) {
      live.add(p.id);
      if (this.done.has(p.id)) continue;
      this.done.add(p.id);
      const ours = freeForAll ? false : p.team === viewerTeam;
      if (p.kind === "wall") {
        this.emit(this.sparks, "spark", p.x, p.y, p.z, 16, ours ? HOLY_SPARK : FALLEN_SPARK);
        this.emit(this.dust, "dust", p.x, p.y, p.z, 5);
        this.scorchAt(p, now);
      } else {
        const skin = p.target ? skinOf(p.target) : null;
        if (p.head) {
          const h = this.pick(this.headPops, "head");
          (h.emitter as Vector3).set(p.x, p.y, p.z);
          this.color(h, skin === "holy" ? new Color3(1, 0.92, 0.6) : new Color3(1, 0.3, 0.12));
          h.manualEmitCount = 34;
        }
        if (skin === "holy") {
          this.emit(this.light, "light", p.x, p.y, p.z, 22);
          this.emit(this.feathers, "feather", p.x, p.y, p.z, 4);
        } else {
          this.emit(this.embers, "ember", p.x, p.y, p.z, 22);
          this.emit(this.smoke, "smoke", p.x, p.y, p.z, 4);
        }
        if (p.target) onBodyHit?.(p.target, p);
      }
    }
    for (const id of this.done) if (!live.has(id)) this.done.delete(id);

    // Scorches: the hot core cools in a quarter second, the mark fades over six.
    for (const d of this.decals) {
      if (d.born < 0) continue;
      const age = now - d.born;
      const heat = Math.max(0, 1 - age / 0.35);
      d.mat.emissiveColor.set(heat * 1.4, heat * 0.7, heat * 0.2);
      d.mat.alpha = Math.max(0, Math.min(1, 1.6 - age / 4));
      if (age > 6.4) {
        d.mesh.setEnabled(false);
        d.born = -1;
      }
    }

    // The muzzle light snaps on and dies in about 60 ms.
    this.muzzleLevel = Math.max(0, this.muzzleLevel - dt * 16);
    this.muzzle.intensity = this.muzzleLevel * 2.2;
  }
}
