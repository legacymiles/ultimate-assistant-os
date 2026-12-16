// ---------------------------------------------------------------------------
// God's Army's asset registry — the one list of every model, texture and sky
// the game loads. The renderer reads it to load things; Game Studio reads it
// (gaManifest) to know what exists, where it came from, its licence, its rig
// and which clips play which move. One list, so the two can never disagree.
//
// Every character is a real rigged, animated model (Quaternius, via Poly
// Pizza). Clip names were read out of each file with a glTF inspector, not
// guessed; the renderer matches them against any "|"-separated segment of an
// animation group's name, because FBX2glTF prefixes armature names.
// ---------------------------------------------------------------------------

import type { AssetEntry, AssetManifest, MoveRole } from "@/lib/game-studio/types";

export const ASSET_ROOT = "/game-studio/assets";

export interface CharacterAsset {
  fighterId: string;
  file: string;
  title: string;
  page: string;
  license: "CC0 1.0" | "CC-BY 3.0";
  creator: string;
  tris: number;
  /** Skeleton family — two models share clips only when this matches. */
  skeleton: string;
  joints: number;
  /** Clip per move, by its name inside the file. */
  clips: Partial<Record<MoveRole, string>>;
  /** Extra yaw so the model faces the sim's forward (+Z). */
  yaw?: number;
  /** Target height in world units at bulk 1 (models arrive at any scale). */
  height: number;
  /** Floats (bat) — feet never touch the floor. */
  hover?: number;
  /** Why this model stands for this animal, when it is a stand-in. */
  note?: string;
}

const PP = "https://poly.pizza/m/";

