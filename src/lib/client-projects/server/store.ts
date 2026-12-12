// ---------------------------------------------------------------------------
// Routing a build to a client — the one place it happens.
//
// Jarvis chat, Website Studio's start box and Claude Code all end up here, and
// that is the point: "both Jarvis and Claude Code must recognise the same
// client projects and use the same project information". Two implementations
// would be two answers.
//
// Nothing new is stored. A client project IS the Client Review document the
// Clients tab already draws (src/lib/client-review/store.ts), with two fields
// added to it: `projectBrief` and `references`. The client's name goes where it
// always went, so the folder, the library card, the delivery ladder and the
// chat all see it without being told.
//
// The reference bytes are the one exception — they cannot live in a JSON row,
// so they go to a private bucket and the document keeps the key.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";

import {
  addReferences,
  extOf,
  foldBrief,
  hasBrief,
  kindOfMime,
  newReference,
  projectIdea,
  removeReference,
} from "@/lib/client-projects/brief";
import { detectClient, matchClient, normalizeClient, type ClientSignal } from "@/lib/client-projects/detect";
import { folderOf, rebuildBrief, write as writeFolder } from "@/lib/client-folder/folder";
import { builderProject, cleanRepo, cleanUrl, cleanVercelProject, ReviewError, rid, upsertIndex } from "@/lib/client-review/logic";
import { readIndex, readProject, updateIndex, updateProject, writeProject } from "@/lib/client-review/store";
import type { ClientProject, ProjectReference, WriteSource } from "@/lib/client-review/types";
import { deleteBlob, ensureBucket, getBlob, putBlob } from "@/lib/server/blobStore";

export const REF_BUCKET = "client-refs";
/** Through a function body, so it has to fit one. Bigger files go by signed upload. */
export const MAX_REF_BYTES = 40 * 1024 * 1024;

function refDir(): string {
  return path.join(process.cwd(), ".data", "client-refs");
}

const str = (v: unknown, max = 400): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

// --- what the callers pass -------------------------------------------------

export interface RouteInput {
  /** The owner's words. Read for "this one's for a client" and for who. */
  text?: unknown;
  /** A caller that already knows: the owner typed a client, or said so outright. */
  forClient?: boolean;
  client?: unknown;
  /** The website's own name, when it has one yet. */
  name?: unknown;
  /** The original brief. Written once and then only added to. */
  prompt?: unknown;
  /** What it is for, its purpose, its main features. */
  overview?: unknown;
  repo?: unknown;
  path?: unknown;
  previewUrl?: unknown;
  liveUrl?: unknown;
  vercelProject?: unknown;
  /** An existing project to write to, by id or by its link. Skips matching. */
  project?: unknown;
  source: WriteSource;
}

export interface RouteResult {
  /** Did this become (or stay) a client project? */
  routed: boolean;
  created: boolean;
  signal: ClientSignal;
  project: ClientProject | null;
  /** Clearly a client project, but nobody said which client. Ask, then call again. */
  needsClient: boolean;
  /** One line for a person or a model. Always set. */
  said: string;
}

// --- finding ---------------------------------------------------------------

async function allProjects(): Promise<ClientProject[]> {
  const index = await readIndex();
  const loaded = await Promise.all(index.projects.map((e) => readProject(e.id)));
  return loaded.filter((p): p is ClientProject => Boolean(p) && !p!.token.startsWith("deleted") && !p!.archived) as ClientProject[];
}

/** Every client who already has a website here, in the spelling they are filed under. */
export async function clientNames(): Promise<string[]> {
  const index = await readIndex();
  const out: string[] = [];
  for (const e of index.projects) {
    const n = (e.clientName ?? "").trim();
    if (n && !out.some((x) => normalizeClient(x) === normalizeClient(n))) out.push(n);
  }
  return out;
}

export interface FindInput {
  /** A project id (crp_…) or its private link. */
  project?: unknown;
  repo?: unknown;
  path?: unknown;
  client?: unknown;
  name?: unknown;
}

