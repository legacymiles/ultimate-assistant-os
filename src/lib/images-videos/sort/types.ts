import type { KnownPerson } from "@/lib/identity/signatures";
import type { NewFile, NewPile } from "../types";

export type WhoWord = "woman" | "man" | "kid" | "baby" | "oldman" | "oldwoman";
export type Category = "cooking" | "christmas" | "thanksgiving" | "birthday" | "wedding" | "beach" | "screenshot" | "meme";

/** What the text detector saw. All cheap pixel counting, no model. */
export interface TextSigns {
  /** White letters with a dark outline across the top / bottom. */
  captionTop: boolean;
  captionBottom: boolean;
  /** A plain white or black strip with writing on it. */
  bar: boolean;
}

export interface FoundFace {
  /** 128 numbers, length 1. */
  signature: number[];
  /** YuNet's confidence. */
  score: number;
  /** Width of the face in the original picture, px. */
  size: number;
  sharpness: number;
  /** Small square picture of the face for the "who is this?" page. */
  crop: string;
  who: Partial<Record<WhoWord, number>>;
}

/** What the worker reports about one file. */
export interface Analysis {
  width: number | null;
  height: number | null;
  durationMs: number | null;
  previews: NewFile["previews"];
  phash: string | null;
  sharpness: number | null;
  /** Probability per scene group ("christmas", "none_group", ...). */
  scene: Record<string, number>;
  text: TextSigns;
  faces: FoundFace[];
}

export interface AnalyzeJob {
  file: File;
  kind: "photo" | "video";
  /** Nothing about faces is loaded or computed unless this is true. */
  faces: boolean;
}

export interface Analyzer {
  analyze(job: AnalyzeJob): Promise<Analysis>;
  close(): void;
}

/** A file as the device remembers it (previews live apart). */
export interface FileRecord {
  id: string;
  file: Omit<NewFile, "previews">;
  camera: boolean;
  category: Category | null;
  /** Why the file could not be opened, in plain words. */
  problem: string | null;
  facesDone: boolean;
}

export interface FaceRecord {
  id: string;
  mediaId: string;
  /** Null once a person is named but not remembered. */
  signature: number[] | null;
  /** Good enough to start a group. Tiny and blurry faces only join one. */
  founds: boolean;
  crop: string;
  who: Partial<Record<WhoWord, number>>;
  /** Set when the owner named them or said yes. */
  identityId: string | null;
  createdAt: number;
}

/** What the owner has said, and which group became which pile. */
export interface SortState {
  pileOf: Record<string, string>;
  labels: Record<string, string>;
  names: Record<string, string>;
  apart: [string, string][];
  together: [string, string][];
  rejected: { identityId: string; faceId: string }[];
  snoozed: Record<string, number>;
  categoryPiles: Record<string, string>;
}

export const emptyState = (): SortState => ({ pileOf: {}, labels: {}, names: {}, apart: [], together: [], rejected: [], snoozed: {}, categoryPiles: {} });

export interface Question {
  id: string;
  kind: "is_person" | "same_group";
  pileId: string | null;
  otherPileId: string | null;
  identityId: string | null;
  /** The person's name, or the other group's label. */
  name: string;
  faces: string[];
  otherFaces: string[];
  faceIds: string[];
  otherFaceIds: string[];
  score: number;
}

export interface SortProgress {
  done: number;
  total: number;
  name: string;
}

export interface SortProblem {
  mediaId: string;
  name: string;
  reason: string;
}

export interface SortUpdate {
  done: number;
  total: number;
  /** Every pile so far, for the files of this run. */
  piles: NewPile[];
  /** The files finished since the last update (at most 25), ready to POST. */
  files: NewFile[];
  /** All files of this run that could not be opened. */
  problems: SortProblem[];
  doubles: number;
  /** False when the device had no room to keep a copy to carry on from. */
  resumable: boolean;
  /** Set on the last update if sorting had to stop early. */
  stopped: { reason: "full" | "canceled"; notAdded: number } | null;
}

export interface SortOptions {
  faceGrouping?: boolean;
  /** From people.knownPeople(), fetched before sorting so sorting itself stays offline. */
  known?: KnownPerson[];
  signal?: AbortSignal;
  source?: NewFile["source"];
  /** Where the worker file is served, when the bundler cannot make it (proof page). */
  workerUrl?: string;
  /** Folder holding models/ and ort/. */
  assetBase?: string;
}