export const CHARACTERS: CharacterAsset[] = [
  { fighterId: "werewolf", file: "characters/wolf-P1gU3Qkr9r.glb", title: "Wolf", page: PP + "P1gU3Qkr9r", license: "CC0 1.0", creator: "Quaternius", tris: 1928, skeleton: "quaternius-quadruped-ik", joints: 50, height: 2.6, clips: { idle: "Idle", walk: "Walk", run: "Gallop", jump: "Gallop_Jump", attack: "Attack", ability: "Attack", hit: "Idle_HitReact_Left", death: "Death" }, note: "Stand-in: a four-legged wolf; the brief's werewolf stands on two legs. Recoloured silver. Replace with a rigged bipedal werewolf." },
  { fighterId: "bigfoot", file: "characters/yeti-ceRHrn8HHE.glb", title: "Yeti", page: PP + "ceRHrn8HHE", license: "CC0 1.0", creator: "Quaternius", tris: 4310, skeleton: "quaternius-character-43", joints: 43, height: 3.0, clips: { idle: "Idle", walk: "Walk", run: "Run", jump: "Jump", land: "Jump_Land", attack: "Punch", ability: "Punch", hit: "HitReact", death: "Death", emote: "Wave" } },
  { fighterId: "shark", file: "characters/sharky-iPV5YmAoIv.glb", title: "Sharky", page: PP + "iPV5YmAoIv", license: "CC0 1.0", creator: "Quaternius", tris: 14594, skeleton: "quaternius-character-43", joints: 43, height: 2.6, clips: { idle: "Idle", walk: "Walk", run: "Run", jump: "Jump", attack: "Punch", ability: "Sword", hit: "HitReact", death: "Death", emote: "Wave" }, note: "A shark that walks on land — the Great White in the brief." },
  { fighterId: "bear", file: "characters/panda-q1uJ28Hs8T.glb", title: "Panda", page: PP + "q1uJ28Hs8T", license: "CC0 1.0", creator: "Quaternius", tris: 2280, skeleton: "quaternius-character-58", joints: 58, height: 2.7, clips: { idle: "Idle", walk: "Walk", run: "Run", jump: "Jump", land: "Jump_Land", attack: "Punch", ability: "Sword", hit: "HitReact", death: "Death", emote: "Wave" }, note: "Stand-in: a panda body recoloured brown/ivory/obsidian by Faction Vision. Replace with a rigged grizzly." },
  { fighterId: "mantis", file: "characters/velociraptor-cnlGH2UcDd.glb", title: "Velociraptor", page: PP + "cnlGH2UcDd", license: "CC0 1.0", creator: "Quaternius", tris: 1248, skeleton: "quaternius-raptor", joints: 0, height: 2.6, clips: { idle: "Velociraptor_Idle", walk: "Velociraptor_Walk", run: "Velociraptor_Run", jump: "Velociraptor_Jump", attack: "Velociraptor_Attack", ability: "Velociraptor_Attack", death: "Velociraptor_Death" }, note: "Stand-in: no rigged CC0 mantis exists. Same predator stance and forearms; recoloured green. Replace with a commissioned mantis rig." },
  { fighterId: "rhino", file: "characters/bull-a8PIIYwF7r.glb", title: "Bull", page: PP + "a8PIIYwF7r", license: "CC0 1.0", creator: "Quaternius", tris: 2064, skeleton: "quaternius-quadruped-ik", joints: 42, height: 2.7, clips: { idle: "Idle", walk: "Walk", run: "Gallop", jump: "Gallop_Jump", attack: "Attack_Headbutt", ability: "Attack_Headbutt", hit: "Idle_HitReact_Left", death: "Death" }, note: "Stand-in body for the rhino; the horn is added by the renderer. Replace with a rigged rhino." },
  { fighterId: "tiger", file: "characters/fox-Bc97C66HKi.glb", title: "Fox", page: PP + "Bc97C66HKi", license: "CC0 1.0", creator: "Quaternius", tris: 1826, skeleton: "quaternius-quadruped-ik", joints: 51, height: 2.4, clips: { idle: "Idle", walk: "Walk", run: "Gallop", jump: "Gallop_Jump", attack: "Attack", ability: "Attack", hit: "Idle_HitReact_Left", death: "Death" }, note: "Stand-in: a big-cat body would be better; recoloured tiger orange. Replace with a rigged tiger." },
  { fighterId: "kangaroo", file: "characters/deer-T6Cs7tmMHJ.glb", title: "Deer", page: PP + "T6Cs7tmMHJ", license: "CC0 1.0", creator: "Quaternius", tris: 1892, skeleton: "quaternius-quadruped-ik", joints: 46, height: 2.6, clips: { idle: "Idle", walk: "Walk", run: "Gallop", jump: "Gallop_Jump", attack: "Attack_Kick", ability: "Gallop_Jump", hit: "Idle_HitReact_Left", death: "Death" }, note: "Stand-in: no rigged CC0 kangaroo; the deer's leaping gallop carries Hop Of Faith. Replace with a rigged kangaroo." },
  { fighterId: "tarantula", file: "characters/spider-yRYJiAJyiM.glb", title: "Spider", page: PP + "yRYJiAJyiM", license: "CC0 1.0", creator: "Quaternius", tris: 2712, skeleton: "quaternius-spider", joints: 0, height: 1.9, clips: { idle: "Spider_Idle", walk: "Spider_Walk", run: "Spider_Walk", jump: "Spider_Jump", attack: "Spider_Attack", ability: "Spider_Attack", death: "Spider_Death" } },
  { fighterId: "penguin", file: "characters/birb-gZ2ExU9OAB.glb", title: "Birb", page: PP + "gZ2ExU9OAB", license: "CC0 1.0", creator: "Quaternius", tris: 2668, skeleton: "quaternius-birb", joints: 4, height: 2.1, clips: { idle: "Idle", walk: "Walk", run: "Walk", jump: "Jump", attack: "Bite_Front", ability: "Dance", hit: "HitRecieve", death: "Death", emote: "Yes" }, note: "Stand-in: round bird body recoloured black and white. Replace with a rigged penguin." },
  { fighterId: "demonbat", file: "characters/bat-hNO9XvjlKa.glb", title: "Bat", page: PP + "hNO9XvjlKa", license: "CC0 1.0", creator: "Quaternius", tris: 772, skeleton: "quaternius-bat", joints: 23, height: 2.0, hover: 1.1, clips: { idle: "Bat_Flying", walk: "Bat_Flying", run: "Bat_Flying", attack: "Bat_Attack", ability: "Bat_Attack2", hit: "Bat_Hit", death: "Bat_Death" } },
  { fighterId: "gnome", file: "characters/goblin-OdCOFSmEhl.glb", title: "Goblin", page: PP + "OdCOFSmEhl", license: "CC0 1.0", creator: "Quaternius", tris: 2912, skeleton: "quaternius-enemy", joints: 12, height: 2.4, clips: { idle: "Idle", walk: "Walk", run: "Run", jump: "Jump", attack: "Attack", ability: "Attack", hit: "HitRecieve", death: "Death" }, note: "Stand-in: a goblin body; the renderer adds the pointed hat. Replace with a rigged gnome." },
  { fighterId: "jesus", file: "characters/wizard-kttbFvCl2C.glb", title: "Animated Wizard", page: PP + "kttbFvCl2C", license: "CC-BY 3.0", creator: "Quaternius", tris: 2527, skeleton: "quaternius-character-32", joints: 32, height: 2.6, clips: { idle: "Idle", walk: "Walk", run: "Run", attack: "Spell1", ability: "Spell2", hit: "RecieveHit", death: "Death" }, note: "Robed figure: white robe and gold sash for allies (Revelation 1:13–16); Satan's crimson and black for the enemy. CC-BY — credit Quaternius." },
];

