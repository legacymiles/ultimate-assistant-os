// ---------------------------------------------------------------------------
// Which leftover gate worktrees may be reclaimed.
//
// This lives apart from verify-gate-hook.mjs because the hook runs the whole
// gate the moment it is imported, and the decision made here is the part that
// can do damage: every one of these directories holds a live link to a
// node_modules, and tearing down a worktree that a run is still using is the
// precise bug the pid in its name was added to prevent. So the decision is a
// pure function over a directory listing, and the hook does the deleting.
//
// Since the gate installs its own node_modules (gateModulesName below), those
// links no longer point at the repo's install, so reclaiming one costs at worst
// the gate's cached install rather than the owner's.
// ---------------------------------------------------------------------------

import { createHash } from "node:crypto";

import { isAlive } from "./build-lock.mjs";

/**
 * The name of the node_modules the gate installs for ITSELF, from the lockfile
 * that decides its contents.
 *
 * The gate used to junction the repo's own node_modules into its throwaway
 * checkout, because installing one per run costs minutes. That made every gate
 * run a writer on the install the owner and every other session are using, and
 * put a live link to it inside a directory that teardown, `git worktree
 * remove`, or anything killing a run mid-flight will delete. Twice in one
 * afternoon it left node_modules/.bin empty and two declared packages
 * unextracted — which failed the NEXT run at whichever binary npm reached for
 * first, so the gate reported a red that was its own doing.
 *
 * Keyed by the lockfile so the install is reused until the dependencies
 * actually change: one `npm ci` per lockfile, not one per run.
 */
export function gateModulesName(lockText) {
  const key = createHash("sha256").update(lockText ?? "").digest("hex").slice(0, 12);
  return `verify-gate-modules-${key}`;
}

/**
 * The pid a gate worktree's name ends in, or null if the name is not one.
 *
 * The name is `verify-gate-<repo>-<sha12>-<pid>`, and <repo> holds hyphens of
 * its own (`jarvis-plugins-studios` does), so what follows the prefix is
 * matched WHOLE rather than read off the end. Taking the text after the last
 * hyphen was the first version of this, and it read `<sha>--3` as pid 3 —
 * a name the hook would never write, pointed at a pid it never owned.
 */
const TAIL = /^[0-9a-f]{12}-([1-9][0-9]*)$/;

export function pidOf(name, prefix) {
  if (!name.startsWith(prefix)) return null;
  const m = TAIL.exec(name.slice(prefix.length));
  return m ? Number(m[1]) : null;
}

/**
 * The names in `names` that belong to gate runs which are over.
 *
 * Only a pid that is definitely gone counts. A pid that still answers is a
 * concurrent run — leave it. A pid the OS will not let us signal, and a pid
 * that has been recycled by some unrelated process, both read as alive and
 * their directory simply stays: that is the harmless way to be wrong, and it
 * is why a leftover worktree is not treated as proof that a run has ended.
 */
export function orphansIn(names, prefix, me, alive = isAlive) {
  return names.filter((name) => {
    const pid = pidOf(name, prefix);
    return pid !== null && pid !== me && !alive(pid);
  });
}
