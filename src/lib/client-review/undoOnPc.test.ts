import { execFileSync, execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.hoisted(() => vi.fn());
vi.mock("@/lib/new-jarvis/bridge", async (real) => ({ ...(await real<typeof import("@/lib/new-jarvis/bridge")>()), call }));

import { takeOut } from "./undoOnPc";

const LOG = "src/lib/timeline/feature-log.json";
const pull = (n: number) => `https://github.com/a/b/pull/${n}`;

/** A real repository: v2 and v3 each change the page's own file and the log every edit writes. */
function site() {
  const dir = mkdtempSync(path.join(tmpdir(), "jarvis-undo-"));
  const g = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const put = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  };
  const save = (what: string) => {
    g("add", "-A");
    g("commit", "-qm", what);
    return g("rev-parse", "HEAD");
  };
  g("init", "-q", "-b", "main");
  for (const [k, v] of [["user.name", "t"], ["user.email", "t@example.test"], ["core.autocrlf", "false"]]) g("config", k, v);
  put("page.txt", "small\n");
  put("other.txt", "one\n");
  put(LOG, "[]\n");
  save("v1");
  // v2 lands the way the PC helper lands it: a merge commit.
  g("checkout", "-qb", "edit");
  put("page.txt", "big\n");
  put(LOG, "[2]\n");
  save("v2");
  g("checkout", "-q", "main");
  g("merge", "-q", "--no-ff", "-m", "merge v2", "edit");
  const v2 = g("rev-parse", "HEAD");
  // v3 the old way: squashed to one commit.
  put("other.txt", "two\n");
  put(LOG, "[2,3]\n");
  const v3 = save("v3");
  return { dir, g, put, save, merges: { 2: v2, 3: v3 } as Record<number, string>, read: (f: string) => readFileSync(path.join(dir, f), "utf8") };
}

/** The PC's shell: git for real, GitHub answered from the commits above. */
function pc(merges: Record<number, string>) {
  call.mockImplementation(async (_route: string, { command }: { command: string }) => {
    const pr = /^gh pr view \S+\/pull\/(\d+) /.exec(command)?.[1];
    if (pr) {
      const oid = merges[Number(pr)];
      return { ok: true, stdout: JSON.stringify(oid ? { state: "MERGED", mergeCommit: { oid } } : { state: "CLOSED", mergeCommit: null }) };
    }
    try {
      return { ok: true, exitCode: 0, stdout: execSync(command, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
    } catch (e) {
      const x = e as { status: number; stdout: string; stderr: string };
      return { ok: false, exitCode: x.status, stdout: x.stdout, stderr: x.stderr };
    }
  });
}

const step = (n: number) => ({ id: `v${n}`, number: `v${n}`, prUrl: pull(n) });

describe("undo on the PC", { timeout: 60_000 }, () => {
  beforeEach(() => {
    call.mockReset();
  });

  it("takes merged and squashed changes out, newest first, and keeps the change log", async () => {
    const s = site();
    pc(s.merges);
    // Later work wrote to the log too, which is what clashes on nearly every undo.
    s.put(LOG, "[2,3,4]\n");
    s.put("later.txt", "keep\n");
    s.save("later");
    expect(await takeOut(s.dir, [step(3), step(2)])).toBe(true);
    expect([s.read("page.txt"), s.read("other.txt"), s.read("later.txt"), s.read(LOG)]).toEqual(["small\n", "one\n", "keep\n", "[2,3,4]\n"]);
    expect(s.g("diff", "--name-only", "--diff-filter=U")).toBe("");
    // The publish step's own commit has to go through from here.
    s.save("undo");
    expect(s.g("status", "--porcelain")).toBe("");
  });

  it("stops when the same part was changed again since, and says where", async () => {
    const s = site();
    pc(s.merges);
    s.put("other.txt", "three\n");
    s.save("later");
    await expect(takeOut(s.dir, [step(3)])).rejects.toThrow(/changed again after v3 \(other\.txt\).*live site is untouched/);
  });

  it("has nothing to do the second time, or for a change that never went live", async () => {
    const s = site();
    pc(s.merges);
    await takeOut(s.dir, [step(3)]);
    s.save("undo v3");
    expect(await takeOut(s.dir, [step(3), step(9)])).toBe(false);
  });

  it("puts nothing but a plain GitHub address on a command line", async () => {
    await expect(takeOut(".", [{ ...step(3), prUrl: `${pull(3)}; calc` }])).rejects.toThrow("can't be undone from here");
    expect(call).not.toHaveBeenCalled();
  });
});