// ---- soldiers (the angel/demon army) ------------------------------------------
//
// What the game draws now. Every fighter is a soldier of God's army: a Mixamo
// body carrying a rifle, wearing its animal as a war-helm (cut out of the
// Quaternius model above), with feathered wings for the side that sees it as
// holy and bat wings for the side that sees it as fallen. Built headless in
// Blender by tools/game-qa/projects/gods-army/blender/build_fighters.py.
//
// Moves come from Mixamo packs played on the Knight, retargeted per body in
// the same script (bodies do not share a rest pose), one library per body.

export type SoldierBody = "paladin" | "drake" | "nightshade" | "knight";

export interface SoldierAsset {
  fighterId: string;
  file: string;
  body: SoldierBody;
  /** The Quaternius model its helm was cut from (null: no helm). */
  helmFrom: string | null;
  /** Standing height in world units at bulk 1. */
  height: number;
}

export const SOLDIER_BODIES: Record<SoldierBody, { title: string; moves: string; page: string }> = {
  paladin: { title: "Paladin J Nordstrom", moves: "soldiers/moves-paladin.glb", page: "https://www.mixamo.com/#/?type=Character" },
  drake: { title: "Drake (Ch25)", moves: "soldiers/moves-drake.glb", page: "https://www.mixamo.com/#/?type=Character" },
  nightshade: { title: "Nightshade J Friedrich", moves: "soldiers/moves-nightshade.glb", page: "https://www.mixamo.com/#/?type=Character" },
  knight: { title: "Knight D Pelegrini", moves: "soldiers/moves-knight.glb", page: "https://www.mixamo.com/#/?type=Character" },
};

const soldier = (fighterId: string, body: SoldierBody, helmFrom: string | null, height = 2.05): SoldierAsset => ({
  fighterId,
  file: `soldiers/${fighterId}.gltf`,
  body,
  helmFrom,
  height,
});

export const SOLDIERS: SoldierAsset[] = [
  soldier("werewolf", "drake", "Wolf"),
  soldier("bigfoot", "paladin", "Yeti", 2.2),
  soldier("shark", "drake", "Sharky"),
  soldier("bear", "paladin", "Panda", 2.2),
  soldier("mantis", "nightshade", "Velociraptor"),
  soldier("rhino", "paladin", "Bull", 2.2),
  soldier("tiger", "drake", "Fox"),
  soldier("kangaroo", "drake", "Deer"),
  soldier("tarantula", "nightshade", "Spider"),
  soldier("penguin", "nightshade", "Birb", 1.8),
  soldier("demonbat", "nightshade", "Bat"),
  soldier("gnome", "paladin", "Goblin", 1.7),
  soldier("jesus", "knight", null, 2.15),
];

/**
 * v2 (2026-12-12): the two warriors every fighter is drawn as. Faction Vision
 * picks one: your side sees the Angel, the other side the Demon. Concept
 * sheets drawn locally with Flux 2, shaped by Hunyuan3D-2 on the PC, rigged on
 * the Knight's skeleton with the Knight's exact rest pose — built by
 * tools/game-qa/projects/gods-army/blender/build_warriors.py. The per-fighter
 * soldiers above stay as the fallback if a warrior fails to load.
 *
 * Hunyuan3D-2 is used under the Tencent Hunyuan 3D 2.0 Community License; its
 * outputs may not be used or displayed in the EU, the UK or South Korea.
 */
export const WARRIORS: Record<"holy" | "fallen", { title: string; file: string; moves: string; height: number }> = {
  holy: { title: "Seraph Lion", file: "soldiers/warrior-angel.gltf", moves: "soldiers/moves-warrior-angel.glb", height: 2.6 },
  fallen: { title: "Hellbear", file: "soldiers/warrior-demon.gltf", moves: "soldiers/moves-warrior-demon.glb", height: 2.6 },
};

/**
 * Poster bodies — how the game draws its fighters since 2026-12-16. A fighter
 * listed here is drawn WHOLE from its own poster art — head, fur, armour, wings and
 * rifle in one model — instead of a shared armoured frame wearing a head.
 * Built free on the PC: Flux 2 Klein redraws the poster as front and back
 * sheets in a wide A-pose (arms clear of the body, or the skinning glues the
 * paws to the thighs), Hunyuan3D-2mini shapes it, and build_warriors.py
 * textures, rigs and animates it on the same skeleton as the warriors
 * (tools/game-qa/projects/gods-army/poster-body/run_all.sh). A fighter not
 * listed yet falls back to the old armoured soldier.
 */
