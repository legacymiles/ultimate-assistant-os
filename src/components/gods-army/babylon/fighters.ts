// ---------------------------------------------------------------------------
// Fighters: one rigged, animated model per actor.
//
// Each actor gets its own copy of its fighter's GLB (skinned meshes cannot be
// instanced), its own animation groups, and its own materials, because what a
// fighter looks like depends on who is watching: Faction Vision paints your
// side holy (ivory, gold, halo, warm light) and the other side fallen
// (obsidian, crimson, horns, burning eyes). Both shoulder weapon pods are
// mounted on the rig's chest bone so they ride the animation.
//
// Animation: idle / walk / run are always playing and cross-faded by speed,
// with playback rate matched to ground speed so feet do not skate. Actions
// (ability, hit, jump, death) play over them and fade back out.
// ---------------------------------------------------------------------------

import {
  Color3,
  DynamicTexture,
  LoadAssetContainerAsync,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  StandardMaterial,
  TransformNode,
  Vector3,
  type AbstractMesh,
  type AnimationGroup,
  type AssetContainer,
  type GlowLayer,
  type Material,
  type Node,
  type Scene,
  type ShadowGenerator,
} from "./bjs";
import { ASSET_ROOT, characterAsset, type CharacterAsset } from "@/lib/gods-army/assets";
import { fighter } from "@/lib/gods-army/roster";
import { adornmentFor, paletteFor, type Skin } from "@/lib/gods-army/vision";
import type { Actor, MatchState } from "@/lib/gods-army/engine";
import type { MoveRole } from "@/lib/game-studio/types";

const hex = (c: string) => Color3.FromHexString(c.slice(0, 7));

// ---- loading ----------------------------------------------------------------

const cache = new Map<string, Promise<AssetContainer>>();

export function loadFighter(scene: Scene, fighterId: string): Promise<AssetContainer> {
  const asset = characterAsset(fighterId);
  if (!asset) return Promise.reject(new Error(`No model registered for ${fighterId}`));
  const key = `${scene.uid}:${asset.file}`;
  let p = cache.get(key);
  if (!p) {
    p = LoadAssetContainerAsync(`${ASSET_ROOT}/${asset.file}`, scene);
    cache.set(key, p);
  }
  return p;
}

/** Find an animation group by a clip name: any "|" segment must match exactly. */
export function findClip(groups: AnimationGroup[], clip: string | undefined): AnimationGroup | undefined {
  if (!clip) return undefined;
  const want = clip.toLowerCase();
  return groups.find((g) => g.name.split("|").some((seg) => seg.toLowerCase() === want));
}

const stripName = (n: Node) => n.name.split(":").pop()!.toLowerCase();

function findNode(root: TransformNode, names: string[]): TransformNode | undefined {
  const all = root.getDescendants(false).filter((n): n is TransformNode => n instanceof TransformNode);
  for (const want of names) {
    const hit = all.find((n) => stripName(n) === want.toLowerCase());
    if (hit) return hit;
  }
  return undefined;
}

// ---- shared parts ---------------------------------------------------------

interface Parts {
  pod: Mesh;
  podStrip: Record<Skin, PBRMaterial>;
  halo: PBRMaterial;
  horn: PBRMaterial;
  shield: Record<Skin, StandardMaterial>;
  ring: Record<Skin, StandardMaterial>;
}

const parts = new WeakMap<Scene, Parts>();

