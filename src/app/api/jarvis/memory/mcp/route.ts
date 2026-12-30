import { after, NextResponse } from "next/server";
import { runGameTool } from "@/lib/game-studio/server/connector";

// ---------------------------------------------------------------------------
// One memory, reachable from everywhere.
//
// This is the MCP endpoint that Claude Code (on the PC or the VPS) and a
// claude.ai custom connector talk to. It is a thin seam: the protocol lives in
// `lib/jarvis/mcpProtocol.ts`, who-is-asking lives in `server/mcpAuth.ts`, and
// every actual read and write goes through the SAME `server/memory.ts`
// functions the browser uses. There is no second copy of the memory logic
// here, which is what makes "the same memory everywhere" true rather than
// aspirational.
// ---------------------------------------------------------------------------

import { handleRpc, type RpcRequest } from "@/lib/jarvis/mcpProtocol";
import { runTaskTool } from "@/lib/queue247/server/connector";
import { runClientProjectTool } from "@/lib/client-projects/server/connector";
import { mcpContext } from "@/lib/jarvis/server/mcpAuth";
import {
  deleteMemory,
  embedMissing,
  listMemories,
  saveMemories,
  searchMemory,
  sourceOf,
  type MemoryContext,
} from "@/lib/jarvis/server/memory";
import { MEMORY_SOURCES, type MemorySource } from "@/lib/jarvis/types";
import { getSkill, listSkills, saveSkill, SkillError } from "@/lib/jarvis/server/skills";
import { noteConnector } from "@/lib/jarvis/server/syncStatus";
import { noteSkillUse } from "@/lib/skills/server/usageStore";
import {
  addRequests,
  attachVideo,
  completeRequest,
  videoKey,
  describeForAgent,
  noteRequest,
  releaseRequest,
  RequestError,
  startRequest,
} from "@/lib/new-jarvis/requests";
import { describeFailures } from "@/lib/social-import/attempts";
import { recentOpen } from "@/lib/site-errors/log";
import { readLog as readSiteErrors } from "@/lib/site-errors/store";
import { isOwner, parseOwnerEmails } from "@/lib/hubAccess";
import { readAttempts } from "@/lib/social-import/server/attemptStore";
import { readRequests, updateRequests } from "@/lib/new-jarvis/server/requestsStore";
import {
  addSteps,
  block,
  claimNext,
  cleanNeeds,
  finish,
  finishStep,
  handOff,
  newAgent,
  note as noteAgent,
  renew,
  add as addAgent,
  receive,
  recordThread,
  type AgentNeed,
  type AgentThread,
} from "@/lib/new-jarvis/agents/agents";
import { briefFor, describeAgents, nothingFor } from "@/lib/new-jarvis/agents/describe";
import { readAgents, updateAgents } from "@/lib/new-jarvis/server/agentsStore";
import { folderName } from "@/lib/new-jarvis/server/requestsAuth";
import { videoUploadLink } from "@/lib/new-jarvis/server/requestVideo";
import { ReviewError } from "@/lib/client-review/logic";
import { shipPreviewNow } from "@/lib/client-review/ship";
import { addFinding, addLog, agentDeleteRefusal, agentSource, findingsBlock, findRouter, routerIndex, routerMarkdown } from "@/lib/memory-rules/rules";
import { readRules, routersFor, updateRules } from "@/lib/memory-rules/server/store";
import { readBoard, readDriveAccounts, readRecord } from "@/lib/profiles/server/read";
import { storageBlock, storageDesk } from "@/lib/profiles/mail/storage";
import { mailBlock, mailMarkdown } from "@/lib/profiles/mail/forAgent";
import { resolveMail, routeFor } from "@/lib/profiles/mail/mail";
import { agentView } from "@/lib/profiles/forAgent";
import { descendants, resolveNode } from "@/lib/profiles/tree";

export const runtime = "nodejs";
// Embedding plus a Supabase round trip can outrun the default on a cold start.
export const maxDuration = 60;

/** Sources that mirror a real file on disk; deleting the row would just lie. */
const MIRRORED: MemorySource[] = ["vault", "master-folder"];