/** Fighters whose whole poster body is built and shipped. Add one when its build passes review. */
export const POSTER_BUILT = ["bear", "werewolf", "bigfoot", "shark", "mantis", "rhino", "tiger", "kangaroo", "tarantula", "penguin", "demonbat", "gnome", "jesus"] as const;

export const POSTER_BODIES: Record<string, Record<"holy" | "fallen", { file: string; moves: string }>> = Object.fromEntries(
  POSTER_BUILT.map((id) => [
    id,
    {
      holy: { file: `fighters/${id}/holy.gltf`, moves: `fighters/${id}/moves-holy.glb` },
      fallen: { file: `fighters/${id}/fallen.gltf`, moves: `fighters/${id}/moves-fallen.glb` },
    },
  ]),
);

export function posterBody(fighterId: string, skin: "holy" | "fallen") {
  return POSTER_BODIES[fighterId]?.[skin];
}

/**
 * Real animal heads, each built from that fighter's own poster.
 *
 * Several fighters were wearing a stand-in: the mantis had a velociraptor's
 * head, the bear a panda's, the rhino a bull's, the tiger a fox's. Each head
 * here is cropped from `promo/<id>-holy.webp`, redrawn about 20 degrees turned
 * by Flux 2 Klein (a dead-on face gives the shape step no depth to read),
 * shaped by Hunyuan3D-2mini and textured by projecting the drawing back on
 * (route in `public/game-studio/assets/heads/NOTICE.txt`). It hangs on
 * `mixamorig:Head`, so nothing is re-skinned, and replaces the borrowed head
 * AND the code-built crest.
 *
 * Placement is read off four renders of the finished head. `tall` is its height
 * as a fraction of the fighter's; `rise` moves it in head-heights from the top
 * of the skull, so -1 drops it exactly one head; `depth` pushes it forward the
 * same way; `turn` is degrees about the spine, since which way a model faces is
 * the modeller's choice, not a standard.
 *
 * `gated` marks a head that came out of Hunyuan3D, which may not be shown in
 * the EU, the UK or South Korea. All thirteen did, so all are gated; there a
 * fighter keeps its baked-in helmet.
 */
export interface HeadAsset {
  file: string;
  tall: number;
  rise: number;
  depth: number;
  turn: number;
  gated?: boolean;
}

export const HEADS: Record<string, HeadAsset> = {
  werewolf:  { file: "heads/werewolf.glb", tall: 0.201, rise: -0.06, depth: 0.05, turn: 0, gated: true },
  bigfoot:   { file: "heads/bigfoot.glb", tall: 0.205, rise: -0.23, depth: 0.05, turn: 0, gated: true },
  shark:     { file: "heads/shark.glb", tall: 0.195, rise: -0.10, depth: 0.05, turn: 0, gated: true },
  bear:      { file: "heads/bear.glb", tall: 0.225, rise: -0.21, depth: 0.05, turn: 0, gated: true },
  mantis:    { file: "heads/mantis.glb", tall: 0.206, rise: -0.13, depth: 0.05, turn: 0, gated: true },
  rhino:     { file: "heads/rhino.glb", tall: 0.202, rise: -0.42, depth: 0.05, turn: 0, gated: true },
  tiger:     { file: "heads/tiger.glb", tall: 0.222, rise: -0.14, depth: 0.05, turn: 0, gated: true },
  kangaroo:  { file: "heads/kangaroo.glb", tall: 0.203, rise: -0.24, depth: 0.05, turn: 0, gated: true },
  tarantula: { file: "heads/tarantula.glb", tall: 0.197, rise: -0.13, depth: 0.05, turn: 0, gated: true },
  penguin:   { file: "heads/penguin.glb", tall: 0.195, rise: -0.26, depth: 0.05, turn: 0, gated: true },
  demonbat:  { file: "heads/demonbat.glb", tall: 0.201, rise: -0.38, depth: 0.05, turn: 0, gated: true },
  gnome:     { file: "heads/gnome.glb", tall: 0.207, rise: -0.44, depth: 0.05, turn: 0, gated: true },
  jesus:     { file: "heads/jesus.glb", tall: 0.217, rise: -0.21, depth: 0.05, turn: 0, gated: true },
};

/** `file` stays relative: the loader prefixes `ASSET_ROOT` itself. */
export function headAsset(fighterId: string): HeadAsset | undefined {
  return HEADS[fighterId];
}

export function soldierAsset(fighterId: string): SoldierAsset | undefined {
  return SOLDIERS.find((c) => c.fighterId === fighterId);
}

