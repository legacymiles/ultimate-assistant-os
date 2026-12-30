"use client";

// ---------------------------------------------------------------------------
// Approve & build → a REAL build, on the owner's own PC.
//
// This is Client Review catching up with App Builder. App Builder's Build it no
// longer files a request and stops (see src/lib/app-builder/build.ts): it starts
// a harness thread on the PC and the bridge runs Claude Code in a worktree. The
// client-edit path never got that upgrade — it still posted to In Queue, where
// nothing runs until the owner tells Claude Code to work the queue — so an
// approved batch sat on "building" with no build behind it.
//
// So: the approved batch becomes the same App Builder edit project it always
// became, and then this starts a thread on it directly. Worktree of the repo,
// its own branch, the builder writes the edits and stops on `READY:`. The owner
// looks at it and presses Ship it, and the PC helper puts it live.
//
// Nothing is filed anywhere. There is no queue behind this button: it either
// starts a real build on this PC or it says, in one sentence, which of the
// three things is missing. A request parked in a list nobody works is not a
// build, and pretending otherwise is what left an approved batch sitting at
// "building" with nothing behind it.
//
// The base is the other half of the fix. A worktree is cut from whatever branch
// the bridge's own checkout happens to be standing on, and that checkout is
// routinely months behind `main` with work of its own on top. A build cut from
// there cannot be pushed to main (it would carry that branch with it), so the
// brief used to tell the agent to rebase and stop if it could not — which is
// exactly what it did every time, changing nothing. So the worktree is reset
// onto `origin/main` before the agent is told anything: HEAD is the shipped
// site and nothing else, whatever the owner's checkout is doing.
// ---------------------------------------------------------------------------

import { clientEditProject, editMasterPrompt, quickEditPrompt } from "@/lib/app-builder/clientEdit";
import type { BuilderProject, Depth } from "@/lib/app-builder/types";
import { readStore, writeStore } from "@/lib/app-builder/useAppBuilder";
import { BridgeError, call, knownFolder, probe } from "@/lib/new-jarvis/bridge";
import type { PublishSummary } from "@/lib/new-jarvis/harness/types";
import { standOnMain } from "@/lib/new-jarvis/harness/worktreeBase";
import { bestHarness } from "@/lib/new-jarvis/harness/choice";
import type { Lane } from "@/lib/website-studio/lane";
import { HUB_REPO } from "./apps";
import { buildModelFor, buildsWithPick, pickValue } from "./models";
import { readTrust } from "@/lib/new-jarvis/trust";
import { readChatModel } from "@/lib/new-jarvis/useChatModel";
import type { ClientProject } from "./types";

/**
 * Why this PC can't build it. Values rather than a message the caller has to
 * parse, so each one can be shown with the right thing to do next. There is no
 * fallback behind any of them: the batch stays approved and build is pressed
 * again once the PC is there.
 */
export type CannotBuildReason = "pc-off" | "not-paired" | "repo-not-here" | "blocked-by-browser";

export class CannotBuildHere extends Error {
  constructor(
    readonly reason: CannotBuildReason,
    message: string,
  ) {
    super(message);
    this.name = "CannotBuildHere";
  }
}

export interface StartedBuild {
  /** The bridge's thread — what the console follows to show progress. */
  threadId: string;
  /** The App Builder project the edits live in, so the panel can open it. */
  builderId: string;
  /** The Claude Code model it is actually running on, from the project's pick. */
  model: string;
  /** The commit the worktree was stood on, short. Always shipped main. */
  base: string;
}

/** The App Builder project for this batch: the one that exists, or a fresh one. */
function builderFor(review: ClientProject, batchId: string): BuilderProject {
  const named = review.batches.find((b) => b.id === batchId)?.build?.builderId;
  const store = readStore();
  const existing =
    (named ? store.projects.find((p) => p.id === named) : undefined) ??
    store.projects.find((p) => p.edit?.batchId === batchId) ??
    null;
  // A stored copy can predate the approval (stage "features" with nothing
  // accepted); rebuilding it from the approved batch is the honest source.
  if (existing?.edit) return existing;
  // What this site already does, from the newest shipped build of it. Without
  // it every edit is written against nothing, so the brief can't say which
  // checks must still pass — the gap that let an edit break a form two pages
  // away and still report green.
  const spec = store.projects
    .filter((p) => p.spec && (p.edit?.reviewId === review.id || p.handoff?.review?.id === review.id))
    .sort((a, b) => (a.spec!.at < b.spec!.at ? 1 : -1))[0]?.spec;
  const fresh = clientEditProject(review, batchId);
  return spec ? { ...fresh, spec } : fresh;
}

