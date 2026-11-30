// ---------------------------------------------------------------------------
// What Jarvis can look up and do in Video Studio, in words every brain shares.
//
// One list, read by the Studio chat's agent (server loop), by main Jarvis
// (browser loop) and by the tests. READ answers are built by answerHub() from
// the same records the pages draw, so Jarvis can't know something the owner
// can't see. DO tools are proposals: they run in the owner's browser after
// their yes. There is no tool that approves a registry entry, renders, or
// posts now; those stay buttons.
// ---------------------------------------------------------------------------

import type { ToolSpec } from "@/lib/jarvis/tools";
import type { Board } from "@/lib/social-personas/types";
import { nextBestSlot } from "@/lib/social-personas/studio";
import { hubAnalytics, insightLines } from "./analytics";
import { allItems, itemById, searchItems, type System } from "./catalog";
import { everyText, untilText, waitingFor } from "./ideas";
import { filterLibrary, NO_FILTER, videoViews } from "./library";
import { planEntries, planStatusLabel, suggestSchedule } from "./plan";
import { approvedItems, clashes, compatOf, countByStatus, statusOf, STATUS_NAME } from "./registry";
import type { HubSnapshot, Recipe } from "./types";

const str = (description: string) => ({ type: "string", description });

export const HUB_READ: ToolSpec[] = [
  {
    name: "get_video_studio",
    description:
      "Look things up in the owner's Video Studio: channels and their idea timers, the idea queue, the content planner, the video library, analytics, the workflow/style/skill registry, or the catalogs themselves. "
      + "Use it before answering anything about their videos, channels, schedule or results, and to find exact ids before a video_* tool.",
    parameters: {
      type: "object",
      properties: {
        what: { type: "string", enum: ["overview", "channels", "ideas", "planner", "library", "analytics", "registry", "workflows", "styles", "skills", "recommend"], description: "recommend = compatible approved combinations for `query` (a workflow, style or skill)." },
        query: str("Words to search for, or a channel / video / workflow name."),
        channel: str("Limit to one channel, by name."),
      },
      required: ["what"],
    },
    readOnlyHint: true,
    app: "video studio",
  },
  {
    name: "get_video_skill",
    description:
      "Load one Studio workflow or skill in full (its rounds, options, output template and rules) so you can RUN it in this conversation. Call it when the owner asks for a video and no workflow is loaded yet: pick the best approved one from get_video_studio, load it, then follow its rounds.",
    parameters: { type: "object", properties: { id: str("A workflow or skill id, e.g. wf:short-drama, or its name.") }, required: ["id"] },
    readOnlyHint: true,
    app: "video studio",
  },
];

export const HUB_DO: ToolSpec[] = [
  {
    name: "video_ideas_generate",
    description: "Write new video ideas for one channel and put them on its queue.",
    parameters: { type: "object", properties: { channel: str("Channel name."), count: { type: "number", description: "1-6." }, direction: str("What this batch should be about, if the owner said.") }, required: ["channel"] },
    app: "video studio",
  },
  {
    name: "video_idea_decide",
    description: "Decide one idea on the queue: approve (becomes a planned video), save for later, reject, or create (opens it in the command deck).",
    parameters: { type: "object", properties: { idea: str("The idea's title or id."), decision: { type: "string", enum: ["approve", "save", "reject", "create"] } }, required: ["idea", "decision"] },
    app: "video studio",
  },
  {
    name: "video_plan",
    description: "Add a video to a channel's content planner, with a date and time when the owner gave one or asked you to pick (use the channel's best slot from get_video_studio).",
    parameters: {
      type: "object",
      properties: {
        channel: str("Channel name."),
        title: str("Working title."),
        hook: str("First line."),
        story: str("What happens."),
        caption: str("Caption to post with."),
        status: { type: "string", enum: ["idea", "planned", "production", "ready"] },
        workflow: str("Workflow id, e.g. wf:short-drama."),
        style: str("Style id, e.g. st:style-claymation."),
        skills: { type: "array", items: { type: "string" }, description: "Skill ids." },
        date: str("YYYY-MM-DD, the owner's local day."),
        time: str("HH:MM, 24-hour, the owner's local time."),
      },
      required: ["channel", "title"],
    },
    app: "video studio",
  },
  {
    name: "video_plan_update",
    description: "Change a planned video: its status, its date and time, or take it off the calendar.",
    parameters: {
      type: "object",
      properties: { video: str("The planned video's title or id."), status: { type: "string", enum: ["idea", "planned", "production", "ready"] }, date: str("YYYY-MM-DD."), time: str("HH:MM."), unschedule: { type: "boolean" } },
      required: ["video"],
    },
    app: "video studio",
  },
  {
    name: "video_fill_calendar",
    description: "Give every planned video that has no time its channel's next best slot.",
    parameters: { type: "object", properties: { channel: str("One channel, or leave out for all."), limit: { type: "number", description: "At most this many (default 7)." } } },
    app: "video studio",
  },
  {
    name: "video_library_update",
    description: "Rename, re-file or tag a video in the library.",
    parameters: { type: "object", properties: { video: str("Its name or id."), title: str("New name."), channel: str("Channel name."), type: str("Content type."), tags: { type: "array", items: { type: "string" } } }, required: ["video"] },
    app: "video studio",
  },
  {
    name: "video_channel_setup",
    description: "Set a channel's idea timer, recurring characters or posting style.",
    parameters: {
      type: "object",
      properties: { channel: str("Channel name."), on: { type: "boolean" }, every_hours: { type: "number", enum: [2, 4, 6, 8, 12, 24, 48, 72, 168] }, count: { type: "number" }, characters: str("Recurring characters and standing rules."), posting_style: str("How it posts.") },
      required: ["channel"],
    },
    app: "video studio",
  },
  {
    name: "video_deck",
    description: "Load a workflow, style, skills and a prompt into the command deck, ready for the owner to press Start. Renders nothing.",
    parameters: { type: "object", properties: { workflow: str("Workflow id."), style: str("Style id."), skills: { type: "array", items: { type: "string" } }, prompt: str("The idea, in plain words.") } },
    app: "video studio",
  },
];

