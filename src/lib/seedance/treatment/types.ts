// ---------------------------------------------------------------------------
// The visual plan — what a music-video director decides before anything is
// filmed or cut.
//
//   song map + the person's brief + the words
//        │
//        ├─ Material   the creative decisions: concept, story, people, places,
//        │             motifs, B-roll, how the artist is shot, and how each
//        │             important lyric is READ (material.ts)
//        ├─ Scenes     those decisions laid on the song's clock, one scene at a
//        │             time, chosen across the WHOLE song (scenes.ts)
//        └─ Review     the director looking at their own plan and fixing it
//                      before a single shot is made (critic.ts)
//
// The rest of the studio receives the finished scenes. It never goes back to
// the lyrics to decide what to show: that is how a video turns into a slideshow
// of its own words.
// ---------------------------------------------------------------------------

/** Three kinds of footage with three different jobs. */
export type SceneType = "performance" | "storyline" | "broll";

export const SCENE_TYPES: { id: SceneType; name: string; job: string }[] = [
  { id: "performance", name: "Performance", job: "the artist, singing or present" },
  { id: "storyline", name: "Storyline", job: "what happens, in order" },
  { id: "broll", name: "B-roll", job: "the world and the feeling around it" },
];

/** What a stretch of lyrics asks of the picture. */
export type LyricRole = "literal" | "emotional" | "metaphorical" | "narrative" | "performance" | "atmospheric" | "callback" | "none";
export const LYRIC_ROLES: LyricRole[] = ["literal", "emotional", "metaphorical", "narrative", "performance", "atmospheric", "callback", "none"];

/** How a picture relates to the words over it. */
export type Meaning = "literal" | "metaphorical" | "symbolic" | "atmospheric";
export const MEANINGS: Meaning[] = ["literal", "metaphorical", "symbolic", "atmospheric"];

export interface Character { name: string; look: string; role: string }
export interface Location { name: string; look: string; light: string }
export interface Motif { image: string; meaning: string }

export type Act = "setup" | "development" | "turn" | "resolution";
export const ACTS: Act[] = ["setup", "development", "turn", "resolution"];

/** One event of the story. The list is in order and the order is kept. */
export interface StoryBeat {
  act: Act;
  /** Two to five words, for the story card. */
  title?: string;
  event: string;
  /** Why the story needs it. */
  purpose: string;
  emotion: string;
  characters: string[];
  location: string;
  camera: string;
  meaning: Meaning;
  /** Where in the song it wants to sit, 0–1. */
  at?: number;
  /** One of the person's own clips that shows it, and any others that show the same moment. */
  clip?: string;
  more?: string[];
}

export interface BrollIdea {
  title?: string;
  visual: string;
  /** What it adds. An idea with no answer is filler and is dropped. */
  purpose: string;
  camera: string;
  location: string;
  meaning: Meaning;
  at?: number;
  clip?: string;
  more?: string[];
}

/** One way the artist is presented. */
export interface PerformanceSetup {
  title?: string;
  setup: string;
  location: string;
  framing: string;
  /** The part of the song it suits. */
  when: "hook" | "intimate" | "peak" | "any";
  clip?: string;
  more?: string[];
}

/** One way to picture a lyric, weighed against the others. */
export interface ReadingOption {
  role: LyricRole;
  visual: string;
  /** 0–10 each: serves the brief · hits emotionally · hasn't been seen before. */
  fit: number;
  impact: number;
  originality: number;
}

/** An important passage, understood. */
export interface Reading {
  fromSec: number;
  toSec: number;
  line: string;
  /** What it really says: the meaning, the joke, the double meaning, the reference. */
  deeper: string;
  device: string;
  emotion: string;
  options: ReadingOption[];
  /** The strongest option, already chosen. */
  role: LyricRole;
  visual: string;
}

/** A picture nobody would predict from the words, and where it lands. */
export interface Moment { visual: string; meaning: string; where: "drop" | "hook" | "bridge" | "ending" }

export type Approach = "story-led" | "performance-led" | "atmosphere-led" | "balanced";
export const APPROACHES: Approach[] = ["story-led", "performance-led", "atmosphere-led", "balanced"];

/** Every creative decision, before any of it has a time. */
export interface Material {
  /** "director" = a model read the song and the brief. "outline" = built-in, nobody read the words. */
  source: "director" | "outline";
  /** The film's name. */
  title?: string;
  /** What the person asked for, said back to them. */
  heard?: string;
  /** The art style and VFX editing style the story asks for. Used only while the person has not picked their own. */
  look?: string;
  vfxStyle?: string;
  concept: string;
  message: string;
  genre: string;
  approach: Approach;
  cinematography: string;
  lighting: string;
  palette: string[];
  atmosphere: string;
  performanceStyle: string;
  rhythm: string;
  transitions: string;
  ending: string;
  characters: Character[];
  locations: Location[];
  motifs: Motif[];
  story: StoryBeat[];
  broll: BrollIdea[];
  performance: PerformanceSetup[];
  readings: Reading[];
  moments: Moment[];
}

export interface PlannedScene {
  /** Its own name, once another clip was put here. */
  title?: string;
  id: string;
  type: SceneType;
  startSec: number;
  durSec: number;
  /** The words over it, as context. Never an instruction. */
  lyric: string;
  section: string;
  emotion: string;
  purpose: string;
  meaning: Meaning;
  visual: string;
  characters: string[];
  location: string;
  camera: string;
  lighting: string;
  transition: string;
  /** How it follows the scene before: opens, continues, develops, cuts away, returns, calls back. */
  relation: "opens" | "continues" | "develops" | "cuts-away" | "returns" | "calls-back" | "ends";
  /** The scene it goes on to, in words. */
  next: string;
  sync: string;
  /** What must stay the same from earlier scenes. */
  continuity: string[];
  /** Index into Material.story / broll / performance, for the critic's swaps. */
  from: { list: "story" | "broll" | "performance" | "reading" | "moment" | "motif" | "place"; index: number };
  /** Why this kind of scene is here. */
  why: string;
  /** True when the scene is one of the video's surprises. */
  surprise?: boolean;
  clip?: string;
  more?: string[];
}

export interface ReviewCheck {
  id: string;
  question: string;
  pass: boolean;
  note: string;
}

export interface Review {
  checks: ReviewCheck[];
  /** What the director changed after looking at their own plan. */
  changes: string[];
  rounds: number;
  /** The second opinion, in its own words. */
  verdict?: string;
  /** Did a model also judge it? */
  judged: boolean;
}

export interface VisualPlan {
  version: 1;
  brief: string;
  material: Material;
  scenes: PlannedScene[];
  /** What the plan came out as. A result, never a target. */
  balance: Record<SceneType, number>;
  balanceWhy: string[];
  review: Review;
}
