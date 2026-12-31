// ---------------------------------------------------------------------------
// The VFX EDITING STYLES — 30 complete creative treatments (2026-12-27).
//
// They replaced the first eight generic presets (now `RETIRED_PRESETS` in
// presets/library.ts). A style is one record: what the viewer sees, who and
// what it suits, how it is cut, and a recipe that calls techniques by id. HOW
// an effect is made is never written here; that is vfx/techniques.ts, which any
// style can call.
//
// Each expands into a full DirectorPreset, so everything that already works
// with a preset (the director, the song's energy pass, mixing, saved projects)
// works with these unchanged. The new part rides along as `preset.vfxStyle`.
// ---------------------------------------------------------------------------

import type { FxUse } from "../direction/edl";
import { director, type Energy } from "../presets/directors";
import type { DirectorPreset, DropMove, Weighted } from "../presets/types";
import type { CompositionId, RenderingStyleId } from "../taxonomy";
import { step as s, techniquesOf, type VfxRecipe } from "./recipe";

export type StyleGroup = "hardcore" | "trap" | "drill" | "rnb" | "compositing" | "mine";
export const GROUP_NAME: Record<StyleGroup, string> = {
  hardcore: "Hardcore rap", trap: "Trap and melodic", drill: "Drill and street", rnb: "Slow R&B and dreamlike", compositing: "Overlays, transitions, compositing", mine: "My styles",
};

export type Strength = "subtle" | "medium" | "heavy" | "extreme";

/** What the style card shows, plus the recipe that makes it. */
export interface VfxStyle {
  group: StyleGroup;
  /** One sentence: exactly what is on screen. */
  sees: string;
  /** The named effects it is known for. */
  signature: string[];
  /** How it is cut. */
  editing: string;
  bestFootage: string;
  strength: Strength;
  recipe: VfxRecipe;
  /** Set on styles made from the owner's own video. */
  reference?: { file: string; title: string; seen: string[]; notSeen: string[] };
  /** "concept" = drawn to show the idea; "rendered" = made by this very recipe. */
  previewKind?: "rendered" | "concept";
}

export interface StyleRow {
  id: string; name: string; group: StyleGroup; tagline: string; sees: string;
  genres: string[]; moods: string[]; energy: Energy; strength: Strength;
  editing: string; footage: string;
  concept: string; palette: string[]; light: string; camera: string; lens?: string; set: string;
  grade: [string, number][]; accents: string[]; treatments?: string[]; post: string[]; cuts: [number, ...string[]]; drop: DropMove[]; overlays?: [string, number][];
  shoot?: string[]; look?: RenderingStyleId; mix?: Partial<Record<CompositionId, number>>; share?: number;
  recipe: Omit<VfxRecipe, "footage">;
  use: string; avoid: string;
}

/**
 * The transitions that belong to each style, picked for what the style is about:
 * a jewellery style crosses on cut glass, a street one on smoke and shutters. Every
 * list has slow ones for the quiet parts and at least one that hits.
 */
export const STYLE_JOINS: Record<string, string[]> = {
  "riot-frame": ["scan-lock", "whip-carry", "split-open", "freeze-lift", "dark-rise", "smoke-transition"],
  "out-of-frame": ["freeze-lift", "body-wipe", "crash-zoom", "fly-through", "focus-handoff", "light-reveal"],
  "chrome-havoc": ["facet-wipe", "light-sweep", "roll-over", "iris-portal", "focus-handoff", "ink-bloom"],
  "phantom-pressure": ["echo-handoff", "body-wipe", "crash-zoom", "figure-match", "dark-rise", "smoke-transition"],
  "detonation-theory": ["light-burst", "crash-zoom", "split-open", "reverse-snap", "dark-rise", "smoke-transition"],
  "signal-damage": ["datamosh", "scan-lock", "pixel-sort", "shutter-blades", "dark-rise", "echo-handoff"],
  "iced-out-illusions": ["facet-wipe", "light-sweep", "light-burst", "flare-wipe", "light-reveal", "focus-handoff"],
  "floating-assets": ["iris-portal", "fly-through", "roll-over", "mirror-turn", "focus-handoff", "light-reveal"],
  "neon-velocity": ["whip-carry", "light-burst", "crash-zoom", "flare-wipe", "roll-over", "echo-handoff", "light-reveal"],
  "clone-theory": ["echo-handoff", "body-wipe", "whip-carry", "figure-match", "mirror-turn", "focus-handoff"],
  "cashfall-cinema": ["whip-carry", "flare-wipe", "body-wipe", "light-burst", "light-reveal", "smoke-transition"],
  "wallbreak-typography": ["bevel-wipe", "crash-zoom", "split-open", "panel-shift", "dark-rise", "light-reveal"],
  "nightwatch-protocol": ["shutter-blades", "scan-lock", "frame-through", "body-wipe", "dark-rise", "smoke-transition"],
  "concrete-atmosphere": ["smoke-transition", "dark-rise", "body-wipe", "flare-wipe", "whip-carry", "light-reveal"],
  "laser-grid-lock": ["light-sweep", "scan-lock", "bevel-wipe", "light-burst", "dark-rise", "focus-handoff"],
  "streetframe-collage": ["whip-carry", "freeze-lift", "film-strip", "panel-shift", "figure-match", "focus-handoff"],
  "urban-reality-shift": ["figure-match", "split-open", "iris-portal", "fly-through", "body-wipe", "mirror-turn", "light-reveal"],
  "emberstorm": ["smoke-transition", "light-burst", "light-reveal", "flare-wipe", "whip-carry", "dark-rise"],
  "velvet-suspension": ["ink-bloom", "light-reveal", "focus-handoff", "portal-close", "iris-portal", "figure-match"],
  "liquid-reverie": ["ink-bloom", "focus-handoff", "echo-handoff", "mirror-turn", "iris-portal", "light-reveal"],
  "memory-in-motion": ["light-reveal", "iris-portal", "portal-close", "focus-handoff", "figure-match", "dark-rise", "ink-bloom"],
  "halo-drift": ["light-reveal", "flare-wipe", "focus-handoff", "light-sweep", "iris-portal", "dark-rise"],
  "frozen-in-motion": ["freeze-lift", "reverse-snap", "focus-handoff", "ink-bloom", "particle-build", "dark-rise"],
  "afterglow-film": ["film-strip", "flare-wipe", "focus-handoff", "portal-close", "light-reveal", "frame-through"],
  "scribble-warfare": ["freeze-lift", "panel-shift", "whip-carry", "film-strip", "shutter-blades", "dark-rise"],
  "dimension-type": ["fly-through", "mirror-turn", "bevel-wipe", "crash-zoom", "frame-through", "focus-handoff"],
  "prism-collision": ["facet-wipe", "light-sweep", "pixel-sort", "light-burst", "focus-handoff", "light-reveal"],
  "reality-rip": ["split-open", "iris-portal", "frame-through", "figure-match", "datamosh", "dark-rise"],
  "particle-invasion": ["particle-build", "smoke-transition", "light-reveal", "pixel-sort", "iris-portal", "dark-rise"],
  "meltdown-morph": ["ink-bloom", "figure-match", "datamosh", "mirror-turn", "focus-handoff", "smoke-transition"],
};

/**
 * What a style reaches for besides its own two transitions, so one film does not
 * repeat the same trick: slow ones for the quiet parts, layered ones for the loud.
 * The planner decides which by how loud the song is there (plan.ts).
 */
const MORE_JOINS: Record<StyleGroup, string[]> = {
  hardcore: ["collage-glitch", "silhouette-flash", "window-cascade", "figure-first", "light-transition"],
  trap: ["collage-glitch", "window-cascade", "silhouette-flash", "figure-first", "liquid-lens-bridge"],
  drill: ["collage-glitch", "silhouette-flash", "time-rip-stutter", "figure-first", "light-transition"],
  rnb: ["figure-first", "window-cascade", "light-transition", "liquid-lens-bridge", "mask-transition", "prism-transition", "particle-transition"],
  compositing: ["collage-glitch", "window-cascade", "figure-first", "silhouette-flash", "liquid-lens-bridge"],
  mine: [],
};

const wt = (ids: string[]): Weighted[] => ids.map((id, i) => ({ id, weight: Math.max(1, 4 - i) }));

