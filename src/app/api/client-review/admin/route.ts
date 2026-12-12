import { NextResponse } from "next/server";
import { aiConfigured } from "@/lib/ai/provider";
import { writeBrief } from "@/lib/client-review/brief";
import {
  addVersion,
  approveBatch,
  builderProject,
  buildingVersion,
  cancelBuild,
  createProject,
  markVersionReady,
  noteBuild,
  noteBuildFailure,
  rejectBatch,
  releaseClaim,
  removeFromIndex,
  reviewRequest,
  ReviewError,
  rotateToken,
  sendToClient,
  setBrief,
  saveVersionShot,
  saveVersionImage,
  undoToVersion,
  unsendFromClient,
  updateProjectMeta,
  upsertIndex,
} from "@/lib/client-review/logic";
import { appEntry, appProject, HUB_REPO } from "@/lib/client-review/apps";
import { handover, repoNameFor, repoOf } from "@/lib/client-review/handover";
import { createRepo, existingRepoNames, githubReady, NO_TOKEN as NO_GH_TOKEN, readmeFor, readTree, revertPullRequests } from "@/lib/client-review/github";
import { undoPlan } from "@/lib/website-studio/undo";
import {
  addField,
  addNode,
  removeField,
  removeNode as removeFolderNode,
  renameNode,
  setField,
  setNotes,
  write as writeFolder,
} from "@/lib/client-folder/folder";
import {
  attachDomain,
  buildLog,
  clearBlockingDns,
  connectCloudflare,
  editFolder,
  folderOf,
  gatherFacts,
  projectByIdOrToken,
  saveFolder,
} from "@/lib/client-folder/server";
import { buildsClicks, deliveryLine, deliverySteps } from "@/lib/client-folder/deliver";
import { isSubscriptionValue } from "@/lib/client-review/models";
import { vapidPublicKey } from "@/lib/client-review/push";
import { tell } from "@/lib/client-review/ship";
import { lanePlan } from "@/lib/client-review/routing";
import {
  deleteProjectDoc,
  readIndex,
  readProject,
  storage,
  updateIndex,
  updateProject,
  writeProject,
} from "@/lib/client-review/store";
import type { ClientProject } from "@/lib/client-review/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// An AI-written brief can take a while on a long batch.
export const maxDuration = 120;

// ---------------------------------------------------------------------------
// /api/client-review/admin — the owner's console. Owner-only via middleware.
//
//   GET                → every project, the event feed, and what is configured
//   GET ?feed=1        → just the events and pending counts (Jarvis polls this)
//   GET ?token=<link>  → one project, by its link (the owner's Send & build)
//   POST { action, … } → see the switch below
// ---------------------------------------------------------------------------

function fail(err: unknown) {
  if (err instanceof ReviewError) return NextResponse.json({ error: err.message }, { status: err.status });
  const message = err instanceof Error ? err.message : "";
  return NextResponse.json(
    { error: `Something went wrong${message ? `: ${message}` : "."}` },
    { status: 500 },
  );
}

