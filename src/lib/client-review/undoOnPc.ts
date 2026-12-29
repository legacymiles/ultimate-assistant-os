"use client";

// ---------------------------------------------------------------------------
// Undo on the owner's PC, for when the website's GitHub key can't do it.
//
// It used to be a brief for the builder: revert these, commit, push, merge. The
// builder's sandbox cannot write .git, so it could do none of it. Nothing here
// needs a model anyway. The PC helper takes each change back out with git, in a
// fresh folder stood on the live site, typechecks what is left, and publishes
// it the same way Ship it does.
//
// Pressing it twice is safe: a change that is already gone takes nothing out,
// and that is an answer, not an error.
// ---------------------------------------------------------------------------

import { call } from "@/lib/new-jarvis/bridge";
import { git } from "@/lib/new-jarvis/harness/worktreeBase";
import type { UndoPlan } from "@/lib/website-studio/undo";
import { HUB_ORIGIN } from "./apps";
import { shipAndWait, startPcThread } from "./autoBuild";
import type { ClientProject } from "./types";

/** Written by a script from the code, and made again on publish. Never a reason to stop. */
const GENERATED = ["src/lib/timeline/feature-log.json", "src/lib/timeline/app-records.json", "docs/apps/README.md"];

const PULL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;
const SHA = /^[0-9a-f]{40}$/;

const lines = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

async function must(where: string, args: string, why: string): Promise<string> {
  const got = await git(where, args);
  if (!got.ok) throw new Error(`${why} ${lines(got.said)[0] ?? ""}`.trim());
  return got.said;
}

/** The commit a pull request put on main, or "" when it never got there. */
async function mergeOf(prUrl: string, number: string): Promise<string> {
  // This goes on a command line, so only a plain GitHub address gets through.
  if (!PULL.test(prUrl)) throw new Error(`${number}'s pull request address isn't one GitHub uses, so it can't be undone from here.`);
  const out = await call<{ ok?: boolean; stdout?: string; stderr?: string }>("shell", {
    command: `gh pr view ${prUrl} --json state,mergeCommit`,
    timeoutMs: 60_000,
  });
  if (!out.ok) throw new Error(`GitHub didn't say what ${number} changed. ${lines(out.stderr ?? "")[0] ?? ""}`.trim());
  const pr = JSON.parse(out.stdout ?? "") as { state?: string; mergeCommit?: { oid?: string } | null };
  const sha = pr.mergeCommit?.oid ?? "";
  return pr.state === "MERGED" && SHA.test(sha) ? sha : "";
}

/**
 * Take each change back out of the folder, newest first, committing nothing.
 * False when there was nothing left to take out.
 */
export async function takeOut(where: string, reverts: UndoPlan["reverts"]): Promise<boolean> {
  for (const r of reverts) {
    const sha = await mergeOf(r.prUrl, r.number);
    if (!sha) continue;
    // A merge commit has two parents, and git has to be told main was the first.
    const parents = lines(await must(where, `rev-list --parents -n 1 ${sha}`, `${r.number} isn't in your site's history.`))[0].split(" ").length - 1;
    const undone = await git(where, `revert --no-commit ${parents > 1 ? "-m 1 " : ""}${sha}`);
    const clash = lines(await must(where, "diff --name-only --diff-filter=U", "Couldn't read what changed."));
    const real = clash.filter((f) => !GENERATED.includes(f));
    if (real.length) {
      throw new Error(
        `The same part of the site was changed again after ${r.number} (${real.slice(0, 3).join(", ")}), so it can't be taken out by itself. Your live site is untouched. Ask for the change in the chat instead.`,
      );
    }
    if (!undone.ok && !clash.length) throw new Error(`Git couldn't take ${r.number} back out. ${lines(undone.said)[0] ?? ""}`.trim());
    const touched = lines(await must(where, "diff --name-only HEAD", "Couldn't read what changed."));
    for (const f of GENERATED.filter((g) => touched.includes(g) || clash.includes(g))) {
      await must(where, `checkout HEAD -- ${f}`, "Couldn't put the change log back.");
    }
  }
  return lines(await must(where, "status --porcelain", "Couldn't read what changed.")).length > 0;
}

/**
 * The whole undo. Resolves once the older version is live, and returns a
 * sentence when there is something the owner should still know.
 */
export async function undoOnPc(review: ClientProject, plan: UndoPlan, step: (text: string) => void = () => {}): Promise<string> {
  step("Opening a fresh copy of your site on your PC");
  const { threadId, where } = await startPcThread(review, `${review.name} undo to ${plan.target.number}`, "", [], "quick");
  try {
    step(`Taking ${plan.reverts.map((r) => r.number).join(", ")} back out`);
    if (!(await takeOut(where, plan.reverts))) return "";

    // Newer work can lean on what is being taken out. Found here, it costs
    // minutes; found on main, it blocks every later update of the site.
    step("Checking the site still works without it");
    const tsc = await call<{ ok?: boolean; stdout?: string; stderr?: string; timedOut?: boolean }>("shell", {
      command: "node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit",
      cwd: where,
      timeoutMs: 600_000,
    });
    if (!tsc.ok) {
      throw new Error(
        tsc.timedOut
          ? "Your PC was too busy to finish checking it. Your live site is untouched. Try Undo again in a few minutes."
          : `Something newer on your site needs what this takes out, so it was stopped. Your live site is untouched. ${lines(tsc.stdout || tsc.stderr || "")[0] ?? ""}`.trim(),
      );
    }

    // `sure`: the owner has just confirmed which versions come off, and the
    // folder holds the live site and nothing else of theirs.
    const done = await shipAndWait(
      {
        threadId,
        name: review.name,
        what: `Undo, back to ${plan.target.number}`,
        url: review.appPath ? `${HUB_ORIGIN}${review.appPath}` : plan.target.siteUrl,
        sure: true,
      },
      step,
    );
    if (done.state === "live" || done.state === "merged") return done.state === "merged" ? done.why : "";
    throw new Error(done.why || "It didn't go live.");
  } finally {
    // The builder in that folder was never spoken to. Let it go.
    await call("harness/stop", { id: threadId }).catch(() => {});
  }
}