function clamp(v: unknown, fallback: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), max);
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Run one tool against the shared memory functions, returning text for the model. */
async function runTool(
  ctx: MemoryContext,
  name: string,
  args: Record<string, unknown>,
  origin = "",
  client = "claude-code",
): Promise<string> {
  if (name.startsWith("queue_")) return runQueueTool(ctx, name, args, origin, client);
  if (name.startsWith("agent_")) return runAgentTool(ctx, name, args, client);
  if (name.startsWith("task_")) return runTaskTool(ctx.userId, name, args, client);
  if (name === "client_project") {
    try {
      return await runClientProjectTool(args);
    } catch (e) {
      if (e instanceof ReviewError) return `Not done: ${e.message}`;
      throw e;
    }
  }
  if (name.startsWith("game_")) return runGameTool(ctx.userId, name, args);
  switch (name) {
    case "search_memory": {
      const query = str(args.query);
      const limit = clamp(args.limit, 8, 50);
      const { hits, semantic } = await searchMemory(ctx, query, limit);
      if (semantic) after(() => embedMissing(ctx).catch(() => 0));
      if (!hits.length) return "No memories matched. Try fewer or different words.";
      const lines = hits.map(
        (h) =>
          `- [${h.source}] ${h.title}\n  ${h.content.replace(/\s+/g, " ").slice(0, 600)}\n  (id ${h.id}, captured ${h.capturedAt}, from ${h.origin})`,
      );
      return `${hits.length} memories (${semantic ? "meaning + word" : "word"} search):\n${lines.join("\n")}`;
    }

    case "save_memory": {
      const content = str(args.content);
      if (!content) return "Nothing to save: content was empty.";
      // An external client may not invent a source, and may not write as the
      // owner: notes, profile and vault are the human side of memory. Anything
      // else it does not name correctly becomes "chat", which is what a fact
      // stated in conversation is.
      const source: MemorySource = agentSource(str(args.source), MEMORY_SOURCES);
      const title = str(args.title) || content.split("\n")[0].slice(0, 120);
      const tags = Array.isArray(args.tags)
        ? args.tags.filter((t): t is string => typeof t === "string").slice(0, 20)
        : [];
      const { saved } = await saveMemories(ctx, [
        { source, title: title.slice(0, 300), content, origin: str(args.origin) || "mcp", tags },
      ]);
      return saved
        ? `Saved: ${title.slice(0, 120)}`
        : "Already saved — an identical memory exists, so nothing was added.";
    }

    case "list_recent": {
      const limit = clamp(args.limit, 20, 100);
      const rows = await listMemories(ctx, limit);
      if (!rows.length) return "Memory is empty.";
      return rows
        .map((r) => `- [${r.source}] ${r.title} (id ${r.id}, ${r.capturedAt})`)
        .join("\n");
    }

    case "save_skill": {
      const name = str(args.name);
      const body = typeof args.skill_md === "string" ? args.skill_md : "";
      try {
        const r = await saveSkill(ctx, { name, body, files: args.references, origin: str(args.origin) || "connector" });
        return r.changed
          ? `Saved skill "${r.name}" to Jarvis. It is on the website now, and your PC and VPS pull it at their next Claude Code session.`
          : `Skill "${r.name}" is already saved exactly like this — nothing changed.`;
      } catch (e) {
        if (e instanceof SkillError) return `Not saved: ${e.message}`;
        throw e;
      }
    }

    case "list_skills": {
      const skills = await listSkills(ctx);
      if (!skills.length) return "No skills are stored in Jarvis yet.";
      return `${skills.length} skills:\n` +
        skills
          .map((s) => `- ${s.name}: ${s.description.replace(/\s+/g, " ").slice(0, 220)}${s.updatedFrom ? ` (from ${s.updatedFrom}, ${s.updatedAt.slice(0, 10)})` : ""}`)
          .join("\n");
    }

    case "get_skill": {
      const name = str(args.name);
      const sk = await getSkill(ctx, name);
      if (!sk) return `No skill named "${name}". Call list_skills to see what exists.`;
      // Loading a skill to follow it is a call — counted for Skills Library › Usage.
      after(() => noteSkillUse(ctx, [{ skill: sk.name, source: "connector" }]));
      const refs = Object.entries(sk.files);
      return (
        `# ${sk.name}${sk.complete ? "" : " (summary only — the full skill has not been saved to Jarvis yet)"}\n\n${sk.body}` +
        (refs.length ? `\n\n---\nReference files:\n${refs.map(([k, v]) => `\n=== ${k} ===\n${v}`).join("\n")}` : "")
      );
    }

    case "client_review_preview": {
      try {
        const out = await shipPreviewNow(
          {
            reviewId: str(args.review_id),
            versionId: str(args.version_id),
            siteUrl: str(args.preview_url),
            prUrl: str(args.pr_url) || undefined,
            branch: str(args.branch) || undefined,
            summary: str(args.summary) || undefined,
          },
          origin,
        );
        const who = out.project.clientName || "the client";
        return out.already
          ? `${out.version.number} already shows that preview — nothing changed. Call queue_complete if you haven't.`
          : `Posted: ${out.version.number} (${out.version.siteUrl}) is now on ${who}'s Client Review link and they were notified. ` +
              `It goes live when the owner merges ${out.version.prUrl ?? "the pull request"}. Now call queue_complete.`;
      } catch (e) {
        if (e instanceof ReviewError) return `Not posted: ${e.message}`;
        throw e;
      }
    }

    case "delete_memory": {
      const id = str(args.id);
      if (!id) return "No id given.";
      const source = await sourceOf(ctx, id);
      if (!source) return `No memory with id ${id}.`;
      if (MIRRORED.includes(source)) {
        return `That memory mirrors a real file (${source}), so deleting the row here would not remove anything. Delete the file instead.`;
      }
      const refusal = agentDeleteRefusal(source);
      if (refusal) return refusal;
      await deleteMemory(ctx, id);
      return `Deleted ${id}.`;
    }

    case "get_profile": {
      // Read only, and already redacted by the two functions that own that job
      // (agentView masks the board, redactForAi drops the tree's secrets).
      const about = str(args.about);
      const full = await readRecord(ctx);
      if (!about) return full;
      const board = await readBoard(ctx);
      const hit = board ? resolveNode(board, about) : null;
      if (!hit) return `Nothing on file called "${about}".\n\n${full}`;
      return agentView({ ...board!, nodes: Object.fromEntries(descendants(board!, hit.id).concat(hit).map((n) => [n.id, n])) });
    }

    case "emails": {
      // Read only, from the same board the browser writes. Nothing here is
      // masked because an address is not a secret \u2014 but no password ever
      // reaches this file: a login on the desk is a SERVICE NAME (mail/types).
      const [board, drives] = await Promise.all([readBoard(ctx), readDriveAccounts(ctx)]);
      const boxes = board?.mail ?? [];
      const storage = storageDesk(boxes, drives.accounts, drives.target);
      const nameOf = (id: string) => board?.nodes[id]?.name;
      const action = str(args.action) || "list";
      const about = str(args.about);
      if (action === "storage") {
        // "Is this file already in a drive?" — asked BEFORE anything is saved to one.
        if (about) {
          const q = about.toLowerCase();
          const hits = drives.accounts.flatMap((a) => (a.inventory?.files ?? []).map((f) => ({ ...f, email: a.email }))).filter((h) => h.name.toLowerCase().includes(q) || h.md5 === q).slice(0, 10);
          return hits.length
            ? [`"${about}" IS ALREADY STORED — do not save it to another drive:`, ...hits.map((h) => `- ${h.name} in ${h.email} (${h.path})`)].join("\n")
            : `No backed-up file in any connected drive matches "${about}". ${storage.rows.find((r) => r.drive.state === "filling") ? `If it should be stored, it goes to the filling drive: ${storage.rows.find((r) => r.drive.state === "filling")!.box.address}.` : "No drive is marked filling — ask the owner which one takes it."}${drives.accounts.some((a) => a.inventory?.truncated) ? " (One drive's list was cut short, so this is not proof.)" : ""}`;
        }
        if (!storage.rows.length) return "No storage emails on the desk yet. They are kept in Profiles › Email desk › Storage (/apps/profiles#email).";
        return [
          storageBlock(storage),
          ...(storage.duplicates.length
            ? ["", "IN TWO DRIVES (keep the first, the owner decides about the rest):", ...storage.duplicates.slice(0, 15).map((d) => `- ${d.holders.map((h) => `${h.name} in ${h.email}`).join("  =  ")}`)]
            : []),
          ...(storage.issues.length ? ["", "TO SORT", ...storage.issues.map((i) => `- ${i.issue.text}`)] : []),
        ].join("\n");
      }
      if (!boxes.length)
        return [
          "The owner has not filed any email addresses yet.",
          "",
          "They are kept in Profiles \u203a Email desk (/apps/profiles#email). If they give you an address, say what you think it is for and that Jarvis can file it \u2014 you cannot write here.",
        ].join("\n");
      if (action === "agents_md") return mailMarkdown(boxes, { nameOf, storage });
      if (action === "route") {
        if (!about) return `Say what you are about to send, and I'll say which address it belongs to.\n\n${mailBlock(boxes, { nameOf })}`;
        const hits = routeFor(boxes, about);
        if (!hits.length)
          return [
            `Nothing on the owner's desk says it takes "${about}".`,
            "",
            "Ask them which address should take it rather than guessing \u2014 never fall back to their personal, banking or trading address.",
            "",
            mailBlock(boxes, { nameOf }),
          ].join("\n");
        return [
          `WHERE "${about}" GOES`,
          ...hits.map((h, i) => `${i + 1}. ${h.box.address} \u2014 ${h.box.label}${h.why.length ? ` (because: ${h.why.join("; ")})` : ""}`),
          "",
          "Say the address and the reason when you use it. If the owner meant something else, ask.",
        ].join("\n");
      }
      if (about) {
        const one = resolveMail(boxes, about);
        if (one) return mailBlock([one], { nameOf });
        return `Nothing on the desk matches "${about}".\n\n${mailBlock(boxes, { nameOf })}`;
      }
      return mailBlock(boxes, { nameOf, storage });
    }

    case "get_router": {
      const routers = await routersFor(ctx);
      const area = str(args.area);
      if (!area) return routerIndex(routers);
      const hit = findRouter(routers, area);
      return hit ? routerMarkdown(hit) : `No area matches "${area}".\n\n${routerIndex(routers)}`;
    }

    case "log_activity": {
      const text = str(args.text);
      if (!text) return "Nothing logged: text was empty.";
      let added = 0;
      await updateRules(ctx.userId, (d) => {
        const r = addLog(d, [{ text, by: client, about: str(args.about) || undefined, timeZone: str(args.timezone) || undefined }]);
        added = r.added;
        return r.doc;
      });
      return added ? "Logged in today's daily log." : "Already in today's log.";
    }

    case "get_findings": {
      const workflow = str(args.workflow);
      if (!workflow) return "Name the workflow or skill.";
      const block = findingsBlock(await readRules(ctx.userId), workflow, 25);
      return block || `No findings yet for ${workflow}. After this run, add_finding with what worked or what to avoid.`;
    }

    case "add_finding": {
      let res = { added: false, key: "" };
      await updateRules(ctx.userId, (d) => {
        const r = addFinding(d, { workflow: str(args.workflow), text: str(args.text), by: client, kind: str(args.kind) as "win" | "miss" | "note" });
        res = { added: r.added, key: r.key };
        return r.doc;
      });
      if (!res.key) return "Not saved: name the workflow and write the lesson.";
      return res.added ? `Saved a finding for ${res.key}.` : `Already on file for ${res.key}.`;
    }

    case "site_errors": {
      // The log is the whole site's, so only the owner's connector reads it.
      const { data: u } = await ctx.db.auth.admin.getUserById(ctx.userId).catch(() => ({ data: null }));
      if (!isOwner(u?.user?.email, parseOwnerEmails(process.env.HUB_OWNER_EMAILS))) return "The site's error log is for the owner's account only.";
      const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? Math.max(1, Math.min(60, Math.round(args.limit))) : 15;
      const days = typeof args.days === "number" && Number.isFinite(args.days) ? Math.max(1, Math.min(90, args.days)) : 7;
      const open = recentOpen(await readSiteErrors(), new Date(), days).slice(0, limit);
      if (!open.length) return `No open site errors in the last ${days} day${days === 1 ? "" : "s"}.`;
      return open
        .map((e) => `- [${e.kind}] ${e.message}\n  x${e.count} · last ${e.lastSeen} · first ${e.firstSeen} · on ${e.urls.join(", ") || "?"}${e.agents.length ? ` · ${e.agents.join(", ")}` : ""}${e.stack ? `\n  ${e.stack.split("\n").slice(0, 3).join(" | ").slice(0, 300)}` : ""}`)
        .join("\n");
    }

    case "download_failures": {
      // Read-only, and deliberately the GROUPED view: nine separate reports
      // of "it didn't work" are nine mysteries, while one line saying
      // "facebook x9, every one an app shell with no video" is a bug with an
      // address. See src/lib/social-import/attempts.ts.
      const limit = typeof args.limit === "number" && Number.isFinite(args.limit) ? Math.max(1, Math.min(60, Math.round(args.limit))) : 12;
      return describeFailures(await readAttempts(ctx.userId), limit);
    }

    default:
      throw new Error(`No tool named ${name}.`);
  }
}

