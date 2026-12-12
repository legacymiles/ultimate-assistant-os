"use client";

// ---------------------------------------------------------------------------
// Standing a fresh worktree on shipped main.
//
// The bridge cuts a worktree from its own checkout's HEAD, and that checkout
// lives on a long-running branch that can be hundreds of commits behind
// `origin/main` with work of its own on top. A build cut from there produces a
// branch that can never be pushed to main, because it would carry that branch
// with it — which is why client edits used to start, run, and change nothing.
//
// A worktree seconds old has nothing of its own to lose, so resetting it is
// free and exact. Every surface that starts a build in one does this first, so
// it lives here rather than being copied into each of them.
// ---------------------------------------------------------------------------

import { call } from "../bridge";

function firstLine(text: string): string {
  return text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
}

/** One git command in a folder on the PC, through the helper. */
export async function git(where: string, args: string): Promise<{ ok: boolean; said: string }> {
  const out = await call<{ ok?: boolean; exitCode?: number | null; stdout?: string; stderr?: string }>("shell", {
    command: `git -C "${where}" ${args}`,
    timeoutMs: 180_000,
  });
  const said = `${out.stdout ?? ""}\n${out.stderr ?? ""}`.trim();
  return { ok: out.ok === true && (out.exitCode ?? 0) === 0, said };
}

/**
 * Reset `where` onto `origin/main` and return the commit it landed on, short.
 *
 * Three separate calls, not one chained line: this bridge runs Windows
 * PowerShell 5, which refuses `&&`, and the owner should be told which step
 * failed rather than "the command failed".
 */
export async function standOnMain(where: string): Promise<string> {
  const fetched = await git(where, "fetch origin main");
  if (!fetched.ok) {
    throw new Error(`The build couldn't fetch main, so it wasn't started: ${firstLine(fetched.said) || "git gave no answer"}`);
  }
  const reset = await git(where, "reset --hard FETCH_HEAD");
  if (!reset.ok) {
    throw new Error(`The build couldn't stand on main, so it wasn't started: ${firstLine(reset.said) || "git gave no answer"}`);
  }
  const at = await git(where, "rev-parse --short HEAD");
  return at.ok ? firstLine(at.said) : "";
}