async function allProjects(): Promise<ClientProject[]> {
  const index = await readIndex();
  const loaded = await Promise.all(index.projects.map((p) => readProject(p.id)));
  return loaded
    .filter((p): p is ClientProject => !!p && !p.token.startsWith("deleted"))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const index = await readIndex();
    if (url.searchParams.get("feed")) {
      return NextResponse.json({ events: index.events.slice(-60) }, { headers: { "Cache-Control": "no-store" } });
    }
    const token = url.searchParams.get("token");
    if (token) {
      const entry = index.projects.find((p) => p.token === token);
      const project = entry ? await readProject(entry.id) : null;
      if (!project) throw new ReviewError("That project no longer exists.", 404);
      return NextResponse.json({ project }, { headers: { "Cache-Control": "no-store" } });
    }
    const [projects, store] = await Promise.all([allProjects(), storage()]);
    const lanes = lanePlan("auto", {
      standard: process.env.CLIENT_REVIEW_STANDARD_MODELS,
      uncensored: process.env.CLIENT_REVIEW_UNCENSORED_MODELS,
    });
    return NextResponse.json(
      {
        projects,
        events: index.events.slice(-100),
        storage: store,
        push: Boolean(await vapidPublicKey()),
        ai: aiConfigured(),
        lanes: { standard: lanes[0].models, uncensored: lanes[1].models },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "That request couldn't be read." }, { status: 400 });
  }
  const origin = new URL(req.url).origin;
  const id = typeof body.id === "string" ? body.id : "";

  try {
    switch (body.action) {
      case "create": {
        const p = createProject({
          name: body.name,
          clientName: body.clientName,
          siteUrl: body.siteUrl,
          summary: body.summary,
          lane: body.lane,
          timelineProjectId: body.timelineProjectId,
          inviteEmail: body.inviteEmail,
          repo: body.repo,
          vercelProject: body.vercelProject,
        });
        await writeProject(p);
        await updateIndex((i) => upsertIndex(i, p));
        return NextResponse.json({ project: p });
      }

      /**
       * App Builder is about to build an app and wants somewhere for it to
       * land. Opens a review project (or the next version of an existing one)
       * whose version is `building`, which is the one status `shipPreview`
       * accepts — so the finished build posts itself here through
       * `client_review_preview` and edit requests come back to App Builder.
       */
      case "fromBuilder": {
        if (id) {
          if (!(await readProject(id))) throw new ReviewError("That review link no longer exists.", 404);
          const { project, result } = await updateProject(id, (p) => {
            // A version that is still `building` with no address has never
            // shipped, so this build FILLS it rather than opening another one
            // behind it. That is the normal case now that a client project is
            // opened when the build starts (src/lib/client-projects): without
            // this, every such build left an empty v1 and landed as v2.
            const open = buildingVersion(p);
            if (open && !open.siteUrl) {
              const summary = typeof body.summary === "string" ? body.summary.trim().slice(0, 4000) : open.summary;
              const versions = p.versions.map((v) => (v.id === open.id ? { ...v, summary } : v));
              const filled = versions.find((v) => v.id === open.id)!;
              return { project: { ...p, versions, updatedAt: new Date().toISOString() }, result: filled };
            }
            const out = addVersion(p, { summary: body.summary, ready: false });
            return { project: out.project, result: out.version };
          });
          await updateIndex((i) => upsertIndex(i, project));
          return NextResponse.json({ project, version: result });
        }
        const { project, version } = builderProject({
          name: body.name,
          clientName: body.clientName,
          summary: body.summary,
          lane: body.lane,
          inviteEmail: body.inviteEmail,
          repo: body.repo,
          vercelProject: body.vercelProject,
          designSkill: body.designSkill,
          look: body.look,
        });
        await writeProject(project);
        await updateIndex((i) => upsertIndex(i, project));
        return NextResponse.json({ project, version });
      }

      // One of the owner's own apps, opened from the Client view's picker:
      // its project, made the first time it is opened.
      case "ensureApp": {
        const slug = typeof body.slug === "string" ? body.slug : "";
        const entry = appEntry(await readIndex(), slug);
        const existing = entry ? await readProject(entry.id) : null;
        if (existing) {
          if (!existing.archived) return NextResponse.json({ project: existing });
          const { project } = await updateProject(existing.id, (p) => ({ project: { ...p, archived: false }, result: null }));
          await updateIndex((i) => upsertIndex(i, project));
          return NextResponse.json({ project });
        }
        const p = appProject(slug);
        await writeProject(p);
        await updateIndex((i) => upsertIndex(i, p));
        return NextResponse.json({ project: p });
      }

      /**
       * Send it to the client, or take it back before they have opened it.
       * Until a project is sent it is owner-only — App Builder opens one for
       * every build, and most of those were never meant for a client.
       */
      /**
       * Send it to the client — and, the first time, give the site its own
       * GitHub repository.
       *
       * The repository is made HERE rather than at build time on purpose: a
       * site nobody has been given does not need a repository, and forty of
       * them on the account is forty things to tidy up. The owner pressing
       * send is the moment it becomes someone's, so that is the moment it
       * gets a home.
       *
       * Made inside `updateProject`'s per-project lock, so a double tap
       * cannot make two repositories (D5): the second press reads a project
       * that already has one and skips straight to sending.
       */
      case "send": {
        const { project, result } = await updateProject(id, async (p) => {
          const state = handover(p, HUB_REPO);
          if (!state.makesRepo) return { project: sendToClient(p), result: null };
          const live = [...p.versions].reverse().find((v) => v.siteUrl)?.siteUrl ?? "";
          const taken = await existingRepoNames().catch(() => [] as string[]);
          const made = await createRepo({
            name: repoNameFor(p.name, taken),
            description: `${p.name}${p.clientName ? ` — ${p.clientName}'s website` : ""}, built with Jarvis.`,
            readme: readmeFor({ name: p.name, clientName: p.clientName, liveUrl: live }),
          });
          return {
            project: sendToClient({ ...p, repo: made.full_name }),
            result: { repo: made.full_name, url: made.html_url, fresh: true },
          };
        });
        // No push here: sending writes no notice, so `tell` would re-send
        // whatever the last one happened to be. The client hears about a
        // version when it is marked ready, which is the thing they care about.
        await updateIndex((i) => upsertIndex(i, project));
        return NextResponse.json({ project, madeRepo: result });
      }

      case "unsend": {
        const { project } = await updateProject(id, (p) => ({ project: unsendFromClient(p), result: null }));
        await updateIndex((i) => upsertIndex(i, project));
        return NextResponse.json({ project });
      }

      /**
       * The site's repository as the folders it actually is.
       *
       * Read here rather than in the browser so the token never leaves the
       * server (S1), and so the folder view works with the owner's PC off.
       */
      case "repoTree": {
        const p = await readProject(id);
        if (!p) throw new ReviewError("That project no longer exists.", 404);
        const repo = repoOf(p.repo);
        if (!repo) return NextResponse.json({ tree: null, ready: githubReady() });
        const tree = await readTree(repo);
        return NextResponse.json({ tree, ready: true });
      }

      case "meta":
      case "rotate":
      case "release": {
        const { project } = await updateProject(id, (p) => ({
          project:
            body.action === "rotate" ? rotateToken(p) : body.action === "release" ? releaseClaim(p) : updateProjectMeta(p, body),
          result: null,
        }));
        await updateIndex((i) => upsertIndex(i, project));
        return NextResponse.json({ project });
      }

      case "delete": {
        await deleteProjectDoc(id);
        await updateIndex((i) => removeFromIndex(i, id));
        return NextResponse.json({ ok: true });
      }

      case "review": {
        const { project } = await updateProject(id, (p) => ({
          project: reviewRequest(p, {
            id: body.requestId,
            status: body.status,
            adminText: body.adminText,
            adminNote: body.adminNote,
          }),
          result: null,
        }));
        return NextResponse.json({ project });
      }

      case "brief": {
        // Written outside the project lock: the model can take a minute, and
        // the client must still be able to add drafts meanwhile.
        const p = await readProject(id);
        if (!p) throw new ReviewError("That project no longer exists.", 404);
        const batch = p.batches.find((b) => b.id === body.batchId);
        if (!batch) throw new ReviewError("That batch no longer exists.", 404);
        // The owner's Claude plan runs on their PC, not here: refuse rather
        // than quietly writing a cloud brief under the plan's name.
        if (isSubscriptionValue((p.briefModel ?? "").trim())) {
          throw new ReviewError(
            "That model runs on your PC — write the brief from the console in a browser paired with the PC helper, or pick an OpenRouter model.",
          );
        }
        const out = await writeBrief(p, batch);
        const { project } = await updateProject(id, (cur) => ({
          project: setBrief(cur, { batchId: batch.id, brief: out.brief, model: out.model, lane: out.lane }),
          result: null,
        }));
        return NextResponse.json({ project, brief: out });
      }

      case "saveBrief": {
        const { project } = await updateProject(id, (p) => ({
          project: setBrief(p, {
            batchId: body.batchId,
            brief: body.brief,
            // A brief written on the PC's Claude plan reports which model
            // actually answered, so the badge survives a reload.
            model: typeof body.model === "string" ? body.model : undefined,
          }),
          result: null,
        }));
        return NextResponse.json({ project });
      }

      case "approve": {
        const { project, result } = await updateProject(id, (p) => {
          const out = approveBatch(p, { batchId: body.batchId, brief: body.brief, summary: body.summary });
          return { project: out.project, result: { version: out.version, approved: out.approved } };
        });
        const told = await tell(project, project.notices.at(-1), origin);
        await updateIndex((i) => upsertIndex(i, told));
        return NextResponse.json({ project: told, version: result.version, approved: result.approved });
      }

      case "reject": {
        const { project } = await updateProject(id, (p) => ({
          project: rejectBatch(p, { batchId: body.batchId, note: body.note }),
          result: null,
        }));
        const told = await tell(project, project.notices.at(-1), origin);
        return NextResponse.json({ project: told });
      }

      /**
       * The screenshot taken just before a build. It is the picture beside the
       * new version, and the previous version's picture in the history strip.
       */
      case "screenshot": {
        const { project, result } = await updateProject(id, (p) => {
          const out = saveVersionShot(p, { versionId: body.versionId, image: body.image });
          return { project: out.project, result: out.version };
        });
        return NextResponse.json({ project, version: result });
      }

      /** The version's own result, once it is live: v2 yellow, v3 blue, etc. */
      case "image": {
        const { project, result } = await updateProject(id, (p) => {
          const out = saveVersionImage(p, { versionId: body.versionId, image: body.image });
          return { project: out.project, result: out.version };
        });
        return NextResponse.json({ project, version: result });
      }

      /**
       * Undo for real: the newer edits at the same address come off main
       * (GitHub reverts their pull requests and merges the reverts), then the
       * older version is what the client's link shows. When GitHub can't — no
       * key, or a key without pull-request rights — it answers 403/503 and the
       * Studio hands the same undo to the PC.
       */
      case "revert": {
        const before = await readProject(id);
        if (!before) throw new ReviewError("That website no longer exists.", 404);
        const plan = undoPlan(before.versions, String(body.versionId ?? ""));
        if (!plan) throw new ReviewError("That version no longer exists.", 404);
        if (plan.blocked) throw new ReviewError(plan.blocked, 409);
        const reverted = plan.codeChange ? await revertPullRequests(plan.reverts.map((r) => r.prUrl)) : [];
        const { project, result } = await updateProject(id, (p) => {
          const out = undoToVersion(p, { versionId: body.versionId });
          return { project: out.project, result: out.version };
        });
        const told = await tell(project, project.notices.at(-1), origin);
        await updateIndex((i) => upsertIndex(i, told));
        return NextResponse.json({ project: told, version: result, reverted });
      }

      /** Put an older version back on the client's screen. */
      case "undo": {
        const { project, result } = await updateProject(id, (p) => {
          const out = undoToVersion(p, { versionId: body.versionId });
          return { project: out.project, result: out.version };
        });
        const told = await tell(project, project.notices.at(-1), origin);
        await updateIndex((i) => upsertIndex(i, told));
        return NextResponse.json({ project: told, version: result });
      }

      case "ready":
      case "addVersion": {
        const { project, result } = await updateProject(id, (p) => {
          const out =
            body.action === "ready"
              ? markVersionReady(p, { versionId: body.versionId, siteUrl: body.siteUrl, summary: body.summary, prUrl: body.prUrl })
              : addVersion(p, { siteUrl: body.siteUrl, summary: body.summary });
          return { project: out.project, result: out.version };
        });
        const live = result.status === "review";
        const told = live ? await tell(project, project.notices.at(-1), origin) : project;
        await updateIndex((i) => upsertIndex(i, told));
        return NextResponse.json({ project: told, version: result });
      }

      // App Builder made a project from an approved batch and started it on the
      // PC (threadId) or filed it in In Queue (queueId).
      case "buildQueued": {
        const { project } = await updateProject(id, (p) => ({
          project: noteBuild(p, {
            batchId: body.batchId,
            builderId: body.builderId,
            queueId: body.queueId,
            threadId: body.threadId,
          }),
          result: null,
        }));
        return NextResponse.json({ project });
      }

      // A NEW app built by App Builder: the thread lives on the review project
      // so its own page can narrate the first build. Client edits already put
      // their thread on the batch (`buildQueued`); this is the other door.
      case "watchBuild": {
        const threadId = typeof body.threadId === "string" ? body.threadId.trim() : "";
        const versionId = typeof body.versionId === "string" ? body.versionId.trim() : "";
        if (!/^[\w-]{6,80}$/.test(threadId)) throw new ReviewError("That isn't a harness thread.", 400);
        const now = new Date().toISOString();
        const { project } = await updateProject(id, (p) => {
          if (versionId && !p.versions.some((v) => v.id === versionId)) {
            throw new ReviewError("That version no longer exists.", 404);
          }
          return {
            project: {
              ...p,
              buildWatch: {
                threadId,
                ...(typeof body.builderId === "string" && body.builderId ? { builderId: body.builderId.slice(0, 80) } : {}),
                ...(versionId ? { versionId } : {}),
                at: now,
              },
              updatedAt: now,
            },
            result: null,
          };
        });
        await updateIndex((i) => upsertIndex(i, project));
        return NextResponse.json({ project });
      }

      // The thread moving this site into the hub. Stored on the project so the
      // Ship panel can still find it after a reload — it used to live in a
      // `useState` in the panel, which meant a refresh orphaned a move that was
      // still running, with no way to answer its gates and nothing stopping a
      // second one from starting next to it. An empty threadId clears it, which
      // is what "start it again" presses after a thread has died.
      case "moveStarted": {
        const threadId = typeof body.threadId === "string" ? body.threadId.trim() : "";
        if (threadId && !/^[\w-]{6,80}$/.test(threadId)) throw new ReviewError("That isn't a harness thread.", 400);
        const now = new Date().toISOString();
        const land = body.land !== false;
        const { project } = await updateProject(id, (p) => ({
          project: threadId
            ? { ...p, pluginsMove: { threadId, at: now, land }, updatedAt: now }
            : { ...p, pluginsMove: undefined, updatedAt: now },
          result: null,
        }));
        await updateIndex((i) => upsertIndex(i, project));
        return NextResponse.json({ project });
      }

      // The move reached a pull request, and then the hub merged it to main.
      //
      // Both recorded on the project rather than held in the panel, for the one
      // reason that matters here: `landedAt` is what stops a second landing.
      // Pushing to main twice is not idempotent the way reading is, and the
      // panel that triggers it re-mounts on every reload and on every device
      // the owner opens the project on.
      case "moveLanded": {
        const prUrl = typeof body.prUrl === "string" ? body.prUrl.trim().slice(0, 300) : "";
        if (prUrl && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(prUrl)) {
          throw new ReviewError("That isn't a pull request address.", 400);
        }
        const landed = body.landed === true;
        const now = new Date().toISOString();
        const { project } = await updateProject(id, (p) => {
          if (!p.pluginsMove) throw new ReviewError("There is no move to record this against.", 409);
          // Already landed: say so rather than writing a second timestamp, so a
          // second press cannot read back as a second successful landing.
          if (landed && p.pluginsMove.landedAt) return { project: p, result: null };
          return {
            project: {
              ...p,
              pluginsMove: {
                ...p.pluginsMove,
                ...(prUrl ? { prUrl } : {}),
                ...(landed ? { landedAt: now } : {}),
              },
              updatedAt: now,
            },
            result: null,
          };
        });
        await updateIndex((i) => upsertIndex(i, project));
        return NextResponse.json({ project });
      }

      // A build that died on the PC (or was never going to run) leaves the
      // version saying "building" forever. This puts the batch back to pending
      // and removes the version, so Approve & build is there to press again.
      case "cancelBuild": {
        const { project, result } = await updateProject(id, (p) => {
          const out = cancelBuild(p, { versionId: body.versionId });
          return { project: out.project, result: { version: out.version, batches: out.batches } };
        });
        const told = await tell(project, project.notices.at(-1), origin);
        await updateIndex((i) => upsertIndex(i, told));
        return NextResponse.json({ project: told, version: result.version, batches: result.batches });
      }

      // Pressing build did not start one. Written down so the reason survives
      // the toast that used to be the only place it appeared.
      case "buildFailed": {
        const { project } = await updateProject(id, (p) => ({
          project: noteBuildFailure(p, { batchId: body.batchId, message: body.message }),
          result: null,
        }));
        return NextResponse.json({ project });
      }

      // --- the client folder -------------------------------------------
      //
      // One website, one folder. Every write goes through `editFolder`, which
      // takes the project store's own lock and rebuilds the briefing in the
      // same write — so the folder and the "About this client" the chat reads
      // can never be a version apart.

      case "folder": {
        const p = await projectByIdOrToken(id);
        if (!p) throw new ReviewError("That website no longer exists.", 404);
        return NextResponse.json({ folder: folderOf(p), repo: p.repo ?? "" });
      }

      case "folderStatus": {
        const p = await projectByIdOrToken(id);
        if (!p) throw new ReviewError("That website no longer exists.", 404);
        const facts = await gatherFacts(p);
        const steps = deliverySteps(facts);
        return NextResponse.json({
          facts,
          steps,
          line: deliveryLine(steps),
          clicks: buildsClicks({ accountId: facts.accountId, repo: facts.repo, worker: facts.worker }),
        });
      }

      case "folderSeed": {
        const p = await projectByIdOrToken(id);
        if (!p) throw new ReviewError("That website no longer exists.", 404);
        const project = await saveFolder(p.id, folderOf(p));
        return NextResponse.json({ project, folder: project.folder });
      }

      case "folderAddNode": {
        const project = await editFolder(
          id,
          (folder) => addNode(folder, String(body.name ?? "Untitled"), (body.parentId as string) || null, String(body.pack ?? "")).folder,
        );
        return NextResponse.json({ project, folder: project.folder });
      }

      case "folderRenameNode": {
        const project = await editFolder(id, (folder) => renameNode(folder, String(body.nodeId ?? ""), String(body.name ?? "")));
        return NextResponse.json({ project, folder: project.folder });
      }

      case "folderRemoveNode": {
        const project = await editFolder(id, (folder) => removeFolderNode(folder, String(body.nodeId ?? "")));
        return NextResponse.json({ project, folder: project.folder });
      }

      case "folderSetField": {
        const project = await editFolder(id, (folder) =>
          setField(folder, String(body.nodeId ?? ""), String(body.fieldId ?? ""), String(body.value ?? ""), "you"),
        );
        return NextResponse.json({ project, folder: project.folder });
      }

      case "folderAddField": {
        const project = await editFolder(id, (folder) =>
          addField(folder, String(body.nodeId ?? ""), String(body.label ?? "Note"), (body.kind as never) ?? "text", String(body.value ?? "")),
        );
        return NextResponse.json({ project, folder: project.folder });
      }

      case "folderRemoveField": {
        const project = await editFolder(id, (folder) => removeField(folder, String(body.nodeId ?? ""), String(body.fieldId ?? "")));
        return NextResponse.json({ project, folder: project.folder });
      }

      case "folderNotes": {
        const project = await editFolder(id, (folder) => setNotes(folder, String(body.nodeId ?? ""), String(body.notes ?? "")));
        return NextResponse.json({ project, folder: project.folder });
      }

      case "folderHeadline": {
        const project = await editFolder(id, (folder) => ({ ...folder, headline: String(body.headline ?? "").slice(0, 400) }));
        return NextResponse.json({ project, folder: project.folder });
      }

      /** The chat's write: by the names a person would say, not by ids. */
      case "folderWrite": {
        let said = "";
        const project = await editFolder(id, (folder) => {
          const out = writeFolder(folder, {
            folder: String(body.where ?? "Notes"),
            field: String(body.field ?? "Note"),
            value: String(body.value ?? ""),
            source: body.source === "you" ? "you" : "ai",
          });
          said = out.said;
          return out.folder;
        });
        return NextResponse.json({ project, folder: project.folder, said });
      }

      /**
       * Give the site its own GitHub repository, from the folder.
       *
       * The same `handover` + `createRepo` path that pressing Send already
       * takes, inside the same per-project lock, so a double tap cannot make
       * two repositories and a site that already has one is simply reported
       * back. It is a second door onto one mechanism, not a second mechanism:
       * the owner wanted the repo before the client is told anything.
       */
      case "folderRepo": {
        if (!githubReady()) throw new ReviewError(NO_GH_TOKEN);
        type RepoResult = { repo: string; fresh: boolean; url?: string; note?: string };
        const { project, result } = await updateProject<RepoResult>(id, async (p) => {
          const state = handover(p, HUB_REPO);
          if (state.repo) return { project: p, result: { repo: state.repo, fresh: false } };
          if (state.kind === "hub-app") {
            return { project: p, result: { repo: HUB_REPO, fresh: false, note: "This is one of your own hub apps — it builds in the hub's repository." } };
          }
          const live = [...p.versions].reverse().find((v) => v.siteUrl)?.siteUrl ?? "";
          const taken = await existingRepoNames().catch(() => [] as string[]);
          const made = await createRepo({
            name: repoNameFor(p.name, taken),
            description: `${p.name}${p.clientName ? ` — ${p.clientName}'s website` : ""}, built with Jarvis.`,
            readme: readmeFor({ name: p.name, clientName: p.clientName, liveUrl: live }),
          });
          return { project: { ...p, repo: made.full_name }, result: { repo: made.full_name, url: made.html_url, fresh: true } };
        });
        await updateIndex((i) => upsertIndex(i, project));
        // Keep the folder's own "Code › Repository" row in step, so the record
        // and the project never disagree about where the code is.
        const withRow = await editFolder(project.id, (folder) =>
          writeFolder(folder, { folder: "Code", field: "Repository", value: repoOf(project.repo), source: "you" }).folder,
        );
        return NextResponse.json({ project: withRow, folder: withRow.folder, ...(result as Record<string, unknown>) });
      }

      case "folderAttachDomain": {
        const p = await projectByIdOrToken(id);
        if (!p) throw new ReviewError("That website no longer exists.", 404);
        const out = await attachDomain(p);
        return NextResponse.json(out);
      }

      /**
       * Delete the DNS rows blocking the domain.
       *
       * The screen has already named every row it is about to delete, and the
       * server re-reads and re-judges them rather than trusting the ids it was
       * sent — so nothing outside "A/AAAA/CNAME in the way of this hostname"
       * can be reached from here, however the request was made.
       */
      case "folderClearDns": {
        const p = await projectByIdOrToken(id);
        if (!p) throw new ReviewError("That website no longer exists.", 404);
        const out = await clearBlockingDns(p);
        return NextResponse.json(out);
      }

      /** The last build's log, read into plain words rather than handed over raw. */
      case "folderBuildLog": {
        const p = await projectByIdOrToken(id);
        if (!p) throw new ReviewError("That website no longer exists.", 404);
        const out = await buildLog(p);
        return NextResponse.json(out);
      }

      case "connectCloudflare": {
        const token = String(body.token ?? "").trim();
        if (!token) throw new ReviewError("Paste the Cloudflare API token.");
        const out = await connectCloudflare(id, token, String(body.account ?? ""));
        return NextResponse.json({ project: out.project, folder: out.project.folder, accountId: out.accountId, accountName: out.accountName });
      }

      case "dismissEvents": {
        const ids = new Set(Array.isArray(body.eventIds) ? (body.eventIds as string[]) : []);
        const index = await updateIndex((i) => ({
          ...i,
          events: ids.size ? i.events.filter((e) => !ids.has(e.id)) : [],
        }));
        return NextResponse.json({ events: index.events });
      }

      default:
        throw new ReviewError("Unknown action.");
    }
  } catch (err) {
    return fail(err);
  }
}
