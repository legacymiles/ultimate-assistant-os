// ---------------------------------------------------------------------------
// Video Director Chat — the shapes.
//
// A workflow is not a button. It is a versioned specialist skill: its own
// system prompt, method, asset needs, cinematography and continuity rules, H3
// strategy and scorecard. The app around it (home, intake, workspace, lab) is
// shared; only the skill changes, so adding a workflow never copies the app.
// ---------------------------------------------------------------------------

export type CategoryId = "film" | "music" | "style" | "commercial" | "custom";

/** What one intake field collects. The sheet draws a field per slot, in order. */
export type SlotKind =
  | "cast" // characters: import from the library or describe
  | "story" // what happens
  | "song" // audio upload or link
  | "product" // product images
  | "name" // a product / brand name
  | "pitch" // why it is worth buying
  | "footage" // existing video to modify or remake
  | "style" // style references (look, grade, era)
  | "location" // places
  | "vibe" // a pick from choices
  | "direction"; // free visual direction

export interface IntakeSlot {
  kind: SlotKind;
  label: string;
  /** Placeholder / one-line help. */
  hint?: string;
  optional?: boolean;
  /** Most files or characters this slot takes. */
  max?: number;
  /** For "vibe": the chips. */
  choices?: string[];
}

/** The eight things every test clip is scored on, 0–10 each. */
export type RubricId =
  | "visual"
  | "character"
  | "environment"
  | "motion"
  | "cinematography"
  | "continuity"
  | "workflow"
  | "professional";

export interface RubricLine {
  id: RubricId;
  /** Relative weight in the overall score. */
  weight: number;
  /** What a 10 looks like for THIS workflow, in words the judge can check in frames. */
  look: string;
}

export interface H3Strategy {
  /** ref2va = reference pictures guide identity; fl2va = first/last frame chaining. */
  form: "ref2va" | "fl2va";
  /** Shortest and longest clip this workflow should ask H3 for, seconds. */
  shotSec: [number, number];
  aspect: "9:16" | "16:9" | "1:1";
  /** Which references go first: H3 weights reference 1 most. */
  refOrder: string[];
  /** The shape every shot prompt follows. {slots} are filled per shot. */
  template: string;
  /** Things that reliably break this kind of clip on H3. */
  avoid: string[];
}

export interface DirectorSkill {
  version: number;
  /** The specialist's full instructions — the director becomes this person. */
  systemPrompt: string;
  /** Production steps, in order. */
  method: string[];
  /** What it needs from the owner, and what it can make itself. */
  assets: string[];
  cinematography: string[];
  continuity: string[];
  h3: H3Strategy;
  rubric: RubricLine[];
  /** The concept a test run renders when the owner gives none. */
  testConcept: string;
  /** How a channel runs on this format: what never changes, what each episode varies, and fresh ideas. */
  series?: SeriesBible;
}

export interface SeriesBible {
  /** The format in one line, as a channel would pitch it. */
  premise: string;
  /** Fixed in every episode — the format's identity. */
  constants: string[];
  /** What each new episode changes (course, object, material, setting, twist…). */
  variables: string[];
  /** How a title and hook are built for each episode. */
  titleFormula: string;
  /** Ready-to-make episodes, each different from the others. */
  ideas: string[];
}

export interface WorkflowMode {
  id: string;
  name: string;
  blurb: string;
}

export interface DirectorWorkflow {
  id: string;
  name: string;
  category: CategoryId;
  /** One line on the card's sheet. */
  tagline: string;
  /** Card picture (public path or data URL). */
  image: string;
  /** Extra pictures for the intake carousel. */
  gallery?: string[];
  /** The Studio workflow whose skill file this extends, when there is one. */
  studio?: string;
  modes?: WorkflowMode[];
  intake: IntakeSlot[];
  /** The intake's primary button, e.g. "Direct my micro drama". */
  cta: string;
  skill: DirectorSkill;
  /** A short muted loop that plays on the card on hover (media URL). */
  preview?: string;
  /** The videos it was reverse engineered from. */
  reversedFrom?: { title: string; platform: string; url?: string }[];
  /** Made by the owner (one sentence → skill) rather than shipped. */
  custom?: boolean;
  createdFrom?: string;
  createdAt?: string;
}

// --- productions -------------------------------------------------------------

