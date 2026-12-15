// ---------------------------------------------------------------------------
// Video Director Chat's server documents, per account (server_docs, the same
// store Video Studio and H3 Prompt Lab use — no new table, no migration).
//
//   .video-director-index.<uid>.json          production summaries, newest first
//   .video-director-prod.<uid>.<id>.json      one production (chat, cast, board)
//   .video-director-workflows.<uid>.json      workflows the owner made + skill edits
//   .video-director-lab.<uid>.<wf>.json       one workflow's Reverse Engineer folder
//
// Reads are strict: a hiccup fails the request instead of looking empty and
// being saved over a full document.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";
import { readDocStrict, writeDoc } from "@/lib/server/docStore";
import { emptyFolder } from "../director";
import type { DirectorSkill, DirectorWorkflow, LabFolder, Production, ProductionSummary } from "../types";

const dir = () => process.env.VIDEO_DIRECTOR_DATA_DIR || process.env.VIDEO_HUB_DATA_DIR || path.resolve(".data");
const safe = (s: string) => s.replace(/[^a-z0-9_-]/gi, "").slice(0, 80) || "local";

export interface WorkflowsDoc {
  /** Workflows made from a sentence. */
  custom: DirectorWorkflow[];
  /** The live skill for a workflow, when it is not the shipped v1. */
  live: Record<string, DirectorSkill>;
}

// File-safe names: the local backend writes the name as a file name, and
// Windows refuses ":" in one.
const names = {
  index: (uid: string) => `.video-director-index.${safe(uid)}.json`,
  prod: (uid: string, id: string) => `.video-director-prod.${safe(uid)}.${safe(id)}.json`,
  workflows: (uid: string) => `.video-director-workflows.${safe(uid)}.json`,
  lab: (uid: string, wf: string) => `.video-director-lab.${safe(uid)}.${safe(wf)}.json`,
};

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

// --- productions ---------------------------------------------------------------

export function summarize(p: Production): ProductionSummary {
  const shots = p.scenes.flatMap((s) => s.shots);
  return { id: p.id, title: p.title, workflowId: p.workflowId, stage: p.stage, updatedAt: p.updatedAt, cover: p.cover, shots: shots.length, rendered: shots.filter((s) => s.status === "done").length };
}

export async function listProductions(uid: string): Promise<ProductionSummary[]> {
  return ((await readDocStrict<{ items: ProductionSummary[] }>(names.index(uid), dir()))?.items ?? []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function readProduction(uid: string, id: string): Promise<Production | null> {
  return readDocStrict<Production>(names.prod(uid, id), dir());
}

export async function saveProduction(uid: string, p: Production): Promise<Production> {
  const saved = await change<Production>(names.prod(uid, p.id), () => p, () => p);
  await change<{ items: ProductionSummary[] }>(names.index(uid), () => ({ items: [] }), (d) => ({ items: [summarize(saved), ...d.items.filter((x) => x.id !== saved.id)].slice(0, 500) }));
  return saved;
}

export async function removeProduction(uid: string, id: string): Promise<void> {
  await change<{ items: ProductionSummary[] }>(names.index(uid), () => ({ items: [] }), (d) => ({ items: d.items.filter((x) => x.id !== id) }));
  await writeDoc(names.prod(uid, id), dir(), null);
}

// --- workflows -----------------------------------------------------------------

export async function readWorkflows(uid: string): Promise<WorkflowsDoc> {
  const d = await readDocStrict<WorkflowsDoc>(names.workflows(uid), dir());
  return { custom: d?.custom ?? [], live: d?.live ?? {} };
}

export function changeWorkflows(uid: string, fn: (d: WorkflowsDoc) => WorkflowsDoc): Promise<WorkflowsDoc> {
  return change<WorkflowsDoc>(names.workflows(uid), () => ({ custom: [], live: {} }), (d) => fn({ custom: d.custom ?? [], live: d.live ?? {} }));
}

// --- the lab ---------------------------------------------------------------------

export async function readLab(uid: string, wf: string): Promise<LabFolder> {
  return (await readDocStrict<LabFolder>(names.lab(uid, wf), dir())) ?? emptyFolder(wf);
}

export function changeLab(uid: string, wf: string, fn: (f: LabFolder) => LabFolder): Promise<LabFolder> {
  return change<LabFolder>(names.lab(uid, wf), () => emptyFolder(wf), fn);
}
