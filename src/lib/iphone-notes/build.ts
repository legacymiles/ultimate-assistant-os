"use client";

// ---------------------------------------------------------------------------
// A note that actually gets built.
//
// Until now, approving an "app change" from a note posted a row to In Queue
// and stopped. A row in a list nobody is working is not a build — it is the
// same note, moved. The owner wrote the note BECAUSE they wanted the thing
// done, so Approve now does the thing: a Claude Code thread, in its own git
// worktree of the hub, stood on shipped main, told exactly what the draft says
// and which features were accepted.
//
// In Queue is still here, but only where it is the honest answer: the PC is
// off, this browser has never met it, or the change is for a repository that
// isn't checked out here. Then the card says which of those it was, and
// pressing build again once the PC is on is the retry — nothing is lost.
//
// The shape is borrowed, deliberately, from client-review/autoBuild.ts, which
// learned all of this the hard way. See its header for why a worktree has to
// be reset onto origin/main before the agent is told anything.
// ---------------------------------------------------------------------------

import { BridgeError, call, knownFolder, probe } from "@/lib/new-jarvis/bridge";
import { bestHarness } from "@/lib/new-jarvis/harness/choice";
import { standOnMain } from "@/lib/new-jarvis/harness/worktreeBase";
import { readTrust } from "@/lib/new-jarvis/trust";
import { readChatModel } from "@/lib/new-jarvis/useChatModel";
import { buildModelFor, buildsWithPick } from "@/lib/client-review/models";
import { briefText, readyToBuild, type Draft, type DraftBuild } from "./draft";

export type CannotBuildReason = "pc-off" | "not-paired" | "blocked-by-browser" | "no-checkout";

export class CannotBuildHere extends Error {
  constructor(
    readonly reason: CannotBuildReason,
    message: string,
  ) {
    super(message);
    this.name = "CannotBuildHere";
  }
}

export interface NoteBuildTarget {
  noteTitle: string;
  /** The app the change is for, when the note named one Jarvis recognised. */
  app?: { slug: string; title: string; path: string };
}

/**
 * The whole brief: what the owner wants, then how to work here and how to
 * finish. The second half is the part a thread cannot guess — it has no Jarvis
 * connector and no queue, so anything it does not say in its own last message
 * is said to nobody.
 */
export function noteBrief(target: NoteBuildTarget, draft: Draft): string {
  const path = target.app?.path ?? "";
  return [
    briefText({ noteTitle: target.noteTitle, app: target.app, draft }),
    [
      "<standard>",
      "This is the owner's own hub. Hold it to their build checklist: never a white page, every crash logged, plain-English errors, phone-first layout, no duplicate data, nothing lost on refresh, accessible, and secure by default.",
      "The look is locked: large, minimal, glass, futuristic — and the Obvious Features Law, which is that nothing is small, nothing is hidden, every icon is labelled, and what the owner came to do is at most two clicks away. A plain Tailwind card grid is a failure, not a neutral choice.",
      "Follow the patterns already in the repository rather than inventing new ones. Pure logic goes in src/lib with tests beside it; the page stays a page.",
      "</standard>",
    ].join("\n"),
    [
      "<where_you_are>",
      "You are in a git worktree of this repository, on its own branch, cut for this job and ALREADY reset to `origin/main`: HEAD is the shipped site plus nothing. The owner's own checkout is untouched. Work only inside this folder, and push the branch you are on.",
      "Do not rebase, reset, merge or fetch anything before you start. The base is already correct, and moving it is how a build ends up carrying someone else's branch onto main.",
      "`node_modules` here is a link to another checkout of this same repository, so it may be older than this branch. Use it for `npx tsc` and `npx vitest`. If a package is genuinely missing, say so in your final message, and never run `npm install` in this folder: it writes into that other checkout's packages.",
      "</where_you_are>",
    ].join("\n"),
    [
      "<how_to_finish_here>",
      "This session has no Jarvis connector and no queue: nobody will read anything you post anywhere else, so everything you have to say goes in your final message. You have full access for every step below — do not stop for permission.",
      "1. Make the change. Run `npx tsc --noEmit` and the tests that cover what you touched.",
      target.app
        ? `2. Update docs/apps/${target.app.slug}.md — its Features, its "Must keep working", and \`Record reviewed:\` — in the same commit, then run \`npm run apps:records\`.`
        : "2. If you changed an app, update its record in docs/apps/ in the same commit.",
      '3. Commit with the subject "<App>: <what changed, in plain words>" and push your branch.',
      "4. Open a pull request into main and merge it yourself with `gh pr merge <number> --squash --delete-branch` once its checks pass. If it conflicts, fetch origin/main, merge it, resolve, push, and merge.",
      "5. End your final message with exactly two lines, each on its own line and nothing after them:",
      "PR: <the pull request url>",
      `Preview: <the live url${path ? ` + ${path}` : ""}>`,
      "If a link does not exist, write `Preview: none` and one sentence saying why. Never invent a URL.",
      "If a check fails and you cannot fix it, do not commit: say exactly what failed.",
      "</how_to_finish_here>",
    ].join("\n"),
  ].join("\n\n");
}