export const HUB_TOOLS: ToolSpec[] = [...HUB_READ, ...HUB_DO];
export const HUB_READ_NAMES = HUB_READ.map((t) => t.name);
export const HUB_DO_NAMES = HUB_DO.map((t) => t.name);
export const isHubTool = (name: string) => HUB_READ_NAMES.includes(name) || HUB_DO_NAMES.includes(name);

/** The confirm card's line. */
export function summariseHub(tool: string, a: Record<string, unknown>): string | null {
  const s = (k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");
  const when = s("date") ? ` on ${s("date")}${s("time") ? ` at ${s("time")}` : ""}` : "";
  switch (tool) {
    case "video_ideas_generate":
      return `Write ${Number(a.count) || "new"} ideas for ${s("channel")}${s("direction") ? `: ${s("direction")}` : ""}.`;
    case "video_idea_decide":
      return `${({ approve: "Approve", save: "Save", reject: "Reject", create: "Open in the deck" } as Record<string, string>)[s("decision")] ?? "Decide"}: "${s("idea")}".`;
    case "video_plan":
      return `Plan "${s("title")}" for ${s("channel")}${when}.`;
    case "video_plan_update":
      return a.unschedule ? `Take "${s("video")}" off the calendar.` : `Update "${s("video")}"${s("status") ? ` to ${s("status")}` : ""}${when}.`;
    case "video_fill_calendar":
      return `Put ${s("channel") || "every channel"}'s unscheduled videos on the calendar (up to ${Number(a.limit) || 7}).`;
    case "video_library_update":
      return `Re-file "${s("video")}" in the library.`;
    case "video_channel_setup":
      return `Change ${s("channel")}'s idea settings${a.every_hours ? ` (every ${a.every_hours} h)` : ""}.`;
    case "video_deck":
      return `Load the command deck${s("workflow") ? ` with ${itemById(s("workflow"))?.name ?? s("workflow")}` : ""}.`;
    default:
      return null;
  }
}

// --- looking things up -----------------------------------------------------------

export interface HubWorld {
  snap: HubSnapshot;
  /** Null when the personas can't be read from here. */
  board: Board | null;
}

const NO_BOARD = "The channels' plans and posts can't be read from here right now; only the idea queue, library and registry can.";

export function findChannel(w: HubWorld, name: string): { id: string; name: string } | null {
  const q = name.trim().toLowerCase();
  if (!q) return null;
  const all = [...(w.board?.personas.map((p) => ({ id: p.id, name: p.name, also: `${p.nickname} ${p.username} ${p.niche}` })) ?? []), ...w.snap.channels.map((c) => ({ id: c.id, name: c.profile.name, also: c.profile.niche }))];
  return (
    all.find((c) => c.id === name || c.name.toLowerCase() === q)
    ?? all.find((c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()))
    ?? all.find((c) => c.also.toLowerCase().includes(q))
    ?? null
  );
}

const recipeText = (r: Recipe | undefined, w: HubWorld) =>
  r ? [r.workflow, r.style, ...r.skills].filter((x): x is string => Boolean(x)).map((id) => itemById(id, w.snap.registry.imported)?.name ?? id).join(" + ") || "no recipe" : "no recipe";

const localTime = (iso: string | null, tz?: string) => (iso ? new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(tz ? { timeZone: tz } : {}) }) : "no time yet");

