// ---------------------------------------------------------------------------
// The instant director — a scene in the same frame the words arrive, with no
// network, no key and no cost. The model (director.ts via /api/new-jarvis/
// scene) then refines it; when there is no model this is the whole director.
//
// It is NOT a fixed list of rooms. Each theme is a family of worlds: the seed
// (from the subject) picks among its grounds, lights, cameras and metaphors,
// so the same topic on another day can be a different world. Anything no theme
// recognises gets a world built from the conversation's own words — custom
// sculptures carrying those words, on a ground picked by the subject.
// Pure.
// ---------------------------------------------------------------------------

import { clampScene, hash01 } from "./clamp";
import { LIGHT_PALETTES } from "./palettes";
import type {
  ActivityState,
  Beat,
  CameraMode,
  CustomShape,
  FeedLine,
  LightingKind,
  ObjectKind,
  ObjectSpec,
  ParticleKind,
  SceneSpec,
  WorldKind,
} from "./types";

type Draft = Omit<SceneSpec, "id" | "activity" | "palette"> & { palette?: Partial<SceneSpec["palette"]> };

const o = (id: string, kind: ObjectKind, scale: number, extra: Partial<ObjectSpec> = {}): ObjectSpec => ({ id, kind, scale, behavior: "still", ...extra });
const b = (act: Beat["do"], target: string, seconds = 4): Beat => ({ do: act, target, seconds });
const choose = <T>(list: readonly T[], seed: number, salt = 0): T => list[Math.floor(((seed * 9301 + salt * 49297) % 1) * list.length) % list.length];

export interface Theme {
  id: string;
  /** What the words must say. Each match scores; the newest user words count most. */
  words: RegExp;
  build(seed: number, subject: string): Draft;
}