/**
 * The project these words are about.
 *
 * Ordered by how certain each answer is: an id, then the repository or folder
 * the code is actually in, then the client, then the website's name. The
 * repository is the one that matters for the shared-awareness case — Claude
 * Code knows which repo it is working in long before it knows a project id.
 */
export async function findProject(input: FindInput): Promise<ClientProject | null> {
  const ref = str(input.project, 120);
  if (ref) {
    const direct = /^crp_/.test(ref) ? await readProject(ref) : null;
    if (direct) return direct;
    const index = await readIndex();
    const entry = index.projects.find((e) => e.token === ref || e.id === ref);
    if (entry) return readProject(entry.id);
    return null;
  }

  const projects = await allProjects();
  const repo = cleanRepo(input.repo);
  if (repo) {
    const low = repo.toLowerCase();
    const hit = projects.find(
      (p) => (p.repo ?? "").toLowerCase() === low || (p.projectBrief?.where.repo ?? "").toLowerCase() === low,
    );
    if (hit) return hit;
  }
  const folder = str(input.path, 400).replace(/[\\/]+$/, "").toLowerCase();
  if (folder) {
    const hit = projects.find((p) => (p.projectBrief?.where.path ?? "").replace(/[\\/]+$/, "").toLowerCase() === folder);
    if (hit) return hit;
  }
  const client = str(input.client, 120);
  const name = str(input.name, 140);
  if (client) {
    const existing = matchClient(client, projects.map((p) => p.clientName).filter(Boolean));
    const theirs = existing ? projects.filter((p) => p.clientName === existing) : [];
    if (theirs.length) {
      // That client, and — when a website was named — their website of that name.
      const byName = name
        ? theirs.find((p) => normalizeClient(p.name) === normalizeClient(name) || normalizeClient(p.name).includes(normalizeClient(name)))
        : null;
      return byName ?? theirs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    }
  }
  if (name) {
    const want = normalizeClient(name);
    const hit = projects.find((p) => normalizeClient(p.name) === want);
    if (hit) return hit;
  }
  return null;
}

// --- routing ---------------------------------------------------------------

/**
 * Recognise a client project and file it — the whole feature, in one call.
 *
 * It never guesses a client into existence: when the words say "for a client"
 * but name nobody, it comes back with `needsClient` and files nothing, so the
 * caller asks once instead of opening a folder called "a client". And a
 * project that reads as the owner's own is left alone entirely — that is the
 * "personal projects stay separate" half, enforced here rather than in the UI.
 */
export async function routeClientProject(input: RouteInput): Promise<RouteResult> {
  const signal = detectClient(input.text, {
    ...(typeof input.forClient === "boolean" ? { forClient: input.forClient } : {}),
    name: str(input.client, 120),
  });

  // A project named outright is written to whatever the words say — the owner
  // is editing a website that already exists, not starting one.
  const existingRef = await findProject({ project: input.project });
  if (str(input.project, 120) && !existingRef) {
    throw new ReviewError("That website no longer exists.", 404);
  }

  if (!signal.forClient && !existingRef) {
    return {
      routed: false,
      created: false,
      signal,
      project: null,
      needsClient: false,
      said: "This reads as one of your own, so nothing was filed under a client. Say it's for a client (and who) if it is.",
    };
  }

  if (signal.forClient && !signal.name && !existingRef) {
    return {
      routed: false,
      created: false,
      signal,
      project: null,
      needsClient: true,
      said: "This is a client project, but nobody said which client. Ask whose it is, then call again with their name.",
    };
  }

  const known = await clientNames();
  const matched = signal.name ? matchClient(signal.name, known) : "";
  const clientName = matched || signal.name || existingRef?.clientName || "";

  const brief = {
    prompt: input.prompt,
    overview: input.overview,
    where: { repo: input.repo, path: input.path, previewUrl: input.previewUrl, liveUrl: input.liveUrl },
    signal: signal.phrase,
    source: input.source,
  };

  if (existingRef) {
    const { project } = await updateProject(existingRef.id, (p) => ({
      project: applyBrief(p, { ...brief, clientName }, input),
      result: null,
    }));
    await updateIndex((i) => upsertIndex(i, project));
    return {
      routed: Boolean(project.clientName),
      created: false,
      signal,
      project,
      needsClient: false,
      said: sayFiled(project, false, matched ? "existing" : "named"),
    };
  }

  const name = str(input.name, 120) || websiteNameFrom(input, clientName);
  // `builderProject` is the right shape: v1 opens as `building` with no
  // address, which is the one status a finished build may post itself into —
  // and it starts UNSENT, so recognising a client project never puts anything
  // on a client's screen. The owner presses Send.
  const { project: fresh } = builderProject({
    name,
    clientName,
    summary: str(input.overview, 4_000) || str(input.prompt, 4_000),
    repo: input.repo,
    vercelProject: input.vercelProject,
  });
  const project = applyBrief(fresh, { ...brief, clientName }, input);
  await writeProject(project);
  await updateIndex((i) => upsertIndex(i, project));
  return {
    routed: true,
    created: true,
    signal,
    project,
    needsClient: false,
    said: sayFiled(project, true, matched ? "existing" : "new"),
  };
}