export function styleFromRow(r: StyleRow): DirectorPreset {
  const recipe: VfxRecipe = { ...r.recipe, joins: [...new Set([...r.recipe.joins, ...(STYLE_JOINS[r.id] ?? []), ...MORE_JOINS[r.group]])], footage: r.footage };
  const base = director({
    id: r.id, name: r.name, tagline: r.tagline, description: r.sees, category: "genre", genres: r.genres, moods: r.moods,
    references: [{ who: "Music-video VFX editing practice", principle: `${r.concept} ${r.recipe.shotLogic}` }],
    // An effect needs about a second to be seen, so only the wildest styles chop to
    // single beats; the others hold their hook shots for half a bar or more.
    energy: r.energy, edit: { beatBursts: r.energy >= 5, jumpCuts: r.energy >= 5 ? 0.12 : 0.03 }, looks: [r.look ?? "cinematic-realism", "photoreal"],
    visual: { concept: r.concept, palette: r.palette, lighting: r.light, camera: r.camera, lens: r.lens ?? "24–50mm, natural perspective", setDesign: r.set },
    mix: r.mix ?? { performance: 6, "b-roll": 3, environment: 1 }, performanceShare: r.share ?? 0.65,
    drop: r.drop, transitions: { share: r.cuts[0], palette: wt(r.cuts.slice(1) as string[]) },
    accents: wt(r.accents), treatments: wt(r.treatments ?? []), intensity: r.strength === "subtle" ? 0.35 : r.strength === "medium" ? 0.5 : 0.65,
    overlays: (r.overlays ?? [["vignette", 0.25]]).map(([id, intensity]) => ({ id, intensity })),
    grade: r.grade.map(([id, intensity]): FxUse => ({ id, intensity })), cameraPost: wt(r.post), shoot: r.shoot ?? [],
    lyrics: { approach: r.recipe.audio }, use: [r.use], avoid: [r.avoid],
  });
  return {
    ...base, createdAt: "2026-12-27",
    vfxStyle: { group: r.group, sees: r.sees, signature: [], editing: r.editing, bestFootage: r.footage, strength: r.strength, recipe, previewKind: "rendered" },
  };
}

const NIGHT = "low-key night light with one hard practical source";

