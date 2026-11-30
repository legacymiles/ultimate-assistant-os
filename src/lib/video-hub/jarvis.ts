"use client";

// ---------------------------------------------------------------------------
// Jarvis's hands in Video Studio: the confirmed half of tools.ts.
//
// Runs in the owner's browser for the same reason the dashboard tools do: the
// board lives here. Every one of these goes through the same function the
// matching button calls, so a thing done by chat obeys the same duplicate
// checks, the same queue and the same rules.
// ---------------------------------------------------------------------------

import { pushSchedule } from "@/components/social-personas/schedule";
import { applyJobsToBoard, boardNow, mutatePersona } from "@/components/social-personas/useBoard";
import { newDraft } from "@/lib/social-personas/studio";
import type { Draft, Persona } from "@/lib/social-personas/types";
import { assignCreate, approveIdea } from "./actions";
import { searchItems, allItems, itemById } from "./catalog";
import { editVideo, generateIdeas, loadDeck, loadHub, saveChannel, setIdea, useHub } from "./client";
import { checkSchedule, planEntries, stageFor, suggestSchedule, type PlanStatus } from "./plan";
import { cleanRecipe } from "./registry";
import { answerHub, findChannel, hubContext, HUB_READ_NAMES, type HubWorld } from "./tools";
import type { HubIdea, Recipe } from "./types";

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export async function hubWorld(): Promise<HubWorld> {
  if (!useHub.getState().loaded) await loadHub();
  const { channels, ideas, videos, registry, ai, storage, persistence } = useHub.getState();
  return { snap: { channels, ideas, videos, registry, ai, storage, persistence }, board: boardNow() };
}

/** What goes into every Studio chat's context. */
export async function hubDigest(): Promise<string> {
  try {
    return hubContext(await hubWorld(), tz()).slice(0, 6000);
  } catch {
    return "";
  }
}

const s = (a: Record<string, unknown>, k: string) => (typeof a[k] === "string" ? (a[k] as string).trim() : "");

function channelOf(w: HubWorld, name: string): Persona {
  const hit = findChannel(w, name);
  const p = hit && w.board?.personas.find((x) => x.id === hit.id);
  if (!p) throw new Error(`There's no channel called "${name}". Yours: ${w.board?.personas.map((x) => x.name).join(", ") || "none yet"}.`);
  return p;
}

function ideaOf(w: HubWorld, name: string): HubIdea {
  const q = name.toLowerCase();
  const hit = w.snap.ideas.find((i) => i.id === name) ?? w.snap.ideas.find((i) => i.title.toLowerCase() === q) ?? w.snap.ideas.find((i) => i.title.toLowerCase().includes(q));
  if (!hit) throw new Error(`No idea called "${name}" is on the queue.`);
  return hit;
}

function draftOf(name: string): { persona: Persona; draft: Draft } {
  const q = name.toLowerCase();
  const all = planEntries(boardNow());
  const hit = all.find((e) => e.draft.id === name) ?? all.find((e) => e.draft.title.toLowerCase() === q) ?? all.find((e) => q && e.draft.title.toLowerCase().includes(q));
  if (!hit) throw new Error(`Nothing called "${name}" is planned.`);
  return hit;
}

/** "2026-12-03" + "18:30" in the owner's own clock. */
export function localIso(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!d) return null;
  const t = /^(\d{1,2}):(\d{2})$/.exec(time || "18:00");
  if (!t) return null;
  return new Date(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]).toISOString();
}

/** A recipe from ids or plain names. */
function recipeFrom(a: Record<string, unknown>): Recipe {
  const { imported } = useHub.getState().registry;
  const id = (v: unknown, system: "workflow" | "style" | "skill") => {
    if (typeof v !== "string" || !v.trim()) return undefined;
    return itemById(v.trim(), imported)?.id ?? searchItems(allItems(imported).filter((i) => i.system === system), v, 1)[0]?.id;
  };
  return cleanRecipe({ workflow: id(a.workflow, "workflow"), style: id(a.style, "style"), skills: (Array.isArray(a.skills) ? a.skills : []).map((x) => id(x, "skill")) }, imported);
}