/**
 * The checkout on this PC the worktree is cut from.
 *
 * The bridge's own folder resolves to the hub's git toplevel, which is exactly
 * right for the owner's own apps. A client's own repo is not cloned here, and
 * guessing a path would be worse than saying so.
 */
function checkoutFor(review: ClientProject): string {
  const folder = knownFolder();
  if (!folder) {
    throw new CannotBuildHere("pc-off", "This browser hasn't heard from your PC yet, so there is no checkout to build in.");
  }
  const repo = (review.repo ?? "").trim().toLowerCase();
  if (repo && repo !== HUB_REPO.toLowerCase()) {
    throw new CannotBuildHere(
      "repo-not-here",
      `${review.repo} isn't checked out on this PC, so it can only be built from In Queue.`,
    );
  }
  return folder;
}

/**
 * What the thread is told, on either road.
 *
 * Both end the same way: the change made and tested in this folder, nothing
 * committed, and a `READY:` line. The builder's sandbox cannot write .git, so a
 * brief that asked it to commit, push and merge failed at the very end of a
 * long build. The owner's Ship it goes to the PC helper instead (`shipChange`).
 */
export function harnessBrief(p: BuilderProject, lane: Lane = "full"): string {
  if (lane === "quick") return quickHarnessBrief(p);
  const app = p.edit?.appPath ?? "";
  return [
    editMasterPrompt(
      p,
      [
        "<how_to_finish_here>",
        "This session has no Jarvis connector and no queue: everything you have to say goes in your messages. Never stop to ask. The owner looks at your work BEFORE it is committed, and Jarvis on this PC does the committing:",
        `1. Check your work: \`npx tsc -p tsconfig.json --noEmit\`, the tests beside every file you changed, and screenshots of each edited spot${app ? ` on ${app}` : ""} at the size the client uses.`,
        "2. If the edits add or change a feature, update the app's record in docs/apps/.",
        "3. NEVER commit, push, open a pull request or merge, now or later. When the owner presses Ship it, Jarvis does all of that from this folder.",
        "4. End your message with exactly one line, nothing after it:",
        "READY: <what changed, in plain words, one line>",
        "After that the PC checks the work itself — typecheck, the related tests, and the app opened in a browser — and sends back anything that fails. A message that starts <checks_failed> is that, not a new request: fix it and end with a new `READY:` line.",
        "Any other message is the owner asking for more: change it, check it, and end with a new `READY:` line. If they say stop or throw it away, change nothing more and say so.",
        "If a check fails and you cannot fix it, say exactly what failed and end with `Preview: none` instead of a `READY:` line.",
        "</how_to_finish_here>",
      ].join("\n"),
    ),
    WHERE_YOU_ARE,
  ].join("\n\n");
}

/** Where the worktree stands — the same facts both lanes need. */
export const WHERE_YOU_ARE = [
  "<where_you_are>",
  "You are in a git worktree of the repository, on its own branch, cut for this job and ALREADY reset to `origin/main`: HEAD is the shipped site plus nothing. The owner's own checkout is untouched. Work only inside this folder.",
  "Do not rebase, reset, merge or fetch anything before you start.",
  "`node_modules` here is a link to another checkout of this same repo, so it may be older than this branch. Use it for `npx tsc` and `npx vitest`, never run `npm install` in this folder, and never delete it. If a package is genuinely missing, say so.",
  "</where_you_are>",
].join("\n");

/**
 * A quick edit's brief: change it, typecheck, stop on `READY:`.
 *
 * The builder never ships it. Its sandbox cannot write .git, so a brief that
 * asked it to commit and merge failed on every press of Ship it. The owner's
 * press goes to the PC helper instead (`shipChange` below).
 */
function quickHarnessBrief(p: BuilderProject): string {
  return [
    quickEditPrompt(p),
    WHERE_YOU_ARE,
    [
      "<how_to_finish_here>",
      "This session has no Jarvis connector and no queue: everything you have to say goes in your messages. Never stop to ask. The owner looks at your change BEFORE it is committed, and Jarvis on this PC does the committing:",
      "Make the change and run the typecheck. NEVER commit, push, open a pull request or merge, now or later, whatever the rules above say: when the owner presses Ship it, Jarvis does all of that from this folder. End your message with exactly one line, nothing after it:",
      "READY: <what changed, in plain words, one line>",
      "The owner now sees your change running on a preview on this PC.",
      "Any next message from the owner is more to change: make it, typecheck, and end with a new `READY:` line. If they say stop or throw it away, change nothing more and say so.",
      "If the typecheck fails and you cannot fix it, say what failed and end with `Preview: none` instead of a `READY:` line.",
      "</how_to_finish_here>",
    ].join("\n"),
  ].join("\n\n");
}