/** The answer to get_video_studio. Plain text, real records only. */
export function answerHub(args: Record<string, unknown>, w: HubWorld, tz?: string): string {
  const what = String(args.what ?? "overview");
  const query = typeof args.query === "string" ? args.query : "";
  const ch = typeof args.channel === "string" && args.channel ? findChannel(w, args.channel) : null;
  if (args.channel && !ch) return `No channel called "${String(args.channel)}". Channels: ${w.snap.channels.map((c) => c.profile.name).join(", ") || "none set up yet"}.`;
  const reg = w.snap.registry;
  const list = (system: System) => {
    const rows = searchItems(allItems(reg.imported).filter((i) => i.system === system), query, query ? 25 : 120);
    return rows.map((i) => `${i.id} | ${i.name} | ${STATUS_NAME[statusOf(reg.entries[i.id])]} | ${i.note}`).join("\n") || "Nothing matches.";
  };
  switch (what) {
    case "channels":
      return (
        w.snap.channels
          .filter((c) => !ch || c.id === ch.id)
          .map((c) => {
            const p = w.board?.personas.find((x) => x.id === c.id);
            return [
              `${c.profile.name} (${c.profile.niche || "no niche set"})`,
              `  timer ${c.on ? `${everyText(c.everyHours).toLowerCase()}, next ${untilText(c.nextRunAt)}` : "off"}; ${waitingFor(w.snap.ideas, c.id)} ideas waiting${c.lastError ? `; last run failed: ${c.lastError}` : ""}`,
              c.characters ? `  characters: ${c.characters.slice(0, 300)}` : "",
              p ? `  accounts: ${p.accounts.map((a) => `${a.platform} ${a.handle || ""}${a.connectionId ? (a.canPost ? " (auto-post)" : " (connected, no auto-post)") : " (not connected)"}`).join(", ") || "none"}; next best slot ${localTime(nextBestSlot(p), tz)}` : "",
            ]
              .filter(Boolean)
              .join("\n");
          })
          .join("\n") || "No channels are set up in Video Studio yet."
      );
    case "ideas": {
      const q = query.toLowerCase();
      const rows = w.snap.ideas.filter((i) => (!ch || i.channelId === ch.id) && (!q || `${i.title} ${i.story} ${i.status}`.toLowerCase().includes(q))).slice(0, 30);
      const name = (id: string) => w.snap.channels.find((c) => c.id === id)?.profile.name ?? "a removed channel";
      return rows.map((i) => `${i.id} | ${i.title} | ${i.status} | ${name(i.channelId)} | ${recipeText(i.recipe, w)} | ${i.story.slice(0, 220)}`).join("\n") || "No ideas match.";
    }
    case "planner": {
      if (!w.board) return NO_BOARD;
      const q = query.toLowerCase();
      const rows = planEntries(w.board, ch?.id).filter((e) => !q || `${e.draft.title} ${e.persona.name} ${planStatusLabel(e.status)}`.toLowerCase().includes(q)).slice(0, 40);
      const slots = suggestSchedule(w.board, { channelId: ch?.id, limit: 7 });
      return [
        rows.map((e) => `${e.draft.id} | ${e.draft.title || "Untitled"} | ${e.persona.name} | ${planStatusLabel(e.status)} | ${localTime(e.draft.scheduledAt, tz)} | ${recipeText(e.draft.recipe, w)}${e.draft.results.some((r) => r.status === "failed") ? " | A POST FAILED" : ""}`).join("\n") || "Nothing is planned.",
        slots.length ? `\nSuggested times (not scheduled):\n${slots.map((s) => `${planEntries(w.board!).find((e) => e.draft.id === s.draftId)?.draft.title ?? s.draftId}: ${localTime(s.at, tz)} (${s.why})`).join("\n")}` : "",
      ].join("\n");
    }
    case "library": {
      const views = filterLibrary(videoViews(w.snap.videos, w.board ?? { version: 1, personas: [] }), { ...NO_FILTER, q: query, channelId: ch?.id ?? "all" }).slice(0, 30);
      return views.map((v) => `${v.video.id} | ${v.video.title} | ${v.video.contentType} | ${v.persona?.name ?? "no channel"} | ${v.stateLabel} | ${v.video.createdAt.slice(0, 10)} | ${v.video.mediaKey ? "stored" : "only on the device that made it"}`).join("\n") || "No videos match.";
    }
    case "analytics": {
      if (!w.board) return NO_BOARD;
      const a = hubAnalytics(w.board, w.snap.videos, { channelId: ch?.id });
      if (!a.posts) return `No real posts to measure yet. ${a.accounts} accounts listed, ${a.connected} connected.`;
      return [
        `${a.posts} posts, ${a.views} views in all, ${a.views7d} in the last 7 days${a.engagement != null ? `, median engagement ${(a.engagement * 100).toFixed(1)}%` : ""}${a.followers != null ? `, ${a.followers} followers` : ""}. Last sync ${localTime(a.lastSyncAt, tz)}.`,
        ...a.channels.map((c) => `${c.persona.name}: ${c.posts} posts, ${c.views7d} views in 7 days, ${c.connected.length} connected accounts. ${insightLines(c.persona, w.snap.videos).join(" ") || "Not enough posts to conclude anything."}`),
        a.formats.length ? `Formats by median reach: ${a.formats.slice(0, 6).map((f) => `${f.name} ${Math.round(f.medianReach)} (${f.posts} posts)`).join(", ")}` : "",
        a.workflows.length ? `Workflows by median reach: ${a.workflows.slice(0, 6).map((f) => `${f.name} ${Math.round(f.medianReach)} (${f.posts} posts)`).join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    case "registry": {
      const n = countByStatus(reg);
      const head = `Approved ${n.approved}, verified and waiting on the owner ${n.verified}, testing ${n.testing}, experimental ${n.experimental}, disabled ${n.disabled}. Only approved entries are in the production menus, and only the owner can approve.`;
      const rows = query ? searchItems(allItems(reg.imported), query, 20) : allItems(reg.imported).filter((i) => reg.entries[i.id]);
      return `${head}\n${rows.map((i) => `${i.id} | ${i.name} | ${i.system} | ${STATUS_NAME[statusOf(reg.entries[i.id])]}${reg.entries[i.id]?.tests[0] ? ` | last test: ${reg.entries[i.id].tests[0].detail}` : ""}`).join("\n")}`.trim();
    }
    case "workflows":
      return list("workflow");
    case "styles":
      return list("style");
    case "skills":
      return list("skill");
    case "recommend": {
      const item = searchItems(allItems(reg.imported), query, 1)[0];
      if (!item) return `Nothing called "${query}".`;
      const c = compatOf(item, reg.imported);
      const ok = new Set(approvedItems(reg).map((i) => i.id));
      const good = c.works.filter((i) => ok.has(i.id)).slice(0, 14);
      return [
        `${item.name} (${STATUS_NAME[statusOf(reg.entries[item.id])]}). Made by: ${c.models.join(" or ")}. Runs as: ${c.tools.join(" or ")}.`,
        good.length ? `Approved and compatible: ${good.map((i) => `${i.name} (${i.id})`).join(", ")}` : "Nothing else is approved yet, so there is no approved combination to recommend.",
        c.avoid.length ? `Avoid: ${c.avoid.slice(0, 6).map((x) => `${x.item.name}: ${x.why}`).join(" ")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    default: {
      const n = countByStatus(reg);
      return [
        `Channels: ${w.snap.channels.map((c) => `${c.profile.name} (${waitingFor(w.snap.ideas, c.id)} ideas waiting, timer ${c.on ? untilText(c.nextRunAt) : "off"})`).join("; ") || "none yet"}`,
        w.board ? `Planner: ${planEntries(w.board).filter((e) => e.draft.scheduledAt && e.status !== "published").length} scheduled, ${planEntries(w.board).filter((e) => !e.draft.scheduledAt && e.status !== "published").length} without a time.` : NO_BOARD,
        `Library: ${w.snap.videos.filter((v) => v.source !== "test").length} videos.`,
        `Registry: ${n.approved} approved, ${n.verified} waiting on approval, ${n.testing} testing, ${n.experimental} experimental.`,
      ].join("\n");
    }
  }
}

/** The standing context under every Studio chat: short, and always true. */
export function hubContext(w: HubWorld, tz?: string): string {
  const ok = approvedItems(w.snap.registry);
  return [
    "VIDEO STUDIO: you are this studio's production harness. You know its channels, idea queue, planner, library, analytics and registry through get_video_studio, and every workflow and skill through get_video_skill.",
    "- Recommend and use APPROVED workflows, styles and skills. If the owner asks for one that isn't approved, say its status in one line and that Registry is where it is tested and approved; run it only if they say so.",
    "- Never say a video is scheduled, posted, verified or approved unless a lookup says so. Never invent numbers.",
    "- Organise through the video_* tools; each waits for the owner's yes. Nothing you do posts or renders by itself.",
    answerHub({ what: "overview" }, w, tz),
    ok.length ? `Approved now: ${ok.slice(0, 60).map((i) => `${i.name} (${i.id})`).join(", ")}` : "Nothing has been approved yet: every workflow, style and skill is still experimental or in testing.",
  ].join("\n");
}

/** Warnings for a recipe, as one line for a chip or a chat. */
export const recipeWarnings = (r: Recipe, w: HubWorld): string[] => clashes(r, w.snap.registry.imported).map((c) => c.text);