/** What an uploaded reference is FOR. Never guessed: "ask" until someone says. */
export type RefRole =
  | "character"
  | "location"
  | "object"
  | "style"
  | "inspiration"
  | "music"
  | "footage"
  | "ask";

export interface RefItem {
  id: string;
  name: string;
  kind: "image" | "video" | "audio";
  role: RefRole;
  /** Small preview (data URL) for images and video posters. */
  thumb?: string;
  /** Stored file in the bucket, when uploaded. */
  key?: string;
  /** For a character reference: who it is. */
  castToken?: string;
  note?: string;
}

export interface CastMember {
  token: string;
  name: string;
  role: string;
  /** Reference faces: library URLs or data URLs. The first is the hero face. */
  images: string[];
  source: "library" | "upload" | "described";
  description?: string;
  /** Who this person replaced, when a swap happened. */
  replaced?: string;
}

export type ShotStatus = "planned" | "rendering" | "done" | "error" | "fix";

export interface ProductionShot {
  id: string;
  /** "2.3" style label. */
  label: string;
  framing: string;
  move: string;
  action: string;
  durationSec: number;
  prompt: string;
  /** Cast tokens in this shot. */
  cast: string[];
  status: ShotStatus;
  /** Bucket key of the rendered clip. */
  clipKey?: string;
  poster?: string;
  score?: number;
  note?: string;
  /** The automatic check already re-rendered this shot once with a fixed prompt — it won't loop. */
  autoFixed?: boolean;
}

export interface ProductionScene {
  id: string;
  title: string;
  place: string;
  durationSec: number;
  shots: ProductionShot[];
}

export interface ProductionTurn {
  id: string;
  role: "you" | "director";
  text: string;
  at: string;
  /** A card the director attached: a storyboard update or an action waiting on a yes. */
  card?: { kind: "storyboard" | "render" | "note"; title: string; detail?: string; args?: Record<string, unknown>; status?: "waiting" | "done" | "declined" };
}

export type ProductionStage = "concept" | "cast" | "storyboard" | "shots" | "review" | "final";

export interface Production {
  id: string;
  title: string;
  workflowId: string;
  mode?: string;
  stage: ProductionStage;
  createdAt: string;
  updatedAt: string;
  /** The intake answers, by slot kind. */
  intake: Partial<Record<SlotKind, string>>;
  cast: CastMember[];
  refs: RefItem[];
  scenes: ProductionScene[];
  turns: ProductionTurn[];
  notes: string;
  /** Cover picture for the library. */
  cover?: string;
  /**
   * The post this was started from, in Content Creator Studio. Set by that
   * app's hand-off (social-personas/toDirector.ts) and never by Director
   * itself; it is what lets a finished clip find its way back to a calendar
   * slot instead of sitting in the library waiting to be noticed.
   */
  sourceDraft?: { personaId: string; draftId: string; title: string };
}

export interface ProductionSummary {
  id: string;
  title: string;
  workflowId: string;
  stage: ProductionStage;
  updatedAt: string;
  cover?: string;
  shots: number;
  rendered: number;
}

// --- the lab (Reverse Engineer folders) --------------------------------------

export interface RubricScore {
  id: RubricId;
  score: number;
  note: string;
}

export interface Attempt {
  /** 1, 2, 3… — never reused, never overwritten. */
  n: number;
  at: string;
  skillVersion: number;
  concept: string;
  prompts: string[];
  /** Bucket keys of the rendered clips. */
  clips: string[];
  posters: string[];
  status: "rendering" | "scored" | "failed";
  /** Why it failed, in words — a failure is never scored. */
  failure?: string;
  scores: RubricScore[];
  overall?: number;
  /** What the judge says is wrong, in order of damage. */
  problems: string[];
  judgedBy?: string;
  gpuSec?: number;
}

export interface SkillVersionRecord {
  version: number;
  at: string;
  /** Why this version exists: "written from: …", "revised after attempt 2: …". */
  reason: string;
  /** Line-level diff from the previous version's system prompt + rules. */
  diff: { added: string[]; removed: string[] };
  skill: DirectorSkill;
}

export interface LabFolder {
  workflowId: string;
  references: RefItem[];
  versions: SkillVersionRecord[];
  attempts: Attempt[];
  /** Attempt number of the best scored attempt. */
  best?: number;
  /** The version promoted to "final" (status validated at ≥ 7). */
  finalVersion?: number;
  status: "untested" | "testing" | "validated" | "below-bar";
  budget: { maxRenders: number; used: number };
}
