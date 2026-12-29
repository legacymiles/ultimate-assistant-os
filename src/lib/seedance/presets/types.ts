// ---------------------------------------------------------------------------
// A director preset — a complete editing philosophy, not a bag of effects.
//
// One preset configures all three vocabularies (taxonomy.ts) side by side, plus
// the rules for WHEN each technique is allowed: which sections cut fast, what a
// drop gets, how much may be layered, what to avoid. The director engine
// (direction/director.ts) reads these rules against the song's music map and a
// seed taken from the song, so the same preset makes a different edit for every
// track — it adapts; it is not a template.
//
// Presets have a lifecycle. Only `approved` ones are offered as production
// options, and only the owner can approve one: the weekly research job files
// candidates as `awaiting-approval` and has no code path to anything higher.
// ---------------------------------------------------------------------------

import type { StructureLabel } from "../audio/music-map";
import type { FxUse } from "../direction/edl";
import type { CompositionId, RenderingStyleId } from "../taxonomy";
import type { VfxStyle } from "../vfx/styles";

export type PresetStatus =
  | "researching"
  | "in-development"
  | "testing"
  | "awaiting-approval"
  | "approved"
  | "rejected"
  | "disabled";

export const PRESET_STATUSES: PresetStatus[] = [
  "researching",
  "in-development",
  "testing",
  "awaiting-approval",
  "approved",
  "rejected",
  "disabled",
];

export interface Weighted {
  id: string;
  weight: number;
}

/** A research reference: whose work was studied and what PRINCIPLE was taken. */
export interface Reference {
  who: string;
  /** The transferable principle — never a shot, a character or a whole video. */
  principle: string;
}

/** What a drop (or the biggest arrival in the song) can be given. */
export type DropMove =
  | "slowmo-snap"
  | "rapid-montage"
  | "scene-transform"
  | "performance-explode"
  | "glitch-tear"
  | "light-burst"
  | "hard-hold";

export interface PacingRule {
  /** Bars per cut, low–high. 0.5 = two cuts a bar. */
  barsPerCut: [number, number];
  /** Chance a stretch holds as one long take instead. */
  hold: number;
}

export interface DirectorPreset {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: "genre" | "cross-genre" | "experimental";
  genres: string[];
  moods: string[];
  version: number;
  createdAt: string;
  status: PresetStatus;
  references: Reference[];

  visual: {
    concept: string;
    /** Preferred rendering styles, first is the default. Never restricts the owner. */
    renderingStyles: RenderingStyleId[];
    palette: string[];
    lighting: string;
    camera: string;
    lens: string;
    setDesign: string;
  };

  composition: {
    /** Relative weights of what the film contains overall. */
    mix: Partial<Record<CompositionId, number>>;
    /** Default share of runtime on the performer (the Performance vs B-roll slider). */
    performanceShare: number;
    /** What a section of each kind leans toward. */
    bySection: Partial<Record<StructureLabel, CompositionId[]>>;
  };

  editing: {
    pacing: Partial<Record<StructureLabel, PacingRule>>;
    /** Accent-triggered moves per minute, at most. Restraint is the default. */
    accentsPerMinute: number;
    /** Short beat-synced bursts allowed (in chorus/drop only). */
    beatBursts: boolean;
    jumpCuts: number;
    flashCuts: number;
    crossCut: boolean;
  };

  sync: {
    /** 0–1: how strongly big changes snap to phrase lines vs any bar. */
    phrase: number;
    drop: DropMove[];
  };

  transitions: {
    /** Fraction of cuts that get a transition at all. The rest are clean. */
    share: number;
    palette: Weighted[];
    /** What a section change gets. */
    sectionChange: Weighted[];
  };

  vfx: {
    /** Accents on hits, chosen per moment. */
    accents: Weighted[];
    /** Per-event treatments for whole stretches (trails, mirror…). */
    treatments: Weighted[];
    /** 0–1 master intensity. */
    intensity: number;
  };

  overlays: { id: string; intensity: number; sections?: StructureLabel[] }[];

  grade: {
    stack: FxUse[];
    /** Deliberate changes of look for a section kind. Continuity otherwise. */
    shifts: Partial<Record<StructureLabel, FxUse[]>>;
  };

  camera: {
    /** Post camera treatments, chosen per event. */
    post: Weighted[];
    /** Shoot-side camera techniques written into generation prompts. */
    shoot: string[];
  };

  motion: {
    slowMotionIn: StructureLabel[];
    rampOnAccents: boolean;
    freezeOnAccents: boolean;
    stutter: boolean;
    reverse: boolean;
  };

  typography: {
    mode: "none" | "title-only" | "key-lines" | "hook" | "word-pop";
    style: "lyric-line" | "word-pop" | "kinetic-slide";
  };

  lyrics: {
    /** How to read the words — handed to the interpreter and the director. */
    approach: string;
    /** Rough share of key moments that may be shown literally. */
    literal: number;
    /** Allowed to cut against the words for effect. */
    contrast: boolean;
  };

  guidance: {
    use: string[];
    avoid: string[];
    /** Imagery this preset must not default to without a reason in the song. */
    cliches: string[];
  };

  history: PresetChange[];
  tests: PresetTest[];

  /** Set on a VFX editing style: what the viewer sees and the recipe that makes it. Director styles have none. */
  vfxStyle?: VfxStyle;
}

export interface PresetChange {
  at: string;
  version: number;
  by: "owner" | "research" | "system";
  what: string;
  /** The preset as it was BEFORE this change, for rollback. Absent on create. */
  snapshot?: Omit<DirectorPreset, "history">;
}

export interface PresetTest {
  at: string;
  song: string;
  /** QC score 0–10 of the animatic or render. */
  score: number;
  notes: string;
  kind: "animatic" | "render";
}