/**
 * The In Queue tools. A RequestError is the agent's mistake (a stale id) and
 * comes back as text it can read; anything else is thrown and reported as a
 * failed tool by handleRpc.
 */
/**
 * The 24/7 agent verbs.
 *
 * Every one of these resolves to the same per-account document the owner's
 * Agents tab reads, so a step finished on the VPS at 3am is on their phone at
 * breakfast. Nothing here throws at the model: a refusal comes back as a
 * sentence it can act on, because a stack trace in a tool result just makes it
 * try the same call again.
 */
async function runAgentTool(
  ctx: MemoryContext,
  name: string,
  args: Record<string, unknown>,
  client: string,
): Promise<string> {
  const id = str(args.id);
  const now = Date.now();
  const at = new Date(now).toISOString();

  try {
    switch (name) {
      case "agent_list":
        return describeAgents(await readAgents(ctx.userId), now);

      case "agent_next": {
        const have = cleanNeeds(Array.isArray(args.have) ? args.have : []) as AgentNeed[];
        let brief = "";
        let why: string | undefined;
        await updateAgents(ctx.userId, (d) => {
          const result = claimNext(d, client, have, now);
          if (result.agent) brief = briefFor(result.agent, now);
          else why = result.why;
          return result.doc;
        });
        return brief || nothingFor(why, have);
      }

      case "agent_note": {
        const text = str(args.note);
        const step = str(args.step);
        let missing = false;
        await updateAgents(ctx.userId, (d) => {
          if (!d.agents.some((a) => a.id === id)) {
            missing = true;
            return d;
          }
          if (args.blocked === true) return block(d, id, client, text, at);
          const noted = noteAgent(d, id, client, text, at);
          const ticked = step ? finishStep(noted, id, step, client, text, at) : noted;
          // A runner that is reporting progress is plainly alive, so noting
          // renews its claim. Without this a 40-minute Blender render loses
          // its 20-minute lease half way and a second machine starts the same
          // render -- the exact duplication the lease exists to prevent.
          return renew(ticked, id, client, now);
        });
        if (missing) return `Not changed: there is no 24/7 agent ${id}.`;
        if (args.blocked === true) return `${id} is waiting on the owner, and their screen says why.`;
        return step ? `Noted, and ${step} is ticked off on ${id}.` : `Noted on ${id}.`;
      }

      case "agent_handoff": {
        const text = str(args.note);
        if (!text) return "Not changed: say where you got to, or the next machine starts from the beginning.";
        let missing = false;
        await updateAgents(ctx.userId, (d) => {
          if (!d.agents.some((a) => a.id === id)) {
            missing = true;
            return d;
          }
          const extra = Array.isArray(args.steps) ? args.steps.map((x) => str(x)).filter(Boolean) : [];
          return handOff(extra.length ? addSteps(d, id, extra, at) : d, id, client, text, at);
        });
        return missing
          ? `Not changed: there is no 24/7 agent ${id}.`
          : `Handed ${id} back. The next machine that can run it gets your note first.`;
      }

      case "agent_done": {
        let missing = false;
        await updateAgents(ctx.userId, (d) => {
          if (!d.agents.some((a) => a.id === id)) {
            missing = true;
            return d;
          }
          return finish(d, id, client, str(args.result), at);
        });
        return missing ? `Not changed: there is no 24/7 agent ${id}.` : `${id} is finished and off the owner's board.`;
      }

      case "agent_add": {
        const goal = str(args.goal);
        if (!goal) return "Not added: say what the agent should get done.";
        const agent = newAgent({
          goal,
          needs: cleanNeeds(Array.isArray(args.needs) ? args.needs : []),
          steps: Array.isArray(args.steps) ? args.steps.map((x) => str(x)).filter(Boolean) : [],
          folder: str(args.folder) || undefined,
          from: client,
          at,
        });
        await updateAgents(ctx.userId, (d) => addAgent(d, agent));
        return `Filed 24/7 agent ${agent.id}. It will be picked up by the next machine that can run it.`;
      }

      case "agent_send": {
        const to = str(args.to).toLowerCase();
        const text = str(args.text);
        if (!text) return "Not sent: say what the results are.";
        const doc = await readAgents(ctx.userId);
        const sender = doc.agents.find((a) => a.id === id);
        if (!sender) return `Not sent: there is no 24/7 agent ${id}.`;
        // Only where the owner wired it. An agent that can file work into any
        // app it likes is an agent that can spam every queue the owner has.
        if (!sender.sendsTo.includes(to)) {
          return `Not sent: ${id} isn't wired to ${to || "(nothing)"}. It may send to: ${sender.sendsTo.join(", ") || "nowhere yet"}.`;
        }
        const head = `From 24/7 agent ${id} (${sender.goal.slice(0, 80)}):\n`;
        if (to.startsWith("a-")) {
          if (!doc.agents.some((a) => a.id === to)) return `Not sent: there is no 24/7 agent ${to} any more.`;
          await updateAgents(ctx.userId, (d) => noteAgent(receive(d, to, id, text, at), id, client, `Sent results to ${to}.`, at));
          return `Sent to ${to}. It's been woken up with your results as its next step.`;
        }
        const folder = to === "inbox" ? undefined : to;
        let added = 0;
        await updateRequests(ctx.userId, (d) => {
          const r = addRequests(d, { folder, text: head + text, from: id });
          added = r.added.length;
          return r.doc;
        });
        await updateAgents(ctx.userId, (d) => noteAgent(d, id, client, `Sent results to ${to}.`, at));
        return added ? `Filed in ${to}'s In Queue folder.` : `${to} already has exactly that request.`;
      }

      case "agent_ran": {
        const outcome = str(args.outcome) as AgentThread["outcome"];
        if (!["ready", "landed", "pushed", "nothing", "failed"].includes(outcome)) {
          return "Not changed: outcome is one of ready, landed, pushed, nothing, failed.";
        }
        const thread: AgentThread = {
          id: str(args.thread).slice(0, 80),
          branch: str(args.branch).slice(0, 120),
          at,
          outcome,
          why: str(args.why) || undefined,
        };
        if (!thread.id) return "Not changed: which harness thread?";
        let missing = false;
        await updateAgents(ctx.userId, (d) => {
          if (!d.agents.some((a) => a.id === id)) {
            missing = true;
            return d;
          }
          const recorded = recordThread(d, id, thread, client);
          // Work waiting for review is the owner's move, so the row says so.
          return outcome === "ready"
            ? block(recorded, id, client, `Changes are ready on ${thread.branch}. Review and land them in the harness.`, at)
            : recorded;
        });
        return missing ? `Not changed: there is no 24/7 agent ${id}.` : `Recorded ${outcome} on ${id}.`;
      }

      default:
        throw new Error(`No tool named ${name}.`);
    }
  } catch (e) {
    return `Not changed: ${e instanceof Error ? e.message : "that didn't work."}`;
  }
}

