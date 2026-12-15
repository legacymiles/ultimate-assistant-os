// ---------------------------------------------------------------------------
// Game Studio — the shapes every part of the game pipeline shares.
//
// One project per game. Jarvis, Claude Code, the Studio tab and the PC tools
// all read and write the same GameProject, keyed by the same id, so there is
// never a second copy of a game somewhere else. Everything a gate decides is
// computed from evidence stored here (runs, captures, comparisons), never
// from a flag someone set by hand.
// ---------------------------------------------------------------------------

/** How closely to follow the reference. */
export type RecreationMode = "faithful" | "creative";

export type EngineId = "babylon" | "three" | "unreal" | "unity";

/** The pipeline, in order. A project is always at exactly one of these. */
export const STAGES = [
  "reference",
  "analysis",
  "blueprint",
  "assets",
  "construction",
  "playtest",
  "capture",
  "compare",
  "improve",
  "final",
] as const;
export type Stage = (typeof STAGES)[number];

/** Where a request came from. */
export type Origin = "jarvis" | "claude-code" | "game-studio" | "seed";

// ---- references -----------------------------------------------------------

export type ReferenceKind = "image" | "video" | "link" | "text";
export type ReferenceRole = "brief" | "gameplay" | "character" | "environment" | "ui" | "style";

/** One scene or action seen in a reference video, or one region of an image. */
export interface Shot {
  /** Seconds into the video (0 for an image). */
  t: number;
  /** Where the frame lives (URL or PC path), when one was kept. */
  frame?: string;
  /** One line: what happens. */
  what: string;
  camera: string;
  /** A verb from the move vocabulary when it is one ("walk", "jump", "fire"…). */
  action: string;
  hud: string[];
}

/** What reverse engineering produced for one reference. */
export interface ReferenceAnalysis {
  /** Which system did the looking. */
  source: "reverse-engineer-studio" | "hub-vision" | "claude-code" | "manual";
  at: string;
  summary: string;
  shots: Shot[];
  characters: string[];
  environment: string[];
  camera: string;
  hud: string[];
  /** Observed actions already phrased as playable mechanics. */
  mechanics: string[];
  /** The analyser's own job id, so its full result can be reopened. */
  jobId?: string;
}

export interface Reference {
  id: string;
  kind: ReferenceKind;
  role: ReferenceRole;
  title: string;
  /** Remote link or stored file URL. */
  url?: string;
  /** Where the PC keeps the file (refs folder), when it has one. */
  localPath?: string;
  /** For `text`: the words themselves. */
  text?: string;
  addedAt: string;
  analysis?: ReferenceAnalysis;
}

// ---- blueprint ------------------------------------------------------------

