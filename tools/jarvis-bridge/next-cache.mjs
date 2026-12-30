// ---------------------------------------------------------------------------
// Let go of a build cache nothing is using.
//
// The worktree reaper in worktree.mjs governs ~/.jarvis-harness. This is the
// other half of the same leak, in the desktop app's own worktrees: every one
// grows a `.next` of 3+ GB, plus one `.next-preview-<port>` per preview server
// that has ever run in it. Clearing them across 21 idle worktrees freed 17.8 GB
// on 2026-12-30, and nothing collected them, so they simply came back.
//
// WHY THE RULE HERE IS NOT THE WORKTREE RULE. A worktree can hold work that
// exists nowhere else, so that reaper asks whether a THREAD still owns it. A
// build cache holds no work at all: it is gitignored output, rebuilt from the
// source beside it. Losing one costs a cold rebuild and nothing else. So the
// only question worth asking is whether something is USING it right now:
//
//   - a build writing into it  — a live lock from scripts/build-lock.mjs, the
//     same function the builder uses to take that lock, so the two cannot
//     disagree about where locks live;
//   - a preview server serving it — `.next-preview-<port>` names its own port,
//     so the answer is whether anything is listening there.
//
// Deleting a cache mid-build or under a running server is the one way to cause
// real harm: `next build` then fails with errors that have nothing to do with
// the code (see build-lock.mjs's own account of two builds sharing one .next).
// Both checks exist to make that impossible, and an unreadable answer counts as
// "in use" everywhere below. A third guard covers what neither can see — a
// hand-started `npm run dev`, which serves from plain `.next` and names no
// port: the folder is RENAMED before anything is deleted, which is atomic and
// fails while anything holds it, so a busy cache is refused whole.
// ---------------------------------------------------------------------------