async function runQueueTool(
  ctx: MemoryContext,
  name: string,
  args: Record<string, unknown>,
  origin: string,
  client: string,
): Promise<string> {
  const id = str(args.id);
  const imageUrl = (rid: string, n: number) =>
    `${origin}/api/new-jarvis/requests/image?id=${encodeURIComponent(rid)}&n=${n} (header Authorization: Bearer <the same token as this connector>)`;
  const inputUrl = (rid: string) =>
    `${origin}/api/new-jarvis/requests/input?id=${encodeURIComponent(rid)} (same header; follow the redirect)`;
  try {
    switch (name) {
      case "queue_list":
        return describeForAgent(await readRequests(ctx.userId), folderName, imageUrl, str(args.folder) || undefined, inputUrl);
      case "queue_add": {
        let added = 0;
        await updateRequests(ctx.userId, (d) => {
          const r = addRequests(d, { folder: str(args.folder) || undefined, text: str(args.text), from: client });
          added = r.added.length;
          return r.doc;
        });
        return added ? `Queued ${added} request${added === 1 ? "" : "s"}.` : "Already queued — nothing new added.";
      }
      case "queue_start":
        await updateRequests(ctx.userId, (d) => startRequest(d, id, client));
        return `Marked ${id} as being worked on.`;
      case "queue_note":
        await updateRequests(ctx.userId, (d) => {
          const noted = noteRequest(d, id, str(args.note), client);
          return args.release === true ? releaseRequest(noted, id) : noted;
        });
        return args.release === true ? `Noted, and ${id} is back to waiting.` : `Noted on ${id}.`;
      case "queue_video_link": {
        const doc = await readRequests(ctx.userId);
        if (!doc.requests.some((r) => r.id === id)) return `Not changed: no open request ${id}.`;
        const link = await videoUploadLink(ctx.userId, id);
        if (link) {
          return [
            `Upload the finished MP4 for ${id} with ONE command (the link works once, for about two hours; no token needed):`,
            `curl -sS -X PUT -H "Content-Type: video/mp4" -H "x-upsert: true" --data-binary @<path-to>/share.mp4 "${link.url}"`,
            `PowerShell: Invoke-WebRequest -Method Put -ContentType "video/mp4" -Headers @{"x-upsert"="true"} -InFile <path-to>/share.mp4 -Uri "${link.url}"`,
            `When it returns 200, call queue_complete with id ${id}, video: true and a one-line result.`,
          ].join("\n");
        }
        return [
          `This hub has no cloud storage, so post the file to it (up to ~10 MB) with the connector's token:`,
          `curl -sS -H "Authorization: Bearer <the connector token>" -H "x-agent: ${client}" -F id=${id} -F file=@<path-to>/share.mp4 ${origin}/api/new-jarvis/requests/video`,
          `Then call queue_complete with id ${id}, video: true and a one-line result.`,
        ].join("\n");
      }
      case "queue_complete":
        await updateRequests(ctx.userId, (d) => {
          const withVideo = args.video === true ? attachVideo(d, id, videoKey(ctx.userId, id), client) : d;
          return completeRequest(withVideo, id, client, str(args.result) || undefined);
        });
        return `Done — ${id} is off the queue and in the finished log${args.video === true ? ", with its video ready to watch in Jarvis" : ""}.`;
      default:
        throw new Error(`No tool named ${name}.`);
    }
  } catch (e) {
    if (e instanceof RequestError) return `Not changed: ${e.message}`;
    throw e;
  }
}