/**
 * The two lines the thread is told to end on.
 *
 * Parsed here rather than by App Builder's `resultLinks`, which reads
 * `Repo:`/`Live:` — a client edit has no new repository, and the pull request
 * is the thing worth linking. Only http(s) is accepted, so a half-written
 * sentence never becomes a link the owner clicks.
 *
 * The link is the FIRST word after the label, and anything after it on the
 * line is commentary. It used to have to be the whole line, and a build that
 * wrote "Preview: https://… — the branch preview is behind a login, so this is
 * the live page" was read as having no preview at all: the edit merged and went
 * live, and the Studio left it on "Building" forever. `Preview: none — why`
 * still means none, because its first word is not a link.
 */
export function buildLinks(text: string): { pr?: string; preview?: string } {
  const pick = (label: string) => {
    const matches = [...text.matchAll(new RegExp(`^\\s*${label}:\\s*(\\S+)`, "gim"))];
    const last = matches.at(-1)?.[1];
    if (!last) return undefined;
    const clean = last.replace(/^[<(]+/, "").replace(/[)\]>.,;]+$/, "");
    return /^https?:\/\/\S+$/i.test(clean) ? clean : undefined;
  };
  return { pr: pick("PR"), preview: pick("Preview") };
}

/**
 * Start one thread on the PC, in a fresh worktree stood on shipped main, and
 * tell it `brief`. Shared by edits and by Undo, so both refuse the same way
 * (`CannotBuildHere`) and both run on the model the owner picked.
 *
 * An empty `brief` is a folder and nothing more: no model is spoken to, and
 * nothing is written down to be resumed after a restart. That is Undo.
 */
export async function startPcThread(
  review: ClientProject,
  title: string,
  brief: string,
  verifyPaths: string[],
  lane: Lane,
): Promise<{ threadId: string; model: string; base: string; where: string }> {
  // The Chat's model pick is the harness pick too. Claude Code can only run a
  // Claude model, so a Claude pick is honoured and anything else leaves the
  // project's own choice (which is also Claude) in place.
  const chosen = readChatModel();
  const projectPick = pickValue(review);
  const pick = chosen && (buildsWithPick(chosen) || chosen === "claude-subscription") ? chosen : projectPick;
  const model = buildModelFor(pick);

  // The probe comes first: it is what tells this browser where the PC's
  // checkout is, so a browser that has never met the bridge can still build.
  const health = await probe();
  if (!health.up) {
    // Two different failures that used to read as one. Telling someone to
    // start a helper that is already running is worse than saying nothing.
    if (health.needsLocalNetwork) {
      throw new CannotBuildHere(
        "blocked-by-browser",
        `${health.problem ?? "This browser is blocking this site from reaching your PC."} Your PC helper may well be running — this is the browser, not the helper.`,
      );
    }
    throw new CannotBuildHere("pc-off", "Jarvis's PC helper isn't running, so nothing can be built here. Start it on that PC and press build again.");
  }
  if (!health.paired) {
    throw new CannotBuildHere("not-paired", "This browser isn't paired with the PC helper, so it can't start a build. Pair it in Jarvis on that PC and press build again.");
  }
  const repo = checkoutFor(review);

  let threadId = "";
  let base = "";
  let where = "";
  try {
    const { session } = await call<{ session: { id: string; worktree?: { path?: string } } }>("harness/start", {
      harness: await bestHarness(call, buildsWithPick(pick)),
      title,
      // A worktree, not a project folder: these edits belong to a repo that
      // already exists.
      repo,
      laneWrites: true,
      // Same reasoning as App Builder's build: a thread stands in its own
      // worktree, so writes there are the job. Anything outside it, and
      // anything grave, still stops and asks.
      trust: readTrust(),
      // The owner's pick, honoured. Empty would silently use whatever Claude
      // Code defaults to, which is not what the menu promised.
      model,
      // A build belongs to the PC, not to the tab that pressed the button.
      // The bridge writes this down and resumes it after a restart; the brief
      // is recorded now, before `standOnMain` and before the agent is told
      // anything, so a closed tab cannot lose the instructions either.
      durable: Boolean(brief),
      brief,
      // The PC's check opens the edited app's own page, not only the hub's home.
      verifyPaths,
      // A quick edit shows the change first, seconds after it is made; the
      // PC's own check would hold that back by minutes. A full build is
      // checked the moment it stops on READY, so the owner looks at work that
      // passed.
      ...(lane === "quick" ? { verify: "off" } : { checkReady: true }),
    });
    threadId = session.id;
    where = session.worktree?.path ?? "";
    if (!where) {
      throw new Error("The PC helper started a thread without a worktree, so there is nowhere to build.");
    }
    // Before the agent is told anything, so it never sees the wrong base.
    base = await standOnMain(where);
    if (brief) await call("harness/say", { id: threadId, text: brief });
  } catch (e) {
    // A thread that was started but cannot be based correctly is stopped rather
    // than left running on the wrong tree with no brief.
    if (threadId) await call("harness/stop", { id: threadId }).catch(() => {});
    if (e instanceof BridgeError && e.status === 0) {
      throw new CannotBuildHere("pc-off", "The PC helper stopped answering while the build was starting.");
    }
    throw new Error(e instanceof Error ? e.message : "The build didn't start.");
  }
  return { threadId, model, base, where };
}

