// ---------------------------------------------------------------------------
// Jarvis Tutorials — what a tutorial is.
//
// A tutorial belongs to ONE app slug from the catalog, and is a list of steps
// that each point at a REAL element on that app's screen. That is the whole
// point of this app: a walk-through that names a button nobody can find is
// worse than no walk-through, because the reader concludes the app is broken
// rather than the instructions.
//
// So a step's target is an ordered list of selectors rather than one string.
// The runner tries them in order and uses the first that is actually on the
// page; if none of them are, the step is SKIPPED with a plain-English note
// instead of highlighting nothing. `data-tutorial="<id>"` hooks are the first
// choice, because a class name changes the next time someone restyles a panel
// and a hook does not.
// ---------------------------------------------------------------------------

/** Which screen a step belongs to. A phone has no sidebar; a laptop has no Back button. */
export type Device = "any" | "phone" | "laptop";

export const DEVICES: Device[] = ["any", "phone", "laptop"];

export const DEVICE_LABEL: Record<Device, string> = {
  any: "Both",
  phone: "Phone only",
  laptop: "Laptop only",
};

/** Where the popover sits next to the thing it is pointing at. */
export type Side = "top" | "right" | "bottom" | "left" | "over";

export const SIDES: Side[] = ["top", "right", "bottom", "left", "over"];

export interface TutorialStep {
  id: string;
  /** A short line: what this step is about. Becomes the popover's heading. */
  title: string;
  /** What to do, in plain English. One or two sentences. */
  body: string;
  /**
   * Selectors tried in order; the first one on the page wins. Empty on
   * purpose for a step about the whole screen (a welcome or a sign-off), and
   * for a step whose picture carries it.
   */
  targets: string[];
  side: Side;
  device: Device;
  /** A picture, for a step the website cannot highlight — an iPhone setting. */
  image?: string;
  /**
   * What to say when none of the targets are on the page. Left empty, the
   * runner writes one from the step's title, so there is always a sentence.
   */
  missingNote?: string;
  /** The route this step lives on, when a tutorial crosses more than one page. */
  path?: string;
}

export type TutorialStatus = "draft" | "approved";

/** Where the draft came from. Shown to the owner, because it changes how hard to read it. */
export type DraftSource = "ai" | "offline" | "hand";

export const SOURCE_LABEL: Record<DraftSource, string> = {
  ai: "Written by Jarvis",
  offline: "Drafted from the app's own record",
  hand: "Written by hand",
};

export interface Tutorial {
  id: string;
  /** An app slug from `src/lib/catalog.ts` — one engine, every app. */
  slug: string;
  title: string;
  summary: string;
  steps: TutorialStep[];
  status: TutorialStatus;
  source: DraftSource;
  /** Set only by a person pressing Approve. Nothing AI-written publishes without it. */
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
  /** Why the draft is what it is — "no AI key, so these came from the record". */
  note?: string;
  /** Words that should launch this tutorial when someone asks Jarvis a question. */
  keywords: string[];
}

/** How far one account got through one tutorial. */
export interface Progress {
  tutorialId: string;
  /** The index of the step they are on, within the steps their device sees. */
  stepIndex: number;
  done: boolean;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
  /** Step ids that were skipped because their target was not on the page. */
  skipped: string[];
}

/** One step's verdict from a health check. */
export type StepState = "ok" | "picture" | "screen" | "missing" | "fragile";

export interface StepHealth {
  stepId: string;
  title: string;
  state: StepState;
  /** The selector that matched, for "ok" and "fragile". */
  selector?: string;
  note?: string;
}

export interface HealthReport {
  tutorialId: string;
  checkedAt: string;
  /** The route the steps were checked against. */
  path: string;
  steps: StepHealth[];
  /** How many steps would point at nothing right now. */
  dead: number;
  /** How many matched something brittle rather than a hook. */
  shaky: number;
}

export interface StudioDoc {
  tutorials: Tutorial[];
  progress: Progress[];
  health: HealthReport[];
}