function sharedParts(scene: Scene): Parts {
  let p = parts.get(scene);
  if (p) return p;
  const metal = new PBRMaterial("podMetal", scene);
  metal.albedoColor = new Color3(0.16, 0.17, 0.2);
  metal.metallic = 0.85;
  metal.roughness = 0.32;
  // A weapon pod: housing, two barrels, a muzzle ring.
  const housing = MeshBuilder.CreateBox("podHousing", { width: 0.34, height: 0.3, depth: 0.62 }, scene);
  const b1 = MeshBuilder.CreateCylinder("podBarrel", { diameter: 0.1, height: 0.62, tessellation: 12 }, scene);
  b1.rotation.x = Math.PI / 2;
  b1.position.set(-0.075, -0.02, 0.5);
  const b2 = b1.clone("podBarrel2");
  b2.position.x = 0.075;
  const ring = MeshBuilder.CreateTorus("podRing", { diameter: 0.3, thickness: 0.05, tessellation: 16 }, scene);
  ring.rotation.x = Math.PI / 2;
  ring.position.z = 0.78;
  const pod = Mesh.MergeMeshes([housing, b1, b2, ring], true, true)!;
  pod.name = "weaponPod";
  pod.material = metal;
  pod.setEnabled(false);
  const strip = (skin: Skin) => {
    const m = new PBRMaterial(`podStrip-${skin}`, scene);
    m.albedoColor = Color3.Black();
    m.emissiveColor = skin === "holy" ? new Color3(0.9, 0.62, 0.18) : new Color3(0.85, 0.1, 0.04);
    return m;
  };
  const halo = new PBRMaterial("halo", scene);
  halo.albedoColor = new Color3(1, 0.85, 0.4);
  halo.emissiveColor = new Color3(1, 0.82, 0.38).scale(2.2);
  halo.metallic = 1;
  halo.roughness = 0.2;
  const horn = new PBRMaterial("horn", scene);
  horn.albedoColor = new Color3(0.06, 0.03, 0.03);
  horn.emissiveColor = new Color3(0.45, 0.04, 0.02);
  horn.metallic = 0.3;
  horn.roughness = 0.35;
  const shield = (skin: Skin) => {
    const m = new StandardMaterial(`shield-${skin}`, scene);
    const c = skin === "holy" ? new Color3(1, 0.82, 0.35) : new Color3(0.35, 0.65, 1);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.emissiveColor = c;
    m.alpha = 0.1;
    m.useEmissiveAsIllumination = true;
    m.backFaceCulling = false;
    m.disableLighting = true;
    return m;
  };
  // The faction ring on the floor under every fighter — Mech Arena's
  // ally/enemy read, sized in world units so it never depends on the model.
  const ringTex = new DynamicTexture("factionRingTex", { width: 256, height: 256 }, scene, true);
  {
    const ctx = ringTex.getContext() as CanvasRenderingContext2D;
    const g = ctx.createRadialGradient(128, 128, 70, 128, 128, 126);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.55, "rgba(255,255,255,0.08)");
    g.addColorStop(0.82, "rgba(255,255,255,1)");
    g.addColorStop(0.9, "rgba(255,255,255,0.9)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ringTex.hasAlpha = true;
    ringTex.update();
  }
  const ringMat = (skin: Skin) => {
    const m = new StandardMaterial(`factionRing-${skin}`, scene);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.emissiveColor = skin === "holy" ? new Color3(1, 0.78, 0.3) : new Color3(1, 0.18, 0.1);
    m.opacityTexture = ringTex;
    m.disableLighting = true;
    m.zOffset = -2;
    return m;
  };
  p = {
    pod,
    podStrip: { holy: strip("holy"), fallen: strip("fallen") },
    halo,
    horn,
    shield: { holy: shield("holy"), fallen: shield("fallen") },
    ring: { holy: ringMat("holy"), fallen: ringMat("fallen") },
  };
  parts.set(scene, p);
  return p;
}

// ---- Faction Vision on the model's own materials -----------------------------

function lum(c: Color3) {
  return c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
}

/**
 * Repaint one material for a side. Dark parts stay dark (mouths, claws), light
 * parts take the trim, the rest takes the coat; eyes burn.
 */
function repaint(mat: Material, skin: Skin, coat: Color3, trim: Color3, glow: Color3, eyeGlow: number) {
  if (!(mat instanceof PBRMaterial)) return;
  const name = mat.name.toLowerCase();
  if (/eye|pupil|iris/.test(name)) {
    mat.emissiveColor = glow.scale(eyeGlow);
    mat.albedoColor = glow;
    return;
  }
  const orig = mat.albedoColor.clone();
  const L = lum(orig);
  if (mat.albedoTexture) {
    // Textured: tint through the multiplier.
    mat.albedoColor = Color3.Lerp(Color3.White(), coat.scale(1.6), skin === "holy" ? 0.2 : 0.55);
  } else if (L < 0.07) {
    mat.albedoColor = skin === "holy" ? Color3.Lerp(orig, trim, 0.25) : Color3.Lerp(orig, glow.scale(0.3), 0.2);
  } else if (L > 0.62) {
    mat.albedoColor = Color3.Lerp(orig, trim, skin === "holy" ? 0.55 : 0.7);
  } else {
    // Keep the species readable (a tiger stays orange); the faction pulls it
    // toward ivory-and-gold or toward soot, not all the way.
    mat.albedoColor = Color3.Lerp(orig, coat.scale(0.6 + L), skin === "holy" ? 0.38 : 0.62);
  }
  mat.metallic = skin === "holy" ? 0.15 : 0.25;
  mat.roughness = skin === "holy" ? 0.55 : 0.42;
  // A faint inner light for the holy; a smouldering one for the fallen.
  mat.emissiveColor = Color3.Black();
}