function websiteNameFrom(input: RouteInput, clientName: string): string {
  const words = str(input.prompt, 200) || str(input.text, 200);
  const first = words.replace(/\s+/g, " ").trim().slice(0, 60);
  return clientName ? `${clientName} — website` : first || "Untitled website";
}

/**
 * Write the brief, the references' home and the facts a folder keeps, onto one
 * project. Pure-ish: it takes a project and returns the next one, so the
 * store's own lock is what serialises it.
 */
function applyBrief(
  p: ClientProject,
  input: { prompt?: unknown; overview?: unknown; where?: unknown; signal?: unknown; source: WriteSource; clientName: string },
  raw: RouteInput,
): ClientProject {
  const at = new Date().toISOString();
  const next: ClientProject = { ...p, updatedAt: at };
  if (input.clientName && !next.clientName) next.clientName = input.clientName;
  const folded = foldBrief(next.projectBrief, input, at);
  if (hasBrief(folded)) next.projectBrief = folded;

  const repo = cleanRepo(raw.repo);
  if (repo && !next.repo) next.repo = repo;
  const vercel = cleanVercelProject(raw.vercelProject);
  if (vercel && !next.vercelProject) next.vercelProject = vercel;

  // The same facts, in the folder the owner reads. `write` matches on the row's
  // NAME, so this is the same write the chat makes when the owner dictates it.
  let folder = folderOf(next);
  const rows: [string, string, string][] = [
    ["The client", "Business name", next.clientName],
    ["Code", "Repository", repo ?? ""],
    ["Hosting", "Live address", cleanUrl(raw.liveUrl)],
  ];
  for (const [node, field, value] of rows) {
    if (value) folder = writeFolder(folder, { folder: node, field, value, source: "ai" }).folder;
  }
  next.folder = rebuildBrief(folder, next.name);
  return next;
}

function sayFiled(p: ClientProject, created: boolean, how: "new" | "existing" | "named"): string {
  const who = p.clientName || "that client";
  const where = `Website Studio › My websites › Client sites › ${who}`;
  if (created) {
    return how === "existing"
      ? `Filed under ${who}, who you already had — a new website on their folder (${p.id}). It's in ${where}, and only you can see it until you press Send.`
      : `Filed under a new client, ${who} (${p.id}). It's in ${where}, and only you can see it until you press Send.`;
  }
  return `Saved on ${who}'s website "${p.name}" (${p.id}). It's in ${where}.`;
}

// --- references ------------------------------------------------------------

export interface PutReferenceInput {
  projectId: string;
  bytes: Buffer;
  mime: string;
  name?: unknown;
  note?: unknown;
  thumb?: unknown;
  source: WriteSource;
}

/**
 * Keep one picture or clip the owner handed over.
 *
 * The bytes go to a private bucket and the document keeps the key: the owner
 * asked to be able to find these later, which means they have to outlive the
 * browser tab they were dropped into. App Builder's own copy lives in that
 * tab's IndexedDB and dies with it, which is exactly the problem.
 */