import { createConnection } from "node:net";
import { existsSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { isAlive, isStale, lockPathFor, readOwner } from "../../scripts/build-lock.mjs";

/** `.next-preview-3187` → 3187. `.next` → null. Anything else → undefined. */
export function portOf(name) {
  if (name === ".next") return null;
  const m = /^\.next-preview-(\d{2,5})$/.exec(String(name));
  return m ? Number(m[1]) : undefined;
}

/** The build-cache folders among a worktree's top-level entries. */
export function cachesIn(names = []) {
  return names.filter((n) => portOf(n) !== undefined);
}

/**
 * Which caches are free to delete.
 *
 * Pure, so the rule is testable without a disk: `building` and `serving` are
 * the names found to be in use. Anything in either is kept; everything else
 * goes. There is no age term, by design.
 */
export function staleCaches({ caches = [], building = [], serving = [] } = {}) {
  const busyBuild = new Set(building);
  const busyServe = new Set(serving);
  const reap = [];
  const kept = [];
  for (const name of caches) {
    if (busyBuild.has(name)) kept.push({ name, why: "a build is writing into it" });
    else if (busyServe.has(name)) kept.push({ name, why: "a preview server is serving it" });
    else reap.push(name);
  }
  return { reap, kept };
}

/** Is anything listening on 127.0.0.1:port? A refused connection means no. */
export function listening(port, { timeoutMs = 400, connect = createConnection } = {}) {
  return new Promise((done) => {
    let settled = false;
    const finish = (answer) => {
      if (settled) return;
      settled = true;
      try {
        sock.destroy();
      } catch { /* already gone */ }
      done(answer);
    };
    const sock = connect({ host: "127.0.0.1", port }, () => finish(true));
    sock.setTimeout(timeoutMs, () => finish(false));
    // Refused is the answer "nothing is there"; anything else we cannot read,
    // and an unreadable answer must not license a delete.
    sock.on("error", (e) => finish(e?.code !== "ECONNREFUSED"));
  });
}

/** Is a build holding the lock for this worktree + cache folder right now? */
export function buildRunning(worktree, distDir, now = Date.now()) {
  try {
    const lock = lockPathFor(worktree, distDir);
    if (!existsSync(lock)) return false;
    const owner = readOwner(lock);
    let age = Infinity;
    try {
      age = now - statSync(lock).mtimeMs;
    } catch { /* an unreadable lock is treated as held, below */ }
    // A lock whose builder is gone is not a build; build-lock.mjs would take it
    // over itself. Anything still live, or too young to judge, is a build.
    return !isStale(owner, now, isAlive, age);
  } catch {
    // Cannot tell → say yes. Never delete a cache we failed to clear.
    return true;
  }
}

/**
 * Delete every build cache in every worktree under `root` that nothing is using.
 *
 * Returns what went, what stayed and why, and what refused — a cache whose
 * files are locked fails rather than being half-removed.
 */
export async function reapNextCaches({ root, log = () => {}, now = Date.now } = {}) {
  const out = { removed: [], kept: [], failed: [] };
  if (!root || !existsSync(root)) return out;

  let worktrees = [];
  try {
    worktrees = readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name !== "node_modules")
      .map((e) => e.name);
  } catch {
    return out;
  }

  for (const wt of worktrees) {
    const dir = join(root, wt);
    let caches = [];
    try {
      caches = cachesIn(readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name));
    } catch {
      continue;
    }
    if (!caches.length) continue;

    const building = caches.filter((name) => buildRunning(dir, name, now()));
    const serving = [];
    for (const name of caches) {
      const port = portOf(name);
      if (typeof port === "number" && (await listening(port))) serving.push(name);
    }

    const { reap, kept } = staleCaches({ caches, building, serving });
    for (const row of kept) out.kept.push({ worktree: wt, ...row });
    for (const name of reap) {
      const path = join(dir, name);
      // Never step outside the root, whatever a name normalises to.
      if (!resolve(path).startsWith(resolve(root))) {
        out.failed.push({ worktree: wt, name, why: "it does not sit under the worktree root" });
        continue;
      }
      try {
        const bytes = sizeOf(path);
        // Rename BEFORE deleting, and let the rename be the real safety check.
        //
        // The lock and port checks above catch `next build` and the preview
        // servers, but not a `npm run dev` somebody started by hand: that
        // serves from plain `.next`, which names no port, so nothing above sees
        // it. Deleting underneath it would break it halfway through.
        //
        // A directory rename is atomic and FAILS when anything holds the folder
        // open, so a busy cache is refused whole instead of being half-removed.
        // Only once the folder is ours, under a name nothing is looking at, is
        // anything actually deleted.
        const aside = `${path}.sweeping-${process.pid}`;
        renameSync(path, aside);
        rmSync(aside, { recursive: true, force: true });
        out.removed.push({ worktree: wt, name, bytes });
      } catch (e) {
        const why = /EBUSY|EPERM|EACCES|ENOTEMPTY/i.test(String(e?.code ?? ""))
          ? "something is using it (the folder could not be moved aside)"
          : String(e?.message ?? e);
        out.failed.push({ worktree: wt, name, why });
      }
    }
  }

  if (out.removed.length || out.failed.length) {
    const gb = out.removed.reduce((n, r) => n + (r.bytes || 0), 0) / 1024 ** 3;
    log(
      `freed ${out.removed.length} build cache(s) nothing was using (${gb.toFixed(1)} GB); ` +
      `kept ${out.kept.length}; ${out.failed.length} needs a hand`,
    );
  }
  return out;
}

/** Best-effort size, for the line the owner reads. Never a reason to fail. */
function sizeOf(path) {
  let total = 0;
  const walk = (p) => {
    let entries = [];
    try {
      entries = readdirSync(p, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = join(p, e.name);
      if (e.isDirectory()) walk(full);
      else {
        try {
          total += statSync(full).size;
        } catch { /* a file that vanished mid-walk is 0 */ }
      }
    }
  };
  walk(path);
  return total;
}