/** Move clip names inside every moves-<body>.glb, and the game role each plays. */
export const SOLDIER_CLIPS: { clip: string; role: MoveRole }[] = [
  { clip: "idle", role: "idle" },
  { clip: "idle_aim", role: "idle" },
  { clip: "crouch_idle", role: "idle" },
  { clip: "crouch_aim", role: "idle" },
  ...(["walk", "run", "sprint", "crouch"] as const).flatMap((g) =>
    ["f", "b", "l", "r", "fl", "fr", "bl", "br"].map((d) => ({
      clip: `${g}_${d}`,
      role: (g === "walk" || g === "crouch" ? (d === "f" || d === "b" ? "walk" : "strafe") : d === "f" || d === "b" ? "run" : "strafe") as MoveRole,
    })),
  ),
  { clip: "turn_l", role: "idle" },
  { clip: "turn_r", role: "idle" },
  { clip: "jump_up", role: "jump" },
  { clip: "jump_loop", role: "fall" },
  { clip: "jump_down", role: "land" },
  { clip: "land_hard", role: "land" },
  { clip: "vault", role: "jump" },
  { clip: "climb", role: "jump" },
  { clip: "roll", role: "land" },
  { clip: "fire", role: "attack" },
  { clip: "reload", role: "attack" },
  { clip: "throw", role: "ability" },
  { clip: "hit", role: "hit" },
  { clip: "death_front", role: "death" },
  { clip: "death_back", role: "death" },
  { clip: "death_right", role: "death" },
  { clip: "death_crouch", role: "death" },
];

export function characterAsset(fighterId: string): CharacterAsset | undefined {
  return CHARACTERS.find((c) => c.fighterId === fighterId);
}

// ---- world ---------------------------------------------------------------

export interface TextureSet {
  id: string;
  title: string;
  /** Folder under textures/ holding diff.jpg, nor_gl.jpg, arm.jpg. */
  dir: string;
}

export const TEXTURES: Record<string, TextureSet> = {
  tiles: { id: "tiles", title: "Floor Tiles 06", dir: "textures/floor_tiles_06" },
  concrete: { id: "concrete", title: "Concrete Floor 02", dir: "textures/concrete_floor_02" },
  asphalt: { id: "asphalt", title: "Asphalt 02", dir: "textures/asphalt_02" },
  forest: { id: "forest", title: "Forest Ground 04", dir: "textures/forest_ground_04" },
  grass: { id: "grass", title: "Leafy Grass", dir: "textures/leafy_grass" },
  marble: { id: "marble", title: "Marble 01", dir: "textures/marble_01" },
  planks: { id: "planks", title: "Weathered Brown Planks", dir: "textures/weathered_brown_planks" },
  wood: { id: "wood", title: "Wood Floor", dir: "textures/wood_floor" },
  brick: { id: "brick", title: "Red Brick 03", dir: "textures/red_brick_03" },
  castle: { id: "castle", title: "Castle Brick 07", dir: "textures/castle_brick_07" },
  plaster: { id: "plaster", title: "Painted Plaster Wall", dir: "textures/painted_plaster_wall" },
  metal: { id: "metal", title: "Metal Plate", dir: "textures/metal_plate" },
};

export const HDRIS: Record<string, { title: string; file: string }> = {
  rooftop_night: { title: "Rooftop Night", file: "hdri/rooftop_night.hdr" },
  suburban: { title: "Suburban Parking Area", file: "hdri/suburban_parking_area.hdr" },
  sunset: { title: "The Sky Is On Fire", file: "hdri/the_sky_is_on_fire.hdr" },
  street: { title: "Urban Street 01", file: "hdri/urban_street_01.hdr" },
  bund: { title: "Shanghai Bund", file: "hdri/shanghai_bund.hdr" },
};

export interface MapLook {
  floor: keyof typeof TEXTURES;
  /** Floor texture repeats every N metres. */
  tile: number;
  wall: keyof typeof TEXTURES;
  /** Wall texture repeats every N metres (brick reads right at about 2.5). */
  wallTile: number;
  hdri: keyof typeof HDRIS;
  /** Draw the HDRI as the sky (outdoors) or close the arena with a ceiling. */
  sky: boolean;
  exposure: number;
}

export const MAP_LOOKS: Record<string, MapLook> = {
  megamart: { floor: "tiles", tile: 3, wall: "plaster", wallTile: 3, hdri: "street", sky: false, exposure: 1.35 },
  zoo: { floor: "grass", tile: 5, wall: "castle", wallTile: 3, hdri: "suburban", sky: true, exposure: 1.0 },
  paradise: { floor: "marble", tile: 4, wall: "marble", wallTile: 4, hdri: "sunset", sky: true, exposure: 1.15 },
  woods: { floor: "forest", tile: 5, wall: "planks", wallTile: 2.5, hdri: "rooftop_night", sky: true, exposure: 1.15 },
  halloween: { floor: "forest", tile: 5, wall: "planks", wallTile: 2.5, hdri: "rooftop_night", sky: true, exposure: 1.15 },
  alley: { floor: "asphalt", tile: 4, wall: "brick", wallTile: 2.5, hdri: "bund", sky: true, exposure: 1.15 },
  fort: { floor: "asphalt", tile: 5, wall: "concrete", wallTile: 2.4, hdri: "sunset", sky: true, exposure: 1.05 },
};