const nice = (iso: string) => new Date(iso).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Put a draft on the calendar through the one door every schedule uses. */
export async function scheduleDraft(personaId: string, draftId: string, at: string | null): Promise<{ ok: boolean; message: string; warnings: string[] }> {
  const board = boardNow();
  const p = board.personas.find((x) => x.id === personaId);
  const d = p?.drafts.find((x) => x.id === draftId);
  if (!p || !d) return { ok: false, message: "That video isn't in the planner any more.", warnings: [] };
  const write = (next: Draft) => mutatePersona(personaId, (x) => ({ ...x, drafts: x.drafts.map((y) => (y.id === draftId ? { ...next, updatedAt: new Date().toISOString() } : y)) }));
  let warnings: string[] = [];
  let next: Draft;
  if (at === null) next = { ...d, scheduledAt: null, stage: d.stage === "scheduled" ? (d.media ? "ready" : "script") : d.stage };
  else {
    const gate = checkSchedule(board, personaId, d, at);
    if (!gate.ok) return { ok: false, message: gate.error, warnings: [] };
    warnings = gate.warnings;
    next = { ...d, scheduledAt: at, stage: d.stage === "posted" ? d.stage : "scheduled" };
  }
  write(next);
  const said: string[] = [];
  const fresh = boardNow().personas.find((x) => x.id === personaId)!;
  const r = await pushSchedule(fresh, next, { applyJobs: (jobs) => applyJobsToBoard(jobs, (t) => said.push(t)) });
  // Only what the queue decided is written back: the owner may have been typing
  // in this video's sheet while the queue answered.
  mutatePersona(personaId, (x) => ({ ...x, drafts: x.drafts.map((y) => (y.id === draftId ? { ...y, results: r.draft.results, stage: r.draft.stage, scheduledAt: r.draft.scheduledAt, updatedAt: new Date().toISOString() } : y)) }));
  if (r.error) return { ok: false, message: `It's on the calendar, but auto-posting wasn't set: ${r.error}`, warnings };
  return { ok: true, message: at ? `"${d.title || "Untitled"}" is on ${p.name}'s calendar for ${nice(at)}.` : `"${d.title || "Untitled"}" is off the calendar.`, warnings };
}

