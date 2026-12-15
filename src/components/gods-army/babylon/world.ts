// ---------------------------------------------------------------------------
// The arena itself: floor, walls, cover, sky, light and shadow.
//
// Every cover block in the sim is still the collision truth. What changed is
// what stands in its place on screen: a real CC0 model fitted to the block's
// box (shelves, crates, rocks, trees, dumpsters, fences, graves) or, for
// architecture, a PBR-textured wall with world-scaled UVs. Floors and walls
// use Poly Haven scans; the sky and reflections come from a Poly Haven HDRI.
// ---------------------------------------------------------------------------

import {
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  HDRCubeTexture,
  HemisphericLight,
  LoadAssetContainerAsync,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  ParticleSystem,
  ShadowGenerator,
  SpotLight,
  Texture,
  TransformNode,
  Vector3,
  type AbstractMesh,
  type AssetContainer,
  type Scene,
} from "./bjs";
import { Scene as SceneClass } from "@babylonjs/core/scene";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";
import type { Block, GameMap } from "@/lib/gods-army/maps";
import { ASSET_ROOT, HDRIS, MAP_PROPS, TEXTURES, mapLook } from "@/lib/gods-army/assets";

export interface World {
  sun: DirectionalLight;
  hemi: HemisphericLight;
  shadow: ShadowGenerator;
  /** Meshes that receive the fighters' shadows. */
  dispose(): void;
  /** Per-frame: gimmicks (alley flicker). */
  tick(t: number): void;
  /** Props that failed to load, by file — reported to the QA hook. */
  missing: string[];
}

const hex = (c: string) => Color3.FromHexString(c.length === 4 ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c.slice(0, 7));

/** Seeded so a map dresses the same way every match. */
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function pbrSet(scene: Scene, setId: keyof typeof TEXTURES, name: string, tint?: Color3): PBRMaterial {
  const set = TEXTURES[setId];
  const m = new PBRMaterial(name, scene);
  const tex = (f: string) => {
    const t = new Texture(`${ASSET_ROOT}/${set.dir}/${f}.jpg`, scene);
    t.anisotropicFilteringLevel = 8;
    return t;
  };
  m.albedoTexture = tex("diff");
  m.bumpTexture = tex("nor_gl");
  const arm = tex("arm");
  m.metallicTexture = arm;
  m.useAmbientOcclusionFromMetallicTextureRed = true;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.metallic = 1;
  m.roughness = 1;
  if (tint) m.albedoColor = tint;
  return m;
}

/** A box whose texture repeats every `tile` metres on every face, so walls never smear. */
function texturedBox(scene: Scene, name: string, b: { w: number; d: number; h: number }, tile: number) {
  const u = (a: number, c: number) => new Vector4(0, 0, a / tile, c / tile);
  const box = MeshBuilder.CreateBox(name, {
    width: b.w,
    depth: b.d,
    height: b.h,
    faceUV: [u(b.w, b.h), u(b.w, b.h), u(b.d, b.h), u(b.d, b.h), u(b.w, b.d), u(b.w, b.d)],
    wrap: true,
  }, scene);
  return box;
}

// ---- prop fitting -----------------------------------------------------------

const containers = new Map<string, Promise<AssetContainer | null>>();

function loadProp(scene: Scene, file: string): Promise<AssetContainer | null> {
  const key = `${scene.uid}:${file}`;
  let p = containers.get(key);
  if (!p) {
    p = LoadAssetContainerAsync(`${ASSET_ROOT}/props/${file}`, scene).catch(() => null);
    containers.set(key, p);
  }
  return p;
}

type Fit = "box" | "height";

/**
 * Put a copy of a prop where a box is: scaled to the box (stretching to it,
 * or by height only for organic things like trees), long axis along the box's
 * long axis, feet on the floor.
 */
function placeProp(
  c: AssetContainer,
  at: { x: number; z: number; w: number; d: number; h: number; y?: number },
  fit: Fit,
  turn = 0,
  name = "prop",
): TransformNode {
  const inst = c.instantiateModelsToScene((n) => `${name}:${n}`, false);
  const root = new TransformNode(name, c.scene);
  for (const n of inst.rootNodes) n.parent = root;
  // Native size.
  root.computeWorldMatrix(true);
  let { min, max } = root.getHierarchyBoundingVectors(true);
  let sx = max.x - min.x;
  let sz = max.z - min.z;
  const sy = Math.max(0.001, max.y - min.y);
  // Align the long axis with the box's long axis.
  let yaw = turn;
  if (fit === "box" && (sx >= sz) !== (at.w >= at.d)) {
    yaw += Math.PI / 2;
    [sx, sz] = [sz, sx];
  }
  root.rotation.y = yaw;
  if (fit === "box") {
    root.scaling.set(at.w / Math.max(0.001, sx), at.h / sy, at.d / Math.max(0.001, sz));
    if (Math.abs(yaw % Math.PI) > 0.1) root.scaling.set(root.scaling.z, root.scaling.y, root.scaling.x);
  } else {
    const k = at.h / sy;
    root.scaling.set(k, k, k);
  }
  root.computeWorldMatrix(true);
  for (const m of root.getChildMeshes(false)) m.computeWorldMatrix(true);
  ({ min, max } = root.getHierarchyBoundingVectors(true));
  root.position.set(at.x - (min.x + max.x) / 2, (at.y ?? 0) - min.y, at.z - (min.z + max.z) / 2);
  return root;
}

