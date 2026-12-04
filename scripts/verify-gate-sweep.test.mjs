import { describe, expect, it } from "vitest";
import { gateModulesName, orphansIn, pidOf } from "./verify-gate-sweep.mjs";

const PREFIX = "verify-gate-jarvis-plugins-studios-";
const name = (pid, sha = "2d4697b33b4a") => `${PREFIX}${sha}-${pid}`;
const alive = () => true;
const dead = () => false;

describe("reading a gate worktree's name", () => {
  it("takes the pid off the end, even though the repo name has hyphens in it", () => {
    expect(pidOf(name(17156), PREFIX)).toBe(17156);
  });
  it("ignores anything else sharing tmpdir", () => {
    for (const other of ["verify-tip-2d4697b3", "npm-cache", "", PREFIX.slice(0, -1)]) {
      expect(pidOf(other, PREFIX)).toBe(null);
    }
  });
  it("ignores a name that ends in something that is not a pid", () => {
    expect(pidOf(`${PREFIX}2d4697b33b4a-`, PREFIX)).toBe(null);
    expect(pidOf(`${PREFIX}2d4697b33b4a-wip`, PREFIX)).toBe(null);
    expect(pidOf(`${PREFIX}2d4697b33b4a--3`, PREFIX)).toBe(null);
  });
});

describe("which leftover worktrees may be reclaimed", () => {
  it("the ones whose run is gone", () => {
    expect(orphansIn([name(10), name(20)], PREFIX, 999, dead)).toEqual([name(10), name(20)]);
  });

  // The whole reason the pid is in the path. Removing a worktree a run is
  // still using unlinks its node_modules mid-verify and has already produced
  // a pass stamp for a commit that was red.
  it("never one whose run is still going", () => {
    expect(orphansIn([name(10), name(20)], PREFIX, 999, alive)).toEqual([]);
  });

  it("never our own, however the liveness check answers", () => {
    expect(orphansIn([name(4242)], PREFIX, 4242, dead)).toEqual([]);
  });

  it("leaves everything else in tmpdir alone", () => {
    const others = ["verify-tip-2d4697b3", "verify-gate-other-repo-abc-5", "chrome-profile"];
    expect(orphansIn([...others, name(7)], PREFIX, 999, dead)).toEqual([name(7)]);
  });

  it("sweeps the dead and spares the live in one pass", () => {
    const seen = [];
    const onlyPid7IsAlive = (pid) => {
      seen.push(pid);
      return pid === 7;
    };
    expect(orphansIn([name(7), name(8)], PREFIX, 999, onlyPid7IsAlive)).toEqual([name(8)]);
    expect(seen).toEqual([7, 8]); // asked about each, guessed at neither
  });
});

/**
 * The gate's own node_modules.
 *
 * It had none: it junctioned the repo's install into its throwaway checkout,
 * so every run was a writer on the install the owner and every other session
 * use — and a live link to it sat inside a directory that teardown and `git
 * worktree remove` delete. Twice in one afternoon that left node_modules/.bin
 * empty and two declared packages unextracted, and the gate then failed the
 * NEXT run at whichever binary npm reached for first.
 */
describe("the gate's own node_modules", () => {
  it("is named from the lockfile, so one install serves every run until the dependencies change", () => {
    const lock = '{"name":"x","lockfileVersion":3}';
    expect(gateModulesName(lock)).toBe(gateModulesName(lock));
    expect(gateModulesName(lock)).not.toBe(gateModulesName('{"name":"x","lockfileVersion":4}'));
  });

  it("is never the repo's own node_modules — the name says whose it is", () => {
    expect(gateModulesName("{}")).toMatch(/^verify-gate-modules-[0-9a-f]{12}$/);
  });

  it("still names a directory when there is no lockfile to read", () => {
    expect(gateModulesName("")).toMatch(/^verify-gate-modules-[0-9a-f]{12}$/);
    expect(gateModulesName(undefined)).toBe(gateModulesName(""));
  });
});
