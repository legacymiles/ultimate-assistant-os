// ---------------------------------------------------------------------------
// Video production knowledge — the shape of what Reverse Engineer learns.
//
// Reverse Engineer (the H3 Prompt Lab's Reverse step, plus the Study pass that
// watches a whole reference with its audio) turns every reference it studies
// into entries here. The video chat reads them back, filtered by the kind of
// production being made, so a thriller gets thriller technique and a reaction
// video gets reaction technique — never one generic template.
//
// Pure: no imports with side effects, safe in the browser, the server and tests.
// ---------------------------------------------------------------------------

/** The kinds of production the owner makes. Every entry is tagged with one or more. */
export const PRODUCTION_TYPES = [
  "funny-3d",
  "character-swap",
  "reaction",
  "commentary",
  "cinematic",
  "short-film",
  "music-video",
  "suspense",
  "action",
  "social-short",
  "recreation",
  "captions",
  "meme",
] as const;

export type ProductionType = (typeof PRODUCTION_TYPES)[number];

export const PRODUCTION_LABEL: Record<ProductionType, string> = {
  "funny-3d": "Funny 3D animation",
  "character-swap": "Character swap",
  reaction: "Reaction video",
  commentary: "Commentary overlay",
  cinematic: "Cinematic transformation",
  "short-film": "Short film",
  "music-video": "Music video",
  suspense: "Suspense / thriller",
  action: "Action sequence",
  "social-short": "Social media short",
  recreation: "Video recreation",
  captions: "Subtitles & captions",
  meme: "Meme",
};

/**
 * What kind of knowledge an entry is.
 *  technique  a way of doing something that works ("write the camera move as a plain big verb")
 *  failure    a generation error and its cause ("two people in frame → H3 merges faces")
 *  example    a studied reference, what it is and why it works
 *  template   a reusable prompt structure for a production type
 *  workflow   a pipeline that produced a result (which engines, in which order)
 *  capability something a workflow needs that may be missing ("matting: RVM not installed")
 */
export type KnowledgeKind = "technique" | "failure" | "example" | "template" | "workflow" | "capability";

export const KIND_LABEL: Record<KnowledgeKind, string> = {
  technique: "Technique",
  failure: "Failure pattern",
  example: "Studied example",
  template: "Prompt template",
  workflow: "Workflow",
  capability: "Capability",
};

/**
 * How far an entry is trusted. It only climbs on evidence:
 *  hypothesis  read off a reference, never rendered
 *  tested      rendered at least once with a judged result
 *  proven      won a paired comparison, or the owner marked it proven
 *  retired     wrong or superseded — kept so it is never re-learned
 */
export type Confidence = "hypothesis" | "tested" | "proven" | "retired";

export const CONFIDENCE_RANK: Record<Confidence, number> = { proven: 3, tested: 2, hypothesis: 1, retired: 0 };

/** Where a piece of evidence came from. */
export interface KnowledgeEvidence {
  source: "study" | "blueprint" | "generation" | "recreation" | "owner" | "revision" | "agent";
  /** The id of the thing in that source (study id, generation id…), when there is one. */
  ref?: string;
  note: string;
  at: string;
}

export interface KnowledgeEntry {
  id: string;
  kind: KnowledgeKind;
  /** One line, plain words. Also the dedupe key (normalised). */
  title: string;
  /** The usable instruction: what to do, or what goes wrong and how to avoid it. */
  body: string;
  types: ProductionType[];
  /** Engines it applies to ("h3", "viggle", "ffmpeg"…). Empty = engine-independent. */
  engines: string[];
  confidence: Confidence;
  evidence: KnowledgeEvidence[];
  /** How many times the chat has been handed this entry. */
  uses: number;
  createdBy: "reverse-engineer" | "owner" | "agent";
  createdAt: string;
  updatedAt: string;
}

/** A shot of a studied reference, as the Study pass reads it. */
export interface StudyScene {
  start: number;
  end: number;
  what: string;
  camera: string;
  characters: string;
  audio: string;
}

/**
 * What the Study pass learns from watching one whole reference with its audio.
 * The Lab's Reverse step already describes every shot visually; this is the
 * layer above it — why the video works and how to rebuild it.
 */
export interface Study {
  id: string;
  /** The link it came from, or the file name of an upload. */
  source: string;
  title: string;
  /** Which kinds of production this reference is an example of. */
  types: ProductionType[];
  summary: string;
  /** What makes it funny / tense / entertaining — the reason anyone watches it. */
  hook: string;
  pacing: string;
  audio: string;
  dialogue: string;
  textOnScreen: string;
  editing: string;
  scenes: StudyScene[];
  recreation: {
    /** One continuous generation, or split into shots — and why. */
    approach: "one-continuous" | "split-shots";
    why: string;
    /** Capabilities a faithful recreation needs (character animation, lip-sync, matting…). */
    needs: string[];
    /** The needs no installed engine can do — become "capability" entries. */
    missing: string[];
    /** Steps, in order, with the engine for each. */
    steps: string[];
  };
  /** The lessons it yields — become knowledge entries. */
  lessons: Array<{ kind: KnowledgeKind; title: string; body: string; types: ProductionType[]; engines: string[] }>;
  /** Set when the vision model could not watch the video itself. */
  notice?: string;
  watchedVideo: boolean;
  model: string;
  /** The Lab blueprint made from the same reference, when there is one. */
  blueprintId?: string;
  /** The studied video, kept so the recreation side-by-side can play the original. */
  video?: { key: string; contentType: string; bytes: number };
  createdAt: string;
}

export interface StudyMeta {
  id: string;
  source: string;
  title: string;
  types: ProductionType[];
  scenes: number;
  lessons: number;
  watchedVideo: boolean;
  blueprintId?: string;
  createdAt: string;
}

export interface KnowledgeDoc {
  schema: 1;
  entries: KnowledgeEntry[];
  /** Summaries; each full study is its own doc. */
  studies: StudyMeta[];
}

export const EMPTY_KNOWLEDGE: KnowledgeDoc = { schema: 1, entries: [], studies: [] };
