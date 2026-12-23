// ---------------------------------------------------------------------------
// Motion Lab's server documents, per account (server_docs — no new table, no
// migration, the same store Video Director and Client Review use).
//
//   .motion-lab-index.<uid>.json         project summaries, newest first
//   .motion-lab-project.<uid>.<id>.json  one project: track, analysis, film,
//                                        the previous film, the chat, renders,
//                                        saved styles and saved prompts
//
// Why the analysis lives here and the audio does not: the analysis is the
// expensive part and it is pure JSON (~150 KB for a three-minute song), so it
// belongs with the project and never has to be computed twice. The song itself
// is tens of megabytes of someone else's music, so it goes to Storage under a
// key derived from the account — see `audio.ts`.
//
// Reads are STRICT. A hiccup fails the request rather than returning an empty
// project that the next save would write over the owner's real one.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";
import { deleteDoc, readDocStrict, writeDoc } from "@/lib/server/docStore";
import type { MotionProject, ProjectSummary } from "../types";

const dir = () => process.env.MOTION_LAB_DATA_DIR || process.env.VIDEO_HUB_DATA_DIR || path.resolve(".data");
const safe = (s: string) => s.replace(/[^a-z0-9_-]/gi, "").slice(0, 80) || "local";

// File-safe names: the local backend writes the name as a file name, and
// Windows refuses ":" in one.
const names = {
  index: (uid: string) => `.motion-lab-index.${safe(uid)}.json`,
  project: (uid: string, id: string) => `.motion-lab-project.${safe(uid)}.${safe(id)}.json`,
};

/** How many projects one account keeps. Past this the oldest is forgotten. */
export const MAX_PROJECTS = 60;

const chain = new Map<string, Promise<unknown>>();
/** Read, change, save — one writer per document in this process. */
async function change<T>(name: string, empty: () => T, fn: (d: T) => T): Promise<T> {
  const run = async () => {
    const cur = (await readDocStrict<T>(name, dir())) ?? empty();
    const next = fn(cur);
    if (!(await writeDoc(name, dir(), next))) throw new Error("It couldn't be saved just now. Try again.");
    return next;
  };
  const job = (chain.get(name) ?? Promise.resolve()).then(run, run);
  chain.set(name, job.catch(() => undefined));
  return job as Promise<T>;
}

/** The list row for a project, derived — never stored twice. */
export function summarize(p: MotionProject): ProjectSummary {
  return {
    id: p.id,
    title: p.title,
    updatedAt: p.updatedAt,
    durationSec: p.analysis?.durationSec ?? p.track?.durationSec ?? 0,
    trackName: p.track?.name ?? "",
    scenes: p.film?.scenes.length ?? 0,
    renders: p.renders.filter((r) => r.status === "done").length,
    status: p.status,
    ...(p.thumb ? { thumb: p.thumb } : {}),
  };
}

export async function listProjects(uid: string): Promise<ProjectSummary[]> {
  const doc = await readDocStrict<{ items: ProjectSummary[] }>(names.index(uid), dir());
  return (doc?.items ?? []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function readProject(uid: string, id: string): Promise<MotionProject | null> {
  return readDocStrict<MotionProject>(names.project(uid, id), dir());
}

export async function saveProject(uid: string, p: MotionProject): Promise<ProjectSummary> {
  const next = { ...p, updatedAt: new Date().toISOString() };
  await change<MotionProject>(names.project(uid, p.id), () => next, () => next);
  const row = summarize(next);
  await change<{ items: ProjectSummary[] }>(names.index(uid), () => ({ items: [] }), (d) => ({
    items: [row, ...d.items.filter((x) => x.id !== row.id)].slice(0, MAX_PROJECTS),
  }));
  return row;
}

export async function deleteProject(uid: string, id: string): Promise<void> {
  // A real delete, never a `null` write: the live table refuses null data, so
  // that write failed every Remove on the site while passing locally.
  const name = names.project(uid, id);
  const job = (chain.get(name) ?? Promise.resolve()).then(async () => {
    if (!(await deleteDoc(name, dir()))) throw new Error("It couldn't be removed just now. Try again.");
  });
  chain.set(name, job.catch(() => undefined));
  await job;
  await change<{ items: ProjectSummary[] }>(names.index(uid), () => ({ items: [] }), (d) => ({
    items: d.items.filter((x) => x.id !== id),
  }));
}