export const THEMES: Theme[] = [
  {
    id: "lip-sync",
    words: /lip[- ]?sync|facial|face (rig|model|animation)|character consisten|same (face|character)|viseme|mouth shapes?|expression|keyframe|turnaround|character sheet|avatar/gi,
    build: (s, subject) => ({
      subject: subject || "Character animation",
      concept: choose(["A tiny animator tuning a colossal porcelain face", "A puppeteer in a hall of frozen expressions", "A sculptor on the scaffold of a giant head"], s),
      caption: "Comparing frames and tuning the face",
      world: choose<WorldKind>(["void", "soundstage", "library"], s),
      lighting: choose<LightingKind>(["studio", "noir-spot", "moonlit"], s, 1),
      particles: "dust",
      fog: 0.3,
      hero: o("face", "face", 5.5, { behavior: "glow" }),
      objects: [o("frames", "frames", 3.2, { label: "KEYFRAMES" }), o("pose", "mannequin", 2.6), o("monitor", "screen", 2.8, { label: "LIP SYNC" }), o("key", "spotlight", 3.4, { behavior: "sway" })],
      props: [{ kind: "film-reel", count: 3 }],
      cast: null,
      beats: [b("climb", "face", 3), b("operate", "face", 5), b("inspect", "frames", 4), b("touch", "pose", 3), b("look", "monitor", 3)],
      camera: choose<CameraMode>(["push-in", "orbit", "low-hero"], s, 2),
      transition: "morph",
    }),
  },
  {
    id: "music-video",
    words: /music video|video generator|film(ing)?|movie|cinema|cinematic|director|shot list|storyboard|scene|seedance|camera move|footage|trailer|clip/gi,
    build: (s, subject) => ({
      subject: subject || "Music video studio",
      concept: choose(["A tiny film director on a colossal movie set", "A miniature director lost among giant cameras and spotlights", "A pocket-sized auteur directing a dance on a soundstage the size of a city"], s),
      caption: "Directing the shoot",
      world: choose<WorldKind>(["soundstage", "desert", "city"], s),
      lighting: choose<LightingKind>(["noir-spot", "golden-hour", "neon-dusk"], s, 1),
      particles: "dust",
      fog: 0.4,
      hero: o("cam", "camera", 5, { behavior: "spin" }),
      objects: [o("key", "spotlight", 4.5, { behavior: "sway" }), o("reel", "film-reel", 3.4, { behavior: "spin" }), o("wave", "waveform", 3, { label: "TRACK" }), o("slate", "clapperboard", 2.1, { label: subject ? subject.toUpperCase().slice(0, 18) : "TAKE 1" })],
      props: [{ kind: "film-reel", count: 4 }],
      cast: { kind: "performer", count: 5, mood: "dance" },
      beats: [b("operate", "cam", 5), b("direct", "cast", 4), b("push", "key", 3), b("inspect", "wave", 4), b("operate", "slate", 2)],
      camera: choose<CameraMode>(["low-hero", "crane", "track"], s, 2),
      transition: "crane",
    }),
  },
  {
    id: "video-editing",
    words: /edit(ing)? (the )?video|video edit|editor|timeline|cut(s|ting)?\b|montage|transitions?|render(ing)?|premiere|capcut|b-roll|stitch|splice|captions?/gi,
    build: (s, subject) => ({
      subject: subject || "Editing the film",
      concept: choose(["A tiny editor rearranging a timeline the size of a runway", "A film cutter on a desk of enormous reels", "Splicing a giant ribbon of film above the clouds"], s),
      caption: "Arranging clips on the timeline",
      world: choose<WorldKind>(["tabletop", "clouds", "void"], s),
      lighting: choose<LightingKind>(["studio", "sunrise", "neon-dusk"], s, 1),
      particles: choose<ParticleKind>(["dust", "fireflies"], s, 3),
      fog: 0.3,
      hero: o("tl", "timeline", 5.5, { label: "EDIT", behavior: "assemble" }),
      objects: [o("strip", "film-strip", 4, { behavior: "stream" }), o("reel", "film-reel", 3, { behavior: "spin" }), o("view", "screen", 3, { label: "PREVIEW" }), o("frames", "frames", 2.4)],
      props: [{ kind: "film-reel", count: 3 }],
      cast: null,
      beats: [b("carry", "strip", 3), b("assemble", "tl", 5), b("inspect", "view", 3), b("push", "reel", 3)],
      camera: choose<CameraMode>(["top-down", "dolly", "orbit"], s, 2),
      transition: "dolly-through",
    }),
  },
  {
    id: "music",
    words: /\bmusic\b(?! video)|\bsong|\bbeats?\b(?! the)|melody|vocal|singer|producer|mix(ing)?|master(ing)?|\bdj\b|vinyl|album|lyrics|\bbpm\b|synth|guitar|drum|audio studio|yue|suno/gi,
    build: (s, subject) => ({
      subject: subject || "Making music",
      concept: choose(["A tiny producer riding a giant spinning record", "A recording studio floating on a sea of cloud", "A miniature composer walking across enormous piano keys"], s),
      caption: "Shaping the sound",
      world: choose<WorldKind>(["clouds", "ocean", "soundstage"], s),
      lighting: choose<LightingKind>(["neon-dusk", "sunrise", "aurora"], s, 1),
      particles: choose<ParticleKind>(["fireflies", "bubbles", "petals"], s, 3),
      fog: 0.35,
      hero: o("vinyl", "vinyl", 5.5, { label: subject ? subject.slice(0, 16) : "SIDE A", behavior: "spin" }),
      objects: [o("spk", "speaker", 3.6), o("keys", "piano", 3.2), o("mic", "microphone", 2.6, { behavior: "glow" }), o("wave", "waveform", 3, { behavior: "pulse" })],
      props: [],
      cast: { kind: "bird", count: 5, mood: "fly" },
      beats: [b("ride", "vinyl", 5), b("operate", "keys", 4), b("touch", "mic", 3), b("push", "spk", 3)],
      camera: choose<CameraMode>(["orbit", "low-hero", "crane"], s, 2),
      transition: "spin",
    }),
  },
  {
    id: "website",
    words: /website|web app|\bapp\b|landing page|\bui\b|\bux\b|frontend|front-end|component|react|next\.?js|tailwind|layout|page|button|navbar|dashboard|plugin|builder|deploy/gi,
    build: (s, subject) => ({
      subject: subject || "Building the app",
      concept: choose(["A tiny builder raising a skyscraper made of interface components", "Assembling a city of UI out of glass and light", "A construction site where the bricks are buttons and the beams are code"], s),
      caption: "Assembling the interface",
      world: choose<WorldKind>(["city", "desert", "clouds"], s),
      lighting: choose<LightingKind>(["sunrise", "golden-hour", "neon-dusk"], s, 1),
      particles: "dust",
      fog: 0.3,
      hero: o("tower", "ui-tower", 6, { label: subject ? subject.slice(0, 16) : "APP", behavior: "assemble" }),
      objects: [o("crane", "crane", 5), o("panel", "ui-panel", 2.6, { label: "COMPONENTS", behavior: "float" }), o("graph", "node-graph", 3), o("steps", "stairs", 3)],
      props: [{ kind: "ui-panel", count: 3 }],
      cast: { kind: "crew", count: 4, mood: "work" },
      beats: [b("assemble", "tower", 5), b("climb", "steps", 3), b("operate", "crane", 3), b("touch", "graph", 3), b("inspect", "panel", 3)],
      camera: choose<CameraMode>(["crane", "low-hero", "orbit"], s, 2),
      transition: "crane",
    }),
  },
  {
    id: "ai",
    words: /\bai\b|machine learning|\bml\b|neural|\bmodel(s)?\b|\bllm\b|gpt|claude|gemini|training|fine-?tun|embedding|rag\b|agent(s)?\b|prompt|inference|transformer|diffusion|wangp|flux/gi,
    build: (s, subject) => ({
      subject: subject || "Exploring AI",
      concept: choose(["A tiny explorer walking the corridors of a giant neural network", "A cosmonaut charting a galaxy made of neurons", "Tending a glowing machine mind suspended in space"], s),
      caption: "Tracing signals through the network",
      world: choose<WorldKind>(["cosmos", "void", "ice"], s),
      lighting: choose<LightingKind>(["aurora", "moonlit", "neon-dusk"], s, 1),
      particles: "data",
      fog: 0.25,
      hero: o("net", "neural-net", 6, { behavior: "pulse" }),
      objects: [o("core", "orb-core", 3.4, { behavior: "glow" }), o("chip", "chip", 3), o("graph", "node-graph", 3.2), o("mono", "monolith", 3, { label: subject ? subject.slice(0, 14) : "MODEL" })],
      props: [{ kind: "crystal", count: 4 }],
      cast: { kind: "spark", count: 8, mood: "fly" },
      beats: [b("walk", "net", 3), b("inspect", "core", 4), b("touch", "graph", 3), b("climb", "chip", 3), b("operate", "core", 4)],
      camera: choose<CameraMode>(["dolly", "orbit", "push-in"], s, 2),
      transition: "dolly-through",
    }),
  },
  {
    id: "trading",
    words: /trad(e|ing)|forex|\bea\b|expert advisor|stock|crypto|bitcoin|market|chart|candle|price|xauusd|gold|kalshi|hedge|portfolio|invest|budget|finance|money|bank|bills?/gi,
    build: (s, subject) => ({
      subject: subject || "Reading the markets",
      concept: choose(["A tiny analyst hiking a canyon carved from candlesticks", "A lone trader on a mesa of giant price charts at sundown", "Walking a desert where the dunes are market waves"], s),
      caption: "Reading the price action",
      world: choose<WorldKind>(["canyon", "desert", "city"], s),
      lighting: choose<LightingKind>(["golden-hour", "neon-dusk", "volcanic"], s, 1),
      particles: choose<ParticleKind>(["dust", "ash"], s, 3),
      fog: 0.35,
      hero: o("candles", "candles", 6, { behavior: "assemble" }),
      objects: [o("chart", "chart", 4), o("coins", "coins", 2.6), o("board", "screen", 3, { label: subject ? subject.slice(0, 14).toUpperCase() : "MARKET" }), o("lens", "magnifier", 2.4)],
      props: [{ kind: "coins", count: 4 }],
      cast: null,
      beats: [b("climb", "candles", 4), b("inspect", "chart", 4), b("carry", "lens", 2), b("push", "coins", 3), b("look", "board", 3)],
      camera: choose<CameraMode>(["low-hero", "track", "crane"], s, 2),
      transition: "crane",
    }),
  },
  {
    id: "automation",
    words: /automat|workflow|pipeline|n8n|zapier|cron|schedul|queue|worker|integration|webhook|routine|24\/7|bot\b|process(ing)?|factory/gi,
    build: (s, subject) => ({
      subject: subject || "Running the machine",
      concept: choose(["A tiny engineer inside an enormous clockwork factory", "Keeping a colossal machine of pipes and gears humming", "A mechanic walking the belts of a factory the size of a mountain"], s),
      caption: "Connecting the machines",
      world: choose<WorldKind>(["factory", "canyon", "void"], s),
      lighting: choose<LightingKind>(["volcanic", "overcast", "golden-hour"], s, 1),
      particles: "sparks",
      fog: 0.4,
      hero: o("gears", "gears", 5.5, { behavior: "spin" }),
      objects: [o("belt", "conveyor", 4, { behavior: "stream" }), o("pipes", "pipes", 4), o("arm", "robot-arm", 3.4), o("crane", "crane", 4)],
      props: [{ kind: "gears", count: 3 }],
      cast: { kind: "robot", count: 3, mood: "work" },
      beats: [b("operate", "pipes", 4), b("push", "gears", 3), b("inspect", "belt", 3), b("operate", "arm", 4)],
      camera: choose<CameraMode>(["track", "low-hero", "orbit"], s, 2),
      transition: "morph",
    }),
  },
  {
    id: "knowledge",
    words: /database|memory|memories|notes?\b|obsidian|vault|knowledge|archive|document|docs\b|wiki|search(ing)? (my|the)|recall|supabase|sql|table|schema|index/gi,
    build: (s, subject) => ({
      subject: subject || "Organising knowledge",
      concept: choose(["A tiny librarian in a library taller than the clouds", "Sorting floating books in a moonlit hall of memory", "An archivist climbing shelves that hold everything you ever said"], s),
      caption: "Filing what matters",
      world: choose<WorldKind>(["library", "clouds", "ice"], s),
      lighting: choose<LightingKind>(["moonlit", "golden-hour", "aurora"], s, 1),
      particles: "dust",
      fog: 0.35,
      hero: o("shelf", "bookshelf", 6),
      objects: [o("books", "books", 3.2, { behavior: "float" }), o("scroll", "scroll", 3), o("globe", "globe", 2.6, { behavior: "spin" }), o("lamp", "lamp", 3.2)],
      props: [{ kind: "books", count: 3 }],
      cast: null,
      beats: [b("climb", "shelf", 4), b("pull", "shelf", 3), b("inspect", "books", 4), b("carry", "scroll", 3)],
      camera: choose<CameraMode>(["crane", "orbit", "low-hero"], s, 2),
      transition: "fog",
    }),
  },
  {
    id: "code",
    words: /\bcode\b|coding|bug|error|debug|typescript|javascript|python|function|compile|test(s)?\b|refactor|terminal|repo|git|commit|api\b|server|backend|endpoint|stack trace/gi,
    build: (s, subject) => ({
      subject: subject || "Writing code",
      concept: choose(["A tiny engineer wiring a city-sized circuit board", "Repairing a cathedral built of code", "A programmer walking across a giant processor at night"], s),
      caption: "Wiring the logic",
      world: choose<WorldKind>(["void", "city", "cosmos"], s),
      lighting: choose<LightingKind>(["neon-dusk", "moonlit", "studio"], s, 1),
      particles: "data",
      fog: 0.3,
      hero: o("term", "terminal", 5.2, { label: subject ? subject.slice(0, 16) : "main.ts" }),
      objects: [o("chip", "chip", 4), o("graph", "node-graph", 3.2), o("panel", "ui-panel", 2.4, { behavior: "float" }), o("gears", "gears", 2.6, { behavior: "spin" })],
      props: [{ kind: "chip", count: 3 }],
      cast: null,
      beats: [b("operate", "term", 4), b("walk", "chip", 3), b("repair", "graph", 4), b("inspect", "panel", 3)],
      camera: choose<CameraMode>(["push-in", "orbit", "top-down"], s, 2),
      transition: "dolly-through",
    }),
  },
  {
    id: "space",
    words: /space|rocket|launch|planet|galaxy|nasa|orbit|satellite|astronom|universe|mars|moon/gi,
    build: (s, subject) => ({
      subject: subject || "Launching",
      concept: choose(["A tiny mission controller beside a giant rocket", "Climbing a stairway to a ringed planet", "Countdown on a platform among the stars"], s),
      caption: "Preparing the launch",
      world: "cosmos",
      lighting: choose<LightingKind>(["aurora", "moonlit"], s, 1),
      particles: "stars",
      fog: 0.15,
      hero: o("rocket", "rocket", 6),
      objects: [o("planet", "planet", 4, { behavior: "spin" }), o("steps", "stairs", 3.4), o("globe", "globe", 2.4, { behavior: "spin" })],
      props: [{ kind: "crystal", count: 3 }],
      cast: null,
      beats: [b("inspect", "rocket", 4), b("climb", "steps", 4), b("look", "planet", 3), b("operate", "rocket", 3)],
      camera: choose<CameraMode>(["low-hero", "crane"], s, 2),
      transition: "crane",
    }),
  },
  {
    id: "writing",
    words: /writ(e|ing)|story|script|essay|blog|email|copy(writing)?|caption|letter|book|novel|poem|newsletter|post\b|article/gi,
    build: (s, subject) => ({
      subject: subject || "Writing",
      concept: choose(["A tiny writer on a desk of enormous pens and paper", "Unrolling a scroll that stretches to the horizon", "A storyteller in a garden of giant open books"], s),
      caption: "Drafting the words",
      world: choose<WorldKind>(["tabletop", "garden", "library"], s),
      lighting: choose<LightingKind>(["golden-hour", "sunrise", "moonlit"], s, 1),
      particles: choose<ParticleKind>(["dust", "petals"], s, 3),
      fog: 0.3,
      hero: o("scroll", "scroll", 5.5, { label: subject ? subject.slice(0, 16) : "DRAFT" }),
      objects: [o("pencil", "pencil", 4.5), o("books", "books", 3, { behavior: "float" }), o("lamp", "lamp", 4)],
      props: [{ kind: "books", count: 3 }],
      cast: null,
      beats: [b("push", "pencil", 4), b("inspect", "scroll", 4), b("pull", "books", 3), b("look", "lamp", 2)],
      camera: choose<CameraMode>(["top-down", "orbit", "dolly"], s, 2),
      transition: "fog",
    }),
  },
  {
    id: "design",
    words: /design|logo|brand|colou?r|font|typograph|mockup|figma|style|aesthetic|illustrat|image|picture|photo|thumbnail|art\b|draw/gi,
    build: (s, subject) => ({
      subject: subject || "Designing",
      concept: choose(["A tiny artist sketching with a pencil taller than a tree", "A designer's desk where the sketches come alive", "Painting light onto giant crystals"], s),
      caption: "Sketching the look",
      world: choose<WorldKind>(["tabletop", "garden", "ice"], s),
      lighting: choose<LightingKind>(["golden-hour", "sunrise", "aurora"], s, 1),
      particles: choose<ParticleKind>(["petals", "fireflies", "dust"], s, 3),
      fog: 0.3,
      hero: o("pencil", "pencil", 6),
      objects: [o("panel", "ui-panel", 2.8, { label: subject ? subject.slice(0, 14) : "MOODBOARD", behavior: "float" }), o("crystal", "crystal", 3.2, { behavior: "glow" }), o("lamp", "lamp", 4), o("art", "custom", 3, { shape: "spiral", label: "IDEA" })],
      props: [{ kind: "crystal", count: 3 }],
      cast: null,
      beats: [b("push", "pencil", 4), b("inspect", "panel", 3), b("touch", "crystal", 3), b("look", "art", 3)],
      camera: choose<CameraMode>(["top-down", "orbit", "low-hero"], s, 2),
      transition: "morph",
    }),
  },
  {
    id: "security",
    words: /password|security|secure|encrypt|vault|login|sign[- ]?in|auth|privacy|key\b|token|hack/gi,
    build: (s, subject) => ({
      subject: subject || "Securing things",
      concept: choose(["A tiny guardian of a glacier vault", "Sealing a monolith of crystal and light", "A keeper walking the walls of a frozen fortress"], s),
      caption: "Locking it down",
      world: "ice",
      lighting: choose<LightingKind>(["moonlit", "aurora"], s, 1),
      particles: "snow",
      fog: 0.45,
      hero: o("vault", "monolith", 5.5, { label: "VAULT", behavior: "glow" }),
      objects: [o("crystal", "crystal", 3.4), o("chip", "chip", 2.6), o("ring", "custom", 3, { shape: "ring", label: "KEY" })],
      props: [{ kind: "crystal", count: 5 }],
      cast: null,
      beats: [b("inspect", "vault", 4), b("touch", "crystal", 3), b("operate", "ring", 3), b("walk", "chip", 3)],
      camera: choose<CameraMode>(["low-hero", "orbit"], s, 2),
      transition: "fog",
    }),
  },
  {
    id: "home",
    words: /house|home|real estate|architect|building|room|interior|kitchen|property|listing|apartment/gi,
    build: (s, subject) => ({
      subject: subject || "Building a place",
      concept: choose(["A tiny architect beside a giant model city", "Sketching a house on a desk the size of a field"], s),
      caption: "Laying out the space",
      world: choose<WorldKind>(["tabletop", "city", "garden"], s),
      lighting: choose<LightingKind>(["golden-hour", "sunrise"], s, 1),
      particles: "dust",
      fog: 0.25,
      hero: o("house", "building", 5.5, { behavior: "assemble" }),
      objects: [o("crane", "crane", 4.5), o("pencil", "pencil", 3.4), o("tree", "tree", 3)],
      props: [{ kind: "tree", count: 4 }],
      cast: { kind: "crew", count: 3, mood: "work" },
      beats: [b("inspect", "house", 4), b("operate", "crane", 3), b("push", "pencil", 3)],
      camera: choose<CameraMode>(["crane", "top-down"], s, 2),
      transition: "crane",
    }),
  },
  {
    id: "nature",
    words: /garden|plant|tree|flower|food|cook|recipe|kitchen|health|fitness|workout|sleep|nature|travel|trip|weather|hike|ocean|beach/gi,
    build: (s, subject) => ({
      subject: subject || "Out in the world",
      concept: choose(["A tiny gardener under trees the size of towers", "Wandering a glowing garden at dawn", "A traveller crossing an island of giant lanterns"], s),
      caption: "Tending the garden",
      world: choose<WorldKind>(["garden", "forest", "ocean"], s),
      lighting: choose<LightingKind>(["sunrise", "golden-hour", "underwater"], s, 1),
      particles: choose<ParticleKind>(["petals", "fireflies", "bubbles"], s, 3),
      fog: 0.35,
      hero: o("tree", "tree", 6, { behavior: "glow" }),
      objects: [o("crystal", "crystal", 2.6, { behavior: "glow" }), o("lamp", "lamp", 3.4), o("globe", "globe", 2.4, { behavior: "spin" })],
      props: [{ kind: "tree", count: 5 }],
      cast: { kind: "bird", count: 6, mood: "fly" },
      beats: [b("walk", "tree", 3), b("touch", "tree", 3), b("inspect", "crystal", 3), b("sit", "lamp", 4)],
      camera: choose<CameraMode>(["orbit", "low-hero", "crane"], s, 2),
      transition: "fog",
    }),
  },
  {
    id: "social",
    words: /tiktok|instagram|youtube|influencer|creator|content|followers|viral|reel|post(ing)?|social media|podcast|stream(ing)?|live\b|persona/gi,
    build: (s, subject) => ({
      subject: subject || "Making content",
      concept: choose(["A tiny creator on a neon stage of giant screens", "Hosting a show for a city of glowing billboards"], s),
      caption: "Setting up the shot",
      world: choose<WorldKind>(["city", "soundstage"], s),
      lighting: "neon-dusk",
      particles: "sparks",
      fog: 0.35,
      hero: o("screen", "screen", 5.5, { label: subject ? subject.slice(0, 14).toUpperCase() : "LIVE", behavior: "glow" }),
      objects: [o("cam", "camera", 3.4), o("mic", "microphone", 2.6, { behavior: "glow" }), o("key", "spotlight", 3.6, { behavior: "sway" })],
      props: [{ kind: "screen", count: 3 }],
      cast: { kind: "performer", count: 4, mood: "watch" },
      beats: [b("operate", "cam", 3), b("touch", "mic", 3), b("wave", "camera", 2), b("direct", "cast", 3)],
      camera: choose<CameraMode>(["handheld", "low-hero"], s, 2),
      transition: "spin",
    }),
  },
];