export function mapLook(mapId: string): MapLook {
  return MAP_LOOKS[mapId] ?? MAP_LOOKS.megamart;
}

// ---- props -------------------------------------------------------------------

/** Every prop GLB in public/game-studio/assets/props — all CC0 1.0 from poly.pizza. */
export const PROPS: { file: string; title: string; creator: string; page: string; tris: number }[] = [
  { file: "barrel.glb", title: "Barrel", creator: "Quaternius", page: "https://poly.pizza/m/MraIiFnpAY", tris: 882 },
  { file: "barrel_explosive.glb", title: "Exploding Barrel", creator: "Quaternius", page: "https://poly.pizza/m/1orHe0kCc1", tris: 516 },
  { file: "barrier_large.glb", title: "Barrier Large", creator: "Quaternius", page: "https://poly.pizza/m/gLbBiYwt7l", tris: 624 },
  { file: "bench.glb", title: "Bench", creator: "Quaternius", page: "https://poly.pizza/m/nARUaxtRHA", tris: 364 },
  { file: "bush_flowers.glb", title: "Bush with Flowers", creator: "Quaternius", page: "https://poly.pizza/m/U1ymDy8tbY", tris: 1368 },
  { file: "cage.glb", title: "Cage", creator: "iPoly3D", page: "https://poly.pizza/m/WcrsIHK2A3", tris: 612 },
  { file: "can_fridge.glb", title: "Can Fridge", creator: "Quaternius", page: "https://poly.pizza/m/8OHbykvREu", tris: 2784 },
  { file: "cart.glb", title: "Cart", creator: "Quaternius", page: "https://poly.pizza/m/l7bDe7ak6j", tris: 2659 },
  { file: "crate_wood.glb", title: "Crate", creator: "Quaternius", page: "https://poly.pizza/m/CnMGEDwg8s", tris: 324 },
  { file: "dumpster.glb", title: "Dumpster", creator: "Quaternius", page: "https://poly.pizza/m/PKsbolkZSr", tris: 302 },
  { file: "fence_metal.glb", title: "Metal Fence", creator: "Quaternius", page: "https://poly.pizza/m/qWKhREFj7H", tris: 218 },
  { file: "fence_wood.glb", title: "Fence", creator: "Quaternius", page: "https://poly.pizza/m/JfSPlkPhRD", tris: 424 },
  { file: "fridge.glb", title: "Fridge", creator: "Quaternius", page: "https://poly.pizza/m/3NYolcXB1o", tris: 1186 },
  { file: "grave.glb", title: "Grave", creator: "Kay Lousberg", page: "https://poly.pizza/m/znGrV0V80y", tris: 323 },
  { file: "gravestone.glb", title: "Gravestone", creator: "Kay Lousberg", page: "https://poly.pizza/m/lrEHKjTy29", tris: 190 },
  { file: "palm_tree.glb", title: "Palm Tree", creator: "Quaternius", page: "https://poly.pizza/m/DsrrAYmucG", tris: 3208 },
  { file: "pumpkin.glb", title: "Pumpkin", creator: "Quaternius", page: "https://poly.pizza/m/bvLvqnU1jX", tris: 644 },
  { file: "rock_large.glb", title: "Rock Large", creator: "Quaternius", page: "https://poly.pizza/m/54jZKTAt5p", tris: 222 },
  { file: "rock_medium.glb", title: "Rock Medium", creator: "Quaternius", page: "https://poly.pizza/m/s1OJ3bBzqc", tris: 342 },
  { file: "rock_moss.glb", title: "Rock Moss", creator: "Quaternius", page: "https://poly.pizza/m/Oar39tFugM", tris: 68 },
  { file: "scifi_crate.glb", title: "Scifi Crate", creator: "Quaternius", page: "https://poly.pizza/m/bPeXlVjwCH", tris: 2688 },
  { file: "scifi_wall.glb", title: "Sci Fi Wall", creator: "Dipper98", page: "https://poly.pizza/m/IsQrXS6znJ", tris: 320 },
  { file: "scifi_wall_2.glb", title: "Sci Fi Wall 2", creator: "Dipper98", page: "https://poly.pizza/m/FizMJc4GB4", tris: 100 },
  { file: "shelf_large.glb", title: "Shelf Large", creator: "Quaternius", page: "https://poly.pizza/m/3FmjkLClVE", tris: 220 },
  { file: "shelf_tall.glb", title: "Shelf Tall", creator: "Quaternius", page: "https://poly.pizza/m/TDgvIuorcX", tris: 536 },
  { file: "shelf_wall.glb", title: "Wall with Shelves", creator: "Quaternius", page: "https://poly.pizza/m/rdgWf2LkAR", tris: 424 },
  { file: "street_lamp.glb", title: "Street Light", creator: "Quaternius", page: "https://poly.pizza/m/0lxF8Dl1jU", tris: 336 },
  { file: "streetlight_2.glb", title: "Streetlight", creator: "Quaternius", page: "https://poly.pizza/m/Bq1Qj4DAre", tris: 520 },
  { file: "tree_autumn.glb", title: "Autumn Tree", creator: "Quaternius", page: "https://poly.pizza/m/2lRubrT6Na", tris: 2950 },
  { file: "tree_birch.glb", title: "Birch Tree", creator: "Quaternius", page: "https://poly.pizza/m/k6cozoNfLH", tris: 1704 },
  { file: "tree_oak.glb", title: "Tree", creator: "Quaternius", page: "https://poly.pizza/m/2paAm1ja4w", tris: 2888 },
  { file: "tree_pine.glb", title: "Pine Tree", creator: "Quaternius", page: "https://poly.pizza/m/gX8WmgkeEm", tris: 1681 },
  { file: "window_bars.glb", title: "Window Bars", creator: "Quaternius", page: "https://poly.pizza/m/mvTeQA5aBn", tris: 1220 },
];

