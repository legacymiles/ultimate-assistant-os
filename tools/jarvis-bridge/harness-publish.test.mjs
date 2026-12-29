import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { onlyPreviewTouched, publishWork, reachingFiles, secretFiles } from "./harness-publish.mjs";

const g = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const put = (dir, file, text) => {
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), text);
};

/** A real GitHub-shaped setup on disk: a bare origin, the owner's checkout, and a build's worktree. */
function site() {
  const dir = mkdtempSync(path.join(tmpdir(), "jarvis-publish-"));
  const origin = path.join(dir, "origin.git");
  const repo = path.join(dir, "repo");
  const work = path.join(dir, "work");
  g(dir, "init", "-q", "--bare", "-b", "main", origin);
  g(dir, "clone", "-q", origin, repo);
  for (const [k, v] of [["user.name", "t"], ["user.email", "t@example.test"], ["core.autocrlf", "false"]]) g(repo, "config", k, v);
  put(repo, "page.txt", "small\n");
  put(repo, "other.txt", "one\n");
  put(repo, "src/lib/timeline/feature-log.json", "[]\n");
  g(repo, "checkout", "-q", "-B", "main");
  g(repo, "add", "-A");
  g(repo, "commit", "-qm", "first");
  g(repo, "push", "-q", "origin", "main");
  g(repo, "worktree", "add", "-q", "-B", "jarvis-x", work, "HEAD");
  const live = (file) => g(origin, "show", `main:${file}`);
  /** Somebody else's change landing on the site meanwhile. */
  const elsewhere = (file, text) => {
    const c = path.join(dir, `c${Math.random()}`);
    g(dir, "clone", "-q", origin, c);
    g(c, "config", "user.name", "o");
    g(c, "config", "user.email", "o@example.test");
    put(c, file, text);
    g(c, "add", "-A");
    g(c, "commit", "-qm", "elsewhere");
    g(c, "push", "-q", "origin", "HEAD:main");
  };
  return { origin, repo, work, live, elsewhere };
}

/** Real git; `gh` answered from the bare origin, which it really merges into. */
function runner(s, { deploy = "success" } = {}) {
  const calls = [];
  let merged = "";
  const run = async (command, args, cwd) => {
    if (command !== "gh") {
      try {
        return { ok: true, out: execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }), err: "" };
      } catch (e) {
        return { ok: false, out: String(e.stdout ?? ""), err: String(e.stderr ?? e.message) };
      }
    }
    calls.push(args.slice(0, 2).join(" "));
    const ok = (out) => ({ ok: true, out, err: "" });
    if (args[1] === "list") return ok("");
    if (args[1] === "create") return ok("https://github.test/pull/1\n");
    if (args[1] === "merge") {
      const sha = args[args.indexOf("--match-head-commit") + 1];
      expect(g(s.origin, "rev-parse", "jarvis-x")).toBe(sha);
      g(s.origin, "update-ref", "refs/heads/main", sha);
      merged = sha;
      return ok("");
    }
    if (args[1] === "view") return ok(merged ? `MERGED ${merged}` : "OPEN ");
    return ok(`build\tcompleted\tfailure\nWorkers Builds: site\tcompleted\t${deploy}\n`);
  };
  return { run, calls };
}

const go = (s, r, over = {}) =>
  publishWork({ path: s.work, repo: s.repo, branch: "jarvis-x", base: "main", title: "Site: bigger", run: r.run, wait: async () => {}, ...over });