/**
 * Start the build, here, now, on this PC.
 *
 * Throws `CannotBuildHere` when this PC cannot do it and a plain Error when
 * something else broke. Either way nothing is filed and nothing is queued: the
 * batch stays approved, the caller shows the sentence, and pressing build again
 * is the retry.
 */
export async function startClientEditBuild(
  review: ClientProject,
  batchId: string,
  lane: Lane = "full",
  /** Website Studio's Commercial / Commercial 2x switch for this edit. */
  depth?: Depth,
): Promise<StartedBuild> {
  const found = builderFor(review, batchId);
  const bucket = depth ? { ...found, depth } : found;
  // A commercial edit is never a quick one: it runs skills and builds layers.
  const road: Lane = depth && depth !== "plain" ? "full" : lane;
  const { threadId, model, base } = await startPcThread(
    review,
    `${review.name} ${bucket.edit?.version ?? ""}`.trim() + " client edits",
    harnessBrief(bucket, road),
    // The PC's check opens the edited app's own page, not only the hub's home.
    bucket.edit?.appPath ? [bucket.edit.appPath] : [],
    road,
  );

  // Keep the project, so the console can open it and a reload still finds it.
  const store = readStore();
  writeStore({
    projects: [bucket, ...store.projects.filter((p) => p.id !== bucket.id)],
    currentId: store.currentId,
  });

  return { threadId, builderId: bucket.id, model, base };
}

/** Typed in the chat, this is the same press as the button. */
export const isShipWord = (text: string) => /^\s*(<ship>[\s\S]*|ship it[.!]?)\s*$/i.test(text);

export interface Shipment {
  threadId: string;
  name: string;
  what: string;
  url: string;
  sure?: boolean;
  accept?: boolean;
}

/**
 * The owner looked at the change on the preview and pressed Ship it.
 *
 * The PC helper commits, merges and waits for the site to update
 * (`tools/jarvis-bridge/harness-publish.mjs`), the same step as Put it live in
 * the Jarvis chat. It answers at once; the thread's `publish` carries the rest.
 * `sure` is the second yes, after it stopped to say something first, and
 * `accept` is the owner taking a build whose checks are failing.
 */
export async function shipChange(o: Shipment): Promise<void> {
  try {
    if (o.accept) await call("harness/verify/accept", { id: o.threadId });
    await call("harness/publish", { id: o.threadId, title: o.name, what: o.what, url: o.url, sure: o.sure === true });
  } catch (e) {
    if (e instanceof BridgeError && e.status === 404) {
      throw new Error("Your PC no longer has this build, or Jarvis on it needs a restart. Restart Jarvis on your PC and press Ship it again.");
    }
    throw e;
  }
}

/** Longer than the helper itself waits for a site to update (20 minutes). */
const SHIP_LIMIT_MS = 35 * 60_000;

/**
 * Ship it, and stay until the PC says how it went. For a press with no build
 * panel beside it to follow: Undo, and Push to main in the lists.
 */
export async function shipAndWait(
  o: Shipment,
  step: (text: string) => void = () => {},
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<PublishSummary> {
  await shipChange(o);
  let missed = 0;
  for (const end = Date.now() + SHIP_LIMIT_MS; Date.now() < end; ) {
    await wait(3_000);
    let threads: { id: string; publish?: PublishSummary | null }[];
    try {
      threads = (await call<{ threads?: typeof threads }>("harness/threads")).threads ?? [];
      missed = 0;
    } catch (e) {
      // One missed answer is a busy PC. A minute of them is a PC that is gone.
      if (++missed < 20) continue;
      throw new Error("Your PC stopped answering while this was going live. It carries on there, so look at the page in a few minutes.", { cause: e });
    }
    const now = threads.find((t) => t.id === o.threadId)?.publish;
    if (!now) throw new Error("Jarvis on your PC restarted while this was going live. Press it again and it carries on.");
    if (now.state !== "working") return now;
    step(now.step);
  }
  throw new Error("Your PC is still putting this live. Look at the page in a few minutes.");
}
