"use client";

// ---------------------------------------------------------------------------
// Every change the planner, its sheet and the library can make to a planned
// video, in one place, so a drag and a button can never follow different rules.
//
// Scheduling goes through scheduleDraft and nothing else. Anything that takes
// a video off the queue hears back from the server first: a post that could
// not be cancelled is never shown as cancelled.
// ---------------------------------------------------------------------------

import { api } from "@/components/social-personas/api";
import { autoAccounts, blocker } from "@/components/social-personas/schedule";
import { applyJobsToBoard, boardNow, commitBoard, mutatePersona } from "@/components/social-personas/useBoard";
import { mergePosts, platformOfUrl, uid } from "@/lib/social-personas/logic";
import { captionFor, newDraft, withResult } from "@/lib/social-personas/studio";
import { upsertPersona } from "@/lib/social-personas/store";
import type { Account, Draft, Persona, Post } from "@/lib/social-personas/types";
import { assignVideo, editVideo } from "@/lib/video-hub/client";
import { scheduleDraft } from "@/lib/video-hub/jarvis";
import { duplicatesOf, planStatusLabel, planStatusOf, stageFor, type PlanStatus } from "@/lib/video-hub/plan";
import type { VideoRecord } from "@/lib/video-hub/types";
import type { Flash } from "./ui";

export interface Said {
  ok: boolean;
  text: string;
}

const no = (text: string): Said => ({ ok: false, text });
const GONE = "That video isn't in the planner any more.";
const BUSY = "It's being posted right now. Wait a minute, then try again.";

export function liveDraft(draftId: string): { persona: Persona; draft: Draft } | null {
  for (const persona of boardNow().personas) {
    const draft = persona.drafts.find((d) => d.id === draftId);
    if (draft) return { persona, draft };
  }
  return null;
}

/** Change a draft wherever it lives now. */
export function editDraft(draftId: string, patch: Partial<Draft>): void {
  const hit = liveDraft(draftId);
  if (!hit) return;
  mutatePersona(hit.persona.id, (p) => ({ ...p, drafts: p.drafts.map((d) => (d.id === draftId ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d)) }));
}

export function addDraft(personaId: string, partial: Partial<Draft>): Draft | null {
  const p = boardNow().personas.find((x) => x.id === personaId);
  if (!p) return null;
  const draft = newDraft({ accountIds: p.accounts.map((a) => a.id), ...partial });
  mutatePersona(personaId, (x) => ({ ...x, drafts: [draft, ...x.drafts] }));
  return draft;
}

const DONE = new Set(["posted", "inbox", "manual"]);
export const isSent = (d: Draft) => d.results.some((r) => DONE.has(r.status));

/** Take a draft's waiting posts off the server's queue. Returns why not, or null when nothing is left waiting. */
async function cancelQueue(persona: Persona, draft: Draft, accountIds?: string[]): Promise<string | null> {
  const mine = (id: string) => !accountIds || accountIds.includes(id);
  if (draft.results.some((r) => r.status === "publishing" && mine(r.accountId))) return BUSY;
  const waiting = draft.results.some((r) => (r.status === "queued" || r.status === "failed") && mine(r.accountId));
  if (!waiting && !(draft.scheduledAt && autoAccounts(persona, draft).some((a) => mine(a.id)))) return null;
  const r = await api.unschedule(draft.id, accountIds);
  if (!r.ok) return `The posting queue couldn't be reached, so nothing was changed. ${r.error}`;
  const before = new Map(draft.results.map((x) => [x.accountId, x.status]));
  const went = r.data.jobs.some((j) => mine(j.accountId) && (j.status === "publishing" || ((j.status === "posted" || j.status === "inbox") && !DONE.has(before.get(j.accountId) ?? ""))));
  applyJobsToBoard(r.data.jobs, () => {});
  return went ? "It had already started posting, so nothing was changed." : null;
}

// --- time ---------------------------------------------------------------------

export async function schedule(draftId: string, at: string): Promise<Said> {
  const hit = liveDraft(draftId);
  if (!hit) return no(GONE);
  const r = await scheduleDraft(hit.persona.id, draftId, at);
  return { ok: r.ok, text: [r.message, ...r.warnings].join(" ") };
}

export async function unschedule(draftId: string): Promise<Said> {
  const hit = liveDraft(draftId);
  if (!hit) return no(GONE);
  if (hit.draft.stage === "posted") return no("It's already published, so it stays on the calendar.");
  const err = await cancelQueue(hit.persona, hit.draft);
  if (err) return no(err);
  const r = await scheduleDraft(hit.persona.id, draftId, null);
  return { ok: r.ok, text: r.message };
}