/**
 * MCP Streamable HTTP: a GET on the server endpoint is a request to open the
 * server-to-client SSE stream. This server has no such stream — every tool is
 * a POST that answers in its own response — so the spec says answer 405.
 *
 * It used to return a JSON status blob instead, and that cost the site two
 * days of outages. A client reads a JSON body as a stream that opened and
 * died, so it reconnects at once: 86,601 GETs in 24 hours, 96% of all traffic
 * to this site, about 100 a minute around the clock whether or not anyone was
 * using Jarvis. Each one woke a Worker that had to load this whole module to
 * answer, and the isolate went over its 128 MB often enough to 503 every page.
 * Never answer GET here with a body.
 *
 * The probe the Memory tab needs is now /api/jarvis/memory/status.
 */
export async function GET() {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32601,
        message:
          "This MCP server has no server-to-client stream. Send tool calls as POST. Setup status: /api/jarvis/memory/status",
      },
    },
    { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const ctx = mcpContext(req);
  if (!ctx.available) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: ctx.reason } },
      { status: ctx.status },
    );
  }

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Body was not JSON." } },
      { status: 400 },
    );
  }

  // Leave a note that this connector is in use (which client, when), so Jarvis
  // can show it as set up. After the response, never in its way.
  const messages = (Array.isArray(body) ? body : [body]) as RpcRequest[];
  const init = messages.find((m) => m?.method === "initialize");
  const clientInfo = (init?.params as { clientInfo?: { name?: string } } | undefined)?.clientInfo;
  const viaQuery = new URL(req.url).searchParams.has("k");
  const client = clientInfo?.name || (viaQuery ? "claude-ai" : "claude-code");
  after(() => noteConnector(ctx, client, Boolean(init)));

  const origin = new URL(req.url).origin;
  const run = (name: string, args: Record<string, unknown>) => runTool(ctx, name, args, origin, client);

  // A client may batch several messages into one array.
  if (Array.isArray(body)) {
    const out = (await Promise.all((body as RpcRequest[]).map((m) => handleRpc(m, run)))).filter(Boolean);
    // An all-notification batch gets 202 and no body, per JSON-RPC.
    return out.length ? NextResponse.json(out) : new Response(null, { status: 202 });
  }

  const res = await handleRpc(body as RpcRequest, run);
  return res ? NextResponse.json(res) : new Response(null, { status: 202 });
}