/** Tile a prop along a box's long axis (shelf runs, fences). */
function tileProp(c: AssetContainer, b: Block, piece: number, name: string): TransformNode[] {
  const long = Math.max(b.w, b.d);
  const n = Math.max(1, Math.round(long / piece));
  const len = long / n;
  const out: TransformNode[] = [];
  for (let i = 0; i < n; i += 1) {
    const off = -long / 2 + len * (i + 0.5);
    const along = b.w >= b.d;
    out.push(
      placeProp(
        c,
        { x: b.x + (along ? off : 0), z: b.z + (along ? 0 : off), w: along ? len : b.w, d: along ? b.d : len, h: b.h },
        "box",
        0,
        `${name}${i}`,
      ),
    );
  }
  return out;
}

// ---- the world ------------------------------------------------------------

export async function buildWorld(scene: Scene, map: GameMap, quality: "high" | "low"): Promise<World> {
  const look = mapLook(map.id);
  const pal = map.palette;
  const rand = rng(map.id);
  const missing: string[] = [];
  const night = map.time === "night";
  const dim = map.time === "dim";

  // Sky, reflections, fog.
  const hdr = new HDRCubeTexture(`${ASSET_ROOT}/${HDRIS[look.hdri].file}`, scene, quality === "high" ? 256 : 128, false, true, false, true);
  scene.environmentTexture = hdr;
  scene.environmentIntensity = night ? 0.6 : dim ? 0.9 : 1.1;
  scene.clearColor = Color4.FromColor3(hex(pal.sky), 1);
  scene.imageProcessingConfiguration.exposure = look.exposure;
  if (look.sky) {
    const sky = MeshBuilder.CreateBox("sky", { size: 900, sideOrientation: Mesh.BACKSIDE }, scene);
    const sm = new PBRMaterial("sky", scene);
    // Its own copy of the HDRI, NOT prefiltered and four times the size: the
    // lighting cube is blurred on purpose for reflections, and drawing the sky
    // from that blurred cube is what turned every horizon into a white smear.
    const st = new HDRCubeTexture(
      `${ASSET_ROOT}/${HDRIS[look.hdri].file}`,
      scene,
      quality === "high" ? 512 : 256,
      false,
      true,
      false,
      false,
    );
    st.coordinatesMode = Texture.SKYBOX_MODE;
    sm.reflectionTexture = st;
    sm.microSurface = 1;
    sm.disableLighting = true;
    sm.backFaceCulling = false;
    sm.fogEnabled = false;
    // Hold the sky under the fighters in tone, so the horizon reads as sky and
    // not as a light source: silhouettes stay legible against it.
    sm.reflectionColor = night ? new Color3(0.5, 0.55, 0.72) : dim ? new Color3(0.62, 0.56, 0.58) : new Color3(0.82, 0.84, 0.88);
    sky.material = sm;
    sky.infiniteDistance = true;
    sky.isPickable = false;
  }
  scene.fogMode = SceneClass.FOGMODE_EXP2;
  scene.fogColor = hex(pal.fog);
  const fogDensity = map.gimmick === "fog" ? 0.03 : night ? 0.016 : dim ? 0.012 : 0.006;
  scene.fogDensity = fogDensity;

  // Light: hemisphere fill + one shadow-casting key.
  const hemi = new HemisphericLight("hemi", new Vector3(0.2, 1, 0.1), scene);
  hemi.intensity = night ? 0.55 : dim ? 1.0 : 0.85;
  hemi.groundColor = hex(pal.ground).scale(0.6);
  hemi.diffuse = night ? new Color3(0.6, 0.68, 0.95) : new Color3(1, 0.97, 0.92);
  const sun = new DirectionalLight("sun", dim ? new Vector3(-0.15, -1, 0.25).normalize() : new Vector3(-0.55, -1, 0.4).normalize(), scene);
  sun.position = sun.direction.scale(-80);
  sun.intensity = night ? 1.6 : dim ? 3.2 : 4.2;
  sun.diffuse = night ? new Color3(0.62, 0.72, 1) : map.id === "paradise" ? new Color3(1, 0.86, 0.66) : new Color3(1, 0.95, 0.86);
  sun.shadowMinZ = 1;
  sun.shadowMaxZ = 220;
  sun.autoUpdateExtends = false;
  sun.orthoLeft = sun.orthoBottom = -map.size * 0.62;
  sun.orthoRight = sun.orthoTop = map.size * 0.62;
  const shadow = new ShadowGenerator(quality === "high" ? 2048 : 1024, sun);
  shadow.usePercentageCloserFiltering = true;
  shadow.filteringQuality = quality === "high" ? ShadowGenerator.QUALITY_HIGH : ShadowGenerator.QUALITY_LOW;
  shadow.bias = 0.0008;
  shadow.normalBias = 0.02;
  shadow.darkness = night ? 0.35 : 0.15;

  const statics: AbstractMesh[] = [];
  const dressing: AbstractMesh[] = [];
  const casts = (n: TransformNode | AbstractMesh) => {
    const meshes = n instanceof TransformNode && !("getTotalVertices" in n) ? n.getChildMeshes(false) : [n as AbstractMesh, ...(n as AbstractMesh).getChildMeshes(false)];
    for (const m of meshes) {
      shadow.addShadowCaster(m, false);
      m.receiveShadows = true;
      statics.push(m);
    }
  };

  // Floor — extends past the walls so the horizon never shows an edge.
  const span = map.size + (look.sky ? 120 : 8);
  const floorMat = pbrSet(scene, look.floor, "floor");
  for (const t of [floorMat.albedoTexture, floorMat.bumpTexture, floorMat.metallicTexture] as Texture[]) {
    t.uScale = span / look.tile;
    t.vScale = span / look.tile;
  }
  const floor = MeshBuilder.CreateGround("floor", { width: span, height: span }, scene);
  floor.material = floorMat;
  floor.receiveShadows = true;
  statics.push(floor);

  // Architecture materials.
  // Brick and plaster carry their own colour; only nudge them toward the map's palette.
  const natural = look.wall === "brick" || look.wall === "castle" || look.wall === "planks";
  // Fort Zion's walls are painted military concrete: grey with a little olive.
  const wallTint = map.id === "fort" ? new Color3(0.56, 0.6, 0.64) : Color3.Lerp(hex(pal.wall), new Color3(1, 1, 1), natural ? 0.92 : dim ? 0.82 : 0.7);
  const wallMat = pbrSet(scene, look.wall, "wall", wallTint);
  const trimMat = new PBRMaterial("trim", scene);
  trimMat.albedoColor = hex(pal.accent).scale(0.25);
  trimMat.emissiveColor = hex(pal.accent).scale(dim || night ? 1.4 : 0.6);
  trimMat.metallic = 0.6;
  trimMat.roughness = 0.35;
  const glassMat = new PBRMaterial("glass", scene);
  glassMat.albedoColor = new Color3(0.55, 0.82, 0.95);
  glassMat.metallic = 0.1;
  glassMat.roughness = 0.04;
  glassMat.alpha = 0.28;
  glassMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  glassMat.indexOfRefraction = 1.5;
  const marbleMat = pbrSet(scene, "marble", "marble");

  const archBoxes: Mesh[] = [];
  const trims: Mesh[] = [];
  const glass: Mesh[] = [];
  const marble: Mesh[] = [];
  const box = (b: Block, list: Mesh[], tile = look.wallTile) => {
    // A raised block (catwalk, upper floor, tunnel roof) is drawn from its base.
    const base = b.y ?? 0;
    const m = texturedBox(scene, `b${list.length}`, { w: b.w, d: b.d, h: b.h - base }, tile);
    m.position.set(b.x, base + (b.h - base) / 2, b.z);
    list.push(m);
    return m;
  };
  /** A glowing strip along the top of a wall — the reference maps' light strips. */
  const trim = (b: Block) => {
    const t = MeshBuilder.CreateBox("trim", { width: b.w + 0.04, depth: b.d + 0.04, height: 0.12 }, scene);
    t.position.set(b.x, b.h - 0.35, b.z);
    t.metadata = { glow: true };
    trims.push(t);
  };

  const r = map.size / 2;
  const isPerimeter = (b: Block) => Math.abs(Math.abs(b.x) - r) < 0.01 || Math.abs(Math.abs(b.z) - r) < 0.01;

  // Load what this map needs, in parallel.
  const files = MAP_PROPS[map.id] ?? [];
  const loaded = await Promise.all(files.map((f) => loadProp(scene, f)));
  const P: Record<string, AssetContainer | null> = {};
  files.forEach((f, i) => {
    P[f.replace(".glb", "")] = loaded[i];
    if (!loaded[i]) missing.push(f);
  });
  const prop = (id: string) => P[id] ?? null;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

  // Waist-high cover reads as cover you can vault: a gunmetal barricade with a
  // lit top edge, so a player sees from across the map that it goes over.
  const barricades: Mesh[] = [];
  const barricadeMat = new PBRMaterial("barricade", scene);
  barricadeMat.albedoColor = new Color3(0.13, 0.14, 0.16);
  barricadeMat.metallic = 0.8;
  barricadeMat.roughness = 0.38;

  // Fort Zion's materials: steel decks and stairs with a hazard edge, and
  // shipping containers in three paints so the yard is not one grey.
  const steel: Mesh[] = [];
  const hazards: Mesh[] = [];
  const containers: Mesh[][] = [[], [], []];
  const steelMat = pbrSet(scene, "metal", "steel", new Color3(0.42, 0.44, 0.47));
  const hazardMat = new PBRMaterial("hazard", scene);
  hazardMat.albedoColor = new Color3(0.95, 0.66, 0.12);
  hazardMat.emissiveColor = new Color3(1, 0.62, 0.15).scale(0.9);
  hazardMat.metallic = 0.2;
  hazardMat.roughness = 0.5;
  // The plate texture is dark: tints above 1 bring the paint up to a real
  // container's rust red, army green and shipping blue.
  const containerTints = [new Color3(2.1, 0.62, 0.42), new Color3(0.85, 1.25, 0.72), new Color3(0.55, 1.05, 1.9)];
  const containerMats = containerTints.map((t, i) => pbrSet(scene, "metal", `container${i}`, t));
  /** A glowing strip along a raised edge, so a ledge reads from across the map. */
  const hazard = (b: Block) => {
    // Edges only: a lit rim, not a lit floor.
    const t = 0.14;
    for (const [w, d, x, z] of [
      [b.w + 0.03, t, b.x, b.z - b.d / 2 + t / 2],
      [b.w + 0.03, t, b.x, b.z + b.d / 2 - t / 2],
      [t, b.d + 0.03, b.x - b.w / 2 + t / 2, b.z],
      [t, b.d + 0.03, b.x + b.w / 2 - t / 2, b.z],
    ] as const) {
      const e = MeshBuilder.CreateBox("hazard", { width: w, depth: d, height: 0.05 }, scene);
      e.position.set(x, b.h + 0.02, z);
      e.metadata = { glow: true };
      hazards.push(e);
    }
  };

  // MegaMart's shelves are stocked: rows of packets on both faces of every
  // board (measured off the shelf model: board tops at 13.8, 33.4, 53, 72.6
  // and 92.2 % of its height). One merged mesh per colour, so a few thousand
  // packets cost eight draw calls.
  const PACKET_COLOURS = ["#b8432f", "#c9a23a", "#2f5f9e", "#3d8a5a", "#c7712c", "#cfc8b8", "#6b4f96", "#a8465f"];
  const packets: Mesh[][] = PACKET_COLOURS.map(() => []);
  const stock = (b: Block) => {
    const along = b.w >= b.d;
    const long = Math.max(b.w, b.d);
    const deep = Math.min(b.w, b.d);
    for (const level of [0.138, 0.334, 0.53, 0.726]) {
      const y0 = b.h * level;
      for (const face of [-1, 1]) {
        let t = -long / 2 + 0.25;
        while (t < long / 2 - 0.3) {
          const w = 0.16 + rand() * 0.24;
          if (rand() < 0.86) {
            const h = 0.18 + rand() * 0.3;
            const dd = deep * 0.3 + rand() * 0.1;
            const k = Math.floor(rand() * PACKET_COLOURS.length);
            const m = MeshBuilder.CreateBox("packet", { width: along ? w : dd, depth: along ? dd : w, height: h }, scene);
            const off = face * (deep / 2 - dd / 2 - 0.12);
            m.position.set(b.x + (along ? t + w / 2 : off), y0 + h / 2 + 0.01, b.z + (along ? off : t + w / 2));
            packets[k].push(m);
          }
          t += w + 0.04;
        }
      }
    }
  };

  for (const b of map.blocks) {
    const perim = isPerimeter(b);
    if (b.kind === "concrete") {
      box(b, archBoxes, look.wallTile);
      continue;
    }
    if (b.kind === "deck") {
      box(b, archBoxes, look.wallTile);
      // The underside and edge in steel, the lit edge on top.
      const lip = MeshBuilder.CreateBox("lip", { width: b.w + 0.06, depth: b.d + 0.06, height: 0.16 }, scene);
      lip.position.set(b.x, (b.y ?? 0) + 0.08, b.z);
      steel.push(lip);
      if (b.w * b.d < 70) hazard({ ...b, w: b.w, d: b.d });
      continue;
    }
    if (b.kind === "stairs") {
      box(b, steel, 1);
      continue;
    }
    if (b.kind === "metal") {
      const thin = Math.min(b.w, b.d) < 0.7;
      if (thin) {
        box(b, steel, 1.5);
        continue;
      }
      // A container: ribbed paint by where it stands, a darker frame.
      const k = Math.abs(Math.round(b.x * 7 + b.z * 13 + (b.y ?? 0) * 3)) % 3;
      box(b, containers[k], 2.6);
      const base = b.y ?? 0;
      for (const yy of [base + 0.08, b.h - 0.08]) {
        const rail = MeshBuilder.CreateBox("frame", { width: b.w + 0.08, depth: b.d + 0.08, height: 0.16 }, scene);
        rail.position.set(b.x, yy, b.z);
        steel.push(rail);
      }
      continue;
    }
    if (b.kind === "barrier") {
      const body = MeshBuilder.CreateBox("barricade", { width: b.w, depth: b.d, height: b.h - 0.08 }, scene);
      body.position.set(b.x, (b.h - 0.08) / 2, b.z);
      barricades.push(body);
      // Wider foot, like a road barrier.
      const foot = MeshBuilder.CreateBox("barricadeFoot", { width: b.w + 0.2, depth: b.d + 0.2, height: 0.22 }, scene);
      foot.position.set(b.x, 0.11, b.z);
      barricades.push(foot);
      const edge = MeshBuilder.CreateBox("trim", { width: b.w + 0.02, depth: b.d + 0.02, height: 0.08 }, scene);
      edge.position.set(b.x, b.h - 0.04, b.z);
      edge.metadata = { glow: true };
      trims.push(edge);
      continue;
    }
    if (b.kind === "glass") {
      box(b, glass);
      continue;
    }
    if (b.kind === "wall") {
      if (!perim && map.id === "zoo" && prop("fence_metal")) {
        for (const n of tileProp(prop("fence_metal")!, b, 3, "fence")) casts(n);
        continue;
      }
      if (!perim && map.id === "halloween" && prop("fence_wood")) {
        for (const n of tileProp(prop("fence_wood")!, b, 3, "fence")) casts(n);
        continue;
      }
      if (map.id === "paradise") box(b, marble, 4);
      else box(b, archBoxes, look.tile);
      if (dim || night || map.id === "alley") trim(b);
      continue;
    }
    if (b.kind === "pillar") {
      if (map.id === "paradise") {
        const col = MeshBuilder.CreateCylinder("col", { diameter: Math.min(b.w, b.d) * 0.78, height: b.h, tessellation: 24 }, scene);
        col.position.set(b.x, b.h / 2, b.z);
        marble.push(col);
        for (const y of [0.25, b.h - 0.25]) {
          const cap = MeshBuilder.CreateBox("cap", { width: b.w, depth: b.d, height: 0.5 }, scene);
          cap.position.set(b.x, y, b.z);
          marble.push(cap);
        }
      } else box(b, archBoxes, look.tile);
      if (map.id === "halloween" && prop("gravestone")) {
        for (let i = 0; i < 4; i += 1) {
          const a = (i / 4) * Math.PI * 2 + 0.4;
          casts(placeProp(prop("gravestone")!, { x: b.x + Math.cos(a) * (b.w / 2 + 1.2), z: b.z + Math.sin(a) * (b.d / 2 + 1.2), w: 1, d: 1, h: 1.3 }, "height", a, "grave"));
        }
      }
      continue;
    }
    if (b.kind === "shelf" && prop("shelf_tall")) {
      for (const n of tileProp(prop("shelf_tall")!, b, 2.9, "shelf")) casts(n);
      stock(b);
      continue;
    }
    if (b.kind === "crate") {
      const c =
        map.id === "alley"
          ? pick([prop("dumpster"), prop("dumpster"), prop("crate_wood")])
          : map.id === "fort"
            ? pick([prop("scifi_crate"), prop("crate_wood")].filter(Boolean))
            : prop("crate_wood");
      if (c) {
        // Fitted to the block's own height, standing on its base.
        casts(placeProp(c, { ...b, h: b.h - (b.y ?? 0) }, "box", rand() * 0.2, "crate"));
        if (map.id === "fort" && !(b.y ?? 0) && prop("barrel")) {
          const bar = pick([prop("barrel"), prop("barrel"), prop("barrel_explosive")].filter(Boolean));
          if (bar) casts(placeProp(bar, { x: b.x + b.w / 2 + 0.6, z: b.z - b.d / 4, w: 0.9, d: 0.9, h: 1.25 }, "height", rand() * 6, "barrel"));
        }
        if (map.id === "halloween" && prop("pumpkin")) casts(placeProp(prop("pumpkin")!, { x: b.x, z: b.z, w: 1, d: 1, h: 1.1, y: b.h }, "height", rand() * 6, "pumpkin"));
        if (map.id === "alley" && prop("barrel")) casts(placeProp(prop("barrel")!, { x: b.x + b.w / 2 + 0.7, z: b.z, w: 1, d: 1, h: 1.4 }, "height", 0, "barrel"));
      } else box(b, archBoxes, look.tile);
      continue;
    }
    if (b.kind === "rock") {
      const c = pick([prop("rock_large"), prop("rock_medium"), prop("rock_moss")].filter(Boolean));
      if (c && b.h > 1.5) casts(placeProp(c, { ...b, h: b.h * 1.1 }, "box", rand() * Math.PI, "rock"));
      else if (map.id === "paradise") box(b, marble, 4);
      else box(b, archBoxes, look.tile);
      continue;
    }
    if (b.kind === "tree") {
      const options =
        map.id === "paradise"
          ? [prop("palm_tree")]
          : map.id === "woods"
            ? [prop("tree_pine"), prop("tree_pine"), prop("tree_oak"), prop("tree_birch")]
            : map.id === "halloween"
              ? [prop("tree_autumn"), prop("tree_pine")]
              : [prop("tree_oak"), prop("tree_birch")];
      const c = pick(options.filter(Boolean));
      if (c) casts(placeProp(c, { x: b.x, z: b.z, w: b.w, d: b.d, h: Math.max(b.h, 5) * 1.15 }, "height", rand() * Math.PI * 2, "tree"));
      else box(b, archBoxes, look.tile);
      continue;
    }
    box(b, archBoxes, look.tile);
  }

  // Dressing outside the play area: never in a fighter's way, always in view.
  const ring = (ids: string[], count: number, h: [number, number], band: [number, number]) => {
    const cs = ids.map(prop).filter(Boolean) as AssetContainer[];
    if (!cs.length) return;
    for (let i = 0; i < count; i += 1) {
      const a = rand() * Math.PI * 2;
      const d = r + band[0] + rand() * (band[1] - band[0]);
      const hh = h[0] + rand() * (h[1] - h[0]);
      const n = placeProp(pick(cs), { x: Math.cos(a) * d, z: Math.sin(a) * d, w: 1, d: 1, h: hh }, "height", rand() * Math.PI * 2, "dress");
      for (const m of n.getChildMeshes(false)) {
        m.receiveShadows = false;
        dressing.push(m);
      }
    }
  };
  if (map.id === "woods") ring(["tree_pine", "tree_oak", "tree_birch"], quality === "high" ? 70 : 34, [9, 15], [4, 40]);
  if (map.id === "zoo") ring(["tree_oak", "tree_birch"], quality === "high" ? 30 : 16, [7, 11], [5, 35]);
  if (map.id === "paradise") ring(["palm_tree", "bush_flowers"], quality === "high" ? 34 : 18, [3, 9], [4, 30]);
  if (map.id === "halloween") {
    ring(["tree_autumn", "tree_pine"], quality === "high" ? 36 : 18, [8, 13], [5, 35]);
    ring(["gravestone", "grave"], 26, [1.1, 1.6], [1.6, 8]);
    ring(["pumpkin"], 18, [0.7, 1.2], [1.4, 6]);
  }
  if ((map.id === "alley" || map.id === "halloween") && prop(map.id === "alley" ? "streetlight_2" : "street_lamp")) {
    const lamp = prop(map.id === "alley" ? "streetlight_2" : "street_lamp")!;
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const n = placeProp(lamp, { x: x * (r - 1.6), z: z * (r - 1.6), w: 1, d: 1, h: 6.5 }, "height", Math.atan2(-x, -z), "lamp");
      casts(n);
    }
  }

  // A closed roof for the indoor map: the reference interiors are lit by strips.
  if (!look.sky) {
    const ceil = MeshBuilder.CreatePlane("ceiling", { size: map.size + 8, sideOrientation: Mesh.DOUBLESIDE }, scene);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 10;
    const cm = pbrSet(scene, "concrete", "ceiling", new Color3(0.35, 0.37, 0.42));
    ceil.material = cm;
    const strips = MeshBuilder.CreateBox("strip", { width: 0.5, depth: map.size - 6, height: 0.06 }, scene);
    const sm = new PBRMaterial("strip", scene);
    sm.emissiveColor = new Color3(1, 0.97, 0.9).scale(2.2);
    sm.albedoColor = Color3.White();
    strips.material = sm;
    strips.position.y = 9.95;
    strips.metadata = { glow: true };
    for (let i = -3; i <= 3; i += 1) {
      const s = i === -3 ? strips : strips.createInstance(`strip${i}`);
      s.position.set(i * (map.size / 7.5), 9.95, 0);
      s.freezeWorldMatrix();
    }
  }

  // Merge architecture per material: dozens of walls, a handful of draw calls.
  const merge = (list: Mesh[], mat: PBRMaterial, name: string) => {
    if (!list.length) return;
    const m = Mesh.MergeMeshes(list, true, true);
    if (!m) return;
    m.name = name;
    m.material = mat;
    if (name === "trims") m.metadata = { glow: true };
    casts(m);
  };
  merge(archBoxes, wallMat, "walls");
  merge(barricades, barricadeMat, "barricades");
  merge(marble, marbleMat, "marble");
  merge(trims, trimMat, "trims");
  merge(steel, steelMat, "steel");
  packets.forEach((list, i) => {
    if (!list.length) return;
    const pm = new PBRMaterial(`packets${i}`, scene);
    pm.albedoColor = hex(PACKET_COLOURS[i]);
    pm.metallic = 0;
    pm.roughness = 0.55;
    // A little of their own light: shop goods under strip lights read bright.
    pm.emissiveColor = hex(PACKET_COLOURS[i]).scale(0.05);
    const m = Mesh.MergeMeshes(list, true, true);
    if (m) {
      m.material = pm;
      m.isPickable = false;
      m.receiveShadows = true;
      m.freezeWorldMatrix();
    }
  });
  merge(hazards, hazardMat, "trims");
  containers.forEach((list, i) => merge(list, containerMats[i], `containers${i}`));
  if (glass.length) {
    const g = Mesh.MergeMeshes(glass, true, true);
    if (g) g.material = glassMat;
  }

  // Every static prop copy is its own mesh until here (MegaMart alone placed
  // 320 shelf meshes — 840 draw calls, 47 fps). Bake them into one mesh per
  // material: same pixels, a fraction of the draws.
  const bake = (list: AbstractMesh[], castShadow: boolean) => {
    const groups = new Map<number, Mesh[]>();
    const rest: AbstractMesh[] = [];
    for (const m of list) {
      if (m.isDisposed() || m.name === "floor" || m.getClassName() !== "Mesh" || !m.material || !(m as Mesh).getTotalVertices()) {
        rest.push(m);
        continue;
      }
      const k = m.material.uniqueId;
      const g = groups.get(k) ?? [];
      g.push(m as Mesh);
      groups.set(k, g);
    }
    const out: AbstractMesh[] = [...rest];
    for (const g of groups.values()) {
      if (g.length < 2) {
        out.push(...g);
        continue;
      }
      try {
        const merged = Mesh.MergeMeshes(g, true, true, undefined, false, false);
        if (merged) {
          merged.name = `baked:${g[0].material!.name}`;
          merged.isPickable = false;
          merged.receiveShadows = castShadow;
          out.push(merged);
        } else out.push(...g);
      } catch {
        // Mixed vertex layouts cannot merge; leave those as they were.
        out.push(...g);
      }
    }
    for (const m of out) if (!m.isDisposed()) m.freezeWorldMatrix();
    return out.filter((m) => !m.isDisposed());
  };
  // Fort Zion's dressing: what makes a yard of concrete read as a base. None of
  // it stands where anyone can walk (walls, the floor, the unreachable HQ roof),
  // so nothing here needs a collision block.
  let beacon: PBRMaterial | null = null;
  if (map.id === "fort") {
    const paint = new PBRMaterial("paint", scene);
    paint.albedoColor = new Color3(0.95, 0.78, 0.2);
    paint.emissiveColor = new Color3(0.95, 0.78, 0.2).scale(0.18);
    paint.roughness = 0.8;
    const white = new PBRMaterial("paintWhite", scene);
    white.albedoColor = new Color3(0.86, 0.86, 0.82);
    white.emissiveColor = new Color3(0.86, 0.86, 0.82).scale(0.1);
    white.roughness = 0.8;
    const lines: Mesh[] = [];
    const whites: Mesh[] = [];
    const flat = (list: Mesh[], x: number, z: number, w: number, d: number, yaw = 0) => {
      const m = MeshBuilder.CreateBox("line", { width: w, depth: d, height: 0.02 }, scene);
      m.position.set(x, 0.012, z);
      m.rotation.y = yaw;
      list.push(m);
    };
    // A helipad in front of each spawn, a ring and an H.
    for (const side of [-1, 1]) {
      const cz = side * 30;
      const ring = MeshBuilder.CreateTorus("pad", { diameter: 9, thickness: 0.4, tessellation: 48 }, scene);
      ring.scaling.y = 0.05;
      ring.position.set(0, 0.012, cz);
      lines.push(ring);
      flat(whites, -1.2, cz, 0.45, 3.4);
      flat(whites, 1.2, cz, 0.45, 3.4);
      flat(whites, 0, cz, 2.4, 0.45);
    }
    // Lane lines: dashed down the long road on each flank, solid along the yard.
    for (const x of [-12.5, 12.5]) {
      for (let z = -34; z <= 34; z += 4) flat(lines, x, z, 0.22, 2.2);
    }
    for (const z of [-17, 17]) flat(whites, 0, z, 36, 0.18);
    for (const [list, name, mat] of [[lines, "paintY", paint], [whites, "paintW", white]] as const) {
      const m = Mesh.MergeMeshes(list as Mesh[], true, true);
      if (m) {
        m.name = name;
        m.material = mat;
        m.receiveShadows = true;
        m.isPickable = false;
        m.freezeWorldMatrix();
      }
    }

    // Windows: every tall, thin ground-floor wall gets a row of them, some lit.
    const lit = new PBRMaterial("windowLit", scene);
    lit.albedoColor = new Color3(0.1, 0.08, 0.05);
    lit.emissiveColor = new Color3(1, 0.78, 0.45).scale(1.35);
    const dark = new PBRMaterial("windowDark", scene);
    dark.albedoColor = new Color3(0.05, 0.07, 0.09);
    dark.metallic = 0.4;
    dark.roughness = 0.12;
    const panes: [Mesh[], Mesh[]] = [[], []];
    for (const b of map.blocks) {
      if (b.kind !== "concrete" || isPerimeter(b) || (b.y ?? 0) > 0.1 || b.h < 3.4) continue;
      const along = b.w >= b.d;
      const long = Math.max(b.w, b.d);
      const thick = Math.min(b.w, b.d);
      if (thick > 0.9 || long < 3) continue;
      const n = Math.floor((long - 0.8) / 2.6);
      for (let i = 0; i < n; i += 1) {
        const t = -((n - 1) * 2.6) / 2 + i * 2.6;
        for (const face of [-1, 1]) {
          const on = rand() < 0.45;
          const m = MeshBuilder.CreateBox("pane", { width: along ? 1.3 : 0.04, depth: along ? 0.04 : 1.3, height: 0.95 }, scene);
          const off = face * (thick / 2 + 0.02);
          m.position.set(b.x + (along ? t : off), 1.75, b.z + (along ? off : t));
          panes[on ? 0 : 1].push(m);
        }
      }
    }
    panes.forEach((list, i) => {
      const m = list.length ? Mesh.MergeMeshes(list, true, true) : null;
      if (!m) return;
      m.material = i === 0 ? lit : dark;
      m.isPickable = false;
      if (i === 0) m.metadata = { glow: true };
      m.freezeWorldMatrix();
    });

    // The HQ roof (8.1 m, no stairs reach it): floodlights, AC units, a mast.
    const roofY = 8.1;
    const flood = prop("streetlight_2") ?? prop("street_lamp");
    if (flood) {
      for (const [x, z] of [[-9.2, -5.2], [9.2, -5.2], [-9.2, 5.2], [9.2, 5.2]] as const) {
        dressing.push(...placeProp(flood, { x, z, y: roofY, w: 1, d: 1, h: 3.2 }, "height", Math.atan2(x, z), "flood").getChildMeshes(false));
      }
    }
    const unit = prop("scifi_crate");
    if (unit) {
      for (const [x, z] of [[-4, 2.5], [-1.6, 2.5], [4.5, -2.6]] as const) {
        dressing.push(...placeProp(unit, { x, z, y: roofY, w: 1.8, d: 1.4, h: 1.1 }, "box", 0, "ac").getChildMeshes(false));
      }
    }
    const mast = MeshBuilder.CreateCylinder("mast", { diameterTop: 0.08, diameterBottom: 0.22, height: 7, tessellation: 8 }, scene);
    mast.position.set(6.5, roofY + 3.5, 3);
    // The steel list was merged above, so these take the material directly.
    mast.material = steelMat;
    statics.push(mast);
    for (const y of [2, 4, 5.8]) {
      const bar = MeshBuilder.CreateBox("mastBar", { width: 1.4 - y * 0.15, depth: 0.06, height: 0.06 }, scene);
      bar.position.set(6.5, roofY + y, 3);
      bar.material = steelMat;
      statics.push(bar);
    }
    beacon = new PBRMaterial("beacon", scene);
    beacon.albedoColor = new Color3(0.3, 0, 0);
    beacon.emissiveColor = new Color3(1, 0.1, 0.08).scale(3);
    const tip = MeshBuilder.CreateSphere("beacon", { diameter: 0.32, segments: 8 }, scene);
    tip.position.set(6.5, roofY + 7.05, 3);
    tip.material = beacon;
    tip.metadata = { glow: true };
  }

  const baked = bake(statics, true);
  bake(dressing, false);
  const sm = shadow.getShadowMap()!;
  sm.renderList = (sm.renderList ?? []).filter((m) => !m.isDisposed());
  for (const m of baked) if (!sm.renderList.includes(m)) shadow.addShadowCaster(m, false);
  sm.refreshRate = 1;

  // Fort Zion: a searchlight on each tower sweeps the yard, and lamps line the wall.
  const beams: { light: SpotLight; x: number; z: number; phase: number }[] = [];
  if (map.gimmick === "searchlights") {
    for (const side of [-1, 1]) {
      const x = side * 36;
      const light = new SpotLight(`search${side}`, new Vector3(x, 8.6, 0), new Vector3(-side, -0.45, 0), 0.42, 12, scene);
      light.diffuse = new Color3(1, 0.93, 0.78);
      light.intensity = quality === "high" ? 900 : 600;
      light.range = 90;
      const head = MeshBuilder.CreateCylinder("searchHead", { diameterTop: 0.9, diameterBottom: 0.6, height: 0.7, tessellation: 18 }, scene);
      head.position.set(x, 8.6, 0);
      head.rotation.z = (side * Math.PI) / 2;
      const hm = new PBRMaterial("searchHead", scene);
      hm.emissiveColor = new Color3(1, 0.95, 0.8).scale(2.2);
      hm.albedoColor = Color3.White();
      head.material = hm;
      head.metadata = { glow: true };
      beams.push({ light, x, z: 0, phase: side > 0 ? 0 : Math.PI });
    }
    const lamp = prop("street_lamp");
    if (lamp) {
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]] as const) {
        const px = x * (r - 1.8);
        const pz = z * (r - 1.8);
        casts(placeProp(lamp, { x: px + (x === 0 ? 14 * z : 0), z: pz, w: 1, d: 1, h: 6 }, "height", Math.atan2(-px, -pz), "lamp"));
      }
    }
  }

  // ---- the air ----------------------------------------------------------
  // Dust in a shaft of light, embers over a night map, pollen over the woods.
  // A still frame of an empty yard reads as a grey box without it; with it the
  // same yard reads as a place with weather. One system, parked on the camera,
  // so it costs the same wherever the match goes.
  const motes = new ParticleSystem("air", quality === "high" ? 320 : 120, scene);
  {
    const tex = new DynamicTexture("mote", 32, scene, false);
    const c = tex.getContext() as CanvasRenderingContext2D;
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 32);
    tex.update();
    motes.particleTexture = tex;
    const warm = map.id === "halloween" || map.id === "alley" || night;
    const tint = warm ? new Color3(1, 0.62, 0.3) : map.id === "woods" ? new Color3(0.86, 1, 0.74) : hex(pal.accent).scale(0.6).add(new Color3(0.5, 0.5, 0.5));
    motes.color1 = tint.toColor4(warm ? 0.5 : 0.22);
    motes.color2 = tint.scale(0.8).toColor4(warm ? 0.3 : 0.12);
    motes.colorDead = tint.toColor4(0);
    motes.minSize = warm ? 0.05 : 0.035;
    motes.maxSize = warm ? 0.1 : 0.06;
    motes.minLifeTime = 3;
    motes.maxLifeTime = 7;
    // Additive sprites near the lens are the cheapest thing to overdo, so the
    // low setting gets none and the high setting gets a thin drift.
    motes.emitRate = quality === "high" ? 34 : 0;
    motes.blendMode = ParticleSystem.BLENDMODE_ADD;
    motes.gravity = new Vector3(0, warm ? 0.22 : -0.05, 0);
    motes.direction1 = new Vector3(-0.35, -0.1, -0.35);
    motes.direction2 = new Vector3(0.35, 0.25, 0.35);
    motes.minEmitBox = new Vector3(-14, -3, -14);
    motes.maxEmitBox = new Vector3(14, 9, 14);
    motes.emitter = new Vector3(0, 2, 0);
    motes.isLocal = false;
    motes.start();
  }

  let flick = 1;
  return {
    sun,
    hemi,
    shadow,
    missing,
    tick(t: number) {
      // Keep the air around whoever is watching, not around the origin.
      const cam = scene.activeCamera;
      if (cam) (motes.emitter as Vector3).copyFrom(cam.position);
      // The mast's warning light: a slow blink, like an airfield.
      if (beacon) beacon.emissiveColor.set(3 * (Math.sin(t * 3) > 0.55 ? 1 : 0.06), 0.3 * (Math.sin(t * 3) > 0.55 ? 1 : 0.06), 0.24 * (Math.sin(t * 3) > 0.55 ? 1 : 0.06));
      for (const bm of beams) {
        // Swing across the yard and back, looking down at the ground.
        const a = Math.sin(t * 0.32 + bm.phase) * 1.05;
        const toward = -Math.sign(bm.x);
        bm.light.direction.set(toward * Math.cos(a), -0.42, Math.sin(a));
      }
      if (map.gimmick === "flicker") {
        // The alley's lights stutter like a dying transformer.
        const n = Math.sin(t * 23.1) * Math.sin(t * 7.3) + Math.sin(t * 1.7);
        flick += ((n > 1.25 ? 0.25 : 1) - flick) * 0.4;
        trimMat.emissiveColor = hex(pal.accent).scale(1.4 * flick);
        hemi.intensity = 0.35 * (0.55 + 0.45 * flick);
      }
    },
    dispose() {
      motes.dispose();
      scene.meshes.slice().forEach((m) => m.dispose());
    },
  };
}
