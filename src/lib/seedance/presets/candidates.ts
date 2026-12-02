// ---------------------------------------------------------------------------
// Research candidates — presets the weekly research job has proposed and the
// owner has not yet decided on.
//
// The job adds entries here in a pull request; they appear in the studio's
// approval dashboard as "Awaiting approval" and are never offered for
// production until the owner approves them in the app. presets.test.ts fails
// the build if any entry here claims to be approved, rejected or disabled —
// those are the owner's words, not the job's.
// ---------------------------------------------------------------------------

import type { DirectorPreset } from "./types";

export const CANDIDATE_PRESETS: DirectorPreset[] = [];