export async function putReference(input: PutReferenceInput): Promise<{ project: ClientProject; reference: ProjectReference }> {
  const kind = kindOfMime(input.mime);
  if (!kind) throw new ReviewError("References are pictures and videos. That file is neither.", 415);
  if (!input.bytes.length) throw new ReviewError("That file was empty.", 400);
  if (input.bytes.length > MAX_REF_BYTES) {
    throw new ReviewError(`That file is ${Math.round(input.bytes.length / 1e6)} MB; references are kept up to 40 MB.`, 413);
  }
  const project = await readProject(input.projectId);
  if (!project) throw new ReviewError("That website no longer exists.", 404);

  const id = rid("ref_");
  const name = str(input.name, 160);
  const key = `${project.id}/${id}.${extOf(input.mime, name)}`;
  await ensureBucket(REF_BUCKET);
  if (!(await putBlob(REF_BUCKET, key, refDir(), input.bytes, input.mime.split(";")[0]))) {
    throw new ReviewError("That reference couldn't be saved on this host. Set SUPABASE_SERVICE_ROLE_KEY.", 503);
  }
  const reference = newReference({
    id,
    kind,
    name,
    mime: input.mime,
    bytes: input.bytes.length,
    key,
    thumb: input.thumb,
    note: input.note,
    source: input.source,
  });
  const out = await updateProject(project.id, (p) => {
    const { references } = addReferences(p.references, [reference]);
    return { project: { ...p, references, updatedAt: reference.at }, result: null };
  });
  await updateIndex((i) => upsertIndex(i, out.project));
  return { project: out.project, reference };
}

/** The bytes of one reference, for the owner's own screen. */
export async function readReference(
  projectId: string,
  refId: string,
): Promise<{ reference: ProjectReference; bytes: Buffer } | null> {
  const project = await readProject(projectId);
  const reference = project?.references?.find((r) => r.id === refId);
  if (!project || !reference) return null;
  const bytes = await getBlob(REF_BUCKET, reference.key, refDir());
  return bytes ? { reference, bytes } : null;
}

export async function dropReference(projectId: string, refId: string): Promise<ClientProject> {
  const out = await updateProject(projectId, (p) => {
    const { references, removed } = removeReference(p.references, refId);
    if (!removed) throw new ReviewError("That reference is already gone.", 404);
    return { project: { ...p, references, updatedAt: new Date().toISOString() }, result: removed };
  });
  if (out.result) await deleteBlob(REF_BUCKET, out.result.key, refDir());
  await updateIndex((i) => upsertIndex(i, out.project));
  return out.project;
}

// --- reading it back -------------------------------------------------------

/** One project as the words a model or the owner needs to pick it up again. */
export function ideaOf(p: ClientProject): string {
  return projectIdea({ name: p.name, clientName: p.clientName, brief: p.projectBrief, references: p.references });
}

export interface ClientSummary {
  client: string;
  websites: {
    id: string;
    token: string;
    name: string;
    repo: string;
    path: string;
    liveUrl: string;
    previewUrl: string;
    references: number;
    hasBrief: boolean;
    updatedAt: string;
  }[];
}

/** Every client and their websites — what a model reads before it names one. */
export async function listClients(): Promise<{ clients: ClientSummary[]; mine: number }> {
  const projects = await allProjects();
  const byClient = new Map<string, ClientSummary>();
  let mine = 0;
  for (const p of projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    if (!p.clientName) {
      mine++;
      continue;
    }
    const key = normalizeClient(p.clientName);
    const entry = byClient.get(key) ?? { client: p.clientName, websites: [] };
    entry.websites.push({
      id: p.id,
      token: p.token,
      name: p.name,
      repo: p.repo ?? p.projectBrief?.where.repo ?? "",
      path: p.projectBrief?.where.path ?? "",
      liveUrl: p.projectBrief?.where.liveUrl ?? "",
      previewUrl: p.projectBrief?.where.previewUrl ?? "",
      references: p.references?.length ?? 0,
      hasBrief: hasBrief(p.projectBrief),
      updatedAt: p.updatedAt,
    });
    byClient.set(key, entry);
  }
  return { clients: [...byClient.values()], mine };
}
