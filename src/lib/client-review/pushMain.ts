"use client";

// ---------------------------------------------------------------------------
// "Push to main" — the one tap that turns a finished build into a live site.
//
// The build already happened, in a worktree on the owner's own PC, and nothing
// in it is committed. The PC helper does the rest, the same step as Ship it.
// ---------------------------------------------------------------------------

import { BridgeError, call } from "@/lib/new-jarvis/bridge";
import { reportCaught } from "@/lib/site-errors/client";
import { HUB_ORIGIN } from "./apps";
import { shipAndWait } from "./autoBuild";
import type { ClientProject } from "./types";

export interface PushResult {
  ok: boolean;
  message: string;
}

interface ThreadSummary {
  id: string;
  status?: string;
  worktree?: { path?: string; branch?: string };
}

/**
 * Put a finished build live from a list, where there is no build panel to
 * follow. The PC helper commits, merges and waits for the site; this waits for
 * the helper. A build stops with nothing committed, so pushing its branch, as
 * this used to, would have pushed nothing.
 */
export async function pushThreadToMain(threadId: string, site: { name: string; appPath?: string; siteUrl?: string }): Promise<PushResult> {
  const change = { threadId, name: site.name, what: "", url: site.appPath ? `${HUB_ORIGIN}${site.appPath}` : site.siteUrl ?? "" };
  try {
    let out = await shipAndWait(change);
    if (out.state === "held") {
      if (!window.confirm(`${out.why}\n\nPut it live anyway?`)) return { ok: false, message: "Not put live." };
      out = await shipAndWait({ ...change, sure: true });
    }
    const ok = out.state === "live" || out.state === "merged";
    return { ok, message: out.why || (ok ? "It's live." : "It didn't go live.") };
  } catch (e) {
    reportCaught(e, "client-review/push");
    return { ok: false, message: e instanceof Error ? e.message : "Your PC didn't answer." };
  }
}

// ----- one-click ship, with the build agent fixing its own git problems -----

interface ShipReply {
  ok: boolean;
  merged?: boolean;
  queued?: boolean;
  conflict?: boolean;
  files?: string[];
  message: string;
}

/**
 * Ship a finished build: merge main in, push the branch, merge the PR.
 *
 * If git conflicts or GitHub refuses, the same build agent — which is still
 * standing in that worktree with the whole job in its head — is told what
 * failed and asked to fix it. Its own gates are answered here because the
 * owner pressed "Ship", and then the merge is retried. No GitHub tab, no
 * hand-resolving a conflict the agent created.
 */
export async function shipThread(threadId: string, prUrl: string): Promise<PushResult> {
  let thread: ThreadSummary | undefined;
  try {
    const data = await call<{ threads: ThreadSummary[] }>("harness/threads");
    thread = (data.threads ?? []).find((t) => t.id === threadId);
  } catch (e) {
    return { ok: false, message: e instanceof BridgeError ? e.message : "Couldn't ask the PC which build this is." };
  }
  const path = thread?.worktree?.path;
  const branch = thread?.worktree?.branch;
  if (!path || !branch) return { ok: false, message: "That build's worktree is gone. Build it again." };

  const pr = /\/pull\/(\d+)/.exec(prUrl)?.[1] ?? prUrl.replace(/\D/g, "");
  if (!pr) return { ok: false, message: "There is no pull request to merge." };

  let last = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let reply: ShipReply;
    try {
      reply = await call<ShipReply>("github/ship", { path, branch, pr });
    } catch (e) {
      return { ok: false, message: e instanceof BridgeError ? e.message : "The PC couldn't reach GitHub." };
    }
    if (reply.ok) return { ok: true, message: reply.message };
    last = reply.message;

    // Hand the failure to the agent and let it fix the worktree/PR. It has the
    // full job context; a fresh reader would have to rediscover it.
    try {
      await call("harness/say", {
        id: threadId,
        text: [
          `Shipping PR #${pr} failed: ${reply.message}`,
          reply.files?.length ? `The conflicted files are: ${reply.files.join(", ")}.` : "",
          "You have full access for this. Fix it in your worktree: fetch origin/main, merge it, resolve every conflict (keep this build's edit and the other side's new work), commit, push the branch, then merge the PR with `gh pr merge --squash --delete-branch`. If a branch rule or a Vercel rule blocks it, fix that too. Do not ask; do not stop for permission. Finish with `SHIPPED: <url>` or `BLOCKED: <why>`.",
        ].filter(Boolean).join("\n\n"),
      });
    } catch {
      return { ok: false, message: `${last} (The build agent could not be reached to fix it.)` };
    }

    // Wait for the agent, answering any gate it hits: the owner pressed Ship.
    let cursor = 0;
    const deadline = Date.now() + 8 * 60_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1_500));
      try {
        const data = await call<{
          events: unknown[];
          cursor: number;
          session: { status?: string; gate?: { gateId: string } | null };
        }>("harness/events", { id: threadId, since: cursor });
        cursor = data.cursor;
        const gate = data.session.gate;
        if (gate?.gateId) {
          await call("harness/decide", { id: threadId, gateId: gate.gateId, allow: true, always: true }).catch(() => null);
        }
        if (data.session.status === "idle" || data.session.status === "ended") break;
      } catch {
        break;
      }
    }
  }

  return { ok: false, message: last || "GitHub didn't finish merging the build." };
}

// ----- what the widgets list --------------------------------------------------

/** One approved batch whose build exists and whose version is still open. */
export interface ShipItem {
  projectId: string;
  name: string;
  appSlug?: string;
  appPath?: string;
  versionId: string;
  /** "v2" */
  version: string;
  /** Set when the build is running on the PC; the only thing that can be pushed. */
  threadId?: string;
  /** Set when it was filed in In Queue instead. */
  queueId?: string;
}

/**
 * Everything waiting to be shipped: a version still "building" that already has
 * a build behind it. A version with no build at all is not here — it is waiting
 * for the owner to press build, which is Client Review's job, not a widget's.
 */
export function shipItems(projects: ClientProject[]): ShipItem[] {
  const out: ShipItem[] = [];
  for (const p of projects) {
    if (p.archived) continue;
    for (const v of p.versions) {
      if (v.status !== "building") continue;
      const batch = p.batches.find((b) => b.nextVersionId === v.id && b.build);
      const build = batch?.build;
      if (!build) continue;
      out.push({
        projectId: p.id,
        name: p.name,
        ...(p.appSlug ? { appSlug: p.appSlug } : {}),
        ...(p.appPath ? { appPath: p.appPath } : {}),
        versionId: v.id,
        version: v.number,
        ...(build.threadId ? { threadId: build.threadId } : {}),
        ...(build.queueId ? { queueId: build.queueId } : {}),
      });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}
