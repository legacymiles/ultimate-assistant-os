import "server-only";

// ---------------------------------------------------------------------------
// Where Jarvis Remote keeps things: documents in public.server_docs (service
// role only, no migration), or files locally. The browser never reads them; the
// routes hand each person only what their role allows.
//
//   .jarvis-remote-index.json             who belongs to which home, and keys
//   .jarvis-remote.<home>.json            the home (devices, scenes, members…)
//   .jarvis-remote-secrets.<home>.json    brand keys — never sent to a browser
//   .jarvis-remote-photo.<home>.<dev>.json  one picture per device
//
// A home is written by the phone, the laptop and the schedule tick at once, so
// every save checks the revision it read and retries if someone got there first.
// ---------------------------------------------------------------------------

import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readDocStrict, writeDoc, isRemoteConfigured } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { RemoteError } from "../engine";
import { demoDevices, DEMO_ROOMS } from "../demo";
import type { Home, Member } from "../types";

const INDEX = ".jarvis-remote-index.json";
const safe = (s: string) => s.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 80);
const homeName = (id: string) => `.jarvis-remote.${safe(id)}.json`;
const secretName = (id: string) => `.jarvis-remote-secrets.${safe(id)}.json`;
const photoName = (home: string, dev: string) => `.jarvis-remote-photo.${safe(home)}.${safe(dev)}.json`;
const NO_HOST = "Couldn't save on this host. On the live site it needs SUPABASE_SERVICE_ROLE_KEY.";

export const newId = (bytes = 9) => randomBytes(bytes).toString("hex");

let client: SupabaseClient | null = null;
function db(): SupabaseClient | null {
  if (!isRemoteConfigured()) return null;
  client ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

async function save<T>(name: string, data: T): Promise<void> {
  if (!(await writeDoc(name, dataDir(), data))) throw new RemoteError(NO_HOST, 500);
}

// One queue per document for the file backend (one process).
const locks = new Map<string, Promise<unknown>>();
function locked<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const run = (locks.get(key) ?? Promise.resolve()).then(fn, fn);
  locks.set(key, run.catch(() => undefined));
  return run;
}

/** Read, change, write — retried until nobody else wrote in between. */
async function update<D extends { rev: number }, T>(name: string, empty: () => D | null, change: (doc: D) => T): Promise<{ doc: D; out: T }> {
  return locked(name, async () => {
    const supabase = db();
    for (let attempt = 0; attempt < 6; attempt++) {
      const stored = await readDocStrict<D>(name, dataDir());
      const doc = stored ?? empty();
      if (!doc) throw new RemoteError("That home no longer exists.", 404);
      const before = JSON.stringify(doc);
      const out = change(doc);
      if (stored && JSON.stringify(doc) === before) return { doc, out };
      const was = doc.rev;
      doc.rev = was + 1;
      if (supabase && stored) {
        const { data, error } = await supabase.from("server_docs").update({ data: doc }).eq("name", name).eq("data->>rev", String(was)).select("name");
        if (error) throw new RemoteError(NO_HOST, 500);
        if (data?.length) return { doc, out };
        continue;
      }
      await save(name, doc);
      return { doc, out };
    }
    throw new RemoteError("The remote is busy. Press it again.", 409);
  });
}

// --- index -----------------------------------------------------------------

export interface Index {
  rev: number;
  users: Record<string, string>;
  helperKeys: Record<string, string>;
  tileKeys: Record<string, { home: string; uid: string }>;
  invites: Record<string, string>;
}

const emptyIndex = (): Index => ({ rev: 0, users: {}, helperKeys: {}, tileKeys: {}, invites: {} });

export async function readIndex(): Promise<Index> {
  return { ...emptyIndex(), ...(await readDocStrict<Index>(INDEX, dataDir())) };
}

export async function updateIndex<T>(change: (i: Index) => T): Promise<T> {
  return (await update<Index, T>(INDEX, emptyIndex, change)).out;
}

// --- homes -------------------------------------------------------------------

export function freshHome(owner: Pick<Member, "uid" | "email" | "name">, id: string, now: string): Home {
  return {
    v: 1, rev: 0, id, ownerUid: owner.uid, name: "My home", tz: "America/New_York", rate: 0.17,
    devices: demoDevices(), rooms: [...DEMO_ROOMS], scenes: [], schedules: [],
    members: [{ uid: owner.uid, email: owner.email, name: owner.name, role: "owner", all: true, allow: [], joinedAt: now }],
    invites: [], jobs: [], samples: [], photoChoices: {}, log: [],
  };
}

export async function readHome(id: string): Promise<Home | null> {
  return readDocStrict<Home>(homeName(id), dataDir());
}

export async function updateHome<T>(id: string, change: (h: Home) => T): Promise<{ home: Home; out: T }> {
  const { doc, out } = await update<Home, T>(homeName(id), () => null, change);
  return { home: doc, out };
}

export async function createHome(owner: Pick<Member, "uid" | "email" | "name">): Promise<Home> {
  const home = freshHome(owner, newId(), new Date().toISOString());
  await save(homeName(home.id), home);
  await updateIndex((i) => void (i.users[owner.uid] = home.id));
  return home;
}

// --- secrets and pictures --------------------------------------------------

export interface Secrets {
  govee?: { key: string };
  lifx?: { token: string };
  switchbot?: { token: string; secret: string };
}

export async function readSecrets(home: string): Promise<Secrets> {
  return (await readDocStrict<Secrets>(secretName(home), dataDir())) ?? {};
}
export async function writeSecrets(home: string, s: Secrets): Promise<void> {
  await save(secretName(home), s);
}

export async function readPhoto(home: string, dev: string): Promise<string | null> {
  return (await readDocStrict<{ url?: string }>(photoName(home, dev), dataDir()))?.url ?? null;
}
export async function writePhoto(home: string, dev: string, url: string): Promise<void> {
  await save(photoName(home, dev), { url });
}

/** A small picture as a data URL, or a plain error. */
export function cleanPhoto(url: unknown): string {
  const s = String(url ?? "");
  if (!/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(s)) throw new RemoteError("That isn't a picture we can keep.");
  if (s.length > 250_000) throw new RemoteError("That picture is too big.", 413);
  return s;
}
