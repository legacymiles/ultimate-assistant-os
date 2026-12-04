// What the Jarvis Tutorials screen is handed by /api/tutorial-studio.
//
// The server works out the parts that must not be re-derived in the browser —
// whether a tutorial may be approved, where this reader got to, what the last
// health check said — so one rule has one home.

import type { Check } from "@/lib/tutorial-studio/engine";
import type { HealthReport, Progress, Tutorial } from "@/lib/tutorial-studio/types";
import type { TutorialApp } from "@/lib/tutorial-studio/facts";

export type { TutorialApp };

export interface StudioTutorial extends Tutorial {
  check: Check;
  progress: Progress | null;
  health: HealthReport | null;
}

export interface StudioView {
  tutorials: StudioTutorial[];
  apps: TutorialApp[];
  /** False when no AI key is set — the screen says so rather than failing. */
  ai: boolean;
  now: string;
  /** Set by the server when an action was refused, in plain English. */
  error?: string;
  /** The id of a tutorial just drafted, so the screen can open it. */
  drafted?: string;
  byAi?: boolean;
  /** Why the draft came from the record instead of Jarvis. */
  why?: string;
  /** One sentence about the health check just run. */
  health?: string;
}
