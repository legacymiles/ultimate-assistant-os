// ---------------------------------------------------------------------------
// The hub's four server documents, per account.
//
// Server documents rather than app_state because the idea timer writes them
// with every browser closed, and app_state is last-write-wins from whichever
// browser saves next: a tab left open overnight would erase the night's ideas.
// One document per concern keeps the timer's writes and the owner's apart.
//
// Reads are strict. A hiccup must fail the request, never look like an empty
// document that is then saved over a full one.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";
import { isRemoteConfigured, persistence, readDoc, readDocStrict, writeDoc } from "@/lib/server/docStore";
import { EMPTY_REGISTRY, type ChannelConfig, type HubIdea, type RegistryDoc, type VideoRecord } from "../types";

export const hubDir = () => process.env.VIDEO_HUB_DATA_DIR || process.env.SOCIAL_PERSONAS_DATA_DIR || path.resolve(".data");
const safe = (uid: string) => uid.replace(/[^a-z0-9_-]/gi, "").slice(0, 80) || "local";

interface Docs {
  channels: { channels: ChannelConfig[] };
  ideas: { ideas: HubIdea[] };
  library: { videos: VideoRecord[]; removed?: string[] };
  registry: RegistryDoc;
}
type Kind = keyof Docs;

const EMPTY: { [K in Kind]: () => Docs[K] } = {
  channels: () => ({ channels: [] }),
  ideas: () => ({ ideas: [] }),
  library: () => ({ videos: [], removed: [] }),
  registry: () => ({ ...EMPTY_REGISTRY, entries: {}, imported: [] }),
};

const docName = (kind: Kind, uid: string) => `video-hub-${kind}:${safe(uid)}`;
const INDEX = "video-hub-index";

export async function readHub<K extends Kind>(kind: K, uid: string): Promise<Docs[K]> {
  const doc = await readDocStrict<Docs[K]>(docName(kind, uid), hubDir());
  return { ...EMPTY[kind](), ...(doc ?? {}) };
}

// One writer at a time per document in this process. Two instances can still
// race, which is why every write below re-reads first and touches one concern.
const chain = new Map<string, Promise<unknown>>();

/** Read, change, save. Returns what was saved; throws when it did not land. */
export async function changeHub<K extends Kind>(kind: K, uid: string, fn: (d: Docs[K]) => Docs[K]): Promise<Docs[K]> {
  const name = docName(kind, uid);
  const run = async () => {
    const next = fn(await readHub(kind, uid));
    if (!(await writeDoc(name, hubDir(), next))) throw new Error("It couldn't be saved just now. Try again.");
    return next;
  };
  const job = (chain.get(name) ?? Promise.resolve()).then(run, run);
  chain.set(name, job.catch(() => undefined));
  const saved = await job;
  if (kind === "channels") await noteAccount(uid, (saved as Docs["channels"]).channels.some((c) => c.on));
  return saved;
}

/** Accounts with a running timer, so the tick can find them without a table. */
async function noteAccount(uid: string, on: boolean): Promise<void> {
  const uids = (await readDoc<{ uids: string[] }>(INDEX, hubDir()))?.uids ?? [];
  const id = safe(uid);
  if (on && !uids.includes(id)) await writeDoc(INDEX, hubDir(), { uids: [...uids, id] });
  if (!on && uids.includes(id)) await writeDoc(INDEX, hubDir(), { uids: uids.filter((u) => u !== id) });
}

export async function accountsWithTimers(): Promise<string[]> {
  return (await readDoc<{ uids: string[] }>(INDEX, hubDir()))?.uids ?? [];
}

export const storageReady = () => isRemoteConfigured();

export async function persistenceNote(): Promise<string | null> {
  const p = await persistence(hubDir());
  return p.persistent && isRemoteConfigured() ? null : p.reason;
}