export const SECTION_IDS = ["design", "visual", "animation", "technical", "assets"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export interface Mechanic {
  id: string;
  name: string;
  /** How it plays, in a sentence. */
  how: string;
  /** Which reference shot it came from, when it came from one. */
  fromShot?: string;
  /** The check that proves it works in a playtest (see PlaytestRun.checks). */
  check?: string;
}

export interface Control {
  action: string;
  keyboard: string;
  touch: string;
  gamepad?: string;
}

export interface DesignSection {
  concept: string;
  mechanics: Mechanic[];
  controls: Control[];
  objectives: string[];
  interactions: string[];
  /** The match or level, beat by beat. */
  sequence: string[];
}

export interface CharacterSpec {
  id: string;
  name: string;
  /** What the client asked for, in their words when possible. */
  brief: string;
  silhouette: string;
  face: string;
  wardrobe: string;
  palette: string[];
  /** Asset ids from the manifest. */
  model?: string;
  accessories: string[];
  /** Variant looks, e.g. holy / fallen for Faction Vision. */
  variants: { id: string; look: string }[];
}

export interface EnvironmentSpec {
  id: string;
  name: string;
  brief: string;
  layout: string;
  materials: string[];
  lighting: string;
  atmosphere: string;
  props: string[];
  gimmick?: string;
}

export interface CameraSpec {
  kind: "third-person" | "first-person" | "top-down" | "side" | "isometric" | "fixed";
  /** Offset behind / above / beside the player, in metres. */
  back: number;
  height: number;
  side: number;
  fov: number;
  notes: string;
}

export interface VisualSection {
  artDirection: string;
  characters: CharacterSpec[];
  environments: EnvironmentSpec[];
  camera: CameraSpec;
  lighting: string;
  materials: string[];
  postFx: string[];
}

/** The move vocabulary every rig is checked against. */
export const MOVE_ROLES = [
  "idle",
  "walk",
  "run",
  "strafe",
  "jump",
  "fall",
  "land",
  "attack",
  "ability",
  "hit",
  "death",
  "emote",
] as const;
export type MoveRole = (typeof MOVE_ROLES)[number];

export interface RigSpec {
  id: string;
  /** "humanoid", "quadruped", "arachnid", "fish", "bird", "insect", "custom". */
  body: string;
  /** Skeleton family; two rigs share animations only when this matches. */
  skeleton: string;
  joints?: number;
}

export interface MoveSpec {
  role: MoveRole;
  /** Which characters need it ("*" = all). */
  for: string[];
  how: string;
  /** Seconds. */
  duration?: number;
  required: boolean;
  /** Where the clip should come from: the model's own clips, Mixamo, MotionBricks, mocap, procedural. */
  source: "model" | "mixamo" | "motionbricks" | "mocap" | "procedural";
}

export interface TransitionSpec {
  from: MoveRole | "*";
  to: MoveRole;
  /** Blend time in seconds. */
  blend: number;
}

export interface AnimationSection {
  rigs: RigSpec[];
  moves: MoveSpec[];
  transitions: TransitionSpec[];
  advanced: string[];
}

export interface EngineChoice {
  engine: EngineId;
  why: string[];
  alternatives: { engine: EngineId; why: string }[];
  /** True when a person overrode the recommendation. */
  pinned?: boolean;
}

export interface PerfBudget {
  targetFps: number;
  maxDrawCalls: number;
  maxTriangles: number;
  maxLoadSeconds: number;
  /** The weakest device it must hold the target on. */
  device: string;
}

export interface TechnicalSection {
  physics: string;
  collisions: string;
  navigation: string;
  sceneStructure: string[];
  engine: EngineChoice;
  performance: PerfBudget;
  multiplayer: string;
}

// ---- assets ---------------------------------------------------------------

export type AssetKind =
  | "character"
  | "environment"
  | "prop"
  | "animation"
  | "texture"
  | "hdri"
  | "sound"
  | "vfx"
  | "splat";

/**
 * missing      nothing yet — blocks the asset gate
 * placeholder  something stands in; allowed while building, blocks the final gate
 * sourced      a real asset from a library, not yet signed off
 * generated    made for this project (Blender, WanGP, code), not yet signed off
 * approved     signed off in a visual QA pass or by the owner
 */
export type AssetStatus = "missing" | "placeholder" | "sourced" | "generated" | "approved";

export interface AssetSource {
  kind:
    | "library"
    | "quaternius"
    | "kenney"
    | "polyhaven"
    | "khronos"
    | "mixamo"
    | "motionbricks"
    | "blender"
    | "wangp"
    | "procedural"
    | "upload"
    | "other";
  url?: string;
  license?: string;
  attribution?: string;
}

export interface AssetClip {
  /** The clip's own name inside the file. */
  clip: string;
  role: MoveRole;
  /** True once a playtest saw it play on this rig. */
  verified: boolean;
}

export interface AssetEntry {
  id: string;
  kind: AssetKind;
  name: string;
  required: boolean;
  status: AssetStatus;
  source?: AssetSource;
  /** Served path, e.g. /game-studio/assets/quaternius/Wolf.glb. */
  file?: string;
  /** Skeleton family of a rigged model or animation (see RigSpec.skeleton). */
  skeleton?: string;
  joints?: number;
  clips?: AssetClip[];
  /** Blueprint ids that use it (character ids, map ids…). */
  usedIn: string[];
  /** Why a placeholder stands in and what replaces it. */
  placeholder?: { reason: string; replaceWith?: string };
  /** Shared library id when it comes from the cross-project library. */
  libraryId?: string;
  notes?: string;
}

export interface AssetManifest {
  entries: AssetEntry[];
}

export interface Blueprint {
  version: number;
  design: DesignSection;
  visual: VisualSection;
  animation: AnimationSection;
  technical: TechnicalSection;
  assets: AssetManifest;
  /** Per-section history, so one section can be regenerated alone. */
  sections: Record<SectionId, { updatedAt: string; by: string; note?: string }>;
}

// ---- evidence -------------------------------------------------------------

/** One automated check inside a playtest. */
export interface RunCheck {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

/** A real launch of the game, by the PC playtest tool. */
export interface PlaytestRun {
  id: string;
  at: string;
  /** What was opened. */
  url: string;
  build: string;
  launched: boolean;
  seconds: number;
  fps: { avg: number; p5: number; min: number } | null;
  drawCalls?: number;
  triangles?: number;
  consoleErrors: string[];
  checks: RunCheck[];
  /** Screenshot and video paths/URLs it captured. */
  captures: { kind: "image" | "video"; path: string; label: string }[];
  renderer?: string;
}

export const QA_AXES = [
  "characters",
  "consistency",
  "environment",
  "assets",
  "animation",
  "movement",
  "camera",
  "gameplay",
  "physics",
  "lighting",
  "performance",
] as const;
export type QaAxis = (typeof QA_AXES)[number];

/** A comparison of a run's captures against the references and blueprint. */
export interface QaReport {
  id: string;
  at: string;
  runId: string;
  /** Who looked: a vision model id, "claude-code", or "owner". */
  judge: string;
  scores: { axis: QaAxis; score: number; evidence: string }[];
  problems: { axis: QaAxis; severity: "critical" | "major" | "minor"; what: string; fix: string }[];
  /** Captures and reference frames the judge actually looked at. */
  looked: string[];
}

export interface Issue {
  id: string;
  at: string;
  severity: "critical" | "major" | "minor";
  area: QaAxis | "build" | "asset";
  what: string;
  status: "open" | "fixed" | "wont-fix";
  fixedIn?: string;
}

export interface Version {
  id: string;
  at: string;
  label: string;
  /** Git commit or tag, when the game's code is in a repo. */
  commit?: string;
  /** Where it plays. */
  url?: string;
  notes: string;
}

export interface GameProject {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  origin: Origin;
  mode: RecreationMode;
  /** The client or person it is for. */
  forWhom?: string;
  /** Where it plays now (route or URL). */
  playUrl?: string;
  /** Extra live views for the preview panel (a roster sheet, a quick match on one map). */
  previews?: { label: string; url: string; what: string }[];
  /** Code folders, for agents. */
  code?: { page?: string; components?: string; lib?: string; repo?: string };
  references: Reference[];
  blueprint: Blueprint;
  runs: PlaytestRun[];
  qa: QaReport[];
  /** 100-point scorecards (scorecard.ts), newest last. Optional so older projects still load. */
  scorecards?: import("./scorecard").Scorecard[];
  issues: Issue[];
  versions: Version[];
  /** Requests that arrived for this project from Jarvis or Claude Code. */
  requests: { at: string; from: Origin; text: string }[];
}
