// ---------------------------------------------------------------------------
// God's Army — Game Studio's first project, and the proof that the pipeline
// works on a real client game. Everything here is built from the client's
// own brief (references.md, verbatim) and the frames of his three reference
// clips (shots.json). The asset manifest is not written here: it is derived
// from the game's own asset registry, so the two can never disagree.
// ---------------------------------------------------------------------------

import { chooseEngine } from "../../engine";
import { emptyBlueprint } from "../../project";
import type { GameProject, Reference, Shot } from "../../types";
import { ROSTER } from "@/lib/gods-army/roster";
import { MAPS } from "@/lib/gods-army/maps";
import { gaManifest } from "@/lib/gods-army/assets";
import shots from "./shots.json";

const AT = "2026-12-10T14:03:45.000Z";

const CLIPS: { id: string; url: string; title: string; summary: string; mechanics: string[] }[] = [
  {
    id: "ref-1",
    url: "https://www.tiktok.com/t/ZPNWB76kX/",
    title: "Clip 1 — Control mode, snowy base (19 s)",
    summary:
      "Deploy screen (5 mech cards, destroyed ones red with an X, hex spawn map) → Deploying ring → spawn in a blue protection bubble in a bright snowy sci-fi base → walk to a capture beacon → cover behind a ramp → blue hexagonal shield wall → both arms fire flame/laser streams; smoke and debris on hits.",
    mechanics: ["Squad deploy with spawn pick", "Spawn protection bubble", "Capture beacons A–E", "Shield-wall ability", "Twin-arm fire"],
  },
  {
    id: "ref-2",
    url: "https://www.tiktok.com/t/ZT5YWMSvc/",
    title: "Clip 2 — Team deathmatch, best of 3 (114 s)",
    summary:
      "Dark red/white industrial interior. Spawn capsule, walk the corridor, electric aura ability, lock-on ring with distance and floating damage numbers (24.4k), RELOADING tag, REVENGE / DOUBLE KILL / KILLING SPREE / HUMILIATION callouts, ELIMINATED BY band + emote wheel, killer card, spectate, Deploying in 3, redeploy with destroyed mechs crossed out, ROUND WON 1–0 with best-of-3 pips, round 2 on GROUND ZERO, golden dome shield, red skull on a kill.",
    mechanics: ["Soft lock-on with distance + IN RANGE", "Per-arm ammo and reload", "Death → killer card → redeploy next squad member", "Best-of-3 rounds", "Dome shield ability", "Kill callouts"],
  },
  {
    id: "ref-3",
    url: "https://www.tiktok.com/t/ZT5Y7DybP/",
    title: "Clip 3 — Win 2–0 and the MVP podium (67 s)",
    summary:
      "Purple aura ability and energy trail, IN RANGE tag, GHOST (2 kills from behind) callout, kill with a 48.7k damage number, death and round-2 redeploy, VICTORY over ROUND WON 2–0, held post-match frame, MVP walk-out in a hangar and a three-mech podium (2nd left, MVP centre, 3rd right).",
    mechanics: ["Kill callouts incl. GHOST", "Victory → MVP walk-out → podium"],
  },
];

type ShotJson = { videos: { id: string; shots: Shot[] }[] };

function clipRefs(): Reference[] {
  const data = shots as unknown as ShotJson;
  return CLIPS.map((c) => {
    const s = data.videos.find((v) => v.id === c.id)?.shots ?? [];
    return {
      id: c.id,
      kind: "video",
      role: "gameplay",
      title: c.title,
      url: c.url,
      localPath: `tools/game-qa/projects/gods-army/refs/${c.id}.mp4`,
      addedAt: AT,
      analysis: {
        // Read frame by frame by Claude Code on 2026-12-10. The first build's
        // video-analyzer calls all failed (TikTok links, YouTube-only tool),
        // so this is the first real analysis these clips ever had.
        source: "claude-code",
        at: "2026-12-10T17:00:00.000Z",
        summary: c.summary,
        shots: s,
        characters: ["Player mech, third person from behind", "Enemy mechs with red nameplates and health bars"],
        environment: ["Bright snowy sci-fi base: white panels, copper beams, ice", "Dark space-station interior: red/white armour plates, teal glass, glowing strips, DANGER / ZONE 03 signs"],
        camera: "Third person, directly behind, 1.2–1.5 mech heights up, pitched slightly down; mech bottom-centre, ~25% of screen width; crosshair at centre just above its head; wide FOV.",
        hud: ["Top-centre team bar: ally pips, timer, enemy pips, score", "Top-left minimap", "Top-right kill feed", "Bottom-left move stick + boost chevron", "Right column: ability ring with seconds, fire button, empty slot, squad, chat", "Bottom-centre portrait + health bar with the number", "Per-arm ammo counters beside the mech"],
        mechanics: c.mechanics,
      },
    };
  });
}

