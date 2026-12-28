// ---------------------------------------------------------------------------
// Soundprint — the shapes.
//
// A Soundprint is the musical twin of Image Studio's Styleprint: a reusable
// description of what makes a piece of music worth recreating, kept apart from
// the recording it was heard in. Plain data only — every one of these crosses
// the wire and is stored as JSON.
//
// The one distinction this file exists to keep: a Soundprint has TWO outputs
// that are never merged.
//
//   overview — 2–3 paragraphs a person reads. Producer to producer.
//   prompt   — the long, sectioned instruction set (A–L) a music generator is
//              driven by. Stored whole, shown only when asked for, and the
//              thing Create Music actually sends.
//
// And one honesty rule: everything about a source song says where it came
// from. "measured" is DSP on the real samples. "heard" is a listening model
// that was sent the audio. Nothing else may claim to know what is in a song.
// ---------------------------------------------------------------------------

/** The twelve sections of the full generation prompt, in the order a generator reads them. */
export const PROMPT_SECTIONS = [
  { id: "identity", letter: "A", label: "Musical identity" },
  { id: "rhythm", letter: "B", label: "Tempo and rhythmic foundation" },
  { id: "instrumentation", letter: "C", label: "Instrumentation and sound design" },
  { id: "vocals", letter: "D", label: "Vocal identity" },
  { id: "chorus", letter: "E", label: "Chorus and hook construction" },
  { id: "songwriting", letter: "F", label: "Songwriting and melody" },
  { id: "structure", letter: "G", label: "Song structure and arrangement" },
  { id: "production", letter: "H", label: "Production and mixing" },
  { id: "emotion", letter: "I", label: "Emotional direction" },
  { id: "execution", letter: "J", label: "Creative execution instructions" },
  { id: "negative", letter: "K", label: "Negative instructions" },
  { id: "originality", letter: "L", label: "Originality" },
] as const;

export type PromptSectionId = (typeof PROMPT_SECTIONS)[number]["id"];
export type PromptSections = Record<PromptSectionId, string>;

/** What kind of idea a technique is. The chat uses it to tell "the whole sound" from "that one trick". */
export const TECHNIQUE_KINDS = [
  "vocal-arrangement",
  "songwriting",
  "production",
  "arrangement",
  "rhythm",
  "sound",
  "moment",
] as const;
export type TechniqueKind = (typeof TECHNIQUE_KINDS)[number];

/** How sure we are, and why. Shown on every claim about a source song. */
export type Evidence = "measured" | "heard" | "needs-confirmation" | "chosen";

export interface Technique {
  label: string;
  kind: TechniqueKind;
  /** One or two plain sentences: what it is and why it works. */
  detail: string;
  evidence: Evidence;
  /** Which source song it came from, when it came from one. */
  sourceId?: string;
}

export interface Vocalist {
  role: string;
  voice: string;
}

/** The structured half — what a generator or the combiner can compare field by field. */
export interface StructuredProfile {
  genres: string[];
  subgenres: string[];
  bpm: number | null;
  bpmEvidence: Evidence | null;
  /** "half-time bounce", "straight four-on-the-floor"… */
  feel: string;
  key: string | null;
  /** 1–10. */
  energy: number;
  mood: string[];
  vocalists: Vocalist[];
  vocalArrangement: string[];
  instruments: string[];
  chorusArchitecture: string;
  songwritingTechniques: string[];
  productionTechniques: string[];
  /** The section order, e.g. ["intro", "verse", "chorus", …]. */
  arrangement: string[];
  emotion: string;
}

/** The content of a Soundprint — what is versioned. */
export interface SoundprintSpec {
  name: string;
  /** 2–3 paragraphs, separated by a blank line. */
  overview: string;
  tags: string[];
  techniques: Technique[];
  prompt: PromptSections;
  profile: StructuredProfile;
  /** Two hues for the generated cover, picked from the song's own brightness and energy. */
  hues: [number, number];
}

// ----- source songs ----------------------------------------------------------

export interface MeasuredSection {
  id: string;
  label: string;
  startSec: number;
  endSec: number;
  /** 0–1, normalised to the track. */
  energy: number;
  /** Fraction with vocals over it, when known; null when nothing heard words. */
  vocals: number | null;
  confidence: number;
  rising: boolean;
}