describe("putting a build live", { timeout: 60_000 }, () => {
  it("saves, merges and waits for the site, and brings the owner's checkout along", async () => {
    const s = site();
    put(s.work, "page.txt", "huge\n");
    put(s.work, "new.txt", "new\n");
    const steps = [];
    const got = await go(s, runner(s), { step: (t) => steps.push(t) });
    expect(got).toEqual({ state: "live", why: "", pr: "https://github.test/pull/1" });
    expect(s.live("page.txt")).toBe("huge");
    expect(s.live("new.txt")).toBe("new");
    expect(readFileSync(path.join(s.repo, "page.txt"), "utf8")).toBe("huge\n");
    expect(steps.length).toBeGreaterThan(2);
  });

  it("keeps what landed on the site while it was being built", async () => {
    const s = site();
    put(s.work, "page.txt", "huge\n");
    s.elsewhere("other.txt", "two\n");
    expect((await go(s, runner(s))).state).toBe("live");
    expect([s.live("page.txt"), s.live("other.txt")]).toEqual(["huge", "two"]);
  });

  it("stops on a real clash, says where, and leaves both sides alone", async () => {
    const s = site();
    put(s.work, "page.txt", "huge\n");
    s.elsewhere("page.txt", "tiny\n");
    const r = runner(s);
    const got = await go(s, r);
    expect(got.state).toBe("failed");
    expect(got.why).toContain("page.txt");
    expect(s.live("page.txt")).toBe("tiny");
    expect(readFileSync(path.join(s.work, "page.txt"), "utf8")).toBe("huge\n");
    expect(g(s.work, "status", "--porcelain")).toBe("");
    expect(r.calls).toEqual([]);
  });

  it("does not stop on a clash in a file a script writes", async () => {
    const s = site();
    put(s.work, "page.txt", "huge\n");
    put(s.work, "src/lib/timeline/feature-log.json", "[1]\n");
    s.elsewhere("src/lib/timeline/feature-log.json", "[2]\n");
    expect((await go(s, runner(s))).state).toBe("live");
    expect(s.live("src/lib/timeline/feature-log.json")).toBe("[2]");
  });

  it("asks before carrying the owner's own unpublished work, then does as told", async () => {
    const s = site();
    put(s.repo, "draft.txt", "not yet\n");
    g(s.repo, "add", "-A");
    g(s.repo, "commit", "-qm", "My secret draft");
    g(s.work, "reset", "-q", "--hard", "main");
    put(s.work, "page.txt", "huge\n");
    const got = await go(s, runner(s));
    expect(got.state).toBe("held");
    expect(got.why).toContain("My secret draft");
    expect(s.live("page.txt")).toBe("small");
    expect((await go(s, runner(s), { sure: true })).state).toBe("live");
  });

  it("asks before publishing something that reaches past the page", async () => {
    const s = site();
    put(s.work, ".github/workflows/x.yml", "on: push\n");
    const got = await go(s, runner(s));
    expect(got).toMatchObject({ state: "held" });
    expect(got.why).toContain(".github/workflows/x.yml");
  });

  it("never publishes a key file, even with a yes", async () => {
    const s = site();
    put(s.work, "app/.env.local", "KEY=1\n");
    expect(await go(s, runner(s), { sure: true })).toMatchObject({ state: "failed" });
    expect(() => s.live("app/.env.local")).toThrow();
  });

  it("does not say live when the site could not be built, or when nothing changed", async () => {
    const s = site();
    expect((await go(s, runner(s))).why).toContain("nothing to put live");
    put(s.work, "page.txt", "huge\n");
    expect(await go(s, runner(s, { deploy: "failure" }))).toMatchObject({ state: "failed" });
  });
});

describe("which files", () => {
  it("knows keys from examples, and pages from plumbing", () => {
    expect(secretFiles([".env", "a/.env.local", ".env.example", "node_modules", "src/env.ts"])).toEqual([".env", "a/.env.local", "node_modules"]);
    expect(reachingFiles(["src/app/page.tsx", "package.json", "tools/jarvis-bridge/server.mjs"])).toEqual(["package.json", "tools/jarvis-bridge/server.mjs"]);
  });
  it("tells the preview's own mark on tsconfig from a real edit", () => {
    const was = '{ "strict": true, "include": [ "**/*.ts", "a", ] }';
    expect(onlyPreviewTouched(was, '{\n "strict": true, "include": ["**/*.ts", "a", ".next-preview-3296/types/**/*.ts"]\n}')).toBe(true);
    expect(onlyPreviewTouched(was, '{ "strict": false, "include": [ "**/*.ts", "a", ] }')).toBe(false);
  });
});