// ---- one fighter on screen ---------------------------------------------------

const LOOP: MoveRole[] = ["idle", "walk", "run"];

interface ActionPlay {
  group: AnimationGroup;
  weight: number;
  peak: number;
  until: number;
  hold: boolean;
}

export class FighterView {
  readonly root: TransformNode;
  readonly height: number;
  readonly skin: Skin;
  readonly fighterId: string;
  readonly clipsFound: MoveRole[];
  private body: TransformNode;
  private meshes: AbstractMesh[];
  private groups = new Map<MoveRole, AnimationGroup>();
  private action: ActionPlay | null = null;
  private pods: TransformNode[] = [];
  private shieldMesh: Mesh | null = null;
  private ring: Mesh | null = null;
  private last = { hp: 0, ammo: 0, alive: true, abilityUntil: 0, air: false, deadAt: 0, respawnAt: 0 };
  private recoil = 0;
  private baseY: number;
  private asset: CharacterAsset;
  private walkRate = 1;
  private runRate = 1;
  /** True on the frame its weapons fired (ammo dropped). */
  justFired = false;
  private lastSlot = 0;
  private hitGlow = 0;
  /** A hit landed: flash the body in its own side's light for a beat. */
  hitFlash() {
    this.hitGlow = 1;
    const c = this.skin === "holy" ? new Color3(1, 0.9, 0.6) : new Color3(1, 0.25, 0.1);
    for (const m of this.meshes) {
      m.overlayColor = c;
      m.renderOverlay = true;
    }
  }
  /** Whether the last update saw it alive — the arena fires the death burst on the flip. */
  get wasAlive() {
    return this.last.alive;
  }
  /** Muzzle positions in world space, read by the FX layer when it fires. */
  readonly muzzles: Vector3[] = [new Vector3(), new Vector3()];

