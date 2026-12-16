// ---------------------------------------------------------------------------
// Soldiers: the angel/demon army, drawn and moved like a third-person shooter.
//
// Every fighter is one Mixamo body holding a rifle, wearing its animal as a
// war-helm, with BOTH sets of wings: feathered ones show to the side that sees
// it as holy, bat wings to the side that sees it as fallen (Faction Vision).
// Built by tools/game-qa/projects/gods-army/blender/build_fighters.py.
//
// Movement is blended the way COD/GTA characters are: an 8-direction set of
// walk, run, sprint and crouch-walk clips, weighted by the actor's real
// velocity measured in its own facing, playback rate matched to ground speed
// so feet do not skate. Firing, reloading and flinching play on the upper body
// only (an animation mask) so the legs keep running under them. Jumps, vaults,
// climbs, hard landings, turning on the spot and deaths by direction each have
// their own clip. Everything cross-fades; nothing snaps.
// ---------------------------------------------------------------------------

import {
  AnimationGroup,
  AnimationGroupMask,
  AnimationGroupMaskMode,
  Color3,
  LoadAssetContainerAsync,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  StandardMaterial,
  TransformNode,
  Vector3,
  type AbstractMesh,
  type AssetContainer,
  type GlowLayer,
  type Material,
  type Scene,
  type ShadowGenerator,
} from "./bjs";
import { ASSET_ROOT, SOLDIER_BODIES, WARRIORS, headAsset, posterBody, soldierAsset, type SoldierAsset } from "@/lib/gods-army/assets";
import { CREST, SIGNATURE, fighter, sizeOf, type CrestKind } from "@/lib/gods-army/roster";
import { warriorsAllowed } from "../warriorsAllowed";
import { adornmentFor, type Skin } from "@/lib/gods-army/vision";
import { weaponOf, type Actor, type MatchState } from "@/lib/gods-army/engine";

// ---- loading ----------------------------------------------------------------

const cache = new Map<string, Promise<AssetContainer>>();