/** A title a person can pick out of a list of threads. */
export function buildTitle(target: NoteBuildTarget, draft: Draft): string {
  const first = draft.text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? target.noteTitle;
  const head = target.app ? `${target.app.title}: ` : "";
  return `${head}${first.replace(/^[-*#\s]+/, "")}`.slice(0, 64);
}

/**
 * Start the build, here, now, on this PC.
 *
 * Throws `CannotBuildHere` when this PC cannot do it — the caller shows that
 * sentence and offers In Queue instead. Nothing is filed from in here either
 * way, so pressing build again is always a clean retry.
 */
export async function startNoteBuild(target: NoteBuildTarget, draft: Draft): Promise<DraftBuild> {
  const ready = readyToBuild(draft);
  if (!ready.ok) throw new Error(ready.why);

  // Claude Code can only run a Claude model, so the Chat's pick is honoured
  // when it is one and the default stands in when it isn't.
  const chosen = readChatModel();
  const model = buildModelFor(chosen && buildsWithPick(chosen) ? chosen : "claude-subscription");

  // The probe comes first: it is what tells this browser where the PC's
  // checkout is, so a browser that has never met the bridge can still build.
  const health = await probe();
  if (!health.up) {
    if (health.needsLocalNetwork) {
      throw new CannotBuildHere(
        "blocked-by-browser",
        `${health.problem ?? "This browser is blocking this site from reaching your PC."} The helper may well be running — this is the browser, not the helper.`,
      );
    }
    throw new CannotBuildHere("pc-off", "Jarvis's PC helper isn't running, so there's nothing here to build with.");
  }
  if (!health.paired) {
    throw new CannotBuildHere("not-paired", "This browser isn't paired with the PC helper yet, so it can't start a build.");
  }
  const repo = knownFolder();
  if (!repo) {
    throw new CannotBuildHere("no-checkout", "This browser doesn't know where your checkout is yet — open Jarvis once with the helper running.");
  }

  const brief = noteBrief(target, draft);
  let threadId = "";
  let base = "";
  try {
    const { session } = await call<{ session: { id: string; worktree?: { path?: string } } }>("harness/start", {
      harness: await bestHarness(call, buildsWithPick(chosen)),
      title: buildTitle(target, draft),
      repo,
      // The thread works in its own worktree, so writes there are the job.
      // Anything outside it, and anything grave, still stops and asks.
      laneWrites: true,
      trust: readTrust(),
      model,
      // The build belongs to the PC, not to the tab that started it: the
      // bridge writes the brief down now and resumes after a restart, so
      // closing this sheet cannot lose the instructions.
      durable: true,
      brief,
      ...(target.app?.path ? { verifyPaths: [target.app.path] } : {}),
    });
    threadId = session.id;
    const where = session.worktree?.path ?? "";
    if (!where) throw new Error("The PC helper started a thread without a worktree, so there is nowhere to build.");
    // Before the agent is told anything, so it never sees the wrong base.
    base = await standOnMain(where);
    await call("harness/say", { id: threadId, text: brief });
  } catch (e) {
    // A thread started but not based correctly is stopped rather than left
    // running on the wrong tree with no brief.
    if (threadId) await call("harness/stop", { id: threadId }).catch(() => {});
    if (e instanceof CannotBuildHere) throw e;
    if (e instanceof BridgeError && e.status === 0) {
      throw new CannotBuildHere("pc-off", "The PC helper stopped answering while the build was starting.");
    }
    throw new Error(e instanceof Error ? e.message : "The build didn't start.");
  }

  return { threadId, startedAt: new Date().toISOString(), model, base, where: "pc" };
}

/**
 * The fallback: file it in the app's own row of In Queue, where Claude Code
 * picks it up next time it works the queue. Returns the same shape a real
 * build does, so the card shows one honest state either way.
 */
export async function queueNoteBuild(target: NoteBuildTarget, draft: Draft, inbox: string): Promise<DraftBuild> {
  const folder = target.app ? `app:${target.app.slug}` : inbox;
  const head = target.app ? `${target.app.title} (${target.app.path}): ` : "";
  const res = await fetch("/api/new-jarvis/requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "add", folder, text: `${head}${briefText({ noteTitle: target.noteTitle, app: target.app, draft })}` }),
  });
  if (!res.ok) {
    throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't file that in In Queue.");
  }
  return { threadId: "", startedAt: new Date().toISOString(), where: "queue" };
}