/** Run one hub tool in the browser. Reads answer; writes do it and say what happened. */
export async function runHubTool(name: string, a: Record<string, unknown>): Promise<string> {
  const w = await hubWorld();
  if (HUB_READ_NAMES.includes(name)) {
    if (name === "get_video_studio") return answerHub(a, w, tz());
    throw new Error("That one runs in the Studio chat. Open Studio and ask there.");
  }
  switch (name) {
    case "video_ideas_generate": {
      const p = channelOf(w, s(a, "channel"));
      if (!w.snap.channels.some((c) => c.id === p.id)) await saveChannel(p.id, { on: false });
      const r = await generateIdeas(p.id, { count: Number(a.count) || undefined, direction: s(a, "direction") || undefined, by: "jarvis" });
      if (!r.ok) throw new Error(r.error);
      return `${r.data.ideas.length} new ${r.data.ideas.length === 1 ? "idea" : "ideas"} on ${p.name}'s queue: ${r.data.ideas.map((i) => i.title).join("; ")}.`;
    }
    case "video_idea_decide": {
      const idea = ideaOf(w, s(a, "idea"));
      const d = s(a, "decision");
      if (d === "approve") return approveIdea(idea);
      if (d === "create") return assignCreate(idea);
      const r = await setIdea(idea.id, d === "reject" ? "rejected" : "saved");
      if (!r.ok) throw new Error(r.error);
      return `"${idea.title}" ${d === "reject" ? "rejected" : "saved for later"}.`;
    }
    case "video_plan": {
      const p = channelOf(w, s(a, "channel"));
      const status = (["idea", "planned", "production", "ready"].includes(s(a, "status")) ? s(a, "status") : "planned") as PlanStatus;
      const draft = newDraft({ title: s(a, "title"), hook: s(a, "hook"), caption: s(a, "caption") || s(a, "hook"), notes: s(a, "story"), outline: s(a, "story") ? [s(a, "story")] : [], stage: stageFor(status), accountIds: p.accounts.map((x) => x.id), recipe: recipeFrom(a) });
      mutatePersona(p.id, (x) => ({ ...x, drafts: [draft, ...x.drafts] }));
      const at = s(a, "date") ? localIso(s(a, "date"), s(a, "time")) : null;
      if (s(a, "date") && !at) return `"${draft.title}" is planned for ${p.name}, but that date didn't make sense, so it has no time yet.`;
      if (!at) return `"${draft.title}" is planned for ${p.name}.`;
      const r = await scheduleDraft(p.id, draft.id, at);
      return [r.ok ? r.message : `"${draft.title}" is planned, but not scheduled: ${r.message}`, ...r.warnings].join(" ");
    }
    case "video_plan_update": {
      const { persona, draft } = draftOf(s(a, "video"));
      const out: string[] = [];
      const st = s(a, "status");
      if (["idea", "planned", "production", "ready"].includes(st)) {
        mutatePersona(persona.id, (x) => ({ ...x, drafts: x.drafts.map((y) => (y.id === draft.id ? { ...y, stage: stageFor(st as PlanStatus), updatedAt: new Date().toISOString() } : y)) }));
        out.push(`"${draft.title}" is now ${st === "production" ? "in production" : st}.`);
      }
      if (a.unschedule === true) out.push((await scheduleDraft(persona.id, draft.id, null)).message);
      else if (s(a, "date") || s(a, "time")) {
        const cur = draft.scheduledAt ? new Date(draft.scheduledAt) : null;
        const pad = (n: number) => String(n).padStart(2, "0");
        const date = s(a, "date") || (cur ? `${cur.getFullYear()}-${pad(cur.getMonth() + 1)}-${pad(cur.getDate())}` : "");
        const time = s(a, "time") || (cur ? `${pad(cur.getHours())}:${pad(cur.getMinutes())}` : "18:00");
        const at = localIso(date, time);
        if (!at) throw new Error("That date and time didn't make sense.");
        const r = await scheduleDraft(persona.id, draft.id, at);
        if (!r.ok) throw new Error(r.message);
        out.push(r.message, ...r.warnings);
      }
      return out.join(" ") || "Nothing to change was given.";
    }
    case "video_fill_calendar": {
      const p = s(a, "channel") ? channelOf(w, s(a, "channel")) : null;
      const slots = suggestSchedule(boardNow(), { channelId: p?.id, limit: Math.min(14, Math.max(1, Number(a.limit) || 7)) });
      if (!slots.length) return "Every planned video already has a time.";
      const out: string[] = [];
      for (const x of slots) out.push((await scheduleDraft(x.personaId, x.draftId, x.at)).message);
      return out.join(" ");
    }
    case "video_library_update": {
      const q = s(a, "video").toLowerCase();
      const v = w.snap.videos.find((x) => x.id === s(a, "video")) ?? w.snap.videos.find((x) => x.title.toLowerCase() === q) ?? w.snap.videos.find((x) => q && x.title.toLowerCase().includes(q));
      if (!v) throw new Error(`No video called "${s(a, "video")}" is in the library.`);
      const r = await editVideo(v.id, { ...(s(a, "title") ? { title: s(a, "title") } : {}), ...(s(a, "channel") ? { channelId: channelOf(w, s(a, "channel")).id } : {}), ...(s(a, "type") ? { contentType: s(a, "type") } : {}), ...(Array.isArray(a.tags) ? { tags: a.tags.map(String) } : {}) });
      if (!r.ok) throw new Error(r.error);
      return `"${v.title}" is updated in the library.`;
    }
    case "video_channel_setup": {
      const p = channelOf(w, s(a, "channel"));
      const r = await saveChannel(p.id, {
        ...(typeof a.on === "boolean" ? { on: a.on } : {}),
        ...(a.every_hours ? { everyHours: Number(a.every_hours) } : {}),
        ...(a.count ? { count: Number(a.count) } : {}),
        ...(s(a, "characters") ? { characters: s(a, "characters") } : {}),
        ...(s(a, "posting_style") ? { postingStyle: s(a, "posting_style") } : {}),
      });
      if (!r.ok) throw new Error(r.error);
      return `${p.name}'s idea settings are saved.`;
    }
    case "video_deck": {
      loadDeck({ recipe: recipeFrom(a), prompt: s(a, "prompt") });
      if (!/^#studio\/workflows/.test(location.hash)) location.hash = "studio/workflows";
      return "It's loaded in the command deck, ready for you to press Start.";
    }
    default:
      throw new Error(`Video Studio doesn't know how to do "${name}".`);
  }
}