const ROWS: StyleRow[] = [
  // ===== 1. hardcore rap =======================================================
  {
    id: "riot-frame", name: "Riot Frame", group: "hardcore", tagline: "The print rips, punches back and turns red",
    sees: "The picture is ripped across on the snares, punched sideways on the kicks and printed like a photocopied flyer, with sudden red frames and freeze-frames that break into pieces.",
    genres: ["hardcore rap", "underground hip-hop", "punk rap", "rage"], moods: ["violent", "chaotic", "defiant"], energy: 5, strength: "extreme",
    editing: "Half-bar cuts in the hook, one-bar cuts in the verse, a freeze before each big hit, whips hidden in smears.",
    footage: "Close handheld performance, crowds, hands, anything with fast movement.",
    concept: "Treat every frame as a printed flyer somebody is tearing off a wall.", palette: ["#0a0a0a", "#d10f1f", "#efe9dc"], light: "hard on-camera flash", camera: "shoulder-height, close, never still", set: "alleys, basements, bare concrete",
    grade: [["bw-contrast", 0.45], ["cinematic-contrast", 0.7]], accents: ["punch-in", "freeze-frame", "flash-frame"], treatments: ["frame-skip"], post: ["camera-shake", "punch-in"], cuts: [0.2, "whip-pan", "slice"], drop: ["glitch-tear", "rapid-montage"],
    recipe: {
      objective: "Make the picture feel physically attacked by the drums.",
      steps: [
        s("frame-tear", "signature", ["hit", "drop"], 0.45, [0.7, 1]), s("distressed-print", "signature", ["high"], 0.4, [0.6, 1]), s("camera-impulse", "support", ["hit"], 0.5, [0.5, 0.95]),
        s("shatterframe-detonation", "support", ["drop"], 0.6, [0.8, 1]), s("ghostframe-stutter", "support", ["hit"], 0.2, [0.6, 0.9]), s("distressed-print", "finish", ["low"], 0.25, [0.4, 0.6]),
      ],
      joins: ["time-rip-stutter", "whip-zoom-collision"], joinShare: 0.22, maxPerShot: 2, clean: 0.25,
      shotLogic: "Tears go on the shots with the most movement; the clearest face shots stay whole so the artist is still readable.",
      subject: "The performer is never covered by a tear for longer than half a second.", environment: "The whole frame is the material: paper, ink and tape.", motion: "Snap in, no easing, hard settle.",
      audio: "Tears on snares, punches on kicks, red frames held for a beat.", broll: "Quick inserts of hands, crowd and street texture between lines.",
    },
    use: "Let two clean shots pass before the next tear", avoid: "Tearing every shot",
  },
  {
    id: "out-of-frame", name: "Out of Frame", group: "hardcore", tagline: "The artist steps out of the picture",
    sees: "The shot shrinks into a picture hanging on a wall while the performer stays full size and leans out over its edge, with the background squeezed and bulging behind them.",
    genres: ["hardcore rap", "hip-hop", "trap"], moods: ["confident", "playful", "big"], energy: 3, strength: "heavy",
    editing: "One to two bars per cut, with the cut-out arriving on the first beat of a section and held long enough to read.",
    footage: "Waist-up performance with space around the body and arms that move.",
    concept: "The frame is too small for the artist.", palette: ["#f1eee7", "#141414", "#e4572e"], light: "clean frontal key", camera: "low and wide, close to the performer", lens: "14–20mm", set: "simple backgrounds with depth",
    grade: [["cinematic-contrast", 0.5], ["high-saturation", 0.3]], accents: ["punch-in", "freeze-frame"], treatments: ["fisheye"], post: ["fisheye", "punch-in"], cuts: [0.18, "zoom-in", "push"], drop: ["performance-explode", "slowmo-snap"], shoot: ["wide-angle"],
    recipe: {
      objective: "Make the performer feel closer than the screen.",
      steps: [
        s("out-of-frame", "signature", ["section", "high"], 0.4, [0.8, 1], "performer"), s("wide-lens", "support", ["low"], 0.35, [0.35, 0.6], "performer"), s("camera-impulse", "support", ["hit"], 0.3, [0.4, 0.7]),
        s("graphic-collision", "support", ["drop"], 0.4, [0.7, 1], "performer"),
      ],
      joins: ["mask-transition", "whip-zoom-collision"], joinShare: 0.2, maxPerShot: 1, clean: 0.4,
      shotLogic: "Only shots where the cut-out scores well and the arms reach out.", subject: "The body is cut out whole and casts a shadow on the wall around the picture.", environment: "The real room becomes a framed picture; a plain wall is drawn round it.",
      motion: "The frame pulls back in a quarter second, then drifts.", audio: "Arrives on the first beat of a section.", broll: "Empty versions of the same room between performance shots.",
    },
    use: "Hold the cut-out for at least a bar", avoid: "Small people in wide shots",
  },
  {
    id: "chrome-havoc", name: "Chrome Havoc", group: "hardcore", tagline: "The room melts into liquid metal",
    sees: "Walls melt into flowing mirror metal, chrome rings and spheres circle the performer, and for a single beat the performer turns to chrome too.",
    genres: ["hardcore rap", "trap", "experimental hip-hop"], moods: ["cold", "powerful", "futuristic"], energy: 4, strength: "extreme",
    editing: "Half to one bar per cut in the hook, slower verses so the reflections can roll.",
    footage: "Posed or slow-moving performance with one strong light.",
    concept: "Everything the bass touches turns to mercury.", palette: ["#0c0d10", "#c9ced6", "#5c6b80"], light: "white strip lights on black", camera: "slow orbit, low", set: "dark studio, garage, empty hall",
    grade: [["desaturated", 0.45], ["cinematic-contrast", 0.65], ["cold", 0.35]], accents: ["punch-in", "light-burst"], treatments: ["mirror"], post: ["slow-push", "lens-distortion"], cuts: [0.24, "zoom-in", "morph-dissolve"], drop: ["scene-transform", "performance-explode"], shoot: ["orbit"],
    recipe: {
      objective: "Turn a normal location into moving metal without losing the artist.",
      steps: [
        s("liquid-chrome", "signature", ["high", "drop"], 0.45, [0.75, 1], "performer"), s("chrome-orbit-rig", "signature", ["section", "low"], 0.4, [0.7, 1], "performer"), s("chrome-body", "support", ["drop"], 0.35, [0.85, 1], "performer"),
        s("glass-ripple", "support", ["low"], 0.2, [0.5, 0.8]), s("shockwave-ring", "support", ["hit"], 0.25, [0.4, 0.7]),
      ],
      joins: ["melt-morph-transition", "reality-warp-tunnel"], joinShare: 0.25, maxPerShot: 2, clean: 0.25,
      shotLogic: "Metal rooms go on medium shots; the orbit rig needs air round the performer.", subject: "The performer stays real while the room changes, except for one beat of chrome.", environment: "Background surfaces are replaced by reflective metal that mirrors the shot.",
      motion: "Heavy and slow, like thick liquid.", audio: "Metal floods in on the bass and rings turn with the bar.", broll: "Close-ups of real metal, cars and jewellery carry the look between performance shots.",
    },
    use: "Save the chrome body for one line", avoid: "Metal over the face while lyrics matter",
  },
  {
    id: "phantom-pressure", name: "Phantom Pressure", group: "hardcore", tagline: "Too many of you for one frame",
    sees: "See-through copies of the performer pull out to both sides, stretch into streaks and lag behind every move, while hi-hats make the frames skip and overlap.",
    genres: ["hardcore rap", "dark rap", "drill"], moods: ["tense", "aggressive", "paranoid"], energy: 4, strength: "heavy",
    editing: "One-bar cuts with stutters on the hats; the copies build through the hook.",
    footage: "Full or half body with clear gestures against a darker background.",
    concept: "Pressure shown as copies that cannot keep up with the body.", palette: ["#08090c", "#7d8794", "#b3202a"], light: "hard side light, dark room", camera: "locked or slow push", set: "dark rooms and tunnels",
    grade: [["desaturated", 0.35], ["cinematic-contrast", 0.7]], accents: ["punch-in", "rgb-split"], treatments: ["motion-trail", "frame-skip"], post: ["slow-push", "camera-shake"], cuts: [0.18, "slice", "whip-pan"], drop: ["performance-explode", "glitch-tear"],
    recipe: {
      objective: "Layer one performer until the frame feels crowded.",
      steps: [
        s("phantom-afterimage", "signature", ["high", "low"], 0.55, [0.6, 1], "performer"), s("ghostframe-stutter", "signature", ["hit"], 0.35, [0.6, 1]), s("motion-echo", "support", ["high"], 0.3, [0.45, 0.8]),
        s("clone-composite", "support", ["drop", "section"], 0.35, [0.8, 1], "performer"), s("rgb-separation", "support", ["hit"], 0.2, [0.4, 0.7]),
      ],
      joins: ["time-rip-stutter", "mask-transition"], joinShare: 0.2, maxPerShot: 2, clean: 0.3,
      shotLogic: "Trails go on shots with real movement; still shots get clones instead.", subject: "Copies always sit behind the real performer.", environment: "The room darkens slightly so the copies read.",
      motion: "Copies lag by three to nine frames and stretch with speed.", audio: "Stutters on hat rolls, copies grow with the energy of the section.", broll: "Empty rooms the copies could have come from.",
    },
    use: "Let the copies build over a section", avoid: "Crowd shots",
  },
  {
    id: "detonation-theory", name: "Detonation Theory", group: "hardcore", tagline: "Every drop hits the room",
    sees: "Drops send a ring of bent air out from the performer with flying rock and dust, walls crack behind them, and smoke hangs in the room afterwards.",
    genres: ["hardcore rap", "trap", "drill", "cinematic hip-hop"], moods: ["explosive", "triumphant", "dangerous"], energy: 4, strength: "extreme",
    editing: "Long tense shots before a drop, then one-beat cuts out of the blast.",
    footage: "Strong gestures, stomps, punches, jumps; medium and wide shots with a visible wall.",
    concept: "The song has mass, and the room pays for it.", palette: ["#0d0c0b", "#c8863c", "#8d8f94"], light: "hard back light through dust", camera: "low angle, sudden pushes", set: "concrete rooms, car parks, warehouses",
    grade: [["cinematic-contrast", 0.7], ["teal-orange", 0.35]], accents: ["punch-in", "light-burst"], post: ["camera-shake", "punch-in"], cuts: [0.16, "zoom-in", "flash-white"], drop: ["performance-explode", "slowmo-snap"],
    recipe: {
      objective: "Make chosen musical hits look like physical explosions in the location.",
      steps: [
        s("shockwave-punch-in", "signature", ["drop", "hit"], 0.55, [0.7, 1]), s("environmental-destruction", "signature", ["drop", "section"], 0.5, [0.8, 1], "performer"), s("smoke-pass", "support", ["high", "low"], 0.35, [0.5, 0.9], "performer"),
        s("impact-flash-collision", "support", ["hit"], 0.25, [0.5, 0.85]), s("spark-shower", "support", ["hit"], 0.2, [0.6, 1]), s("shatterframe-detonation", "support", ["drop"], 0.3, [0.9, 1]),
      ],
      joins: ["shatter-transition", "whip-zoom-collision"], joinShare: 0.18, maxPerShot: 2, clean: 0.35,
      shotLogic: "Blasts go on the shot with the biggest action; the shots before a drop stay clean so the drop is louder.", subject: "The ring starts at the performer and bends the room, not the face.", environment: "Walls crack, chunks fall, dust and smoke stay in the room.",
      motion: "Fast out, slow settle; debris falls with real weight.", audio: "Only the strongest hits detonate, everything else is atmosphere.", broll: "Dust, concrete, engines and feet before the hit.",
    },
    use: "Go quiet before the blast", avoid: "Explosions on every kick",
  },
  {
    id: "signal-damage", name: "Signal Damage", group: "hardcore", tagline: "The tape is dying",
    sees: "Analog tape faults roll through the shot: horizontal tearing, colour slipping out of register, scanlines, static bursts and frames that drop out.",
    genres: ["underground hip-hop", "dark rap", "experimental hip-hop"], moods: ["broken", "paranoid", "raw"], energy: 4, strength: "heavy",
    editing: "One-bar cuts, bursts of skipped frames, faults that peak just before a cut.",
    footage: "Anything, and best on dark or phone footage.",
    concept: "The broadcast is losing the fight.", palette: ["#0b0d0f", "#2de2c4", "#e0245e"], light: "monitor glow and street light", camera: "handheld", set: "bedrooms, corridors, parking lots",
    grade: [["analog-video", 0.6], ["desaturated", 0.25]], accents: ["rgb-split", "glitch"], treatments: ["glitch"], post: ["handheld-drift", "camera-shake"], cuts: [0.3, "glitch-cut", "slice"], drop: ["glitch-tear", "rapid-montage"], overlays: [["scanlines", 0.4]],
    recipe: {
      objective: "Damage the recording, not the person.",
      steps: [
        s("signal-corruption", "signature", ["high", "low"], 0.5, [0.5, 1]), s("rgb-separation", "signature", ["hit"], 0.4, [0.5, 0.95]), s("frame-skip", "support", ["any"], 0.25, [0.5, 0.9]),
        s("ghostframe-stutter", "support", ["hit"], 0.25, [0.6, 0.9]), s("night-surveillance", "support", ["section"], 0.12, [0.8, 1]),
      ],
      joins: ["time-rip-stutter"], joinShare: 0.25, maxPerShot: 2, clean: 0.35,
      shotLogic: "Damage comes in bursts with clean picture between them.", subject: "The face is readable at least two thirds of the time.", environment: "The whole signal is affected.", motion: "Sudden, uneven, never looping.",
      audio: "Faults follow snares and gaps in the vocal.", broll: "Screens, wires, empty corridors.",
    },
    use: "Give it clean seconds", avoid: "Constant glitch",
  },
  // ===== 2. trap / melodic =====================================================
  {
    id: "iced-out-illusions", name: "Iced Out Illusions", group: "trap", tagline: "Every stone catches the light",
    sees: "Star glints snap on chains, watches and teeth and move with them, a blue streak slides across the lens, and cut gems hang in the air around the artist.",
    genres: ["trap", "luxury rap", "melodic rap"], moods: ["rich", "confident", "glossy"], energy: 3, strength: "medium",
    editing: "One to two bars per cut, jewellery details cut in on the lines about them.",
    footage: "Jewellery and watch close-ups, performance with visible chains, cars with chrome.",
    concept: "Light is the most expensive thing in the frame.", palette: ["#0b0f18", "#bfe3ff", "#f4d58d"], light: "small hard sources that make stones flare", camera: "slow slides and push-ins on details", lens: "50–100mm", set: "dark, clean, reflective",
    grade: [["cold", 0.3], ["bloom", 0.35], ["cinematic-contrast", 0.5]], accents: ["light-burst", "punch-in"], post: ["slow-push"], cuts: [0.2, "light-leak-in", "zoom-in"], drop: ["light-burst", "slowmo-snap"], mix: { performance: 5, luxury: 4, "b-roll": 2 },
    recipe: {
      objective: "Find what really shines in the shot and make it unmissable.",
      steps: [
        s("jewelry-sparkle", "signature", ["any"], 0.8, [0.75, 1]), s("lens-sweep", "signature", ["section", "high"], 0.35, [0.5, 0.9]), s("floating-objects", "support", ["drop", "high"], 0.25, [0.7, 1], "performer", { set: "stones" }),
        s("prism-dispersion", "support", ["hit"], 0.15, [0.45, 0.7]),
      ],
      joins: ["prism-transition", "light-transition"], joinShare: 0.2, maxPerShot: 2, clean: 0.2,
      shotLogic: "Close-ups and shots with hard highlights come first.", subject: "Glints stay on the jewellery and off the lit skin.", environment: "Only practical lights and reflective surfaces are touched.", motion: "Glints snap in two frames and fade in eight.",
      audio: "Glints on the hats, the streak on a new section.", broll: "Jewellery, watch and car details wherever the lyrics name them.",
    },
    use: "One hero glint per shot", avoid: "Sparkles on skin",
  },
  {
    id: "floating-assets", name: "Floating Assets", group: "trap", tagline: "Your things orbit you",
    sees: "Solid gems, stars, crowns, hearts and rings hang around the performer at different depths, turning slowly, some behind the shoulders and some soft in front of the lens.",
    genres: ["melodic rap", "trap", "pop-rap"], moods: ["playful", "weightless", "bright"], energy: 3, strength: "medium",
    editing: "One to two bars per cut, the objects arriving one by one with the beat.",
    footage: "Half-body performance with a calm camera and free space beside the artist.",
    concept: "What they own has its own gravity.", palette: ["#171226", "#ffcf5c", "#ff5da2", "#9ad8ff"], light: "soft key with coloured edges", camera: "slow push", set: "plain studio, sky, simple rooms",
    grade: [["high-saturation", 0.4], ["bloom", 0.3]], accents: ["punch-in"], post: ["slow-push"], cuts: [0.2, "push", "zoom-in"], drop: ["scene-transform", "slowmo-snap"],
    recipe: {
      objective: "Put solid objects into the shot that belong to its light and space.",
      steps: [
        s("floating-objects", "signature", ["high", "low"], 0.5, [0.7, 1], "performer"), s("chrome-orbit-rig", "signature", ["drop"], 0.5, [0.8, 1], "performer", { material: "gold" }), s("scene-locked-type", "support", ["section"], 0.3, [0.9, 1], "any", { text: "$title" }),
        s("lens-sweep", "support", ["high"], 0.2, [0.4, 0.7]),
      ],
      joins: ["mask-transition", "prism-transition"], joinShare: 0.18, maxPerShot: 2, clean: 0.3,
      shotLogic: "Calm shots first: objects need a readable camera.", subject: "Objects pass behind and in front of the body, never across the face.", environment: "Shadows and reflections come from the shot itself.", motion: "Slow turning, slight bob, quick arrival.",
      audio: "Objects pop in on the beat and turn with the bar.", broll: "The real accessories, filmed close.",
    },
    use: "Five to nine objects", avoid: "Filling the frame",
  },
  {
    id: "neon-velocity", name: "Neon Velocity", group: "trap", tagline: "Movement leaves light behind",
    sees: "A glowing outline follows the performer and streams away as coloured light every time they move, with whip-fast joins between shots.",
    genres: ["trap", "melodic rap", "rage"], moods: ["fast", "electric", "night"], energy: 4, strength: "heavy",
    editing: "Half to one bar per cut, whips on the way in and out of hooks.",
    footage: "Night performance, dance, cars, fast arms.",
    concept: "Speed you can see.", palette: ["#07060f", "#ff2bd6", "#28e0ff"], light: "dark with coloured practicals", camera: "tracking and orbiting", set: "night streets, tunnels, arcades",
    grade: [["neon", 0.5], ["cinematic-contrast", 0.45]], accents: ["punch-in", "rgb-split"], treatments: ["motion-trail"], post: ["slow-push", "dutch-tilt"], cuts: [0.32, "whip-pan", "swish-pan"], drop: ["performance-explode", "rapid-montage"], shoot: ["orbit"],
    recipe: {
      objective: "Turn real movement into light.",
      steps: [
        s("neon-trails", "signature", ["high", "low"], 0.55, [0.65, 1], "performer"), s("motion-echo", "support", ["high"], 0.25, [0.4, 0.7]), s("lens-sweep", "support", ["section"], 0.3, [0.5, 0.8], "any", { color: "#28a0ff" }),
        s("camera-impulse", "support", ["hit"], 0.25, [0.4, 0.7]),
      ],
      joins: ["whip-zoom-collision", "reality-warp-tunnel"], joinShare: 0.35, maxPerShot: 2, clean: 0.3,
      shotLogic: "The most movement gets the strongest trail.", subject: "The outline is glued to the body; the face stays natural.", environment: "Coloured light spills on the room.", motion: "Trails drift away from the movement and curl.",
      audio: "Trail strength follows the energy of the section.", broll: "Night driving, signs and wet roads.",
    },
    use: "Dark backgrounds", avoid: "Daylight",
  },
  {
    id: "clone-theory", name: "Clone Theory", group: "trap", tagline: "Trade bars with yourself",
    sees: "Two or three versions of the artist stand in the same room at different distances, each caught in a different moment of the take.",
    genres: ["trap", "hip-hop", "melodic rap"], moods: ["clever", "confident", "surreal"], energy: 3, strength: "medium",
    editing: "Two-bar holds so the audience can count them, quick cuts between groups.",
    footage: "A steady camera, one performer, room on both sides.",
    concept: "One artist is the whole crew.", palette: ["#12151b", "#d9c6a5", "#4a6fa5"], light: "even light that lets copies match", camera: "tripod or slow push", set: "rooms with depth",
    grade: [["cinematic-contrast", 0.45]], accents: ["punch-in", "freeze-frame"], post: ["slow-push"], cuts: [0.15, "push", "whip-pan"], drop: ["performance-explode", "hard-hold"],
    recipe: {
      objective: "Several believable copies of one person in one place.",
      steps: [
        s("clone-composite", "signature", ["high", "section", "low"], 0.6, [0.85, 1], "performer"), s("phantom-afterimage", "support", ["hit"], 0.25, [0.5, 0.8], "performer"), s("time-freeze", "support", ["drop"], 0.35, [0.7, 1], "performer"),
      ],
      joins: ["mask-transition", "whip-zoom-collision"], joinShare: 0.15, maxPerShot: 1, clean: 0.35,
      shotLogic: "Steady shots with free space beside the performer.", subject: "Every copy is a real moment of the take, sized for its distance and placed in front or behind.", environment: "Contact shadows and matched light keep them in the room.", motion: "Copies keep moving, out of step with each other.",
      audio: "A new copy on ad-libs and doubled lines.", broll: "Empty shots of the same room for the reveal.",
    },
    use: "Hold long enough to count them", avoid: "Shaky footage",
  },
  {
    id: "cashfall-cinema", name: "Cashfall Cinema", group: "trap", tagline: "It is raining money, and it has weight",
    sees: "Paper money tumbles through the scene, tiny behind the performer and huge and soft past the lens, bending and catching the light as it falls.",
    genres: ["trap", "luxury rap", "strip-club rap"], moods: ["rich", "celebratory", "cinematic"], energy: 3, strength: "heavy",
    editing: "One-bar cuts that slow down in the hook so the money can fall.",
    footage: "Performance in a room or street with depth, tables, cars.",
    concept: "Money as weather.", palette: ["#0f130f", "#9dbf8e", "#e6c26a"], light: "warm key, dark background", camera: "slow push or low angle", set: "clubs, garages, dining rooms",
    grade: [["warm", 0.35], ["cinematic-contrast", 0.55]], accents: ["punch-in", "light-burst"], post: ["slow-push", "punch-in"], cuts: [0.16, "zoom-in", "whip-pan"], drop: ["slowmo-snap", "light-burst"], mix: { performance: 5, luxury: 3, lifestyle: 2 },
    recipe: {
      objective: "A believable shower of paper with foreground and background.",
      steps: [
        s("cash-fall", "signature", ["high", "drop"], 0.6, [0.7, 1]), s("weather-dust", "support", ["low"], 0.3, [0.4, 0.7]), s("lens-sweep", "support", ["section"], 0.25, [0.4, 0.7], "any", { color: "#ffb14a" }),
        s("jewelry-sparkle", "support", ["low"], 0.3, [0.6, 0.9]),
      ],
      joins: ["particle-transition", "whip-zoom-collision"], joinShare: 0.15, maxPerShot: 2, clean: 0.3,
      shotLogic: "Hooks and wide shots carry the money; verses stay cleaner.", subject: "Far notes pass behind the body, near ones in front and out of focus.", environment: "Notes take the colour and level of the room's light.", motion: "Flutter, tumble and slide, with weight.",
      audio: "The fall starts on the hook's downbeat.", broll: "Counting, hands, tables, car details.",
    },
    use: "Start the fall on the hook", avoid: "Money in every shot",
  },
  {
    id: "wallbreak-typography", name: "Wallbreak Typography", group: "trap", tagline: "The hook comes through the wall",
    sees: "The wall behind the artist cracks open and huge solid letters push out into the room, staying behind their body and turning in perspective.",
    genres: ["trap", "hip-hop", "pop-rap"], moods: ["loud", "bold", "graphic"], energy: 3, strength: "extreme",
    editing: "The key word breaks through on the hook, then quick clean cuts.",
    footage: "Performer in front of a wall, camera steady or drifting.",
    concept: "The lyric is a physical object.", palette: ["#121212", "#f03a17", "#f4f1ea"], light: "side light that shapes the letters", camera: "steady, slight push", set: "plain walls, brick, concrete",
    grade: [["cinematic-contrast", 0.55], ["high-saturation", 0.35]], accents: ["punch-in", "camera-shake"], post: ["punch-in", "slow-push"], cuts: [0.15, "zoom-in", "slice"], drop: ["performance-explode", "hard-hold"],
    recipe: {
      objective: "Make one word feel like masonry.",
      steps: [
        s("wallbreak-type", "signature", ["drop", "section"], 0.75, [0.9, 1], "performer", { text: "$hook" }), s("scene-locked-type", "signature", ["high"], 0.3, [0.9, 1], "any", { text: "$title" }), s("debris-burst", "support", ["drop"], 0.4, [0.6, 0.9]),
        s("camera-impulse", "support", ["hit"], 0.25, [0.4, 0.7]),
      ],
      joins: ["shatter-transition"], joinShare: 0.12, maxPerShot: 2, clean: 0.4,
      shotLogic: "Steady shots with a wall; sky and moving cars get standing letters instead.", subject: "Letters stay behind the body, so the artist covers part of the word.", environment: "Cracks and falling pieces are fixed to the wall.", motion: "Out in half a second, then a slow turn.",
      audio: "The word lands on the first beat of the hook.", broll: "Close textures of the same wall.",
    },
    use: "One word, big", avoid: "Whole sentences",
  },
  // ===== 3. drill / street =====================================================
  {
    id: "nightwatch-protocol", name: "Nightwatch Protocol", group: "drill", tagline: "Somebody is watching",
    sees: "The footage becomes surveillance: grainy green night vision, a sudden heat-camera view where the performer glows, and a box that follows them with their position.",
    genres: ["drill", "dark rap", "grime"], moods: ["watched", "cold", "tense"], energy: 4, strength: "heavy",
    editing: "One-bar cuts between cameras, choppy frames, clean shots for the hardest lines.",
    footage: "Night streets, stairwells, groups, high angles.",
    concept: "The video is evidence.", palette: ["#04110a", "#57f08a", "#ff7a1a"], light: "whatever the street gives", camera: "high static angles and long lenses", lens: "85–200mm", set: "estates, car parks, stairwells",
    grade: [["desaturated", 0.4], ["cold", 0.3]], accents: ["punch-in", "glitch"], treatments: ["frame-skip"], post: ["handheld-drift", "punch-in"], cuts: [0.2, "glitch-cut", "slice"], drop: ["glitch-tear", "rapid-montage"], overlays: [["scanlines", 0.25]],
    recipe: {
      objective: "Make the audience feel like the operator.",
      steps: [
        s("night-surveillance", "signature", ["low", "high"], 0.4, [0.85, 1]), s("thermal-camera", "signature", ["drop", "hit"], 0.3, [0.85, 1], "performer"), s("telemetry-hud", "signature", ["any"], 0.3, [0.7, 1], "performer"),
        s("frame-skip", "support", ["any"], 0.25, [0.5, 0.8]), s("signal-corruption", "support", ["section"], 0.25, [0.4, 0.7]),
      ],
      joins: ["time-rip-stutter"], joinShare: 0.15, maxPerShot: 2, clean: 0.3,
      shotLogic: "Wide and high shots become cameras; close-ups stay natural.", subject: "The box follows the tracked outline and shows measured numbers.", environment: "The room goes cold in the heat view.", motion: "Stepped, mechanical.",
      audio: "Camera switches on the snare.", broll: "Doors, cars, corridors, cameras.",
    },
    use: "Switch cameras on snares", avoid: "Green for a whole minute",
  },
  {
    id: "concrete-atmosphere", name: "Concrete Atmosphere", group: "drill", tagline: "Smoke you could walk through",
    sees: "Smoke rolls along the ground behind and in front of the performer, and beams from the real street lights cut through it around their body.",
    genres: ["drill", "cinematic hip-hop", "dark rap"], moods: ["heavy", "cinematic", "cold"], energy: 2, strength: "medium",
    editing: "Two- to four-bar shots that let the air move.",
    footage: "Street, tunnel, stairwell, back-lit performance, wide shots.",
    concept: "The air is a character.", palette: ["#0c1013", "#8ea0a8", "#e2a04a"], light: "hard back light and sodium street lamps", camera: "slow walk or push", set: "tunnels, underpasses, estates",
    grade: [["teal-orange", 0.35], ["cinematic-contrast", 0.5]], accents: ["slow-push"], post: ["slow-push", "handheld-drift"], cuts: [0.15, "dip-black", "dissolve"], drop: ["hard-hold", "slowmo-snap"],
    recipe: {
      objective: "Give a flat location depth and weather.",
      steps: [
        s("smoke-pass", "signature", ["any"], 0.6, [0.6, 1], "performer"), s("light-shafts", "signature", ["high", "section"], 0.45, [0.6, 1]), s("fog-pass", "support", ["low"], 0.5, [0.4, 0.65], "empty"), s("weather-dust", "support", ["low"], 0.25, [0.5, 0.8]),
        s("weather-rain", "support", ["section"], 0.15, [0.6, 0.9], "wide"),
      ],
      joins: ["particle-transition"], joinShare: 0.1, maxPerShot: 2, clean: 0.25,
      shotLogic: "Back-lit and wide shots get the most air; close-ups get the least.", subject: "Smoke is split by the body: thick behind, thin in front.", environment: "Beams start at lights that are really in the shot.", motion: "Slow curling drift.",
      audio: "Density rises with the section, never with single beats.", broll: "Street lamps, vents, puddles, towers.",
    },
    use: "Back light", avoid: "Fog on close faces",
  },
  {
    id: "laser-grid-lock", name: "Laser Grid Lock", group: "drill", tagline: "Beams that stop on the body",
    sees: "Red laser beams sweep in from outside the frame, pass behind and in front of the performer, and draw a grid that bends across their body.",
    genres: ["drill", "trap", "rage"], moods: ["locked-in", "tense", "technical"], energy: 4, strength: "heavy",
    editing: "One-bar cuts, beams changing direction on the snare.",
    footage: "Dark rooms, single performer, smoke in the air if possible.",
    concept: "A security system learns the artist's shape.", palette: ["#0a0507", "#ff1f2d", "#8a9299"], light: "near dark", camera: "steady, frontal", set: "empty dark rooms, corridors",
    grade: [["cinematic-contrast", 0.65], ["desaturated", 0.3]], accents: ["punch-in", "strobe"], post: ["punch-in", "slow-push"], cuts: [0.18, "slice", "zoom-in"], drop: ["light-burst", "performance-explode"],
    recipe: {
      objective: "Show the body by scanning it.",
      steps: [
        s("laser-grid", "signature", ["high", "low"], 0.55, [0.65, 1], "performer"), s("telemetry-hud", "support", ["section"], 0.35, [0.6, 0.9], "performer"), s("smoke-pass", "support", ["low"], 0.3, [0.4, 0.7], "performer"), s("rgb-separation", "support", ["hit"], 0.15, [0.35, 0.6]),
      ],
      joins: ["prism-transition", "time-rip-stutter"], joinShare: 0.15, maxPerShot: 2, clean: 0.3,
      shotLogic: "Dark shots first; bright ones stay clean.", subject: "The grid is shifted by the shading of the body, so it wraps.", environment: "Beams light the haze and the room dims.", motion: "Smooth sweeps that lock.",
      audio: "Beams swing on bars and lock on snares.", broll: "Doors, keypads, corridors, engines.",
    },
    use: "Keep the room dark", avoid: "Daylight",
  },
  {
    id: "streetframe-collage", name: "Streetframe Collage", group: "drill", tagline: "Cut out, taped up, on the beat",
    sees: "The artist is cut out with scissors and stacked over torn paper and halftone next to two freeze-frames of themselves that change on the beat, with marker scribbles on top.",
    genres: ["drill", "underground hip-hop", "boom bap", "grime"], moods: ["editorial", "raw", "playful"], energy: 3, strength: "heavy",
    editing: "Collage shots every few cuts, freeze-frames swapping every beat, plain street shots between.",
    footage: "Performance with clear poses, street locations.",
    concept: "A fanzine that moves.", palette: ["#e6dcc8", "#d6201f", "#1d1d1f", "#f6b21b"], light: "flat daylight or flash", camera: "frontal, readable poses", set: "streets, shutters, courts",
    grade: [["cinematic-contrast", 0.5], ["film-emulation", 0.35]], accents: ["freeze-frame", "punch-in"], treatments: ["frame-skip"], post: ["punch-in", "handheld-drift"], cuts: [0.14, "slice", "push"], drop: ["rapid-montage", "hard-hold"], overlays: [["film-grain", 0.3]],
    recipe: {
      objective: "Turn performance into moving print.",
      steps: [
        s("cutout-collage", "signature", ["high", "section", "low"], 0.45, [0.95, 1], "performer"), s("frame-tear", "support", ["hit"], 0.25, [0.7, 0.95]), s("kinetic-graffiti", "support", ["high"], 0.3, [0.7, 1], "performer"), s("scribble-marks", "support", ["low"], 0.25, [0.6, 0.9], "empty"),
        s("distressed-print", "support", ["low"], 0.2, [0.45, 0.7]),
      ],
      joins: ["collage-glitch", "dimensional-opening", "whip-zoom-collision"], joinShare: 0.3, maxPerShot: 1, clean: 0.35,
      shotLogic: "The clearest cut-outs become collages, with two normal shots between them.", subject: "One live cut-out, two frozen ones, white scissor edges and shadows.", environment: "The real location is photocopied into halftone behind them.", motion: "Stop-motion snap on the frozen layers, normal speed on the live one.",
      audio: "Freeze-frames swap on every beat.", broll: "Signs, shutters, shoes and hands as paper scraps.",
    },
    use: "Mix with untouched street shots", avoid: "Collage on every cut",
  },
  {
    id: "urban-reality-shift", name: "Urban Reality Shift", group: "drill", tagline: "Same artist, different city",
    sees: "Behind the performer the location is swapped for a neon megacity or a concrete maze, with the light on their body matched to it.",
    genres: ["cinematic hip-hop", "drill", "trap"], moods: ["epic", "uncanny", "cinematic"], energy: 2, strength: "heavy",
    editing: "Two-bar shots; the place changes on section lines, not on beats.",
    footage: "Waist-up performance with a steady camera and a background that is not cropped by hair or smoke.",
    concept: "The city is edited, the artist is not.", palette: ["#0b1020", "#ff4fa3", "#35c9ff"], light: "side light that can belong to two places", camera: "steady or slow drift", set: "rooftops, streets, open walls",
    grade: [["teal-orange", 0.4], ["cinematic-contrast", 0.45]], accents: ["punch-in"], post: ["slow-push"], cuts: [0.2, "zoom-in", "dissolve"], drop: ["scene-transform", "hard-hold"], shoot: ["environment-transform"],
    recipe: {
      objective: "Change where we are without cutting away from the artist.",
      steps: [
        s("world-replacement", "signature", ["drop", "high"], 0.5, [0.95, 1], "performer", { plate: "$city" }), s("scene-locked-type", "support", ["section"], 0.3, [0.8, 1], "wide", { text: "$title" }), s("smoke-pass", "support", ["low"], 0.25, [0.4, 0.7], "performer"),
        s("weather-rain", "support", ["high"], 0.2, [0.5, 0.8]),
      ],
      joins: ["mask-transition", "dimensional-opening"], joinShare: 0.22, maxPerShot: 2, clean: 0.3,
      shotLogic: "Only steady shots with a clean cut-out change place; feet on the floor stay in the real one.", subject: "Colour, contrast and edge light are matched to the new place.", environment: "The new place moves with the camera's drift.", motion: "Slow; the world changes, the camera does not flinch.",
      audio: "A new place on a new section.", broll: "Real skyline and street shots to sell the jump.",
    },
    use: "Change place on section lines", avoid: "Visible feet",
  },
  {
    id: "emberstorm", name: "Emberstorm", group: "drill", tagline: "The air is burning",
    sees: "Glowing embers stream past at every distance, ribbons of fire circle the performer behind and in front, and warm light flickers on their skin through smoke.",
    genres: ["drill", "hardcore rap", "cinematic hip-hop"], moods: ["dangerous", "epic", "hot"], energy: 3, strength: "heavy",
    editing: "One- to two-bar shots, fire arriving in the hook.",
    footage: "Night or dark performance, slow motion, wide shots.",
    concept: "Something behind the camera is on fire.", palette: ["#0d0805", "#ff7a18", "#ffd27a"], light: "warm low light, dark background", camera: "slow push, low", set: "yards, rooftops, ruins",
    grade: [["warm", 0.4], ["cinematic-contrast", 0.6]], accents: ["light-burst", "punch-in"], post: ["slow-push", "camera-shake"], cuts: [0.16, "film-burn", "zoom-in"], drop: ["light-burst", "slowmo-snap"],
    recipe: {
      objective: "Put fire in the location, not on top of the video.",
      steps: [
        s("ember-pass", "signature", ["any"], 0.6, [0.6, 1]), s("fireline-orbit", "signature", ["drop", "high"], 0.4, [0.65, 1], "performer"), s("smoke-pass", "support", ["low"], 0.35, [0.5, 0.8], "performer"), s("spark-shower", "support", ["hit"], 0.25, [0.6, 1]),
        s("world-replacement", "support", ["drop"], 0.15, [0.95, 1], "performer", { plate: "ember-ruins" }),
      ],
      joins: ["light-transition", "particle-transition"], joinShare: 0.18, maxPerShot: 2, clean: 0.25,
      shotLogic: "Dark shots carry fire; bright ones only embers.", subject: "Fire passes behind the back and round the front, and lights the skin.", environment: "Embers ride the camera and hide behind the body.", motion: "Rising, curling, wind from one side.",
      audio: "Ember count follows the energy; fire ribbons only in hooks.", broll: "Lighters, burners, exhausts, smoke.",
    },
    use: "Fire in the hook only", avoid: "White studios",
  },
  // ===== 4. slow R&B / dreamlike ===============================================
  {
    id: "velvet-suspension", name: "Velvet Suspension", group: "rnb", tagline: "Silk with no gravity",
    sees: "Lengths of silk float and fold around the performer, passing behind them and low in front, while glowing specks hang almost still in the air.",
    genres: ["slow r&b", "atmospheric r&b", "neo soul"], moods: ["tender", "weightless", "intimate"], energy: 1, strength: "subtle",
    editing: "Four- to eight-bar shots at reduced speed, long dissolves.",
    footage: "Slow performance, soft light, half-body and close shots.",
    concept: "The room holds its breath.", palette: ["#1b1016", "#d8a3b5", "#f3e2d6"], light: "one soft warm source", camera: "very slow push", lens: "50–85mm", set: "bedrooms, studios, drapes",
    grade: [["warm", 0.3], ["halation", 0.35]], accents: ["slow-push"], treatments: ["frame-blend"], post: ["slow-push"], cuts: [0.45, "dissolve", "blur-through"], drop: ["hard-hold", "scene-transform"],
    recipe: {
      objective: "Movement so slow it feels like touch.",
      steps: [
        s("silk-drift", "signature", ["any"], 0.5, [0.6, 1], "performer"), s("suspended-motes", "signature", ["any"], 0.5, [0.5, 0.9]), s("halo-bloom", "support", ["high"], 0.3, [0.4, 0.7], "performer"), s("motion-echo", "support", ["high"], 0.2, [0.3, 0.45]),
      ],
      joins: ["liquid-lens-bridge", "light-transition"], joinShare: 0.4, maxPerShot: 2, clean: 0.25,
      shotLogic: "The calmest shots and closest faces.", subject: "Silk never crosses the face.", environment: "Fabric takes the colour of the room's light.", motion: "Half-speed footage, folds that take four seconds.",
      audio: "Follows phrases, ignores single beats.", broll: "Hands, sheets, curtains, candlelight.",
    },
    use: "Hold shots for whole phrases", avoid: "Beat cutting",
  },
  {
    id: "liquid-reverie", name: "Liquid Reverie", group: "rnb", tagline: "The room turns to slow water",
    sees: "Everything around the performer bends and ripples like slow water with light moving on it, panes of ribbed glass slide in from the edges, and shots surface out of each other.",
    genres: ["atmospheric r&b", "slow r&b", "dream pop"], moods: ["dreamy", "sensual", "lost"], energy: 1, strength: "medium",
    editing: "Four-bar shots at reduced speed, joined by a crossing wave.",
    footage: "Slow performance, water, reflections, coloured light.",
    concept: "A memory seen through water.", palette: ["#0c1626", "#6fb7d6", "#d7b7e8"], light: "soft coloured light with highlights to bend", camera: "floating", set: "pools, bathrooms, windows, rain",
    grade: [["cold", 0.25], ["bloom", 0.35]], accents: ["slow-push"], treatments: ["frame-blend", "mirror"], post: ["slow-push"], cuts: [0.5, "blur-through", "morph-dissolve"], drop: ["scene-transform", "hard-hold"], shoot: ["environment-transform"],
    recipe: {
      objective: "Dissolve the location, keep the person.",
      steps: [
        s("liquid-refraction", "signature", ["any"], 0.6, [0.55, 1]), s("glass-ripple", "signature", ["low", "section"], 0.3, [0.5, 0.85]), s("suspended-water", "support", ["high"], 0.3, [0.5, 0.85]), s("environment-melt", "support", ["section"], 0.12, [0.5, 0.7], "performer"),
      ],
      joins: ["liquid-lens-bridge", "melt-morph-transition"], joinShare: 0.55, maxPerShot: 1, clean: 0.25,
      shotLogic: "Shots with lights and texture bend best; faces are kept sharp.", subject: "The performer is held out of the distortion.", environment: "The whole room refracts, each colour slightly differently.", motion: "One wave every few seconds.",
      audio: "Waves cross on phrase lines.", broll: "Water, glass, rain on windows, reflections.",
    },
    use: "Transitions on phrase lines", avoid: "Bending the face",
  },
  {
    id: "memory-in-motion", name: "Memory in Motion", group: "rnb", tagline: "Another night plays inside you",
    sees: "Another shot plays inside the performer's outline while the room around them fades pale, with a soft ghost of them drifting to one side.",
    genres: ["slow r&b", "melodic rap", "soul"], moods: ["longing", "nostalgic", "sad"], energy: 1, strength: "medium",
    editing: "Long shots that overlap; the present and the memory trade places by section.",
    footage: "Still profiles and close shots, plus any B-roll that means something.",
    concept: "What they are thinking is visible.", palette: ["#e9dfd2", "#3b3440", "#a76b5a"], light: "soft window light", camera: "still", lens: "50–85mm", set: "windows, cars, beds, empty rooms",
    grade: [["film-emulation", 0.4], ["warm", 0.25]], accents: ["slow-push"], treatments: ["frame-blend"], post: ["slow-push"], cuts: [0.55, "dissolve", "light-leak-in"], drop: ["scene-transform", "hard-hold"], mix: { performance: 4, narrative: 3, "b-roll": 3 }, share: 0.5,
    recipe: {
      objective: "Show the past and the present in one picture.",
      steps: [
        s("double-exposure", "signature", ["any"], 0.5, [0.6, 1], "performer"), s("phantom-afterimage", "signature", ["high"], 0.3, [0.35, 0.6], "performer"), s("soft-exposure", "support", ["any"], 0.5, [0.35, 0.6], "empty"), s("analog-finish", "finish", ["any"], 0.7, [0.35, 0.55]),
      ],
      joins: ["light-transition", "melt-morph-transition"], joinShare: 0.5, maxPerShot: 1, clean: 0.3,
      shotLogic: "Profiles and calm close-ups hold a picture best.", subject: "The outline is the window for the second shot.", environment: "The present fades pale so the memory reads.", motion: "Slow drift between the layers.",
      audio: "Memories open on phrase lines and close on the last word.", broll: "The footage inside the outline: places, hands, the other person.",
    },
    use: "Choose the inner shot for its meaning", avoid: "Two busy pictures",
  },
  {
    id: "halo-drift", name: "Halo Drift", group: "rnb", tagline: "Light that waits behind you",
    sees: "A thin ring of light hangs behind the performer's head, highlights bloom softly, and a long amber streak slides slowly across the lens.",
    genres: ["atmospheric r&b", "slow r&b", "gospel rap"], moods: ["sacred", "warm", "calm"], energy: 1, strength: "subtle",
    editing: "Four-bar shots, slow pushes, dissolves through light.",
    footage: "Portraits, back light, night interiors with lamps.",
    concept: "Treat the singer like a painting of a saint.", palette: ["#120d0a", "#ffd9a0", "#a9c4ff"], light: "back light and small practical lamps", camera: "slow push", lens: "anamorphic feel", set: "dark interiors with lamps",
    grade: [["bloom", 0.45], ["warm", 0.3], ["halation", 0.3]], accents: ["light-burst"], post: ["slow-push"], cuts: [0.45, "light-leak-in", "dissolve"], drop: ["light-burst", "hard-hold"],
    recipe: {
      objective: "One patient light effect that belongs to the person.",
      steps: [
        s("halo-bloom", "signature", ["any"], 0.55, [0.55, 0.9], "performer"), s("lens-sweep", "signature", ["high", "section"], 0.4, [0.45, 0.8], "any", { color: "#ffb45e" }), s("light-shafts", "support", ["low"], 0.35, [0.4, 0.7]), s("suspended-motes", "support", ["low"], 0.3, [0.35, 0.6]),
      ],
      joins: ["light-transition"], joinShare: 0.4, maxPerShot: 2, clean: 0.3,
      shotLogic: "Portraits get the ring; wide shots get the streak.", subject: "The ring sits behind the head and follows it slowly.", environment: "Streaks and beams start at lights in the shot.", motion: "Drifts, never snaps.",
      audio: "Light swells with held notes.", broll: "Lamps, candles, headlights, windows.",
    },
    use: "One light idea per shot", avoid: "Flares with no source",
  },
  {
    id: "frozen-in-motion", name: "Frozen in Motion", group: "rnb", tagline: "Time stops, the camera does not",
    sees: "Water drops hang in the air, each holding the room upside down, specks float almost still, and now and then the performer stops completely before moving on.",
    genres: ["slow r&b", "atmospheric r&b", "cinematic hip-hop"], moods: ["still", "awed", "delicate"], energy: 1, strength: "medium",
    editing: "Four-bar shots at half speed with one true freeze per section.",
    footage: "Slow motion, rain, turning heads, smooth camera moves.",
    concept: "The second before something happens.", palette: ["#0b1118", "#b9d8e6", "#e7cfa8"], light: "back light that catches water", camera: "smooth slide", lens: "50–100mm", set: "rain, showers, night windows",
    grade: [["cold", 0.3], ["cinematic-contrast", 0.35]], accents: ["freeze-frame"], treatments: ["frame-blend"], post: ["slow-push"], cuts: [0.35, "dissolve", "dip-black"], drop: ["hard-hold", "slowmo-snap"],
    recipe: {
      objective: "An almost still world with depth.",
      steps: [
        s("suspended-water", "signature", ["any"], 0.55, [0.6, 1]), s("time-freeze", "signature", ["section", "drop"], 0.45, [0.7, 1], "performer"), s("suspended-motes", "support", ["any"], 0.4, [0.5, 0.8]), s("gravity-defiance", "support", ["drop"], 0.2, [0.6, 0.85], "performer"),
      ],
      joins: ["liquid-lens-bridge"], joinShare: 0.3, maxPerShot: 2, clean: 0.25,
      shotLogic: "Slow, smooth shots; never lip-synced lines for the freeze.", subject: "Drops never hang over the face.", environment: "Every drop shows the real room.", motion: "Everything moves at a tenth of its speed, the camera at full speed.",
      audio: "The freeze lands on a rest in the music.", broll: "Water, breath, falling objects.",
    },
    use: "One freeze per section", avoid: "Freezing a sung line",
  },
  {
    id: "afterglow-film", name: "Afterglow Film", group: "rnb", tagline: "A reel somebody kept",
    sees: "Warm film grain, red glow round the lights and orange light leaking in from one edge at the end of a phrase.",
    genres: ["slow r&b", "soul", "lo-fi hip-hop"], moods: ["nostalgic", "warm", "intimate"], energy: 1, strength: "subtle",
    editing: "Two- to four-bar shots with film burns between memories.",
    footage: "Golden hour, home footage, close intimate shots.",
    concept: "It was shot on the last roll.", palette: ["#2a1710", "#f2a65a", "#f6e3c5"], light: "low sun and tungsten lamps", camera: "gentle handheld", set: "homes, cars, beaches at dusk",
    grade: [["film-emulation", 0.5], ["warm", 0.4], ["halation", 0.35]], accents: ["slow-push"], post: ["handheld-drift", "slow-push"], cuts: [0.35, "film-burn", "light-leak-in"], drop: ["light-burst", "hard-hold"], overlays: [["light-leak", 0.3], ["vignette", 0.3]],
    recipe: {
      objective: "A finish that feels like a kept print.",
      steps: [
        s("analog-finish", "signature", ["any"], 0.85, [0.5, 0.85]), s("film-burn-wash", "signature", ["section", "high"], 0.35, [0.45, 0.8]), s("weather-dust", "support", ["low"], 0.25, [0.35, 0.6]), s("halo-bloom", "support", ["high"], 0.15, [0.3, 0.5], "performer"),
      ],
      joins: ["light-transition"], joinShare: 0.35, maxPerShot: 2, clean: 0.1,
      shotLogic: "The finish covers the film; burns only at the ends of phrases.", subject: "Skin stays natural under the grain.", environment: "Lights in the shot get a red glow.", motion: "A slight weave, slow leaks.",
      audio: "Burns on phrase ends.", broll: "Home details, sky, roads, hands.",
    },
    use: "Leave the picture mostly alone", avoid: "Burns on every cut",
  },
  // ===== 5. overlays / transitions / compositing ===============================
  {
    id: "scribble-warfare", name: "Scribble Warfare", group: "compositing", tagline: "Marker on the lens",
    sees: "Hand-drawn marker lines race round the performer: a jittering outline, a crown, arrows, crossed circles and rays that redraw themselves on the beat.",
    genres: ["underground hip-hop", "trap", "punk rap", "pop-rap"], moods: ["cheeky", "energetic", "handmade"], energy: 4, strength: "heavy",
    editing: "Half to one bar per cut, drawings added on punchlines.",
    footage: "Performance with clear shapes and plain backgrounds.",
    concept: "The editor cannot stop drawing on it.", palette: ["#101010", "#ffd91f", "#f5f3ee"], light: "flash or flat light", camera: "frontal, close", set: "walls, courts, studios",
    grade: [["cinematic-contrast", 0.5]], accents: ["punch-in", "freeze-frame"], treatments: ["frame-skip"], post: ["punch-in", "handheld-drift"], cuts: [0.18, "slice", "swish-pan"], drop: ["rapid-montage", "performance-explode"],
    recipe: {
      objective: "Comment on the performance by hand.",
      steps: [
        s("kinetic-graffiti", "signature", ["high", "hit", "low"], 0.55, [0.75, 1], "performer"), s("scribble-marks", "signature", ["any"], 0.35, [0.6, 0.9]), s("graphic-collision", "support", ["drop"], 0.35, [0.7, 1], "performer"), s("frame-tear", "support", ["hit"], 0.12, [0.6, 0.85]),
      ],
      joins: ["whip-zoom-collision", "dimensional-opening"], joinShare: 0.18, maxPerShot: 1, clean: 0.35,
      shotLogic: "Clear outlines and plain walls first.", subject: "Lines follow the tracked outline; the crown rides the head.", environment: "Rays go behind the body.", motion: "Redrawn every third frame, like flipbook ink.",
      audio: "Each mark draws on with a beat.", broll: "Shoes, cars and props with arrows and circles.",
    },
    use: "Draw on the punchline", avoid: "Covering the mouth",
  },
  {
    id: "dimension-type", name: "Dimension Type", group: "compositing", tagline: "Letters you could walk behind",
    sees: "Huge chrome letters stand in the room behind the performer, reflect the shot, and stay where they are while the camera moves.",
    genres: ["cinematic hip-hop", "trap", "r&b"], moods: ["premium", "bold", "clean"], energy: 2, strength: "medium",
    editing: "Two-bar shots, one word per section.",
    footage: "Steady or slowly moving shots with open space above or beside the performer.",
    concept: "Typography as architecture.", palette: ["#0e1014", "#cfd6df", "#d7a64a"], light: "one side light", camera: "slow drift that proves the depth", set: "large rooms, streets, skylines",
    grade: [["cinematic-contrast", 0.45]], accents: ["slow-push", "punch-in"], post: ["slow-push"], cuts: [0.15, "push", "dissolve"], drop: ["hard-hold", "scene-transform"],
    recipe: {
      objective: "Type that obeys the camera.",
      steps: [
        s("scene-locked-type", "signature", ["section", "high"], 0.6, [0.95, 1], "any", { text: "$title" }), s("light-shafts", "support", ["low"], 0.3, [0.4, 0.7]), s("smoke-pass", "support", ["low"], 0.25, [0.35, 0.6], "performer"), s("lens-sweep", "support", ["high"], 0.25, [0.4, 0.7]),
      ],
      joins: ["mask-transition", "reality-warp-tunnel"], joinShare: 0.15, maxPerShot: 2, clean: 0.35,
      shotLogic: "Steady shots; establishing shots get the place or title.", subject: "The performer covers part of the word.", environment: "Letters mirror the room and cast a soft shadow.", motion: "Slow turn, no bounce.",
      audio: "A new word on a new section.", broll: "Skylines and streets for standing titles.",
    },
    use: "One word per section", avoid: "Subtitles in 3D",
  },
  {
    id: "prism-collision", name: "Prism Collision", group: "compositing", tagline: "White light comes apart",
    sees: "Edges split into red, green and blue, a rainbow band crosses the frame, and shots pass through each other one colour at a time.",
    genres: ["melodic rap", "psychedelic hip-hop", "alt r&b"], moods: ["euphoric", "trippy", "bright"], energy: 3, strength: "heavy",
    editing: "One-bar cuts, colour-split joins into hooks.",
    footage: "Bright highlights, coloured light, performance on dark backgrounds.",
    concept: "A prism held in front of the lens.", palette: ["#0a0a12", "#ff4d6d", "#4dffb8", "#5a7bff"], light: "hard points of light", camera: "slow orbit", set: "dark rooms with practicals, stages",
    grade: [["high-saturation", 0.4], ["bloom", 0.3]], accents: ["rgb-split", "light-burst"], treatments: ["kaleidoscope"], post: ["slow-push", "lens-distortion"], cuts: [0.32, "blur-through", "zoom-in"], drop: ["light-burst", "scene-transform"],
    recipe: {
      objective: "Split the light, keep the person whole.",
      steps: [
        s("prism-dispersion", "signature", ["high", "low"], 0.5, [0.6, 1]), s("rgb-separation", "signature", ["hit"], 0.3, [0.4, 0.8]), s("lens-sweep", "support", ["section"], 0.35, [0.5, 0.8]), s("glass-ripple", "support", ["low"], 0.25, [0.5, 0.8]),
      ],
      joins: ["prism-transition", "liquid-lens-bridge"], joinShare: 0.38, maxPerShot: 2, clean: 0.3,
      shotLogic: "Shots with highlights split best.", subject: "The body stays sharp in the middle of the split.", environment: "Room edges and lights carry the spectrum.", motion: "The split turns slowly and snaps on hits.",
      audio: "Snaps on snares, drifts on pads.", broll: "Glass, chrome, screens, wet streets.",
    },
    use: "Dark shots with bright points", avoid: "Pastel flat light",
  },
  {
    id: "reality-rip", name: "Reality Rip", group: "compositing", tagline: "There is another video behind this one",
    sees: "The air behind the performer tears open with curled, lit edges and shows another of your shots or another world, and some cuts rip the whole picture in half.",
    genres: ["cinematic hip-hop", "trap", "experimental hip-hop"], moods: ["shocking", "surreal", "epic"], energy: 3, strength: "extreme",
    editing: "One- to two-bar shots, tears opening before the cut they lead to.",
    footage: "At least two different locations or looks.",
    concept: "The video has a layer under it.", palette: ["#0c0a14", "#f2ede4", "#7c5cff"], light: "contrasting looks between shots", camera: "steady", set: "two worlds that do not match",
    grade: [["cinematic-contrast", 0.5]], accents: ["punch-in", "camera-shake"], post: ["slow-push", "punch-in"], cuts: [0.3, "slice", "zoom-in"], drop: ["scene-transform", "glitch-tear"], shoot: ["environment-transform"],
    recipe: {
      objective: "Open one shot onto another inside the picture.",
      steps: [
        s("reality-tear", "signature", ["section", "high", "drop"], 0.5, [0.75, 1]), s("debris-burst", "support", ["drop"], 0.3, [0.5, 0.8]), s("world-replacement", "support", ["drop"], 0.2, [0.95, 1], "performer", { plate: "other-world" }), s("shockwave-ring", "support", ["hit"], 0.2, [0.4, 0.7]),
      ],
      joins: ["dimensional-opening", "mask-transition"], joinShare: 0.4, maxPerShot: 1, clean: 0.35,
      shotLogic: "The shot after the cut is the one seen through the tear.", subject: "The performer stands in front of the opening.", environment: "Light and picture bend towards the edge.", motion: "Bursts open, breathes, snaps shut.",
      audio: "Opens in the bar before a new section.", broll: "The other world: a second location or time of day.",
    },
    use: "Show where the next section goes", avoid: "Tears to a similar shot",
  },
  {
    id: "particle-invasion", name: "Particle Invasion", group: "compositing", tagline: "The shot is made of dust",
    sees: "Embers, snow, petals or confetti move past at many depths, and shots blow away as grains of themselves to uncover the next one.",
    genres: ["cinematic hip-hop", "melodic rap", "atmospheric r&b"], moods: ["epic", "airy", "changing"], energy: 2, strength: "medium",
    editing: "Two-bar shots joined by particles.",
    footage: "Any, and best with a clear performer and a moving camera.",
    concept: "Everything is on its way to becoming air.", palette: ["#101318", "#e7dccb", "#ff9b54"], light: "back light that catches particles", camera: "moving slowly", set: "open spaces, halls",
    grade: [["cinematic-contrast", 0.4], ["bloom", 0.25]], accents: ["light-burst", "slow-push"], post: ["slow-push", "handheld-drift"], cuts: [0.3, "blur-through", "dissolve"], drop: ["scene-transform", "slowmo-snap"],
    recipe: {
      objective: "Depth you can see between the lens and the wall.",
      steps: [
        s("ember-pass", "signature", ["high"], 0.4, [0.55, 0.95]), s("weather-snow", "signature", ["low"], 0.3, [0.5, 0.9]), s("weather-petals", "support", ["low"], 0.2, [0.5, 0.9]), s("weather-confetti", "support", ["drop"], 0.4, [0.7, 1]), s("suspended-motes", "support", ["any"], 0.3, [0.5, 0.8]),
        s("gravity-defiance", "support", ["section"], 0.15, [0.6, 0.9], "performer"),
      ],
      joins: ["particle-transition", "light-transition"], joinShare: 0.4, maxPerShot: 1, clean: 0.25,
      shotLogic: "One kind of particle per scene, never mixed in one shot.", subject: "Far grains pass behind the body.", environment: "Particles ride the camera and take the shot's light.", motion: "One wind direction per scene.",
      audio: "Density follows the energy curve.", broll: "Dust in light, breath, falling leaves.",
    },
    use: "One weather per scene", avoid: "Mixing particles in one shot",
  },
  {
    id: "meltdown-morph", name: "Meltdown Morph", group: "compositing", tagline: "The world runs like wax",
    sees: "Walls, lights and objects stretch and drip downwards around the performer, then the melting picture flows into the shape of the next shot.",
    genres: ["psychedelic hip-hop", "alt r&b", "dark rap"], moods: ["trippy", "uneasy", "fluid"], energy: 2, strength: "heavy",
    editing: "Two-bar shots that melt at the end and pour into the next.",
    footage: "Strong vertical shapes, neon, windows, similar framings back to back.",
    concept: "Heat you cannot see.", palette: ["#140b1c", "#ff6f59", "#54e0c7"], light: "coloured practicals", camera: "steady", set: "corridors, stores, neon rooms",
    grade: [["high-saturation", 0.35], ["cinematic-contrast", 0.45]], accents: ["slow-push"], treatments: ["feedback"], post: ["slow-push", "lens-distortion"], cuts: [0.45, "morph-dissolve", "blur-through"], drop: ["scene-transform", "hard-hold"], shoot: ["environment-transform"],
    recipe: {
      objective: "Make the location unstable and the cut invisible.",
      steps: [
        s("environment-melt", "signature", ["high", "section", "low"], 0.5, [0.6, 1], "performer"), s("liquid-refraction", "signature", ["low"], 0.35, [0.5, 0.8]), s("liquid-chrome", "support", ["drop"], 0.25, [0.75, 1], "performer"), s("motion-echo", "support", ["high"], 0.2, [0.35, 0.6]),
      ],
      joins: ["melt-morph-transition", "liquid-lens-bridge"], joinShare: 0.6, maxPerShot: 1, clean: 0.2,
      shotLogic: "Shots that share a shape sit next to each other so they can morph.", subject: "The performer stays whole; faces are never melted.", environment: "Objects and walls drip, stretch and pour.", motion: "Starts still, melts faster to the end of the shot.",
      audio: "Melts through the last half of a phrase.", broll: "Candles, neon, liquids, reflections.",
    },
    use: "Pair similar framings", avoid: "Melting people",
  },
];

/** The 30, in the order of the owner's brief. */
export const VFX_STYLES: DirectorPreset[] = ROWS.map(styleFromRow).map((p) => {
  const v = p.vfxStyle!;
  const names = techniquesOf(v.recipe).filter((x) => v.recipe.steps.some((q) => q.technique === x.id && q.role === "signature")).map((x) => x.name);
  return { ...p, vfxStyle: { ...v, signature: names } };
});

export const vfxStyleById = (id: string): DirectorPreset | undefined => VFX_STYLES.find((p) => p.id === id);