/** Bring the queue in line after the words, the video or the accounts changed. Null when there was nothing to do. */
export async function refreshQueue(draftId: string): Promise<Said | null> {
  const hit = liveDraft(draftId);
  if (!hit?.draft.scheduledAt || hit.draft.stage === "posted" || Date.parse(hit.draft.scheduledAt) <= Date.now()) return null;
  const r = await scheduleDraft(hit.persona.id, draftId, hit.draft.scheduledAt);
  return { ok: r.ok, text: [r.message, ...r.warnings].join(" ") };
}

// --- status -------------------------------------------------------------------

/** Move a draft to a status. `ask` means the owner has to say something first: a time, or that they posted it. */
export async function setStatus(draftId: string, status: PlanStatus): Promise<Said & { ask?: "time" | "posted" }> {
  const hit = liveDraft(draftId);
  if (!hit) return no(GONE);
  const { draft } = hit;
  const name = `"${draft.title || "Untitled"}"`;
  if (planStatusOf(draft) === status && status !== "scheduled") return { ok: true, text: `${name} is already ${planStatusLabel(status)}.` };
  if (draft.stage === "posted") return no(`${name} is already published, so it stays there.`);
  if (status === "published") return { ...no("Published means it really went out. If you posted it yourself, say so here."), ask: "posted" };
  if (status === "scheduled") {
    if (draft.scheduledAt && Date.parse(draft.scheduledAt) > Date.now()) return schedule(draftId, draft.scheduledAt);
    return { ...no("Pick the day and time it should go out."), ask: "time" };
  }
  let off = "";
  if (draft.scheduledAt) {
    const r = await unschedule(draftId);
    if (!r.ok) return r;
    off = " and off the calendar";
  }
  const fresh = liveDraft(draftId)?.draft;
  if (!fresh) return no(GONE);
  if (planStatusOf(fresh) !== status) editDraft(draftId, { stage: stageFor(status) });
  return { ok: true, text: `${name} is now ${planStatusLabel(status)}${off}.` };
}

// --- posted by hand -----------------------------------------------------------

/** The owner posted it themselves: cancel what was queued for those accounts first, so it never goes out twice. */
export async function markPosted(draftId: string, links: Record<string, string>): Promise<Said> {
  const ids = Object.keys(links);
  const hit = liveDraft(draftId);
  if (!hit) return no(GONE);
  if (!ids.length) return no("Pick the account you posted it to first.");
  const bad = ids.find((id) => links[id].trim() && !/^https?:\/\/\S+$/i.test(links[id].trim()));
  if (bad) return no("That post link isn't a web address. Paste the whole link, or leave it empty.");
  const err = await cancelQueue(hit.persona, hit.draft, ids);
  if (err) return no(err);
  const at = new Date().toISOString();
  mutatePersona(hit.persona.id, (p) => {
    let posts = p.posts;
    let draft = p.drafts.find((d) => d.id === draftId);
    if (!draft) return p;
    // Posted somewhere it wasn't planned for is still where it went.
    draft = { ...draft, accountIds: [...new Set([...draft.accountIds, ...ids])] };
    for (const id of ids) {
      const a = p.accounts.find((x) => x.id === id);
      const url = links[id].trim();
      draft = withResult(draft, { accountId: id, status: "manual", url: url || undefined, at });
      if (!url) continue;
      const post: Post = {
        id: uid("post_"),
        platform: platformOfUrl(url) === "other" && a ? a.platform : platformOfUrl(url),
        url,
        caption: captionFor(draft, a?.platform ?? "tiktok"),
        title: draft.title,
        hook: draft.hook,
        postedAt: at,
        addedAt: at,
        source: "link",
        draftId,
      };
      posts = mergePosts(posts, [post]);
    }
    const next = draft;
    return { ...p, posts, drafts: p.drafts.map((d) => (d.id === draftId ? next : d)) };
  });
  const after = liveDraft(draftId)?.draft;
  return { ok: true, text: after?.stage === "posted" ? `"${hit.draft.title || "Untitled"}" is published.` : "Recorded. The other accounts still have to go out." };
}

