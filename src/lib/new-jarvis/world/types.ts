// ---------------------------------------------------------------------------
// The agent's world — what a scene IS, as data.
//
// The visual director (director.ts on the server, fallback.ts in the page)
// writes one of these from the conversation; the Three.js runtime
// (components/new-jarvis/avatar/world) builds and performs it. Nothing here
// knows about three.js, so the director can be tested and the model's reply
// can be validated (clamp.ts) before a single mesh is made.
//
// The vocabularies are wide on purpose: the director composes worlds from
// them (a database can be a library, a trading desk a canyon of candles), and
// `custom` + `shape` covers anything the kit has no model for.
// ---------------------------------------------------------------------------

/** What Jarvis is really doing. Never set to "completed" unless a turn really finished. */
export const ACTIVITIES = [
  "idle",
  "listening",
  "thinking",
  "planning",
  "researching",
  "browsing",
  "coding",
  "editing",
  "creating",
  "debugging",
  "running",
  "waiting",
  "speaking",
  "completed",
  "error",
] as const;
export type ActivityState = (typeof ACTIVITIES)[number];

/** The ground and far scenery a world stands on. */
export const WORLDS = [
  "soundstage", // glossy studio floor curving up into a cyclorama
  "tabletop", // a giant desk — the agent is a figurine among enormous things
  "desert", // dunes, long shadows
  "ocean", // a mirror-flat sea
  "clouds", // standing on a sea of cloud
  "cosmos", // a floating platform among stars
  "canyon", // terraced cliffs
  "city", // a plaza with a skyline
  "forest", // rolling hills, distant trees
  "ice", // faceted glacier
  "library", // marble hall, colossal columns
  "factory", // concrete floor, hazard paint, distant stacks
  "void", // a dark reflective infinite floor
  "garden", // moss, giant flowers
] as const;
export type WorldKind = (typeof WORLDS)[number];

export const LIGHTINGS = [
  "golden-hour",
  "noir-spot",
  "neon-dusk",
  "moonlit",
  "studio",
  "aurora",
  "volcanic",
  "underwater",
  "overcast",
  "sunrise",
] as const;
export type LightingKind = (typeof LIGHTINGS)[number];

export const PARTICLES = ["none", "dust", "embers", "snow", "fireflies", "data", "bubbles", "petals", "stars", "sparks", "ash"] as const;
export type ParticleKind = (typeof PARTICLES)[number];

export const CAMERAS = ["orbit", "dolly", "crane", "track", "low-hero", "top-down", "handheld", "push-in"] as const;
export type CameraMode = (typeof CAMERAS)[number];

export const TRANSITIONS = ["morph", "crane", "dolly-through", "fog", "spin"] as const;
export type TransitionKind = (typeof TRANSITIONS)[number];

/** Every model the kit can build. `custom` is a parametric sculpture shaped by `shape`. */
export const OBJECT_KINDS = [
  // film
  "camera",
  "spotlight",
  "film-reel",
  "film-strip",
  "clapperboard",
  "timeline",
  "screen",
  "director-chair",
  // sound
  "waveform",
  "vinyl",
  "speaker",
  "piano",
  "microphone",
  // character
  "face",
  "frames",
  "mannequin",
  // software
  "ui-tower",
  "ui-panel",
  "node-graph",
  "terminal",
  "crane",
  // ai
  "neural-net",
  "chip",
  "orb-core",
  // money
  "candles",
  "chart",
  "coins",
  // machines
  "gears",
  "conveyor",
  "pipes",
  "robot-arm",
  // knowledge
  "bookshelf",
  "books",
  "globe",
  "magnifier",
  "scroll",
  // the rest of the world
  "tree",
  "crystal",
  "monolith",
  "stairs",
  "planet",
  "lamp",
  "pencil",
  "rocket",
  "building",
  "custom",
] as const;
export type ObjectKind = (typeof OBJECT_KINDS)[number];

export const SHAPES = ["ring", "spire", "arch", "sphere", "helix", "stack", "cluster", "wave", "spiral", "lattice"] as const;
export type CustomShape = (typeof SHAPES)[number];

/** How an object behaves on its own, between interactions. */
export const BEHAVIORS = ["still", "spin", "pulse", "float", "open", "glow", "stream", "assemble", "sway", "flicker", "orbit"] as const;
export type Behavior = (typeof BEHAVIORS)[number];

/** What the agent can physically do. */
export const ACTIONS = [
  "walk",
  "look",
  "inspect",
  "touch",
  "push",
  "pull",
  "climb",
  "jump",
  "operate",
  "assemble",
  "direct",
  "carry",
  "repair",
  "celebrate",
  "wave",
  "sit",
  "ride",
] as const;
export type ActionKind = (typeof ACTIONS)[number];

export const CAST_KINDS = ["performer", "crew", "robot", "bird", "fish", "spark"] as const;
export type CastKind = (typeof CAST_KINDS)[number];
export const CAST_MOODS = ["dance", "work", "walk", "watch", "swim", "fly"] as const;
export type CastMood = (typeof CAST_MOODS)[number];

export interface ObjectSpec {
  /** Short id beats point at, e.g. "cam1". Kept across scenes for continuity. */
  id: string;
  kind: ObjectKind;
  /** 1 = the agent's own height-ish; 3–7 = giant. */
  scale: number;
  /** A word or two drawn on it where it has a surface (a screen, a panel, a book). */
  label?: string;
  /** Override tint, `#rrggbb`. */
  color?: string;
  behavior?: Behavior;
  /** Only for `custom`. */
  shape?: CustomShape;
}

export interface Beat {
  do: ActionKind;
  /** An object id, or "camera" / "cast". */
  target: string;
  /** How long the action plays once there, seconds (1.5–8). */
  seconds: number;
}

export interface Palette {
  skyTop: string;
  skyBottom: string;
  ground: string;
  fog: string;
  key: string;
  accent: string;
  glow: string;
}

export interface SceneSpec {
  /** Stable id of this scene (derived from its contents). */
  id: string;
  /** What the conversation is about, in a few words ("Music video studio"). */
  subject: string;
  /** The metaphor, one sentence ("A tiny director on a colossal film set"). */
  concept: string;
  /** Short line shown under the stage. */
  caption: string;
  world: WorldKind;
  lighting: LightingKind;
  palette: Palette;
  particles: ParticleKind;
  /** 0–1. */
  fog: number;
  /** The centrepiece. */
  hero: ObjectSpec;
  /** 1–5 supporting giants. */
  objects: ObjectSpec[];
  /** Small scattered things, instanced. */
  props: { kind: ObjectKind; count: number }[];
  cast: { kind: CastKind; count: number; mood: CastMood } | null;
  /** 2–6 things the agent does, in order, then loops variations of. */
  beats: Beat[];
  camera: CameraMode;
  transition: TransitionKind;
  /** The activity the scene was directed for. */
  activity: ActivityState;
}

/** One line of the conversation the director reads. */
export interface FeedLine {
  role: "user" | "assistant" | "page" | "tool";
  text: string;
  at: number;
}