  constructor(
    scene: Scene,
    container: AssetContainer,
    actor: Actor,
    skin: Skin,
    shadow: ShadowGenerator | null,
    glow: GlowLayer | null,
  ) {
    this.skin = skin;
    this.fighterId = actor.fighterId;
    this.asset = characterAsset(actor.fighterId)!;
    const f = fighter(actor.fighterId);
    const pal = paletteFor(actor.fighterId, skin);
    const adorn = adornmentFor(actor.fighterId, skin);
    const inst = container.instantiateModelsToScene((n) => `${actor.id}:${n}`, true, { doNotInstantiate: true });

    this.root = new TransformNode(`fighter:${actor.id}`, scene);
    this.body = new TransformNode(`body:${actor.id}`, scene);
    this.body.parent = this.root;
    for (const n of inst.rootNodes) n.parent = this.body;
    this.meshes = this.body.getChildMeshes(false);

    // Clips.
    for (const g of inst.animationGroups) g.stop();
    const found: MoveRole[] = [];
    for (const [role, clip] of Object.entries(this.asset.clips) as [MoveRole, string][]) {
      const g = findClip(inst.animationGroups, clip);
      if (g) {
        this.groups.set(role, g);
        found.push(role);
      }
    }
    this.clipsFound = found;

    // Measure the file's own pose with the skeleton applied, then scale to the
    // fighter's height so every model arrives the same size whatever its units.
    // (Never Skeleton.returnToRest() here: on Quaternius rigs it folds the
    // un-animated IK bones and the animals render as sticks.)
    this.root.computeWorldMatrix(true);
    for (const m of this.meshes) {
      m.computeWorldMatrix(true);
      if ((m as Mesh).skeleton) (m as Mesh).refreshBoundingInfo({ applySkeleton: true });
    }
    let { min, max } = this.body.getHierarchyBoundingVectors(true);
    const h0 = max.y - min.y;
    const target = this.asset.height * Math.max(0.7, Math.min(1.5, f.build.bulk));
    const k = h0 > 0.001 && Number.isFinite(h0) ? target / h0 : 1;
    this.body.scaling.scaleInPlace(k);
    this.body.computeWorldMatrix(true);
    for (const m of this.meshes) m.computeWorldMatrix(true);
    ({ min, max } = this.body.getHierarchyBoundingVectors(true));
    this.body.position.set(-(min.x + max.x) / 2, -min.y + (this.asset.hover ?? 0), -(min.z + max.z) / 2);
    if (this.asset.yaw) this.body.rotation.y = this.asset.yaw;
    this.height = target + (this.asset.hover ?? 0);
    this.baseY = this.body.position.y;

    // Faction Vision.
    const coat = hex(pal.coat);
    const trim = hex(pal.trim);
    const glowC = hex(pal.glow);
    const seen = new Set<Material>();
    for (const m of this.meshes) {
      if (m.material && !seen.has(m.material)) {
        seen.add(m.material);
        repaint(m.material, skin, coat, trim, glowC, adorn.eyeGlow);
      }
      m.receiveShadows = true;
      m.metadata = { glow: "eyes" };
      shadow?.addShadowCaster(m, false);
    }
    const foot = Math.min(3.6, Math.max(1.3, Math.max(max.x - min.x, max.z - min.z) * 1.25));
    const ring = MeshBuilder.CreateGround(`ring:${actor.id}`, { width: foot, height: foot }, scene);
    ring.material = sharedParts(scene).ring[skin];
    ring.parent = this.root;
    ring.position.y = 0.03;
    ring.isPickable = false;
    ring.metadata = { glow: true };
    this.ring = ring;

    // Bones to hang things on (pose-following). Refresh every joint's world
    // matrix first: they were last computed at the file's native scale.
    this.root.computeWorldMatrix(true);
    this.body.computeWorldMatrix(true);
    for (const n of this.body.getDescendants(false)) (n as TransformNode).computeWorldMatrix?.(true);
    const nodeRoot = this.body;
    const head = findNode(nodeRoot, ["Head", "Head2", "Head3", "Neck", "Neck1", "Face"]);
    const chest = findNode(nodeRoot, ["Chest", "UpperChest", "Torso", "Spine2", "Torso2", "Spine1", "Back", "Body", "BodyRoot", "Spine", "Main3"]);
    const parts = sharedParts(scene);
    const H = this.height;
    const headPos = head ? head.getAbsolutePosition().clone() : new Vector3(0, H * 0.9, 0);
    const chestPos = chest ? chest.getAbsolutePosition().clone() : new Vector3(0, H * 0.6, 0);

    const hang = (mesh: TransformNode, onto: TransformNode | undefined) => {
      if (onto) mesh.setParent(onto);
      else mesh.parent = this.root;
    };

    if (adorn.halo) {
      const halo = MeshBuilder.CreateTorus(`halo:${actor.id}`, { diameter: 0.32 * Math.max(1.4, H), thickness: 0.035 * Math.max(1.4, H), tessellation: 36 }, scene);
      halo.material = parts.halo;
      halo.position.copyFrom(headPos.add(new Vector3(0, H * 0.2, 0)));
      halo.rotation.x = 0.18;
      halo.metadata = { glow: true };
      hang(halo, head);
    }
    if (adorn.horns) {
      for (const side of [-1, 1]) {
        const horn = MeshBuilder.CreateCylinder(`horn:${actor.id}:${side}`, { diameterTop: 0, diameterBottom: 0.09 * H, height: 0.24 * H, tessellation: 10 }, scene);
        horn.material = parts.horn;
        horn.position.copyFrom(headPos.add(new Vector3(side * 0.09 * H, H * 0.1, 0)));
        horn.rotation.z = -side * 0.5;
        horn.rotation.x = -0.25;
        hang(horn, head);
      }
    }
    // Twin shoulder weapons, either side of the chest, pointing forward.
    const podScale = Math.max(0.45, Math.min(1.25, H / 2.9));
    for (const side of [-1, 1]) {
      const pod = parts.pod.clone(`pod:${actor.id}:${side}`, null)!;
      pod.setEnabled(true);
      pod.scaling.setAll(podScale);
      const strip = MeshBuilder.CreateBox(`podStrip:${actor.id}:${side}`, { width: 0.3, height: 0.025, depth: 0.42 }, scene);
      strip.material = parts.podStrip[skin];
      strip.metadata = { glow: true };
      strip.parent = pod;
      strip.position.set(0, 0.16, -0.02);
      // Shoulder-mounted and clear of the body, the way the reference mechs
      // carry their guns: you can see both from directly behind.
      const half = Math.min(0.45 * H, Math.max(0.17 * H, 0.5 * (max.x - min.x) * 0.72)) + 0.16 * podScale;
      pod.position.copyFrom(chestPos.add(new Vector3(side * half, 0.2 * H, -0.02 * H)));
      hang(pod, chest);
      shadow?.addShadowCaster(pod, true);
      const holder = new TransformNode(`muzzle:${actor.id}:${side}`, scene);
      holder.parent = pod;
      holder.position.set(0, -0.02, 0.85);
      this.pods.push(pod);
      this.pods.push(holder);
    }

    this.walkRate = 1;
    this.runRate = 1;
    for (const role of LOOP) {
      const g = this.groups.get(role);
      if (g) {
        g.start(true, 1);
        g.weight = role === "idle" ? 1 : 0;
      }
    }
    this.last = { hp: actor.hp, ammo: actor.ammo, alive: actor.alive, abilityUntil: actor.abilityUntil, air: false, deadAt: 0, respawnAt: 0 };
  }