/** Take back a hand-posted mark made by mistake. */
export function undoPosted(draftId: string, accountId: string): void {
  const hit = liveDraft(draftId);
  const res = hit?.draft.results.find((r) => r.accountId === accountId && r.status === "manual");
  if (!hit || !res) return;
  const { draft } = hit;
  const stage = draft.stage !== "posted" ? draft.stage : draft.scheduledAt ? "scheduled" : draft.media ? "ready" : "script";
  mutatePersona(hit.persona.id, (p) => ({
    ...p,
    posts: res.url ? p.posts.filter((x) => !(x.draftId === draftId && x.source === "link" && x.url === res.url)) : p.posts,
    drafts: p.drafts.map((d) => (d.id === draftId ? { ...d, results: d.results.filter((r) => r !== res), stage, updatedAt: new Date().toISOString() } : d)),
  }));
}

// --- accounts and channel -----------------------------------------------------

export async function setAccount(draftId: string, accountId: string, on: boolean): Promise<Said | null> {
  const hit = liveDraft(draftId);
  if (!hit) return no(GONE);
  const { persona, draft } = hit;
  const accountIds = on ? [...new Set([...draft.accountIds, accountId])] : draft.accountIds.filter((x) => x !== accountId);
  if (on && draft.scheduledAt) {
    const dup = duplicatesOf(boardNow(), persona.id, { ...draft, accountIds }).find((d) => d.level === "block");
    if (dup) return no(dup.text);
  }
  if (!on) {
    const err = await cancelQueue(persona, draft, [accountId]);
    if (err) return no(err);
  }
  editDraft(draftId, { accountIds });
  return on ? refreshQueue(draftId) : null;
}

export async function moveChannel(draftId: string, toId: string): Promise<Said> {
  const hit = liveDraft(draftId);
  const to = boardNow().personas.find((p) => p.id === toId);
  if (!hit || !to) return no(GONE);
  if (isSent(hit.draft) || hit.draft.stage === "posted") return no("It has already gone out on this channel, so it stays here.");
  const at = hit.draft.scheduledAt;
  const err = await cancelQueue(hit.persona, hit.draft);
  if (err) return no(err);
  const now = liveDraft(draftId);
  if (!now) return no(GONE);
  const board = boardNow();
  const stage = now.draft.stage === "scheduled" ? (now.draft.media ? "ready" : "script") : now.draft.stage;
  const moved: Draft = { ...now.draft, results: [], scheduledAt: null, stage, accountIds: to.accounts.map((a) => a.id), updatedAt: new Date().toISOString() };
  // Both channels in one save, so the video is never on two of them or on none.
  const from = { ...now.persona, drafts: now.persona.drafts.filter((d) => d.id !== draftId) };
  commitBoard(upsertPersona(upsertPersona(board, from), { ...to, drafts: [moved, ...to.drafts] }));
  if (moved.videoId) void editVideo(moved.videoId, { channelId: toId, draftId });
  const said = `"${moved.title || "Untitled"}" is on ${to.name} now`;
  if (!at || Date.parse(at) <= Date.now()) return { ok: true, text: `${said}.` };
  const r = await scheduleDraft(toId, draftId, at);
  return { ok: r.ok, text: r.ok ? [`${said}, at the same time.`, ...r.warnings].join(" ") : `${said}. ${r.message}` };
}

// --- video --------------------------------------------------------------------

export async function putVideo(video: VideoRecord, draftId: string): Promise<Said> {
  const hit = liveDraft(draftId);
  if (!hit) return no(GONE);
  const { persona, draft } = hit;
  if (!video.mediaKey) return no("This video is only on the device that made it. Open Video Studio there once so it can be stored.");
  if (draft.results.some((r) => r.status === "publishing")) return no(BUSY);
  const next: Draft = { ...draft, videoId: video.id, media: { key: video.mediaKey, name: video.title, size: video.bytes, type: video.mime } };
  const dups = duplicatesOf(boardNow(), persona.id, next);
  const block = dups.find((d) => d.level === "block");
  if (block && draft.scheduledAt) return no(block.text);
  const r = assignVideo(video, persona.id, draftId);
  if (!r.ok) return no(r.error);
  const q = await refreshQueue(draftId);
  if (q && !q.ok) return q;
  return { ok: true, text: [`"${video.title}" is the video for "${draft.title || "Untitled"}".`, ...dups.map((d) => d.text)].join(" ") };
}

export async function dropVideo(draftId: string): Promise<Said> {
  const hit = liveDraft(draftId);
  if (!hit) return no(GONE);
  if (hit.draft.results.some((r) => r.status === "publishing")) return no(BUSY);
  if (hit.draft.videoId) void editVideo(hit.draft.videoId, { draftId: "" });
  editDraft(draftId, { videoId: undefined, media: null, ...(hit.draft.stage === "ready" ? { stage: "film" as const } : {}) });
  const q = await refreshQueue(draftId);
  return q && !q.ok ? q : { ok: true, text: "No video on it now." };
}