function references(): Reference[] {
  return [
    {
      id: "brief",
      kind: "text",
      role: "brief",
      title: "Willie's brief (verbatim)",
      localPath: "src/lib/game-studio/projects/gods-army/references.md",
      text: "God's Army (Son of the Highest): an online multiplayer animal battle arena like Mech Arena. Characters look angelic/holy to their own team and demonic to the other team. Customisable animals, no levelling. Modes: Free For All, Team Up Adventure, 3v3 & 4v4, Offer You Can't Refuse. Plot Twist on a tie, feet on defeat, custom music, Walmart intercom ('clean up in aisle X'), Jesus seen as Satan by the other side, the name puns and kill-feed phrases. Full text: references.md.",
      addedAt: AT,
    },
    ...clipRefs(),
  ];
}

export function godsArmySeed(): GameProject {
  const bp = emptyBlueprint(AT, "seed");

  bp.design = {
    concept:
      "Mech Arena's squad shooter loop with animals instead of robots — and one mechanic nothing else has: every fighter is drawn from the viewer's side, holy to its own team and demonic to the other.",
    mechanics: [
      { id: "move", name: "Heavy third-person walk", how: "Camera-relative movement with weight: accelerate, turn into the move, never instant.", fromShot: "ref-1@4", check: "moved" },
      { id: "jump", name: "Boost jump", how: "The chevron button beside the stick (Space): a short powered hop over low cover, with a landing thump.", fromShot: "ref-1@9", check: "jumped" },
      { id: "fire", name: "Twin weapons, one trigger", how: "Both shoulder weapons fire together; each has its own ammo count beside the fighter and reloads on its own arc.", fromShot: "ref-2@40", check: "fired" },
      { id: "reload", name: "Reload", how: "Empty arms reload automatically; RELOADING shows by the crosshair.", fromShot: "ref-2@46", check: "reloaded" },
      { id: "lock", name: "Soft lock-on", how: "The nearest enemy in the crosshair cone gets corner brackets, its distance in metres and IN RANGE when it can be hit.", fromShot: "ref-2@13", check: "locked" },
      { id: "ability", name: "One ability per fighter", how: "Ability button with a cooldown ring counting the seconds down; shields, auras, dashes, time-slow.", fromShot: "ref-2@86", check: "ability" },
      { id: "squad", name: "Five-fighter squad, one life each", how: "A round is fought with a squad of five; a fighter that dies is crossed out and you deploy the next one, choosing a spawn hex.", fromShot: "ref-2@32", check: "redeployed" },
      { id: "rounds", name: "Best of three rounds", how: "A round ends on the clock or when a side runs out of fighters; ROUND WON banner with pips; three-podium at the end.", fromShot: "ref-2@53", check: "round-ended" },
      { id: "spawn", name: "Spawn protection", how: "A glass capsule around a fresh spawn for two seconds.", fromShot: "ref-2@1", check: "spawn-shield" },
      { id: "faction", name: "Faction Vision", how: "Allies render holy (ivory, gold, halo, light), enemies render demonic (obsidian, crimson, horns, burning eyes). Jesus is Satan to the other side.", check: "faction-vision" },
      { id: "bots", name: "Bots that fight", how: "Every empty seat is a bot that moves, takes cover, and deals damage.", check: "bots-damage" },
      { id: "feed", name: "Kill feed and callouts", how: "Kill feed top right with Willie's phrases; DOUBLE KILL / KILLING SPREE / HUMILIATION / REVENGE / GHOST callouts centre screen.", fromShot: "ref-2@18", check: "killfeed" },
    ],
    controls: [
      { action: "Move", keyboard: "W A S D", touch: "Left stick", gamepad: "Left stick" },
      { action: "Look", keyboard: "Mouse drag / arrow keys", touch: "Drag the right side", gamepad: "Right stick" },
      { action: "Fire", keyboard: "Left mouse (hold)", touch: "Fire button (auto-fire on lock)", gamepad: "RT" },
      { action: "Boost jump", keyboard: "Space", touch: "Chevron beside the stick", gamepad: "A" },
      { action: "Ability", keyboard: "E", touch: "Ability ring", gamepad: "RB" },
      { action: "Scoreboard", keyboard: "Tab", touch: "Score chip", gamepad: "Back" },
    ],
    objectives: [
      "Team deathmatch: most eliminations when the clock runs out, or wipe the enemy squad.",
      "Free For All: first to the score limit.",
      "Offer You Can't Refuse: one life, last side standing.",
      "Win two rounds of three.",
    ],
    interactions: [
      "Cover blocks shots and sight lines.",
      "Shots knock products, crates and debris around (cosmetic physics).",
      "MegaMart intercom calls the aisle where someone died.",
    ],
    sequence: [
      "Lobby → mode + map → Deploy: pick a fighter from the squad and a spawn hex → Deploying ring",
      "Spawn in a protection capsule → fight → eliminations feed callouts",
      "Death → ELIMINATED BY band → killer card → Deploying in 3 → pick the next fighter",
      "Round ends → ROUND WON banner → next round on the same squad (fighters restored)",
      "Match ends → VICTORY / DEFEAT (feet) / PLOT TWIST → MVP walk-out → podium",
    ],
  };

  bp.visual = {
    artDirection:
      "Stylised realism in the Mech Arena register: chunky readable silhouettes, physically based materials, strong rim light, saturated faction colour against grounded environments. Holy = ivory, gold, warm light, halos and feathered light; demonic = obsidian, crimson, ember glow, horns.",
    characters: ROSTER.map((f) => ({
      id: f.id,
      name: f.name,
      brief: f.blurb,
      silhouette: `${f.build.stance === "quad" ? "Four-legged" : "Upright"} ${f.name.toLowerCase()}, ${f.build.bulk >= 1.3 ? "heavy" : f.build.bulk <= 0.8 ? "small and quick" : "mid-weight"}, with twin shoulder weapons`,
      face: "Readable at 20 m: bright eyes (gold for allies, burning for enemies).",
      wardrobe: f.id === "jesus" ? "White robe, golden sash, hair white as wool, eyes like fire, two-edged sword (Revelation 1:13–16). Fallen: Satan — crimson skin, black robe, horns." : "Faction armour plates over the shoulders carrying the weapon mount.",
      palette: [f.holy.coat, f.holy.trim, f.holy.glow, f.fallen.coat, f.fallen.trim, f.fallen.glow],
      model: `char-${f.id}`,
      accessories: ["twin shoulder weapons", "halo (holy)", "horns (fallen)", "ember aura (fallen)"],
      variants: [
        { id: "holy", look: `${f.name}: ivory and gold, halo, warm rim light` },
        { id: "fallen", look: `${f.fallenName ?? f.name}: obsidian and crimson, horns, burning eyes` },
      ],
    })),
    environments: MAPS.map((m) => ({
      id: m.id,
      name: m.name,
      brief: m.tagline,
      layout: `${m.size} m square, ${m.blocks.length} cover pieces; corridors 3–5 fighters wide, cover 1–2 fighters tall`,
      materials: [],
      lighting: m.time === "day" ? "Daylight HDRI + sun shadows" : m.time === "night" ? "Night HDRI, practical lamps, rim lights" : "Dim interior: ceiling panels, emissive signage, one shadow-casting key",
      atmosphere: "Height fog, dust motes, light shafts where it fits",
      props: [],
      gimmick: m.gimmickLine,
    })),
    camera: {
      kind: "third-person",
      back: 6.4,
      height: 3.0,
      side: 0,
      fov: 68,
      notes: "Directly behind (no shoulder offset); fighter bottom-centre at ~25% of screen width; crosshair at centre above its head; wider lens on a portrait phone.",
    },
    lighting: "One shadow-casting key, an HDRI for reflections and fill, emissive practicals with bloom, faction rim lights on fighters.",
    materials: ["Poly Haven CC0 PBR sets per map (albedo, normal, ARM)", "Glossy painted panels for props", "Emissive signage"],
    postFx: ["ACES tone mapping", "Bloom on emissives", "FXAA", "SSAO (high quality)", "Subtle vignette and grain", "Hit chromatic aberration"],
  };

  bp.animation = {
    rigs: [
      { id: "quaternius-quadruped", body: "quadruped", skeleton: "quaternius-quadruped" },
      { id: "quaternius-humanoid", body: "humanoid", skeleton: "quaternius-humanoid" },
      { id: "quaternius-creature", body: "custom", skeleton: "quaternius-creature" },
    ],
    moves: [
      { role: "idle", for: ["*"], how: "Breathing idle, weight on the back legs", required: true, source: "model" },
      { role: "walk", for: ["*"], how: "Heavy walk, speed-matched to the sim so feet do not slide", required: true, source: "model" },
      { role: "run", for: ["*"], how: "Gallop / run blended in above 70% speed", required: true, source: "model" },
      { role: "jump", for: ["*"], how: "Boost hop: crouch, launch, tuck, land", required: false, source: "model" },
      { role: "attack", for: ["*"], how: "Ability wind-up (bite, swipe, stomp, roar)", required: false, source: "model" },
      { role: "hit", for: ["*"], how: "Flinch on heavy hits", required: false, source: "model" },
      { role: "death", for: ["*"], how: "Collapse, then a faction burst (light for allies, embers for enemies)", required: true, source: "model" },
    ],
    transitions: [
      { from: "*", to: "walk", blend: 0.18 },
      { from: "walk", to: "run", blend: 0.25 },
      { from: "*", to: "idle", blend: 0.3 },
      { from: "*", to: "death", blend: 0.12 },
      { from: "*", to: "jump", blend: 0.08 },
    ],
    advanced: [
      "Mixamo: humanoid rigs only (auto-rigger is biped-only) — for Jesus, Bigfoot, Gnome when a clip is missing.",
      "MotionBricks: see the asset pipeline notes for what was verified.",
      "Procedural layers: lean into turns, recoil on fire, look-at toward the locked target.",
    ],
  };

  bp.technical = {
    physics: "Deterministic 60 Hz fixed-step sim owns movement, collision and damage; Havok only for cosmetic debris.",
    collisions: "Axis-aligned cover blocks shared by sim, camera and bots; camera pulls in on cover.",
    navigation: "Bots steer by line of sight with stuck detection and slide-along-cover; no navmesh needed at these map sizes.",
    sceneStructure: [
      "src/lib/gods-army — pure rules (engine, bots, roster, maps, modes, squad, net)",
      "src/components/gods-army/babylon — renderer (world, fighters, fx, rig)",
      "src/components/gods-army — React UI (deploy, HUD, results, panels)",
      "public/game-studio/assets — shared asset library",
    ],
    engine: chooseEngine({
      browser: true,
      dimension: "3d",
      skeletal: true,
      characters: 8,
      photoreal: false,
      metahuman: false,
      physics: "character",
      splats: false,
      multiplayer: true,
      nativeStores: false,
      xr: false,
      shaderArt: false,
      existing: "three",
    }),
    performance: { targetFps: 60, maxDrawCalls: 450, maxTriangles: 1_200_000, maxLoadSeconds: 8, device: "RTX 3050 laptop and a recent phone" },
    multiplayer: "Supabase Realtime rooms, host-authoritative snapshots; bots fill empty seats.",
  };

  bp.assets = gaManifest();
  bp.version = 1;

  return {
    id: "gods-army",
    title: "God's Army",
    createdAt: AT,
    updatedAt: AT,
    origin: "seed",
    mode: "creative",
    forWhom: "Willie",
    playUrl: "/apps/gods-army",
    previews: [
      { label: "Play", url: "/apps/gods-army", what: "The game from its front door — deploy screen, squad, lobby." },
      { label: "Quick match", url: "/apps/gods-army?play=bear&map=megamart&mode=t3v3", what: "Straight into a 3v3 on MegaMart as the Bear." },
      { label: "Holy roster", url: "/apps/gods-army?lineup=holy", what: "All 13 fighters as your own side sees them." },
      { label: "Fallen roster", url: "/apps/gods-army?lineup=fallen", what: "All 13 fighters as the enemy sees them." },
      { label: "The Alley", url: "/apps/gods-army?play=tiger&map=alley&mode=t3v3", what: "A night map: brick, neon trims, flicker." },
      { label: "Halloween", url: "/apps/gods-army?play=jesus&map=halloween&mode=t3v3", what: "Graveyard map with the Son of the Highest." },
    ],
    code: { page: "src/app/apps/gods-army", components: "src/components/gods-army", lib: "src/lib/gods-army" },
    references: references(),
    blueprint: bp,
    runs: [],
    qa: [],
    issues: [],
    versions: [{ id: "v1", at: "2026-12-10T16:40:00.000Z", label: "First playable (procedural, three.js)", commit: "checkpoint/gods-army-v1", url: "/apps/gods-army", notes: "Blocky procedural fighters; built from the brief alone — the reference clips were never analysed." }],
    requests: [
      { at: AT, from: "claude-code", text: "Build God's Army for Willie from his brief and three gameplay clips." },
      { at: "2026-12-10T18:00:00.000Z", from: "claude-code", text: "Rebuild it: real rigged characters, real environments, the gameplay in the clips — and use it to prove the Game Studio pipeline." },
    ],
  };
}