/** Which props each map dresses itself with (the renderer loads exactly these). */
export const MAP_PROPS: Record<string, string[]> = {
  megamart: ["shelf_tall.glb", "crate_wood.glb", "cart.glb", "can_fridge.glb"],
  zoo: ["fence_metal.glb", "rock_large.glb", "rock_medium.glb", "crate_wood.glb", "tree_oak.glb", "tree_birch.glb", "bench.glb", "cage.glb"],
  paradise: ["palm_tree.glb", "bush_flowers.glb"],
  woods: ["tree_pine.glb", "tree_oak.glb", "tree_birch.glb", "rock_large.glb", "rock_moss.glb", "fence_wood.glb"],
  halloween: ["fence_wood.glb", "crate_wood.glb", "pumpkin.glb", "gravestone.glb", "grave.glb", "tree_autumn.glb", "tree_pine.glb", "street_lamp.glb"],
  alley: ["dumpster.glb", "barrel.glb", "barrel_explosive.glb", "crate_wood.glb", "streetlight_2.glb", "barrier_large.glb"],
  fort: ["crate_wood.glb", "scifi_crate.glb", "barrel.glb", "barrel_explosive.glb", "street_lamp.glb", "streetlight_2.glb"],
};

// ---- the manifest Game Studio reads ---------------------------------------

/** Pieces the renderer still builds in code — listed so nobody mistakes them for finished art. */
const PROCEDURAL: { id: string; kind: AssetEntry["kind"]; name: string; usedIn: string[]; reason: string; replaceWith: string }[] = [
  { id: "prop-cover", kind: "prop", name: "Collision cover blocks (walls, pillars, aisles)", usedIn: ["megamart", "zoo", "paradise", "woods", "halloween", "alley"], reason: "Code-built boxes skinned with each map's PBR wall material, so cover always matches the sim's collision exactly. The props above dress them; the blocks themselves stay boxes.", replaceWith: "Modular wall/aisle kit GLBs fitted to the same boxes" },
  { id: "prop-weapons", kind: "prop", name: "Rifle (held in both hands)", usedIn: ["*"], reason: "Modelled in Blender by build_fighters.py (receiver, barrel, stock, magazine, glowing side strips) and skinned to the right hand, with a muzzle bone at the tip.", replaceWith: "A modelled rifle GLB with a proper texture" },
  { id: "fx-faction", kind: "vfx", name: "Faction Vision attachments (halo, horns, ember aura)", usedIn: ["*"], reason: "Code-built glow meshes and particles.", replaceWith: "Modelled halo/horn meshes" },
];