/** Everything DSP established about one song. Every number here was computed from its samples. */
export interface MeasuredSummary {
  bpm: number;
  bpmConfidence: number;
  key: string;
  keyConfidence: number;
  brightness: string;
  /** 0–1 spectral brightness, for the cover. */
  brightness01: number;
  percussion: string;
  dynamics: string;
  density: string;
  stereo: string;
  meter: number;
  tempoStable: boolean;
  /** "slow burn → peak at 2:41 → fade". */
  arc: string;
  sections: MeasuredSection[];
  /** One value per bar, 0–1. */
  energyCurve: number[];
}

export type MomentKind = "section" | "drop" | "vocal-in" | "silence" | "peak" | "build" | "heard";

/** A place in a song you can click to hear. */
export interface Moment {
  id: string;
  atSec: number;
  endSec?: number;
  label: string;
  kind: MomentKind;
  detail?: string;
  /** measured = the DSP found it; heard = the listening model placed it (≈, snapped when a measured one is close). */
  evidence: "measured" | "heard";
  /** 0–1. */
  confidence: number;
}

export interface HeardObservation {
  what: string;
  kind: TechniqueKind;
  /** Seconds on the song's clock, when the listener could place it. */
  atSec?: number;
  endSec?: number;
  confidence: number;
}

/** What a listening model reported after being sent the audio. */
export interface HearingNotes {
  model: string;
  /** The stretch of the song it was sent, on the song's clock. */
  heardFrom: number;
  heardTo: number;
  summary: string;
  genres: string[];
  vocals: {
    performers: string;
    /** How sure it is about the number of separate singers — layered vocals are not a duet. */
    performersConfidence: number;
    description: string;
  };
  chorus: string;
  observations: HeardObservation[];
  /** The lyric's subject in a few words. Never the words themselves. */
  theme: string;
  /** Anything it could not tell. */
  unsure: string[];
  /** A follow-up listen asked a question; this is the answer. */
  question?: string;
  answer?: string;
}

export interface SoundSource {
  id: string;
  /** What the person calls it in chat — "the first song". */
  name: string;
  fileName: string;
  mime: string;
  bytes: number;
  durationSec: number;
  /** Key in the private audio bucket; absent while uploading or when the upload failed. */
  audioKey?: string;
  /** ~400 normalised 0–1 peaks for the waveform. */
  peaks: number[];
  measured: MeasuredSummary | null;
  hearing: HearingNotes | null;
  /** Follow-up listens the chat asked for. */
  relistens: HearingNotes[];
  moments: Moment[];
  /** Why something is missing, in plain words. */
  notes: string[];
  addedAt: string;
}

// ----- the conversation ------------------------------------------------------

export interface ChatTurn {
  id: string;
  role: "user" | "jarvis";
  text: string;
  at: string;
  /** Which brain answered (plan / cloud / free). */
  brain?: string;
  /** The ladder stepped down — one sentence why. */
  note?: string;
  /** Prompt sections this turn rewrote. */
  changed?: string[];
  suggestions?: string[];
  /** A moment the reply points at, so it can be played. */
  moment?: { sourceId: string; atSec: number; endSec?: number };
  /** The turn asked the listener to hear a stretch again. */
  listened?: { sourceId: string; startSec: number; endSec: number };
}

export interface SoundprintVersion {
  version: number;
  savedAt: string;
  note: string;
  spec: SoundprintSpec;
}

/** A parent Soundprint this one was combined from: a snapshot, so later edits to it don't rewrite this one. */
export interface ParentPrint {
  id: string;
  name: string;
  version: number;
  spec: SoundprintSpec;
}

/** The whole record: a draft while it is being made, a saved Soundprint after. */
export interface SoundprintRecord {
  id: string;
  ownerId: string;
  status: "draft" | "saved";
  createdAt: string;
  updatedAt: string;
  sources: SoundSource[];
  parents: ParentPrint[];
  /** The working spec — what the chat is editing. Null until the first analysis lands. */
  spec: SoundprintSpec | null;
  chat: ChatTurn[];
  /** Saved versions, oldest first. Empty for a draft. */
  versions: SoundprintVersion[];
}

/** One line of the library — enough to draw a card without reading the record. */
export interface SoundprintSummary {
  id: string;
  status: "draft" | "saved";
  name: string;
  /** The first paragraph of the overview, trimmed. */
  blurb: string;
  tags: string[];
  techniques: string[];
  hues: [number, number];
  version: number;
  /** The working copy has edits that are not in a saved version yet. */
  dirty: boolean;
  sources: string[];
  bpm: number | null;
  createdAt: string;
  updatedAt: string;
}