function loadOnce(scene: Scene, file: string): Promise<AssetContainer> {
  const key = `${scene.uid}:${file}`;
  let p = cache.get(key);
  if (!p) {
    p = LoadAssetContainerAsync(`${ASSET_ROOT}/${file}`, scene);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export interface SoldierFiles {
  body: AssetContainer;
  moves: AssetContainer;
  /** Set when these are the v2 warrior files: they carry their own paint, horns and wings. */
  warrior?: Skin;
  /** A whole body built from the fighter's own poster: it keeps its drawn colours and needs no crest or head. */
  poster?: boolean;
}

export function hasSoldier(fighterId: string) {
  return !!soldierAsset(fighterId);
}

export { warriorsAllowed };

/**
 * The v2 warrior for a side: the Angel for your team, the Demon for theirs.
 * Null where they may not be shown; the caller then uses the older soldier.
 */
export async function loadWarrior(scene: Scene, skin: Skin): Promise<SoldierFiles | null> {
  if (!(await warriorsAllowed())) return null;
  const w = WARRIORS[skin];
  const [body, moves] = await Promise.all([loadOnce(scene, w.file), loadOnce(scene, w.moves)]);
  return { body, moves, warrior: skin };
}

/**
 * The copy's whole-body fighter, built from its own poster. Null when this
 * fighter has none yet, or where Hunyuan3D's licence does not reach.
 */
export async function loadPosterBody(scene: Scene, fighterId: string, skin: Skin): Promise<SoldierFiles | null> {
  const p = posterBody(fighterId, skin);
  if (!p) return null;
  if (!(await warriorsAllowed())) return null;
  const [body, moves] = await Promise.all([loadOnce(scene, p.file), loadOnce(scene, p.moves)]);
  return { body, moves, warrior: skin, poster: true };
}

/**
 * The fighter's real head, made from its own poster. Null when there is none
 * built yet, or where the licence does not reach — a borrowed head and a crest
 * is the fallback, which is what every fighter had before.
 */
export async function loadHead(scene: Scene, fighterId: string): Promise<AssetContainer | null> {
  const a = headAsset(fighterId);
  if (!a) return null;
  // Every head is shaped by Hunyuan3D, whose licence does not cover the EU,
  // the UK or South Korea, so all thirteen carry the territory restriction.
  // A player there keeps the baked-in helmet instead of losing the fighter.
  if (a.gated && !(await warriorsAllowed())) return null;
  return loadOnce(scene, a.file).catch(() => null);
}

export async function loadSoldier(scene: Scene, fighterId: string): Promise<SoldierFiles> {
  const a = soldierAsset(fighterId);
  if (!a) throw new Error(`No soldier built for ${fighterId}`);
  const [body, moves] = await Promise.all([loadOnce(scene, a.file), loadOnce(scene, SOLDIER_BODIES[a.body].moves)]);
  return { body, moves };
}

// ---- clip sets ---------------------------------------------------------------

const DIRS = ["f", "fr", "r", "br", "b", "bl", "l", "fl"] as const; // every 45 deg, clockwise from forward
const GAITS = ["walk", "run", "sprint", "crouch"] as const;
type Gait = (typeof GAITS)[number];
/** Ground speed each gait's clips were authored at, for a 1.8 m body. */
const NATURAL: Record<Gait, number> = { walk: 1.6, run: 4.2, sprint: 6.4, crouch: 1.4 };
const IDLES = ["idle", "idle_aim", "crouch_idle", "crouch_aim"] as const;
const UPPER = ["fire", "reload", "hit", "throw"] as const;
const ONE_SHOT = ["hit", "reload", "throw", "jump_up", "jump_down", "land_hard", "vault", "climb", "roll", "turn_l", "turn_r", "death_front", "death_back", "death_right", "death_crouch"] as const;
const LOOPED = ["jump_loop"] as const;

/** Bones from the spine up: what an upper-body clip is allowed to move. */
const UPPER_BONES = /Spine|Neck|Head|Shoulder|Arm|ForeArm|Hand|Thumb|Index|Middle|Ring|Pinky|muzzle/;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

// ---- who is who ----------------------------------------------------------------
//
// One colour per fighter, kept in the roster so the name plates and the kill
// feed read from the same place the armour does.
export { SIGNATURE };

// ---- shared bits ---------------------------------------------------------------

interface Shared {
  halo: PBRMaterial;
  horn: PBRMaterial;
  shield: Record<Skin, StandardMaterial>;
  ring: Record<Skin, StandardMaterial>;
}
const shared = new WeakMap<Scene, Shared>();

function sharedBits(scene: Scene): Shared {
  let p = shared.get(scene);
  if (p) return p;
  const halo = new PBRMaterial("soldierHalo", scene);
  halo.albedoColor = new Color3(1, 0.85, 0.4);
  halo.emissiveColor = new Color3(1, 0.82, 0.38).scale(2.4);
  halo.metallic = 1;
  halo.roughness = 0.2;
  const horn = new PBRMaterial("soldierHorn", scene);
  horn.albedoColor = new Color3(0.05, 0.03, 0.03);
  horn.emissiveColor = new Color3(0.5, 0.05, 0.02);
  horn.metallic = 0.4;
  horn.roughness = 0.3;
  const shield = (skin: Skin) => {
    const m = new StandardMaterial(`soldierShield-${skin}`, scene);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.emissiveColor = skin === "holy" ? new Color3(1, 0.82, 0.35) : new Color3(1, 0.25, 0.12);
    m.alpha = 0.1;
    m.backFaceCulling = false;
    m.disableLighting = true;
    return m;
  };
  const ring = (skin: Skin) => {
    const m = new StandardMaterial(`soldierRing-${skin}`, scene);
    m.diffuseColor = Color3.Black();
    m.specularColor = Color3.Black();
    m.emissiveColor = skin === "holy" ? new Color3(1, 0.78, 0.3) : new Color3(1, 0.18, 0.1);
    m.alpha = 0.55;
    m.disableLighting = true;
    m.zOffset = -2;
    return m;
  };
  p = { halo, horn, shield: { holy: shield("holy"), fallen: shield("fallen") }, ring: { holy: ring("holy"), fallen: ring("fallen") } };
  shared.set(scene, p);
  return p;
}

/** Faction Vision on the soldier's own materials. */
/** Tint a warrior's armour and glow toward the fighter's signature colour. */
function signature(mat: Material, fighterId: string, skin: Skin) {
  if (!(mat instanceof PBRMaterial)) return;
  const sig = Color3.FromHexString(SIGNATURE[fighterId] ?? "#ffffff");
  if (/Wing/.test(mat.name)) return;
  if (/Warrior/.test(mat.name)) {
    // Angels stay mostly white-gold with the colour in the plates; demons
    // stay dark with it in the cracks and trim.
    const k = skin === "holy" ? 0.42 : 0.3;
    mat.albedoColor = Color3.White().scale(1 - k).add(sig.scale(k * 1.15));
  }
  if (mat.emissiveTexture) mat.emissiveColor = sig.scale(skin === "holy" ? 1.1 : 1.4);
}

function paint(mat: Material, skin: Skin, fighterId?: string) {
  if (!(mat instanceof PBRMaterial)) return;
  const n = mat.name;
  const holy = skin === "holy";
  if (/HelmMetal/.test(n)) {
    // The helm IS the fighter's own head — the shark's snout, the mantis's
    // wedge, the rhino's horn, built onto the warrior's shoulders. Painting
    // all thirteen the same gold turned every head into one brass bucket, and
    // that is what made the pick feel ignored. Each wears its own colour: a
    // glance says shark, and it still reads as armour.
    const sig = fighterId ? Color3.FromHexString(SIGNATURE[fighterId] ?? "#c8b48a") : null;
    const base = sig ?? (holy ? new Color3(1, 0.78, 0.36) : new Color3(0.07, 0.05, 0.06));
    mat.albedoColor = holy ? base.scale(1.05) : base.scale(0.42);
    mat.metallic = holy ? 0.72 : 0.62;
    mat.roughness = holy ? 0.33 : 0.4;
    mat.emissiveColor = base.scale(holy ? 0.16 : 0.1);
    return;
  }
  if (/HelmEyes/.test(n)) {
    const c = holy ? new Color3(1, 0.86, 0.45) : new Color3(1, 0.12, 0.04);
    mat.albedoColor = c;
    mat.emissiveColor = c.scale(3);
    return;
  }
  if (/RifleGlow/.test(n)) {
    const c = holy ? new Color3(1, 0.78, 0.32) : new Color3(1, 0.14, 0.05);
    mat.albedoColor = c;
    mat.emissiveColor = c.scale(3);
    return;
  }
  if (/RifleBody|Wing/.test(n)) return;
  // The armour, pulled toward ivory-and-gold light or toward soot and blood,
  // with a breath of the fighter's own colour so a line of thirteen is not one
  // brown figure thirteen times. Brightened: the Drake's leather is dark, and
  // multiplied by the old ivory it still came out mud.
  const sig = fighterId ? Color3.FromHexString(SIGNATURE[fighterId] ?? "#ffffff") : null;
  const side = holy ? new Color3(1.5, 1.4, 1.22) : new Color3(0.86, 0.5, 0.46);
  mat.albedoColor = sig ? Color3.Lerp(side, sig.scale(holy ? 1.5 : 0.9), 0.3) : side;
  mat.emissiveColor = holy ? new Color3(0.07, 0.06, 0.04) : new Color3(0.05, 0.0, 0.0);
}

// ---- one soldier on screen -----------------------------------------------------

interface Track {
  group: AnimationGroup;
  weight: number;
  target: number;
  /** One-shot clip length in seconds at rate 1. */
  len: number;
}

export class SoldierView {
  readonly root: TransformNode;
  readonly height: number;
  readonly skin: Skin;
  readonly fighterId: string;
  readonly clipsFound: string[];
  /** Muzzle position in world space, read by the FX layer when it fires. */
  readonly muzzles: Vector3[] = [new Vector3()];
  justFired = false;
  /**
   * Your own fighter, see-through while its body sits over the crosshair
   * (BabylonArena sets it each frame). 1 = solid.
   */
  selfFade = 1;
  private fadeMats: { mesh: AbstractMesh; solid: Material | null; clear: Material | null }[] = [];
  private faded = false;
  private lastSlot = 0;

  private body: TransformNode;
  private meshes: AbstractMesh[];
  private tracks = new Map<string, Track>();
  private nodes = new Map<string, TransformNode>();
  private muzzle: TransformNode | undefined;
  private wings: { node: TransformNode; base: Quaternion; side: number }[] = [];
  private ring: Mesh | null = null;
  private shieldMesh: Mesh | null = null;
  private asset: SoldierAsset;
  private scaleK = 1;
  /** Set on dispose, so a head that lands after the fighter is gone is dropped. */
  private gone = false;
  private hitGlow = 0;
  private fullAction: { name: string; until: number; hold: boolean } | null = null;
  private last = {
    hp: 0,
    ammo: 0,
    alive: true,
    grounded: true,
    landAt: 0,
    jumpAt: 0,
    vaulting: false,
    climbing: false,
    yaw: 0,
    firedAt: -9,
    airSince: 0,
    deadAt: 0,
    respawnAt: 0,
    reloading: false,
    abilityUntil: 0,
  };

  constructor(scene: Scene, files: SoldierFiles, actor: Actor, skin: Skin, shadow: ShadowGenerator | null, glow: GlowLayer | null) {
    void glow;
    this.skin = skin;
    this.fighterId = actor.fighterId;
    this.asset = soldierAsset(actor.fighterId)!;
    const f = fighter(actor.fighterId);
    const prefix = `${actor.id}:`;
    const inst = files.body.instantiateModelsToScene((n) => `${prefix}${n}`, true, { doNotInstantiate: true });
    for (const g of inst.animationGroups) g.stop();

    this.root = new TransformNode(`soldier:${actor.id}`, scene);
    this.body = new TransformNode(`soldierBody:${actor.id}`, scene);
    this.body.parent = this.root;
    for (const n of inst.rootNodes) n.parent = this.body;
    this.meshes = this.body.getChildMeshes(false);
    for (const n of this.body.getDescendants(false)) {
      if (n instanceof TransformNode) this.nodes.set(n.name.startsWith(prefix) ? n.name.slice(prefix.length) : n.name, n);
    }

    // Moves: the body's own retargeted library, rebound to this instance's bones.
    const found: string[] = [];
    const upperMask = new AnimationGroupMask(
      [...this.nodes.entries()].filter(([k]) => UPPER_BONES.test(k)).map(([, n]) => n.name),
      AnimationGroupMaskMode.Include,
    );
    for (const src of files.moves.animationGroups) {
      const name = src.name;
      const g = new AnimationGroup(`${prefix}${name}`, scene);
      for (const ta of src.targetedAnimations) {
        const tn = (ta.target as { name: string }).name;
        // Only what moves: bone rotations, plus the hips' height. The library
        // also carries every bone's constant position and scale; animating
        // those would cost three times as much for nothing.
        const prop = ta.animation.targetProperty;
        if (!(prop === "rotationQuaternion" || (prop === "position" && tn === "mixamorig:Hips"))) continue;
        const t = this.nodes.get(tn);
        if (t) g.addTargetedAnimation(ta.animation, t);
      }
      if (!g.targetedAnimations.length) {
        g.dispose();
        continue;
      }
      if ((UPPER as readonly string[]).includes(name)) g.mask = upperMask;
      this.tracks.set(name, { group: g, weight: 0, target: 0, len: (src.to - src.from) / 60 });
      found.push(name);
    }
    this.clipsFound = found;

    // Size: the body and helm only (wings and rifle would inflate it).
    this.root.computeWorldMatrix(true);
    const core = this.meshes.filter((m) => !/Wing|Rifle/.test(m.name));
    for (const m of this.meshes) {
      m.computeWorldMatrix(true);
      if ((m as Mesh).skeleton) (m as Mesh).refreshBoundingInfo({ applySkeleton: true });
    }
    const bounds = () => {
      let min = new Vector3(Infinity, Infinity, Infinity);
      let max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (const m of core) {
        const b = m.getBoundingInfo().boundingBox;
        min = Vector3.Minimize(min, b.minimumWorld);
        max = Vector3.Maximize(max, b.maximumWorld);
      }
      return { min, max };
    };
    let { min, max } = bounds();
    const h0 = max.y - min.y;
    // The warriors stand at the engine's body height for this fighter (2.8 m
    // for the werewolf), so what you see is exactly what a bullet can hit.
    const target = files.warrior
      ? 2.8 * sizeOf(actor.fighterId)
      : this.asset.height * Math.max(0.94, Math.min(1.08, f.build.bulk));
    const k = h0 > 0.01 && Number.isFinite(h0) ? target / h0 : 1;
    this.scaleK = k;
    this.body.scaling.scaleInPlace(k);
    this.body.computeWorldMatrix(true);
    for (const m of this.meshes) m.computeWorldMatrix(true);
    ({ min, max } = bounds());
    this.body.position.set(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2);
    this.height = target;

    // Faction Vision: one set of wings, the side's paint, halo or horns.
    const bits = sharedBits(scene);
    const seen = new Set<Material>();
    for (const m of this.meshes) {
      if (/WingHoly/.test(m.name)) m.setEnabled(skin === "holy");
      if (/WingFallen/.test(m.name)) m.setEnabled(skin === "fallen");
      const mats = m.material && "subMaterials" in m.material ? ((m.material as unknown as { subMaterials: Material[] }).subMaterials ?? []) : m.material ? [m.material] : [];
      for (const mat of mats) {
        if (mat && !seen.has(mat)) {
          seen.add(mat);
          // The warriors keep their drawn texture with the fighter's colour
          // worked through the armour; the older soldiers are repainted per side.
          if (!files.warrior) paint(mat, skin, actor.fighterId);
          else if (!files.poster) signature(mat, actor.fighterId, skin);
        }
      }
      m.receiveShadows = true;
      m.metadata = { glow: "eyes" };
      shadow?.addShadowCaster(m, false);
    }

    // Your own wings have to be see-through — `update` sets them to a third
    // so they never block the over-the-shoulder view — but a glTF material
    // arrives as OPAQUE, and in that mode PBR ignores `mesh.visibility`
    // entirely: the wings stayed solid white across the middle of the screen,
    // hiding the ground, your own gun and anything you were shooting at. Give
    // this one fighter's wings their own alpha-blended copy of the material,
    // never the shared one, or every angel on the map goes see-through.
    if (actor.you) {
      const blend = (mat: Material): Material => {
        const c = (mat.clone(`${mat.name}:you`) ?? mat) as Material & {
          transparencyMode: number | null;
          needDepthPrePass: boolean;
        };
        c.transparencyMode = 2; // Material.MATERIAL_ALPHABLEND
        c.needDepthPrePass = true; // feathers overlap: sort them against themselves
        return c;
      };
      for (const m of this.meshes) {
        const base = m.material;
        if (!base || !/Wing/.test(m.name)) continue;
        const multi = base as Material & { subMaterials?: (Material | null)[] };
        if (multi.subMaterials) {
          const copy = (base.clone(`${base.name}:you`) ?? base) as Material & { subMaterials: (Material | null)[] };
          copy.subMaterials = multi.subMaterials.map((s) => (s ? blend(s) : s));
          m.material = copy;
        } else {
          m.material = blend(base);
        }
      }
      // The rest of you gets a blended copy too, swapped in only while it is
      // faded: running past cover or backing into a wall brings the camera in
      // close, and a 3 m bear then stands right over the crosshair.
      for (const m of this.meshes) {
        const base = m.material;
        if (!base || /Wing/.test(m.name)) continue;
        const multi = base as Material & { subMaterials?: (Material | null)[] };
        let clear: Material;
        if (multi.subMaterials) {
          const copy = (base.clone(`${base.name}:youfade`) ?? base) as Material & { subMaterials: (Material | null)[] };
          copy.subMaterials = multi.subMaterials.map((x) => (x ? blend(x) : x));
          clear = copy;
        } else clear = blend(base);
        this.fadeMats.push({ mesh: m, solid: base, clear });
      }
    }

    // An ink line round every other fighter. Without it a pale angel in front
    // of a bright horizon, or a demon against a brick wall its own colour, is
    // something you only find by the name plate — which is not aiming.
    if (!actor.you) {
      const ink = skin === "holy" ? new Color3(0.08, 0.05, 0.015) : new Color3(0.16, 0.012, 0.012);
      for (const m of this.meshes) {
        m.renderOutline = true;
        m.outlineColor = ink;
        // Object space: the body node's scale multiplies it, so divide that
        // out and every fighter gets the same 3 cm line on screen.
        m.outlineWidth = 0.03 / (this.scaleK || 1);
      }
    }

    this.root.computeWorldMatrix(true);
    this.body.computeWorldMatrix(true);
    for (const n of this.body.getDescendants(false)) (n as TransformNode).computeWorldMatrix?.(true);
    const head = this.nodes.get("mixamorig:Head");
    const top = this.nodes.get("mixamorig:HeadTop_End");
    const H = this.height;
    const topPos = top ? top.getAbsolutePosition().clone() : new Vector3(0, H, 0);
    const adorn = adornmentFor(actor.fighterId, skin);
    // Which way this fighter faces, in world space, whatever the scene's
    // handedness: everything hung on the head is placed against it.
    const fwd = Vector3.TransformNormal(
      Vector3.Forward(scene.useRightHandedSystem),
      this.root.getWorldMatrix(),
    ).normalize();
    if (files.warrior === "fallen") {
      // The Demon's horns are part of its model.
    } else if (skin === "holy" || adorn.halo) {
      const big = files.warrior === "holy";
      const halo = MeshBuilder.CreateTorus(`halo:${actor.id}`, { diameter: big ? 0.6 : 0.42, thickness: big ? 0.035 : 0.04, tessellation: 48 }, scene);
      halo.material = bits.halo;
      let haloAt = topPos.add(new Vector3(0, big ? 0.16 : 0.26, 0));
      if (files.poster) {
        // A bear's ears stand well above its skull bone, so a halo hung off the
        // bone sat across its eyes like a visor. Hang it over the model's top.
        let crown = -Infinity;
        for (const m of this.meshes) if (/Warrior(Angel|Demon)/.test(m.name)) crown = Math.max(crown, m.getBoundingInfo().boundingBox.maximumWorld.y);
        if (Number.isFinite(crown)) haloAt = new Vector3(topPos.x, crown + 0.08, topPos.z);
      }
      halo.position.copyFrom(haloAt);
      halo.rotation.x = 0.22;
      halo.metadata = { glow: true };
      if (head) halo.setParent(head);
      else halo.parent = this.root;
    } else {
      for (const side of [-1, 1]) {
        const horn = MeshBuilder.CreateCylinder(`horn:${actor.id}:${side}`, { diameterTop: 0, diameterBottom: 0.1, height: 0.34, tessellation: 10 }, scene);
        horn.material = bits.horn;
        horn.position.copyFrom(topPos.add(new Vector3(side * 0.13, 0.02, 0)));
        horn.rotation.z = -side * 0.55;
        horn.rotation.x = -0.3;
        if (head) horn.setParent(head);
        else horn.parent = this.root;
      }
    }

    // The crest: the few spikes that make this fighter its own animal in
    // silhouette. A shooter is read at range, as a shape — the mantis's
    // antennae and the rhino's horn do more for "that is a mantis" than any
    // amount of detail on a head nobody gets close enough to see.
    // A poster body already has its ears, horns and eyes in the model.
    const crest = files.poster ? null : buildCrest(scene, CREST[actor.fighterId] ?? "none", actor.id, actor.fighterId, topPos, fwd, this.scaleK, head ?? this.root);

    // The fighter's real head, made from its own poster, if one is built and
    // the licence reaches here. It arrives a moment after the body, so the
    // crest goes on first and is thrown away when the head lands: a fighter is
    // never seen bare-necked, and a head that never loads is simply the fighter
    // as it was. Hanging it on the head bone means nothing is re-skinned.
    const headAsset_ = files.poster ? undefined : headAsset(actor.fighterId);
    if (headAsset_) {
      void loadHead(scene, actor.fighterId).then((c) => {
        if (!c || this.gone) return;
        const inst = c.instantiateModelsToScene((n) => `head:${actor.id}:${n}`, true, { doNotInstantiate: true });
        const parts = inst.rootNodes.flatMap((n) => [n, ...n.getDescendants(false)]).filter((n): n is Mesh => n instanceof Mesh);
        if (!parts.length) { inst.dispose(); return; }
        // Where the skull is NOW, not where it was when the body loaded. The
        // head arrives a second later, by which time the fighter has been
        // placed, scaled and posed; using the construction-time position left
        // a head hanging in the air several metres off its own shoulders.
        this.root.computeWorldMatrix(true);
        this.body.computeWorldMatrix(true);
        for (const n of this.body.getDescendants(false)) (n as TransformNode).computeWorldMatrix?.(true);
        const topNow = (this.nodes.get("mixamorig:HeadTop_End") ?? head)?.getAbsolutePosition().clone() ?? topPos;
        const fwdNow = Vector3.TransformNormal(
          Vector3.Forward(scene.useRightHandedSystem),
          this.root.getWorldMatrix(),
        ).normalize();
        const pivot = new TransformNode(`headPivot:${actor.id}`, scene);
        pivot.position.copyFrom(topNow);
        // Which way the head looks: the body's forward, spun about the spine by
        // the asset's own `turn`, because a mesh made from a picture faces
        // whichever way that picture did.
        const a = (headAsset_.turn * Math.PI) / 180;
        const face = new Vector3(
          fwdNow.x * Math.cos(a) + fwdNow.z * Math.sin(a),
          0,
          fwdNow.z * Math.cos(a) - fwdNow.x * Math.sin(a),
        ).normalize();
        pivot.lookAt(topNow.add(face));
        for (const n of inst.rootNodes) n.parent = pivot;
        // The mesh is one unit tall and stands on its own origin, so the whole
        // placement is three numbers measured against the body it sits on.
        const tall = this.height * headAsset_.tall;
        pivot.scaling.setAll(tall);
        pivot.position.addInPlace(fwdNow.scale(headAsset_.depth * tall)).addInPlace(new Vector3(0, headAsset_.rise * tall, 0));
        for (const m of parts) {
          m.isPickable = false;
          m.receiveShadows = true;
          m.metadata = { glow: "eyes" };
          // A real animal model brings its own colours, and throwing them away
          // for a flat signature tint is what made the first head a grey blob.
          // Keep the material and tint it instead: `albedoColor` multiplies the
          // texture, so the stripes survive going demonic.
          m.material = tintHead(m.material, actor.id, SIGNATURE[actor.fighterId] ?? "#c8b48a", skin, scene);
          shadow?.addShadowCaster(m, false);
        }
        pivot.setParent(head ?? this.root);
        // The borrowed head and the stand-in crest are what this replaces.
        // Only the node called exactly `Helm`: the Paladin body's whole mesh is
        // named `Paladin_J_Nordstrom_Helmet`, and a loose /Helm/ hid the bear,
        // bigfoot, gnome and rhino entirely, leaving a head floating over wings.
        for (const m of this.meshes) if (/(^|:)Helm(_primitive\d+)?$/.test(m.name)) m.setEnabled(false);
        crest?.dispose(false, true);
      });
    }

    const ring = MeshBuilder.CreateDisc(`ring:${actor.id}`, { radius: 0.85, tessellation: 40 }, scene);
    ring.rotation.x = Math.PI / 2;
    ring.material = bits.ring[skin];
    ring.parent = this.root;
    ring.position.y = 0.03;
    ring.scaling.setAll(0.9);
    ring.isPickable = false;
    this.ring = ring;

    this.muzzle = this.nodes.get("muzzle");
    for (const [name, side] of [["wing.L", 1], ["wing.R", -1]] as const) {
      const node = this.nodes.get(name);
      if (node) {
        node.rotationQuaternion ??= Quaternion.FromEulerVector(node.rotation);
        this.wings.push({ node, base: node.rotationQuaternion.clone(), side });
      }
    }

    // Nothing runs until it is wanted: blend() starts a clip when it gains
    // weight and stops it when it fades out (thousands of idle channels
    // otherwise, measured at 2 fps with six fighters).
    const idle = this.tracks.get("idle_aim") ?? this.tracks.get("idle");
    if (idle) {
      idle.group.start(true, 1);
      idle.weight = idle.target = 1;
      idle.group.weight = 1;
    }
    this.last.hp = actor.hp;
    this.last.ammo = actor.ammo;
    this.last.alive = actor.alive;
    this.last.yaw = actor.yaw;
    this.last.grounded = actor.grounded;
    this.last.landAt = actor.landAt;
    this.last.jumpAt = actor.jumpAt;
  }

  get wasAlive() {
    return this.last.alive;
  }

  hitFlash() {
    this.hitGlow = 1;
    const c = this.skin === "holy" ? new Color3(1, 0.9, 0.6) : new Color3(1, 0.25, 0.1);
    for (const m of this.meshes) {
      m.overlayColor = c;
      m.renderOverlay = true;
    }
  }

  /** Start a one-shot clip from its first frame. */
  private fire(name: string, rate = 1, loop = false) {
    const t = this.tracks.get(name);
    if (!t) return false;
    t.group.stop();
    t.group.start(loop, rate);
    t.group.weight = t.weight;
    return true;
  }

  /** Play a full-body one-shot that owns the whole skeleton until it ends. */
  private action(name: string, seconds: number | null, hold = false) {
    const t = this.tracks.get(name);
    if (!t) return;
    const rate = seconds ? Math.max(0.4, Math.min(3, t.len / seconds)) : 1;
    this.fire(name, rate);
    this.fullAction = { name, until: performance.now() / 1000 + (seconds ?? t.len / rate), hold };
  }

  update(a: Actor, s: MatchState, dt: number, viewerTeam: number) {
    const now = performance.now() / 1000;
    const f = fighter(a.fighterId);
    const want = new Map<string, number>();
    const set = (n: string, w: number) => {
      if (w > 0.001 && this.tracks.has(n)) want.set(n, (want.get(n) ?? 0) + w);
    };

    // ---- death and respawn ----
    if (!a.alive) {
      if (this.last.alive) {
        this.last.deadAt = now;
        let h = 0;
        for (let i = 0; i < a.id.length; i++) h = (h * 31 + a.id.charCodeAt(i)) | 0;
        const pick = a.crouch ? "death_crouch" : (["death_front", "death_back", "death_right"] as const)[Math.abs(h + a.deaths) % 3];
        this.action(pick, null, true);
        this.ring?.setEnabled(false);
      }
      this.last.alive = false;
      const since = now - this.last.deadAt;
      if (this.fullAction) set(this.fullAction.name, 1);
      this.root.position.y = a.y - Math.max(0, since - 2.2) * 0.9;
      this.root.setEnabled(since < 3.6);
      this.blend(want, dt, 12);
      return;
    }
    if (!this.last.alive) {
      this.root.setEnabled(true);
      this.ring?.setEnabled(true);
      this.fullAction = null;
      this.last.respawnAt = now;
      this.last.hp = a.hp;
    }
    this.last.alive = true;

    this.root.position.set(a.pos.x, a.y, a.pos.z);
    this.root.rotation.y = a.yaw;

    // ---- triggers from the sim ----
    const climbing = s.t < a.mantleUntil && !a.vaulting;
    if (a.vaulting && !this.last.vaulting) this.action("vault", Math.max(0.3, a.mantleUntil - s.t));
    if (climbing && !this.last.climbing) this.action("climb", Math.max(0.3, a.mantleUntil - s.t));
    this.last.vaulting = a.vaulting;
    this.last.climbing = climbing;
    if (a.jumpAt > this.last.jumpAt + 0.01) {
      this.last.airSince = now;
      this.fire("jump_up", 1.25);
    }
    this.last.jumpAt = a.jumpAt;
    if (!a.grounded && this.last.grounded) this.last.airSince = now;
    if (a.landAt > this.last.landAt + 0.01 && !a.vaulting) {
      const air = now - this.last.airSince;
      if (air > 1.1) this.action("land_hard", 0.55);
      else if (air > 0.15) this.action("jump_down", 0.32);
    }
    this.last.landAt = a.landAt;
    this.last.grounded = a.grounded;

    // A weapon switch changes the count too; only a drop on the same gun is a shot.
    this.justFired = a.ammo < this.last.ammo && a.slot === this.lastSlot;
    this.lastSlot = a.slot;
    if (this.justFired) this.last.firedAt = now;
    this.last.ammo = a.ammo;
    const reloading = a.reloadAt > 0;
    if (reloading && !this.last.reloading) this.fire("reload", Math.max(0.6, Math.min(2.5, (this.tracks.get("reload")?.len ?? 2) / Math.max(0.4, weaponOf(a).reload))));
    this.last.reloading = reloading;
    if (a.hp < this.last.hp - 0.5) this.fire("hit", 1.4);
    this.last.hp = a.hp;
    if (a.abilityUntil > this.last.abilityUntil + 0.01) this.fire("throw", 1.3);
    this.last.abilityUntil = a.abilityUntil;

    // ---- lower body: what the legs are doing ----
    const fa = this.fullAction;
    if (fa && (now > fa.until && !fa.hold)) this.fullAction = null;
    const airborne = !a.grounded && !a.vaulting && !climbing;
    if (this.fullAction) {
      set(this.fullAction.name, 1);
    } else if (airborne) {
      const up = now - this.last.airSince < 0.35 && a.vy > 0;
      set(up ? "jump_up" : "jump_loop", 1);
    } else {
      const sx = Math.sin(a.yaw);
      const cz = Math.cos(a.yaw);
      const fwd = a.vel.x * sx + a.vel.z * cz;
      const right = -a.vel.x * cz + a.vel.z * sx;
      const speed = Math.hypot(a.vel.x, a.vel.z);
      const size = this.height / 1.8;
      const moving = clamp01((speed - 0.25) / 1.2);
      // In a fight everyone stands aim-ready (rifle up, pointing where they
      // face); the relaxed low-ready idle only comes back after a long quiet.
      const aiming = now - this.last.firedAt < 12 || s.phase === "live";
      const idleName = a.crouch ? (aiming ? "crouch_aim" : "crouch_idle") : aiming ? "idle_aim" : "idle";

      // Turning on the spot: feet step round instead of the body spinning on ice.
      let yawRate = (a.yaw - this.last.yaw) / Math.max(1e-3, dt);
      if (yawRate > 40 || yawRate < -40) yawRate = 0;
      const turn = (1 - moving) * clamp01((Math.abs(yawRate) - 0.8) / 2.5) * (a.crouch ? 0 : 0.85);
      set(idleName, (1 - moving) * (1 - turn));
      if (turn > 0) set(yawRate > 0 ? "turn_l" : "turn_r", (1 - moving) * turn);

      if (moving > 0) {
        // Which gaits, and how much of each.
        const sp = speed / Math.max(0.5, f.speed);
        const gaits: [Gait, number][] = a.crouch
          ? [["crouch", 1]]
          : a.sprint && fwd > 0.3 * speed
            ? [["sprint", 1]]
            : [["walk", 1 - clamp01((sp - 0.3) / 0.25)], ["run", clamp01((sp - 0.3) / 0.25)]];
        // Which directions: the two nearest of eight, by angle.
        let ang = (Math.atan2(right, fwd) * 180) / Math.PI;
        if (ang < 0) ang += 360;
        const i0 = Math.floor(ang / 45) % 8;
        const i1 = (i0 + 1) % 8;
        const k = (ang - i0 * 45) / 45;
        for (const [g, gw] of gaits) {
          if (gw <= 0) continue;
          for (const [d, dw] of [[DIRS[i0], 1 - k], [DIRS[i1], k]] as const) {
            const name = `${g}_${d}`;
            set(name, moving * gw * dw);
            const t = this.tracks.get(name);
            if (t) t.group.speedRatio = Math.max(0.55, Math.min(1.9, speed / (NATURAL[g] * size)));
          }
        }
      }
    }
    this.last.yaw = a.yaw;

    // ---- upper body overlays (masked: legs keep doing their thing) ----
    // The normaliser divides by total weight, so an overlay at 3 takes ~75%
    // of the arms and spine while the locomotion keeps the rest.
    const fireW = now - this.last.firedAt < 0.22 ? 3 : 0;
    if (fireW && !this.fullAction) set("fire", fireW);
    if (reloading && !this.fullAction) set("reload", 4);
    const hit = this.tracks.get("hit");
    if (hit && hit.group.isPlaying && hit.group.animatables[0]?.masterFrame !== undefined) {
      const fr = hit.group.animatables[0].masterFrame;
      if (fr < hit.group.to - 2) set("hit", 2.2);
    }
    const thr = this.tracks.get("throw");
    if (thr && thr.group.isPlaying) set("throw", 3);

    this.blend(want, dt, 10);

    // ---- wings: breathe at rest, beat in the air, fold in a sprint ----
    const beat = airborne ? Math.sin(now * 11) * 0.55 : Math.sin(now * 2.2 + a.pos.x) * 0.07;
    const fold = a.sprint ? -0.35 : 0;
    for (const w of this.wings) {
      const q = Quaternion.RotationAxis(Vector3.Right(), beat + fold);
      w.node.rotationQuaternion = w.base.multiply(q);
      void w.side;
    }

    // ---- muzzle ----
    if (this.muzzle) {
      this.muzzle.computeWorldMatrix(true);
      this.muzzles[0].copyFrom(this.muzzle.getAbsolutePosition());
    } else {
      this.muzzles[0].set(a.pos.x + Math.sin(a.yaw) * 0.8, a.y + 1.35, a.pos.z + Math.cos(a.yaw) * 0.8);
    }

    // ---- cloak, shield, hit flash ----
    const cloaked = s.t < a.cloakUntil;
    const ally = a.team === viewerTeam;
    const vis = cloaked ? (ally ? 0.3 : 0.04) : 1;
    // Your own wings fade so they never block the over-the-shoulder view.
    const own = a.you ? this.selfFade : 1;
    const fade = own < 0.98;
    if (fade !== this.faded) {
      this.faded = fade;
      for (const f of this.fadeMats) f.mesh.material = fade ? f.clear : f.solid;
    }
    for (const m of this.meshes) m.visibility = /Wing/.test(m.name) && a.you ? vis * 0.35 * Math.min(1, own * 1.5) : vis * own;

    const shielded = s.t < a.shieldUntil || now - this.last.respawnAt < 1.8;
    if (shielded && !this.shieldMesh) {
      const sm = MeshBuilder.CreateSphere(`shield:${a.id}`, { diameter: this.height * 1.25, segments: 16 }, this.root.getScene());
      sm.material = sharedBits(this.root.getScene()).shield[this.skin];
      sm.parent = this.root;
      sm.position.y = this.height * 0.5;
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
  }

  /** Ease every clip toward its wanted weight; start loops as they gain weight, stop what faded out. */
  private blend(want: Map<string, number>, dt: number, speed: number) {
    const k = Math.min(1, dt * speed);
    for (const [name, t] of this.tracks) {
      t.target = want.get(name) ?? 0;
      t.weight += (t.target - t.weight) * k;
      if (t.target === 0 && t.weight < 0.004) t.weight = 0;
      const oneShot = (ONE_SHOT as readonly string[]).includes(name);
      if (t.weight > 0 && !t.group.isStarted && !oneShot) {
        t.group.start(true, t.group.speedRatio || 1);
        this.syncPhase(name, t);
      } else if (t.weight === 0 && t.group.isStarted && !oneShot && t.target === 0) {
        t.group.stop();
      }
      t.group.weight = t.weight;
    }
  }

  /** A direction clip joining mid-stride takes the stride phase of its gait's leading clip. */
  private syncPhase(name: string, t: Track) {
    const gait = GAITS.find((g) => name.startsWith(`${g}_`));
    if (!gait) return;
    let lead: Track | null = null;
    for (const [n, o] of this.tracks) {
      if (o === t || !n.startsWith(`${gait}_`) || !o.group.isStarted || o.weight <= 0) continue;
      if (!lead || o.weight > lead.weight) lead = o;
    }
    const a = lead?.group.animatables[0];
    if (!lead || !a) return;
    const frac = (a.masterFrame - lead.group.from) / Math.max(1, lead.group.to - lead.group.from);
    t.group.goToFrame(t.group.from + frac * (t.group.to - t.group.from));
  }

  dispose() {
    this.gone = true;
    for (const t of this.tracks.values()) t.group.dispose();
    this.root.dispose(false, true);
  }

  /** For tests/QA: the clips with any weight right now. */
  get playing(): string[] {
    return [...this.tracks.entries()].filter(([, t]) => t.weight > 0.05).map(([n, t]) => `${n}:${t.weight.toFixed(2)}`);
  }
  get scale() {
    return this.scaleK;
  }
}

// ---------------------------------------------------------------------------
// Crests
//
// Everything is built inside one pivot whose +Z points the way the fighter
// faces, so the shapes below are written in plain local metres — x right,
// y up, z forward — and work in either handedness. The pivot is then parented
// to the head bone, so a crest turns and nods with the head.
// ---------------------------------------------------------------------------

function crestMaterial(scene: Scene, id: string, hex: string): PBRMaterial {
  const m = new PBRMaterial(`crest:${id}`, scene);
  const c = Color3.FromHexString(hex);
  // Darker than the head it sits on, so the shape reads as a shape and not as
  // more of the same colour — a bright horn on a bright head is invisible.
  m.albedoColor = c.scale(0.45);
  m.emissiveColor = c.scale(0.14);
  m.metallic = 0.3;
  m.roughness = 0.5;
  return m;
}

/**
 * A generated head's own material. It arrives with the glTF loader's default —
 * metallic, roughness 0, no texture — which renders black. This is the
 * fighter's colour in a chitin-like finish, darkened on the fallen side so a
 * demon's head is not a bright green beacon on a black body.
 */
/**
 * Keep a head's own material, darkened and lit red on the fallen side so the
 * two hosts still read apart at a glance. With no material of its own — a
 * generated head has none — fall back to the flat signature colour.
 */
function tintHead(
  own: Material | null,
  id: string,
  hex: string,
  skin: Skin,
  scene: Scene,
): Material {
  if (!(own instanceof PBRMaterial)) return headMaterial(scene, id, hex, skin);
  const m = own.clone(`head:${id}`) ?? own;
  // These models carry no texture: the colour IS `albedoColor`, so setting it
  // to a constant paints every animal the same pale cone. That is exactly what
  // happened. Multiply what is there instead, which also leaves a textured
  // model (whose albedoColor is white) looking like itself.
  const base = own.albedoColor ? own.albedoColor.clone() : new Color3(1, 1, 1);
  if (skin === "holy") {
    m.albedoColor = base;
    m.emissiveColor = base.scale(0.07);
  } else {
    m.albedoColor = new Color3(base.r * 0.62 + 0.14, base.g * 0.2, base.b * 0.2);
    m.emissiveColor = new Color3(0.1, 0.016, 0.016);
  }
  return m;
}

function headMaterial(scene: Scene, id: string, hex: string, skin: Skin): PBRMaterial {
  const m = new PBRMaterial(`head:${id}`, scene);
  const c = Color3.FromHexString(hex);
  const holy = skin === "holy";
  m.albedoColor = holy ? c.scale(0.95) : c.scale(0.38);
  m.emissiveColor = c.scale(holy ? 0.1 : 0.16);
  m.metallic = 0.18;
  m.roughness = 0.52;
  return m;
}

/** Eyes. Two of these turn a flat-shaded lump into something looking at you. */
function eyeMaterial(scene: Scene, id: string, hex: string): PBRMaterial {
  const m = new PBRMaterial(`eye:${id}`, scene);
  const c = Color3.FromHexString(hex);
  m.albedoColor = new Color3(0.02, 0.02, 0.03);
  m.emissiveColor = c.scale(1.5);
  m.metallic = 0.1;
  m.roughness = 0.12;
  return m;
}

/** A cone with its point along +Y, ready to be rotated into place. */
function spike(scene: Scene, name: string, len: number, wide: number): Mesh {
  return MeshBuilder.CreateCylinder(name, { diameterTop: 0, diameterBottom: wide, height: len, tessellation: 8 }, scene);
}

export function buildCrest(
  scene: Scene,
  kind: CrestKind,
  actorId: string,
  fighterId: string,
  topPos: Vector3,
  fwd: Vector3,
  k: number,
  attachTo: TransformNode,
): TransformNode | null {
  if (kind === "none") return null;
  const pivot = new TransformNode(`crest:${actorId}`, scene);
  pivot.position.copyFrom(topPos);
  pivot.lookAt(topPos.add(fwd));
  const mat = crestMaterial(scene, actorId, SIGNATURE[fighterId] ?? "#c8b48a");
  const parts: Mesh[] = [];
  const add = (m: Mesh) => {
    m.material = mat;
    m.isPickable = false;
    m.parent = pivot;
    parts.push(m);
    return m;
  };

  // Eyes first, on every fighter including the ones with no crest: at
  // gameplay distance a head is a silhouette plus two lights, and the lights
  // are what make it a creature rather than a painted helmet.
  const eyeMat = eyeMaterial(scene, actorId, SIGNATURE[fighterId] ?? "#ffd25e");
  for (const s of [-1, 1]) {
    const e = MeshBuilder.CreateSphere(`crest:${actorId}:eye${s}`, { diameter: 0.075 * k, segments: 8 }, scene);
    e.material = eyeMat;
    e.isPickable = false;
    e.metadata = { glow: true };
    e.position.set(s * 0.062 * k, -0.095 * k, 0.115 * k);
    e.parent = pivot;
  }

  switch (kind) {
    case "antennae": {
      // Two long feelers swept up and forward — the one line that says mantis.
      for (const s of [-1, 1]) {
        const a = add(spike(scene, `crest:${actorId}:ant${s}`, 0.7 * k, 0.0455 * k));
        a.position.set(s * 0.0963 * k, 0.2975 * k, 0.0525 * k);
        a.rotation.z = -s * 0.3;
        a.rotation.x = -0.55;
      }
      break;
    }
    case "tusks": {
      // Jaw tusks under a heavy brow: a sasquatch, not a man in fur.
      for (const s of [-1, 1]) {
        const a = add(spike(scene, `crest:${actorId}:tusk${s}`, 0.36 * k, 0.09 * k));
        a.position.set(s * 0.13 * k, -0.3 * k, 0.2 * k);
        a.rotation.x = -0.35;
        a.rotation.z = -s * 0.3;
        // A brow ridge over the eyes: the other half of a sasquatch's face.
        const b = add(spike(scene, `crest:${actorId}:brow${s}`, 0.2 * k, 0.1 * k));
        b.scaling.z = 0.5;
        b.position.set(s * 0.1 * k, 0.02 * k, 0.12 * k);
        b.rotation.x = 1.2;
        b.rotation.z = -s * 0.3;
      }
      break;
    }
    case "fin": {
      // A dorsal fin down the back of the skull.
      const f = add(spike(scene, `crest:${actorId}:fin`, 0.52 * k, 0.34 * k));
      f.scaling.z = 0.22;
      f.position.set(0, 0.14 * k, -0.16 * k);
      f.rotation.x = 0.55;
      break;
    }
    case "earsRound": {
      for (const s of [-1, 1]) {
        const e = add(MeshBuilder.CreateSphere(`crest:${actorId}:ear${s}`, { diameter: 0.2625 * k, segments: 8 }, scene));
        e.scaling.z = 0.45;
        e.position.set(s * 0.21 * k, 0.1225 * k, -0.0175 * k);
      }
      break;
    }
    case "hornNose": {
      const h = add(spike(scene, `crest:${actorId}:horn`, 0.56 * k, 0.1925 * k));
      h.position.set(0, -0.14 * k, 0.28 * k);
      h.rotation.x = 0.75;
      const b = add(spike(scene, `crest:${actorId}:horn2`, 0.2275 * k, 0.14 * k));
      b.position.set(0, 0.105 * k, 0.0875 * k);
      b.rotation.x = 0.4;
      break;
    }
    case "earsCat": {
      for (const s of [-1, 1]) {
        const e = add(spike(scene, `crest:${actorId}:ear${s}`, 0.3325 * k, 0.21 * k));
        e.scaling.z = 0.4;
        e.position.set(s * 0.175 * k, 0.1575 * k, 0);
        e.rotation.z = -s * 0.22;
      }
      break;
    }
    case "earsLong": {
      for (const s of [-1, 1]) {
        const e = add(spike(scene, `crest:${actorId}:ear${s}`, 0.595 * k, 0.175 * k));
        e.scaling.z = 0.35;
        e.position.set(s * 0.1488 * k, 0.245 * k, -0.0175 * k);
        e.rotation.z = -s * 0.18;
      }
      break;
    }
    case "fangs": {
      // Chelicerae and two raised front legs.
      for (const s of [-1, 1]) {
        const f = add(spike(scene, `crest:${actorId}:fang${s}`, 0.2275 * k, 0.0788 * k));
        f.position.set(s * 0.0875 * k, -0.3325 * k, 0.21 * k);
        f.rotation.x = 2.5;
        const l = add(spike(scene, `crest:${actorId}:leg${s}`, 0.525 * k, 0.07 * k));
        l.position.set(s * 0.21 * k, 0.07 * k, 0.1225 * k);
        l.rotation.z = -s * 0.9;
        l.rotation.x = -0.5;
      }
      break;
    }
    case "beak": {
      const b = add(spike(scene, `crest:${actorId}:beak`, 0.385 * k, 0.175 * k));
      b.position.set(0, -0.1575 * k, 0.245 * k);
      b.rotation.x = 1.45;
      break;
    }
    case "earsBat": {
      for (const s of [-1, 1]) {
        const e = add(spike(scene, `crest:${actorId}:ear${s}`, 0.63 * k, 0.1925 * k));
        e.scaling.z = 0.22;
        e.position.set(s * 0.175 * k, 0.2275 * k, -0.035 * k);
        e.rotation.z = -s * 0.42;
      }
      break;
    }
    case "hood": {
      const h = add(spike(scene, `crest:${actorId}:hat`, 0.63 * k, 0.455 * k));
      h.position.set(0, 0.28 * k, -0.0175 * k);
      h.rotation.x = -0.18;
      break;
    }
    case "mane": {
      // Swept-back ears and a ruff: a wolf's head read from behind as well.
      for (const s of [-1, 1]) {
        const e = add(spike(scene, `crest:${actorId}:ear${s}`, 0.35 * k, 0.175 * k));
        e.scaling.z = 0.38;
        e.position.set(s * 0.175 * k, 0.14 * k, -0.035 * k);
        e.rotation.z = -s * 0.3;
        e.rotation.x = 0.35;
      }
      const r = add(spike(scene, `crest:${actorId}:ruff`, 0.35 * k, 0.35 * k));
      r.scaling.z = 0.3;
      r.position.set(0, 0.07 * k, -0.1925 * k);
      r.rotation.x = 0.9;
      break;
    }
  }

  pivot.setParent(attachTo);
  return pivot;
}