/** The words that carry no subject. */
const STOP = new Set(
  "a an the and or but so to of in on at for with from by about into over after before this that these those it its is are was were be been being have has had do does did can could should would will shall may might must i me my we our you your he she they them their what which who whom how why when where there here just also very really please make let lets let's want need like get got go going build create help some any more most much many thing things stuff something everything one two new jarvis okay ok yes no not now then than tell about show explain know think talk give find work works use using way ways maybe i'm it's anything wanna gonna trying try start today hey hi hello thanks thank add put set see look looking guess kind sort teach learn understand describe keep".split(" "),
);

/** The subject, in a few words: the most telling words of what was said last. */
export function subjectOf(feed: FeedLine[]): string {
  const user = [...feed].reverse().find((l) => l.role === "user" && l.text.trim().length > 3) ?? [...feed].reverse().find((l) => l.role === "page");
  if (!user) return "";
  const words = user.text
    .replace(/https?:\/\/\S+/g, "")
    .split(/[^A-Za-z0-9'+#.-]+/)
    .map((w) => w.replace(/^[.'-]+|[.'-]+$/g, ""))
    .filter((w) => w.length > 2 && !STOP.has(w.toLowerCase()));
  return words.slice(0, 4).join(" ").replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 48);
}

/** Score every theme against the feed: newest and the owner's own words count most. */
export function scoreThemes(feed: FeedLine[]): { theme: Theme; score: number }[] {
  const lines = feed.slice(-10);
  const out = THEMES.map((theme) => {
    let score = 0;
    lines.forEach((l, i) => {
      const age = lines.length - 1 - i;
      const w = (l.role === "user" ? 1 : l.role === "page" ? 0.7 : 0.35) * 0.7 ** age;
      const hits = l.text.match(theme.words)?.length ?? 0;
      score += Math.min(3, hits) * w;
    });
    return { theme, score };
  });
  return out.sort((a, b2) => b2.score - a.score);
}

/** For conversations no theme knows: a world made from their own words. */
function generic(seed: number, subject: string, feed: FeedLine[]): Draft {
  // The most telling word (usually the longest: "sourdough" over "brew") is the hero.
  const words = subject
    .split(" ")
    .filter(Boolean)
    .map((w, i) => ({ w, i }))
    .sort((a, b2) => b2.w.length - a.w.length || a.i - b2.i)
    .map((x) => x.w);
  const shapes: CustomShape[] = ["spiral", "helix", "lattice", "arch", "cluster", "ring", "spire", "wave", "stack", "sphere"];
  const world = choose<WorldKind>(["clouds", "desert", "garden", "ice", "ocean", "canyon", "cosmos", "forest"], seed);
  const lighting = choose<LightingKind>(["sunrise", "golden-hour", "aurora", "moonlit", "neon-dusk"], seed, 1);
  const kinds: ObjectKind[] = ["magnifier", "globe", "books", "lamp", "crystal", "stairs", "planet"];
  const quiet = feed.every((l) => l.role !== "user");
  return {
    subject: subject || "Jarvis",
    concept: quiet
      ? "A tiny keeper of a sky-island observatory, waiting for your next idea"
      : `A tiny explorer charting a surreal world of ${subject.toLowerCase() || "ideas"}`,
    caption: quiet ? "Ready when you are" : `Exploring ${subject.toLowerCase() || "the idea"}`,
    world: quiet ? "clouds" : world,
    lighting: quiet ? "sunrise" : lighting,
    particles: quiet ? "fireflies" : choose<ParticleKind>(["dust", "fireflies", "petals", "snow", "data"], seed, 3),
    fog: 0.35,
    hero: quiet
      ? o("globe", "globe", 5, { behavior: "spin" })
      : o("idea", "custom", 5.5, { shape: choose(shapes, seed, 4), label: words[0] ?? "IDEA", behavior: "glow" }),
    objects: quiet
      ? [o("steps", "stairs", 3.4), o("crystal", "crystal", 2.8, { behavior: "glow" }), o("books", "books", 2.6, { behavior: "float" }), o("lamp", "lamp", 3.4)]
      : [
          ...words.slice(1, 3).map((w, i) => o(`w${i}`, "custom", 2.8, { shape: choose(shapes, seed, 6 + i), label: w })),
          o("lens", choose(kinds, seed, 8), 2.6),
          o("steps", "stairs", 3),
        ],
    props: [{ kind: "crystal", count: 3 }],
    cast: null,
    beats: quiet
      ? [b("look", "camera", 2), b("climb", "steps", 4), b("inspect", "globe", 4), b("sit", "books", 4)]
      : [b("walk", "idea", 3), b("inspect", "idea", 4), b("climb", "steps", 3), b("touch", "w0", 3)],
    camera: choose<CameraMode>(["orbit", "crane", "low-hero"], seed, 2),
    transition: "morph",
  };
}

/** Which theme the feed is about right now, or null. */
export function themeOf(feed: FeedLine[]): Theme | null {
  const [best] = scoreThemes(feed);
  if (!best || best.score < 0.6) return null;
  // A new subject of its own ("teach me sourdough", after trading) leaves the old world;
  // a short follow-up ("ok make it faster") stays in it.
  const last = [...feed].reverse().find((l) => l.role === "user");
  if (last && !last.text.match(best.theme.words) && subjectOf([last]).split(" ").length >= 3) return null;
  return best.theme;
}

/** Keep ids of objects that carry over, so the runtime glides them instead of rebuilding. */
export function carryIds(next: SceneSpec, prev: SceneSpec | null): SceneSpec {
  if (!prev) return next;
  const pool = [prev.hero, ...prev.objects];
  const used = new Set<string>();
  const remap = new Map<string, string>();
  for (const obj of [next.hero, ...next.objects]) {
    const same = pool.find((p) => p.kind === obj.kind && !used.has(p.id));
    if (same) {
      used.add(same.id);
      if (same.id !== obj.id) remap.set(obj.id, same.id);
    }
  }
  if (!remap.size) return next;
  const fix = (x: ObjectSpec) => ({ ...x, id: remap.get(x.id) ?? x.id });
  // Two ids may now collide (a kept id equal to a new object's own id): make the newcomer unique.
  const all = [fix(next.hero), ...next.objects.map(fix)];
  const seen = new Set<string>();
  for (const x of all) {
    while (seen.has(x.id)) x.id = `${x.id}n`;
    seen.add(x.id);
  }
  return {
    ...next,
    hero: all[0],
    objects: all.slice(1),
    beats: next.beats.map((bt) => ({ ...bt, target: remap.get(bt.target) ?? bt.target })),
  };
}

/** The instant scene for a feed. `prev` lets objects carry over. */
export function fallbackScene(feed: FeedLine[], activity: ActivityState, prev: SceneSpec | null = null): SceneSpec {
  const subject = subjectOf(feed);
  const theme = themeOf(feed);
  const seed = hash01(`${theme?.id ?? "g"}:${subject.toLowerCase()}`);
  const draft = theme ? theme.build(seed, subject) : generic(seed, subject, feed);
  const palette = { ...LIGHT_PALETTES[draft.lighting], ...(draft.palette ?? {}) };
  const spec = clampScene({ ...draft, palette, activity });
  // A theme's own draft always clamps; this is belt and braces.
  const out = spec ?? clampScene({ ...generic(seed, subject, []), palette: LIGHT_PALETTES.sunrise, activity })!;
  return carryIds(out, prev);
}

/** What the conversation is about, as a key: same key → same scene, no new director call. */
export function topicKey(feed: FeedLine[]): string {
  return feed
    .filter((l) => l.role === "user" || l.role === "page")
    .slice(-3)
    .map((l) => l.text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120))
    .join(" | ");
}

/** The theme id a scene came from, if it is one of ours (for "is this a new topic?"). */
export function themeIdOf(feed: FeedLine[]): string {
  return themeOf(feed)?.id ?? `g:${subjectOf(feed).toLowerCase()}`;
}