  private play(role: MoveRole, opts: { peak?: number; hold?: boolean; rate?: number } = {}) {
    const g = this.groups.get(role);
    if (!g) return false;
    if (this.action && this.action.group !== g) {
      this.action.group.weight = 0;
      this.action.group.stop();
    }
    g.stop();
    g.start(false, opts.rate ?? 1);
    g.weight = 0;
    const dur = (g.to - g.from) / 60 / (opts.rate ?? 1);
    this.action = { group: g, weight: 0, peak: opts.peak ?? 1, until: performance.now() / 1000 + Math.max(0.25, dur), hold: !!opts.hold };
    return true;
  }

  /** Per frame, from the sim. */
  update(a: Actor, s: MatchState, dt: number, viewerTeam: number) {
    const now = performance.now() / 1000;
    const f = fighter(a.fighterId);

    // Death → play the fall, then sink away.
    if (!a.alive) {
      if (this.last.alive) {
        this.last.deadAt = now;
        if (!this.play("death", { hold: true })) this.action = null;
        for (const role of LOOP) this.groups.get(role)?.pause();
      }
      this.last.alive = false;
      const since = now - this.last.deadAt;
      this.root.position.y = a.y - Math.max(0, since - 1.6) * 1.2;
      this.root.setEnabled(since < 3.2);
      this.ring?.setEnabled(false);
      this.tickAction(now, dt);
      return;
    }
    if (!this.last.alive) {
      // Respawned.
      this.root.setEnabled(true);
      this.ring?.setEnabled(true);
      this.action?.group.stop();
      this.action = null;
      for (const role of LOOP) this.groups.get(role)?.play(true);
      this.last.respawnAt = now;
      this.last.hp = a.hp;
    }
    this.last.alive = true;

    this.root.position.set(a.pos.x, a.y, a.pos.z);
    this.root.rotation.y = a.yaw;

    // Locomotion blend by ground speed.
    const speed = Math.hypot(a.vel.x, a.vel.z);
    const sp = speed / Math.max(0.1, f.speed);
    const clamp = (x: number) => Math.max(0, Math.min(1, x));
    let wIdle = clamp(1 - sp / 0.2);
    const wRun = this.groups.has("run") && this.groups.get("run") !== this.groups.get("walk") ? clamp((sp - 0.6) / 0.3) : 0;
    let wWalk = 1 - wIdle - wRun;
    if (!this.groups.has("walk")) {
      wIdle = 1;
      wWalk = 0;
    }
    const act = this.action ? this.action.weight : 0;
    const scale = 1 - act;
    const idle = this.groups.get("idle");
    const walk = this.groups.get("walk");
    const run = this.groups.get("run");
    const same = idle && walk && idle === walk;
    if (idle) idle.weight = same ? scale : wIdle * scale;
    if (walk && !same) walk.weight = wWalk * scale;
    if (run && run !== walk) run.weight = wRun * scale;
    if (walk && !same) walk.speedRatio = Math.max(0.6, Math.min(1.8, sp * 1.3 + 0.2)) * this.walkRate;
    if (run && run !== walk) run.speedRatio = Math.max(0.8, Math.min(1.6, sp)) * this.runRate;

    // Triggers.
    if (a.abilityUntil > this.last.abilityUntil + 0.01) this.play("ability", { peak: 0.9 });
    this.last.abilityUntil = a.abilityUntil;
    if (a.hp < this.last.hp - 0.5 && (!this.action || this.action.peak < 0.9)) this.play("hit", { peak: 0.55, rate: 1.3 });
    this.last.hp = a.hp;
    const air = a.y > 0.25 && !this.asset.hover;
    if (air && !this.last.air) this.play("jump", { peak: 0.85 });
    this.last.air = air;
    // A weapon switch changes the count too; only a drop on the same gun is a shot.
    this.justFired = a.ammo < this.last.ammo && a.slot === this.lastSlot;
    this.lastSlot = a.slot;
    if (this.justFired) this.recoil = 1;
    this.last.ammo = a.ammo;

    // Weapon recoil and the muzzle points the FX layer reads.
    this.recoil = Math.max(0, this.recoil - dt * 9);
    for (let i = 0; i < this.pods.length; i += 2) {
      const muzzle = this.pods[i + 1];
      muzzle.computeWorldMatrix(true);
      this.muzzles[i / 2].copyFrom(muzzle.getAbsolutePosition());
    }
    this.body.position.z = -this.recoil * 0.06 * this.height;
    // Lean into the move and a small idle bob so nobody stands like a statue.
    this.body.rotation.x = Math.min(0.12, sp * 0.08);
    this.body.position.y = this.baseY + (this.asset.hover ? Math.sin(now * 3.1 + a.pos.x) * 0.12 : 0);

    // Cloak: a ghost to your own side, gone to the other.
    const cloaked = s.t < a.cloakUntil;
    const ally = a.team === viewerTeam;
    const vis = cloaked ? (ally ? 0.3 : 0.04) : 1;
    for (const m of this.meshes) m.visibility = vis;

    // Shield dome.
    const shielded = s.t < a.shieldUntil || now - this.last.respawnAt < 1.8;
    if (shielded && !this.shieldMesh) {
      const sm = MeshBuilder.CreateSphere(`shield:${a.id}`, { diameter: this.height * 1.5, segments: 16 }, this.root.getScene());
      sm.material = sharedParts(this.root.getScene()).shield[this.skin];
      sm.parent = this.root;
      sm.position.y = this.height * 0.45;
      sm.isPickable = false;
      this.shieldMesh = sm;
    }
    if (this.shieldMesh) {
      this.shieldMesh.setEnabled(shielded);
      if (shielded) this.shieldMesh.scaling.setAll(1 + Math.sin(now * 6) * 0.02);
    }

    if (this.hitGlow > 0) {
      this.hitGlow = Math.max(0, this.hitGlow - dt * 9);
      for (const m of this.meshes) {
        m.overlayAlpha = this.hitGlow * 0.65;
        if (this.hitGlow <= 0) m.renderOverlay = false;
      }
    }

    this.tickAction(now, dt);
  }

  private tickAction(now: number, dt: number) {
    const a = this.action;
    if (!a) return;
    const left = a.until - now;
    if (left > 0.12 || a.hold) a.weight = Math.min(a.peak, a.weight + dt * 9);
    else a.weight = Math.max(0, a.weight - dt * 7);
    a.group.weight = a.weight;
    if (!a.hold && left < -0.2 && a.weight <= 0) {
      a.group.stop();
      this.action = null;
    }
  }

  dispose() {
    for (const g of this.groups.values()) g.dispose();
    this.root.dispose(false, true);
  }
}