/** A library video as a new planned video on a channel, ready to be given a time. */
export function planVideo(video: VideoRecord, personaId: string): { ok: true; draftId: string; warnings: string[] } | { ok: false; text: string } {
  if (!video.mediaKey) return { ok: false, text: "This video is only on the device that made it. Open Video Studio there once so it can be stored, then plan it." };
  const draft = addDraft(personaId, { title: video.title, stage: "ready", recipe: video.recipe });
  if (!draft) return { ok: false, text: "That channel was deleted." };
  const r = assignVideo(video, personaId, draft.id);
  if (!r.ok) return { ok: false, text: r.error };
  const hit = liveDraft(draft.id);
  return { ok: true, draftId: draft.id, warnings: hit ? duplicatesOf(boardNow(), personaId, hit.draft).map((d) => d.text) : [] };
}

// --- delete -------------------------------------------------------------------

export async function deleteDraft(draftId: string): Promise<Said> {
  const hit = liveDraft(draftId);
  if (!hit) return { ok: true, text: "It was already gone." };
  const err = await cancelQueue(hit.persona, hit.draft);
  if (err) return no(err);
  mutatePersona(hit.persona.id, (p) => ({ ...p, drafts: p.drafts.filter((d) => d.id !== draftId) }));
  if (hit.draft.videoId) void editVideo(hit.draft.videoId, { draftId: "" });
  return { ok: true, text: `"${hit.draft.title || "Untitled"}" was deleted from the planner.` };
}

// --- what to say about it -----------------------------------------------------

export type Tone = "" | "ok" | "warn" | "bad" | "live";

/** One short, true line about where a planned video stands. */
export function entryState(p: Persona, d: Draft, now = Date.now()): { text: string; tone: Tone } {
  if (d.stage === "posted") return { text: "Published", tone: "ok" };
  if (d.results.some((r) => r.status === "failed")) return { text: "Didn't post", tone: "bad" };
  if (d.results.some((r) => r.status === "publishing")) return { text: "Posting now", tone: "live" };
  const done = d.results.filter((r) => DONE.has(r.status)).length;
  if (done) return { text: `${done} of ${Math.max(done, d.accountIds.length)} posted`, tone: "warn" };
  if (!d.scheduledAt) return { text: planStatusLabel(planStatusOf(d)), tone: "" };
  const past = Date.parse(d.scheduledAt) < now;
  const queued = d.results.filter((r) => r.status === "queued").map((r) => p.accounts.find((a) => a.id === r.accountId));
  if (queued.length) {
    if (past) return { text: "Posting shortly", tone: "live" };
    if (queued.length < d.accountIds.length) return { text: `${queued.length} of ${d.accountIds.length} by itself`, tone: "ok" };
    return queued.every((a) => a?.platform === "tiktok") ? { text: "To TikTok inbox", tone: "ok" } : { text: "Posts by itself", tone: "ok" };
  }
  if (past) return { text: "Time passed", tone: "warn" };
  if (!d.accountIds.length) return { text: "No account picked", tone: "warn" };
  const whys = d.accountIds.map((id) => blocker(p, d, id));
  if (whys.includes("add a video")) return { text: "Needs a video", tone: "warn" };
  if (whys.some((w) => w === null)) return { text: "Auto-post not set", tone: "warn" };
  return { text: "Reminder only", tone: "" };
}

export interface Readiness {
  total: number;
  auto: number;
  inbox: number;
  connect: number;
  reminder: number;
}

/** How many of these channels' accounts go out on their own. */
export function readiness(personas: Persona[]): Readiness {
  const out: Readiness = { total: 0, auto: 0, inbox: 0, connect: 0, reminder: 0 };
  for (const p of personas) {
    for (const a of p.accounts) {
      out.total += 1;
      out[accountKind(a)] += 1;
    }
  }
  return out;
}

export function accountKind(a: Account): "auto" | "inbox" | "connect" | "reminder" {
  if (a.platform !== "tiktok" && a.platform !== "instagram" && a.platform !== "facebook") return "reminder";
  if (!a.connectionId || !a.canPost) return "connect";
  return a.platform === "tiktok" ? "inbox" : "auto";
}

export const tell = (flash: Flash, s: Said | null): void => {
  if (s) flash(s.text, !s.ok);
};