export function gaManifest(): AssetManifest {
  // The Quaternius animals are no longer drawn whole: each one's head is cut
  // out in Blender and worn as its soldier's war-helm.
  const chars: AssetEntry[] = CHARACTERS.filter((c) => SOLDIERS.some((x) => x.fighterId === c.fighterId && x.helmFrom)).map((c) => ({
    id: `helm-${c.fighterId}`,
    kind: "character",
    name: `${c.title} — war-helm source for ${c.fighterId}`,
    required: true,
    status: "sourced",
    source: { kind: "quaternius", url: c.page, license: c.license, attribution: c.license === "CC-BY 3.0" ? `${c.title} by ${c.creator} (CC-BY 3.0) via Poly Pizza` : undefined },
    file: `${ASSET_ROOT}/${c.file}`,
    skeleton: c.skeleton,
    joints: c.joints || undefined,
    usedIn: [c.fighterId],
    notes: "Head only: cut out by bone weight in build_fighters.py and fitted over the soldier's head.",
  }));
  const soldiers: AssetEntry[] = SOLDIERS.map((c) => ({
    id: `soldier-${c.fighterId}`,
    kind: "character",
    name: `${SOLDIER_BODIES[c.body].title}${c.helmFrom ? ` + ${c.helmFrom} war-helm` : ""} → ${c.fighterId}`,
    required: true,
    status: "sourced",
    source: { kind: "mixamo", url: SOLDIER_BODIES[c.body].page, license: "Mixamo (Adobe) — royalty-free for use in games", attribution: c.helmFrom ? `Helm cut from ${c.helmFrom} by Quaternius (CC0) — assembled in Blender` : undefined },
    file: `${ASSET_ROOT}/${c.file}`,
    skeleton: "mixamorig",
    joints: 66,
    clips: SOLDIER_CLIPS.map((x) => ({ clip: x.clip, role: x.role, verified: false })),
    usedIn: [c.fighterId],
    notes: `Moves: ${SOLDIER_BODIES[c.body].moves} (Mixamo rifle packs, retargeted to this body in Blender).`,
  }));
  const tex: AssetEntry[] = Object.values(TEXTURES).map((t) => ({
    id: `tex-${t.id}`,
    kind: "texture",
    name: `${t.title} (PBR: albedo, normal, ARM)`,
    required: true,
    status: "sourced",
    source: { kind: "polyhaven", url: `https://polyhaven.com/a/${t.dir.split("/")[1]}`, license: "CC0 1.0" },
    file: `${ASSET_ROOT}/${t.dir}/`,
    usedIn: Object.entries(MAP_LOOKS).filter(([, l]) => l.floor === t.id || l.wall === t.id).map(([m]) => m),
    ...(Object.values(MAP_LOOKS).some((l) => l.floor === t.id || l.wall === t.id) ? {} : { required: false, notes: "Downloaded, not used by a map yet." }),
  }));
  const skies: AssetEntry[] = Object.entries(HDRIS).map(([id, h]) => ({
    id: `hdri-${id}`,
    kind: "hdri",
    name: h.title,
    required: true,
    status: "sourced",
    source: { kind: "polyhaven", url: `https://polyhaven.com/a/${h.file.slice(5, -4)}`, license: "CC0 1.0" },
    file: `${ASSET_ROOT}/${h.file}`,
    usedIn: Object.entries(MAP_LOOKS).filter(([, l]) => l.hdri === id).map(([m]) => m),
  }));
  const props: AssetEntry[] = PROPS.map((p) => {
    const usedIn = Object.entries(MAP_PROPS).filter(([, fs]) => fs.includes(p.file)).map(([m]) => m);
    return {
      id: `prop-${p.file.replace(".glb", "")}`,
      kind: "prop",
      name: `${p.title} (${p.tris.toLocaleString("en-US")} tris)`,
      required: usedIn.length > 0,
      status: "sourced",
      source: { kind: "library", url: p.page, license: "CC0 1.0", attribution: `${p.title} by ${p.creator} via Poly Pizza` },
      file: `${ASSET_ROOT}/props/${p.file}`,
      usedIn,
      ...(usedIn.length ? {} : { notes: "Downloaded, not placed on a map yet." }),
    };
  });
  const proc: AssetEntry[] = PROCEDURAL.map((p) => ({
    id: p.id,
    kind: p.kind,
    name: p.name,
    required: true,
    status: "placeholder",
    source: { kind: "procedural" },
    usedIn: p.usedIn,
    placeholder: { reason: p.reason, replaceWith: p.replaceWith },
  }));
  return { entries: [...soldiers, ...chars, ...tex, ...skies, ...props, ...proc] };
}

// ---- key art ---------------------------------------------------------------
//
// One poster per fighter per side, drawn on the owner's own GPU with Flux 2
// Klein (WanGP, free) by tools/game-qa/projects/gods-army/promo-art.mjs and
// shipped as WebP by its publish step. The pick screen, the roster and the
// result screen show these instead of a 3D figure on a disc.

export type PromoSize = "full" | "thumb";

/** The poster for a fighter on one side: "holy" is the angel, "fallen" the demon. */
export function promoArt(fighterId: string, side: "holy" | "fallen", size: PromoSize = "full"): string {
  return `${ASSET_ROOT}/promo/${size === "thumb" ? "thumb/" : ""}${fighterId}-${side}.webp`;
}
