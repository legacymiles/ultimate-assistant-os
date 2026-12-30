import { describe, expect, it } from "vitest";
import { orphansOf, reparsePoints } from "./worktree.mjs";

// The leak this guards: the bridge keeps `sessions` in memory, so a restart
// leaves every worktree without an owner while all the folders are still
// there. Nothing reconciled that, and the 24/7 agents cut a fresh worktree per
// run — 80 folders and 40 GB in 48 hours (2026-12-30).
describe("orphansOf", () => {
  it("keeps a worktree whose thread is running", () => {
    const { reap, kept } = orphansOf({
      dirs: ["finish-the-god-s-army-97cf20"],
      live: ["a1b2c3d4-0000-0000-0000-00000097cf20"],
    });
    expect(reap).toEqual([]);
    expect(kept[0].why).toBe("a thread is running in it");
  });

  it("keeps uncommitted work however old the folder is", () => {
    // The owner's own objection to reaping on age: "what if i am still working
    // on a session after a day and it just deletes it".
    const { reap, kept } = orphansOf({
      dirs: ["ancient-thread-aaa111"],
      live: [],
      dirty: ["ancient-thread-aaa111"],
    });
    expect(reap).toEqual([]);
    expect(kept[0].why).toBe("it has uncommitted changes");
  });

  it("reaps a clean worktree with no thread left", () => {
    expect(orphansOf({ dirs: ["run-the-software-facto-de53be"], live: [] }).reap)
      .toEqual(["run-the-software-facto-de53be"]);
  });

  it("treats everything from before a restart as nobody's", () => {
    const dirs = ["a-de53be", "b-28e9bb", "c-529e22"];
    expect(orphansOf({ dirs, live: [] }).reap).toEqual(dirs);
  });

  it("matches ownership on the id's last 6, not on the slug", () => {
    // Two runs of the SAME agent differ only in the suffix, so matching the
    // slug would keep every run an agent ever made.
    const { reap, kept } = orphansOf({
      dirs: ["keep-closing-the-gap-b-5e228f", "keep-closing-the-gap-b-abd77f"],
      live: ["00000000-0000-0000-0000-0000005e228f"],
    });
    expect(reap).toEqual(["keep-closing-the-gap-b-abd77f"]);
    expect(kept).toHaveLength(1);
  });

  it("keeps a live thread and a dirty folder at the same time", () => {
    const { reap, kept } = orphansOf({
      dirs: ["live-111111", "dirty-222222", "stale-333333"],
      live: ["x-111111"],
      dirty: ["dirty-222222"],
    });
    expect(reap).toEqual(["stale-333333"]);
    expect(kept).toHaveLength(2);
  });

  it("ignores a live id too short to carry a suffix", () => {
    // `live` arrives from two places; an empty id must not match every folder
    // whose name happens to end in nothing.
    expect(orphansOf({ dirs: ["stale-444444"], live: [""] }).reap).toEqual(["stale-444444"]);
  });

  it("is not an error with nothing to look at", () => {
    expect(orphansOf({})).toEqual({ reap: [], kept: [] });
  });
});

// The accident that made this hardening necessary: on Windows
// `git worktree remove --force` recurses INTO a node_modules junction instead of
// unlinking it, and deletes what it points at. A bulk cleanup of 79 harness
// worktrees wiped the main checkout's node_modules outright (2026-12-30).
describe("reparsePoints", () => {
  const fakeStat = (links) => (p) => ({ isSymbolicLink: () => links.includes(String(p).split(/[\\/]/).pop()) });

  it("finds every link at the top level, not only node_modules", () => {
    const names = reparsePoints(
      "/wt",
      () => ["node_modules", "src", ".next", "package.json"],
      fakeStat(["node_modules", ".next"]),
    );
    expect(names).toEqual(["node_modules", ".next"]);
  });

  it("reports nothing when every entry is a real folder", () => {
    expect(reparsePoints("/wt", () => ["src", "docs"], fakeStat([]))).toEqual([]);
  });

  it("is not an error on a folder it cannot read", () => {
    expect(reparsePoints("/gone", () => { throw new Error("ENOENT"); }, fakeStat([]))).toEqual([]);
  });

  it("skips an entry it cannot stat rather than claiming it is a link", () => {
    const names = reparsePoints(
      "/wt",
      () => ["ok", "locked"],
      (p) => {
        if (String(p).endsWith("locked")) throw new Error("EPERM");
        return { isSymbolicLink: () => true };
      },
    );
    expect(names).toEqual(["ok"]);
  });
});
