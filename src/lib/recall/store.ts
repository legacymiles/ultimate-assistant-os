// ---------------------------------------------------------------------------
// Recall — local-first data access.
// Backed by localStorage today; the async-friendly, folder+item shape maps
// cleanly onto a Supabase (+ pgvector) backend later without touching the UI.
// All mutators return the fresh RecallData so the component can setData(result).
// ---------------------------------------------------------------------------

import { saveSynced } from "@/lib/sync/appState";
import { nowIso, uid } from "../utils";
import { buildSeed } from "./seed";
import {
  accountKindFrom,
  buildProfileFields,
  buildProfileNoteBody,
  isSensitiveField,
  profileFolderPath,
  PROFILE_ROLES,
} from "./profiles";
import type {
  AgentAction,
  Cipher,
  Folder,
  Item,
  Profile,
  ProfileAccount,
  ProfileAccountKind,
  ProfileKind,
  ProfileRole,
  RecallData,
  SectionId,
} from "./types";
import { PHOTOS_ROOT } from "./photos/types";
import * as calendar from "./calendar/store";
import { createPerson } from "./photos/store";
import { scopedKey } from "@/lib/sync/identity";

/** Also the app_state sync key; the component passes it to useRemotePull. */
export const KEY = "recall:v1";

// ----- persistence ---------------------------------------------------------

function load(): RecallData {
  if (typeof window === "undefined") return { folders: [], items: [], profiles: [] };
  try {
    const raw = window.localStorage.getItem(scopedKey(KEY));
    // Not saved: writing the empty seed on a fresh device stamped it as the
    // newest copy, and sync then pushed it over the account's real folders.
    if (!raw) return buildSeed();
    const data = JSON.parse(raw) as Partial<RecallData>;
    return {
      folders: Array.isArray(data.folders) ? data.folders : [],
      items: Array.isArray(data.items) ? data.items : [],
      // Older blobs predate profiles. Default rather than migrate so the first
      // read after an update never writes a half-shaped object back.
      profiles: Array.isArray(data.profiles) ? data.profiles : [],
    };
  } catch {
    return buildSeed();
  }
}

function save(data: RecallData): void {
  // Local write plus, when signed in, a push to app_state so folders and items
  // are the same on every device the user opens Recall on.
  saveSynced(KEY, data);
}

/** Persist a whole snapshot. Used by callers that already built it in memory. */
export function saveData(data: RecallData): RecallData {
  save(data);
  return data;
}

/** Flag for the one-time repair of devices that drifted apart (see mergeRecallData). */
export const SYNC_REPAIR_FLAG = "recall:sync-repair:v1";

/**
 * Union two copies of the data by id — the repair for devices that each kept
 * overwriting the server with their own copy. Where both hold the same item,
 * the later updatedAt wins. Top-level folders that share a name (every device
 * made its own "Photos" root) collapse into one, and whatever pointed at the
 * dropped duplicate is moved to the one kept. Deletions made on only one side
 * can reappear; that is the price of never losing a folder here.
 */
export function mergeRecallData(localRaw: unknown, remoteRaw: unknown): RecallData {
  const norm = (d: unknown): RecallData => {
    const r = (d ?? {}) as Partial<RecallData>;
    return {
      folders: Array.isArray(r.folders) ? r.folders : [],
      items: Array.isArray(r.items) ? r.items : [],
      profiles: Array.isArray(r.profiles) ? r.profiles : [],
    };
  };
  const local = norm(localRaw);
  const remote = norm(remoteRaw);

  const folders = new Map<string, Folder>();
  for (const f of [...remote.folders, ...local.folders]) if (!folders.has(f.id)) folders.set(f.id, f);

  const items = new Map<string, Item>();
  for (const it of [...remote.items, ...local.items]) {
    const prev = items.get(it.id);
    if (!prev || Date.parse(it.updatedAt) > Date.parse(prev.updatedAt)) items.set(it.id, it);
  }

  // Profiles are edited as a whole object (fields, accounts, avatar), so the
  // later updatedAt wins outright. Merging field-by-field would resurrect a
  // value the user deliberately cleared on the other device.
  const profiles = new Map<string, Profile>();
  for (const p of [...remote.profiles, ...local.profiles]) {
    const prev = profiles.get(p.id);
    if (!prev || Date.parse(p.updatedAt) > Date.parse(prev.updatedAt)) profiles.set(p.id, p);
  }

  // Collapse same-named siblings, repeatedly, so a duplicate root's children
  // that also collide get merged on the next pass.
  const remap = new Map<string, string>();
  for (let changed = true; changed; ) {
    changed = false;
    const seen = new Map<string, Folder>();
    for (const f of [...folders.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      const sig = JSON.stringify([f.parentId, f.name.trim().toLowerCase()]);
      const keep = seen.get(sig);
      if (!keep) {
        seen.set(sig, f);
        continue;
      }
      keep.sections = [...new Set([...(keep.sections ?? []), ...(f.sections ?? [])])];
      keep.role = keep.role ?? f.role;
      folders.delete(f.id);
      remap.set(f.id, keep.id);
      for (const other of folders.values()) if (other.parentId === f.id) other.parentId = keep.id;
      changed = true;
    }
  }
  const resolve = (id: string | null): string | null => {
    let cur = id;
    while (cur && remap.has(cur)) cur = remap.get(cur)!;
    return cur;
  };
  for (const it of items.values()) it.folderId = resolve(it.folderId);
  for (const p of profiles.values()) p.folderId = resolve(p.folderId);

  return { folders: [...folders.values()], items: [...items.values()], profiles: [...profiles.values()] };
}

export function getData(): RecallData {
  return load();
}

/** v1 is always local; the badge flips when a cloud backend is wired in. */
export function isLocal(): boolean {
  return true;
}

// ----- helpers -------------------------------------------------------------

export function folderPathString(folders: Folder[], folderId: string | null): string {
  if (!folderId) return "Inbox";
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  let cur = byId.get(folderId);
  const guard = new Set<string>();
  while (cur && !guard.has(cur.id)) {
    guard.add(cur.id);
    parts.unshift(cur.name);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return parts.join(" › ") || "Inbox";
}

export function allTags(data: RecallData): string[] {
  const set = new Set<string>();
  for (const item of data.items) for (const t of item.tags) set.add(t);
  return [...set].sort((a, b) => a.localeCompare(b));
}

export function childFolders(folders: Folder[], parentId: string | null): Folder[] {
  return folders
    .filter((f) => f.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every folder id under (and including) a given folder. */
export function descendantFolderIds(folders: Folder[], rootId: string): Set<string> {
  const out = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        added = true;
      }
    }
  }
  return out;
}

/** Create the folders along a path (reusing matches case-insensitively). */
function ensurePath(data: RecallData, path: string[], auto: boolean): string | null {
  let parentId: string | null = null;
  for (const rawName of path) {
    const name = rawName.trim();
    if (!name) continue;
    const existing = data.folders.find(
      (f) => f.parentId === parentId && f.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      parentId = existing.id;
    } else {
      const created: Folder = {
        id: uid("fld"),
        name,
        parentId,
        autoGenerated: auto,
        // A top-level "Photos" is the camera-roll root wherever it gets created
        // from — the review queue, the agent, or the user typing the path by
        // hand — so the marking happens here rather than at one call site.
        role: parentId === null && name.toLowerCase() === PHOTOS_ROOT.toLowerCase() ? "photos" : undefined,
        icon: parentId === null && name.toLowerCase() === PHOTOS_ROOT.toLowerCase() ? "image" : undefined,
        createdAt: nowIso(),
      };
      data.folders.push(created);
      parentId = created.id;
    }
  }
  return parentId;
}

export function ensureFolderPath(path: string[], auto = true): { data: RecallData; folderId: string | null } {
  const data = load();
  const before = data.folders.length;
  const folderId = ensurePath(data, path, auto);
  // Save only when a folder was created. This runs on every page load (for the
  // Photos root); an unconditional save made every load look like a fresh edit,
  // so each device pushed its own copy and never pulled the other's.
  if (data.folders.length !== before) save(data);
  return { data, folderId };
}

/** The managed Photos root, if it exists yet. */
export function photosRoot(folders: Folder[]): Folder | null {
  return (
    folders.find((f) => f.parentId === null && f.role === "photos") ??
    folders.find((f) => f.parentId === null && f.name.toLowerCase() === PHOTOS_ROOT.toLowerCase()) ??
    null
  );
}

/** Find or create the Photos root and return the fresh data alongside it. */
export function ensurePhotosRoot(): { data: RecallData; folderId: string | null } {
  return ensureFolderPath([PHOTOS_ROOT], false);
}

// ----- folder mutations ----------------------------------------------------

export interface FolderInput {
  name: string;
  description?: string;
  icon?: string;
}

/** Turn a section on for a folder. */
export function addFolderSection(id: string, section: SectionId): RecallData {
  const data = load();
  const f = data.folders.find((x) => x.id === id);
  if (f) {
    const next = new Set(f.sections ?? []);
    next.add(section);
    f.sections = [...next];
  }
  save(data);
  return data;
}

/**
 * Turn a section off. Only ever called for an empty section — the workspace
 * keeps rendering any section that holds items regardless of this list.
 */
export function removeFolderSection(id: string, section: SectionId): RecallData {
  const data = load();
  const f = data.folders.find((x) => x.id === id);
  if (f) f.sections = (f.sections ?? []).filter((s) => s !== section);
  save(data);
  return data;
}

export function createFolder(
  input: string | FolderInput,
  parentId: string | null,
  accent?: string,
): { data: RecallData; folder: Folder } {
  const spec = typeof input === "string" ? { name: input } : input;
  const data = load();
  const folder: Folder = {
    id: uid("fld"),
    name: spec.name.trim() || "Untitled",
    parentId,
    autoGenerated: false,
    description: spec.description?.trim() || undefined,
    icon: spec.icon,
    accent,
    createdAt: nowIso(),
  };
  data.folders.push(folder);
  save(data);
  return { data, folder };
}

export function renameFolder(id: string, name: string): RecallData {
  const data = load();
  const f = data.folders.find((x) => x.id === id);
  if (f) f.name = name.trim() || f.name;
  save(data);
  return data;
}

/** Edit the presentation of a folder — name, blurb, tile icon. */
export function updateFolder(id: string, patch: FolderInput): RecallData {
  const data = load();
  const f = data.folders.find((x) => x.id === id);
  if (f) {
    if (patch.name?.trim()) f.name = patch.name.trim();
    f.description = patch.description?.trim() || undefined;
    if (patch.icon !== undefined) f.icon = patch.icon;
  }
  save(data);
  return data;
}

/** A folder's id plus the ids of every folder nested beneath it, at any depth. */
function folderSubtreeIds(folders: Folder[], id: string): Set<string> {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && ids.has(f.parentId) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
    }
  }
  return ids;
}

/** What deleting a folder would remove — for the confirm prompt. */
export function folderDeleteImpact(
  data: RecallData,
  id: string,
): { subfolders: number; items: number } {
  const ids = folderSubtreeIds(data.folders, id);
  return {
    subfolders: ids.size - 1,
    items: data.items.filter((it) => it.folderId && ids.has(it.folderId)).length,
  };
}

/** Delete a folder together with every subfolder and item inside it. */
export function deleteFolder(id: string): RecallData {
  const data = load();
  if (!data.folders.some((f) => f.id === id)) return data;
  const ids = folderSubtreeIds(data.folders, id);
  data.folders = data.folders.filter((f) => !ids.has(f.id));
  data.items = data.items.filter((it) => !(it.folderId && ids.has(it.folderId)));
  // A profile survives its folder. The card stays in Profiles, and its record
  // note is gone, so it shows a "repair folder" affordance instead of silently
  // pointing at something that no longer exists.
  for (const p of data.profiles) {
    let touched = false;
    if (p.folderId && ids.has(p.folderId)) {
      p.folderId = null;
      touched = true;
    }
    if (p.itemId && !data.items.some((it) => it.id === p.itemId)) {
      p.itemId = null;
      touched = true;
    }
    if (touched) p.updatedAt = nowIso();
  }
  save(data);
  return data;
}

// ----- item mutations ------------------------------------------------------

export interface NewItemInput {
  title: string;
  body: string;
  summary: string;
  kind: Item["kind"];
  source: Item["source"];
  folderId: string | null;
  tags: string[];
  url?: string | null;
  attachment?: Item["attachment"];
  driveId?: string | null;
  done?: boolean;
  fields?: Record<string, string>;
  password?: string | null;
  secret?: Cipher | null;
  extract?: string;
  extractStatus?: Item["extractStatus"];
  /** Person ids recognised in a photo. */
  people?: string[];
  /** Jarvis identities (Profiles ids) the picture is of. */
  identityIds?: string[];
  /** Set on the note that mirrors a profile into the folder tree. */
  profileId?: string | null;
  photoCategoryId?: string | null;
  /** Look-alike fingerprint of an image, so it is recognised as a duplicate later. */
  fingerprint?: string;
  /** True when this picture was built here out of several uploads (a collage). */
  composite?: boolean;
  driveBackupId?: string | null;
}

export function createItem(input: NewItemInput): { data: RecallData; item: Item } {
  const data = load();
  const ts = nowIso();
  const item: Item = {
    id: uid("itm"),
    title: input.title.trim() || "Untitled",
    body: input.body,
    summary: input.summary,
    kind: input.kind,
    source: input.source,
    folderId: input.folderId,
    tags: dedupeTags(input.tags),
    url: input.url ?? null,
    attachment: input.attachment ?? null,
    driveId: input.driveId ?? null,
    done: input.done ?? false,
    fields: input.fields ?? {},
    password: input.password ?? null,
    secret: input.secret ?? null,
    extract: input.extract,
    extractStatus: input.extractStatus,
    people: input.people,
    identityIds: input.identityIds,
    profileId: input.profileId ?? null,
    photoCategoryId: input.photoCategoryId ?? null,
    // Copied explicitly: this function lists every field, so a field that is
    // only typed and not copied here is silently dropped.
    fingerprint: input.fingerprint,
    composite: input.composite || undefined,
    driveBackupId: input.driveBackupId ?? null,
    createdAt: ts,
    updatedAt: ts,
  };
  data.items.push(item);
  save(data);
  return { data, item };
}

export function updateItem(id: string, patch: Partial<Omit<Item, "id" | "createdAt">>): RecallData {
  const data = load();
  const it = data.items.find((x) => x.id === id);
  if (it) {
    Object.assign(it, patch);
    if (patch.tags) it.tags = dedupeTags(patch.tags);
    it.updatedAt = nowIso();
  }
  save(data);
  return data;
}

export function deleteItem(id: string): RecallData {
  const data = load();
  data.items = data.items.filter((x) => x.id !== id);
  for (const profile of data.profiles) {
    if (profile.itemId === id) {
      profile.itemId = null;
      profile.updatedAt = nowIso();
    }
  }
  save(data);
  return data;
}

export function moveItem(itemId: string, folderId: string | null): RecallData {
  return updateItem(itemId, { folderId });
}

export function setItemTags(itemId: string, tags: string[]): RecallData {
  return updateItem(itemId, { tags: dedupeTags(tags) });
}

function dedupeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.toLowerCase().trim().replace(/\s+/g, "-");
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out.slice(0, 12);
}

// ----- typed-record mutations ---------------------------------------------

export function toggleTodo(itemId: string): RecallData {
  const data = load();
  const it = data.items.find((x) => x.id === itemId);
  if (it) {
    it.done = !it.done;
    it.updatedAt = nowIso();
  }
  save(data);
  return data;
}

/** Merge structured fields; an empty string clears a key. */
export function setItemFields(itemId: string, patch: Record<string, string>): RecallData {
  const data = load();
  const it = data.items.find((x) => x.id === itemId);
  if (it) {
    const next = { ...(it.fields ?? {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (v === "") delete next[k];
      else next[k] = v;
    }
    it.fields = next;
    it.updatedAt = nowIso();
  }
  save(data);
  return data;
}

/** Store (or clear) the saved password on a credential. */
export function setItemPassword(itemId: string, password: string | null): RecallData {
  const data = load();
  const it = data.items.find((x) => x.id === itemId);
  if (it) {
    it.password = password;
    it.updatedAt = nowIso();
  }
  save(data);
  return data;
}

export function renameItem(itemId: string, title: string): RecallData {
  return updateItem(itemId, { title: title.trim() || "Untitled" });
}

/** Every credential that still holds a password, in every folder. */
export function allCredentials(): Item[] {
  return load().items.filter((i) => i.kind === "credential" && (i.password || i.secret));
}

/**
 * Credentials still sealed under the retired master password.
 * Non-empty only on a device that used the old vault; Settings offers a
 * one-time import that turns each of these into a readable `password`.
 */
export function legacySecrets(): { id: string; title: string; cipher: Cipher }[] {
  return load()
    .items.filter((i) => i.secret && !i.password)
    .map((i) => ({ id: i.id, title: i.title, cipher: i.secret as Cipher }));
}

/** Write imported plaintext back and drop the ciphertext it came from. */
export function applyImportedPasswords(next: { id: string; password: string }[]): RecallData {
  const data = load();
  const byId = new Map(next.map((n) => [n.id, n.password]));
  for (const it of data.items) {
    const p = byId.get(it.id);
    if (p === undefined) continue;
    it.password = p;
    it.secret = null;
    it.updatedAt = nowIso();
  }
  save(data);
  return data;
}

// ----- migration -----------------------------------------------------------

const MIGRATION_FLAG = "recall:migrated:websites:v1";

/**
 * Earlier builds had separate "server" and "site" kinds. They are one thing —
 * a website — so fold them together. Runs once, keeps every field.
 */
export function migrateRecords(): RecallData {
  const data = load();
  if (typeof window === "undefined") return data;
  if (window.localStorage.getItem(scopedKey(MIGRATION_FLAG))) return data;
  window.localStorage.setItem(scopedKey(MIGRATION_FLAG), nowIso());

  let touched = false;
  for (const it of data.items) {
    const kind = it.kind as string;
    if (kind === "server" || kind === "site") {
      it.kind = "website";
      const f = { ...(it.fields ?? {}) };
      // "domain" was the site-side name for the same field.
      if (f.domain && !f.url) {
        f.url = f.domain;
        delete f.domain;
      }
      it.fields = f;
      it.tags = dedupeTags([...it.tags.filter((t) => t !== "server" && t !== "site"), "website"]);
      touched = true;
    }
  }
  if (touched) save(data);
  return data;
}

// ----- folder structure operations ----------------------------------------

/** True when `candidateParent` sits inside `folderId` (or is it). */
export function wouldCycle(folders: Folder[], folderId: string, candidateParent: string | null): boolean {
  let cur = candidateParent;
  const guard = new Set<string>();
  while (cur && !guard.has(cur)) {
    if (cur === folderId) return true;
    guard.add(cur);
    cur = folders.find((f) => f.id === cur)?.parentId ?? null;
  }
  return false;
}

/** Reparent a folder (with everything under it). No-ops on a cycle. */
export function moveFolder(folderId: string, parentId: string | null): RecallData {
  const data = load();
  const f = data.folders.find((x) => x.id === folderId);
  if (!f || wouldCycle(data.folders, folderId, parentId)) return data;
  f.parentId = parentId;
  save(data);
  return data;
}

/**
 * Fold `sourceId` into `targetId`: its items and sub-folders move across, then
 * the now-empty source folder is removed. Nothing is deleted.
 */
export function mergeFolders(sourceId: string, targetId: string | null): RecallData {
  const data = load();
  const source = data.folders.find((f) => f.id === sourceId);
  if (!source || sourceId === targetId) return data;
  if (targetId && wouldCycle(data.folders, sourceId, targetId)) return data;

  for (const it of data.items) if (it.folderId === sourceId) it.folderId = targetId;
  for (const f of data.folders) if (f.parentId === sourceId) f.parentId = targetId;
  data.folders = data.folders.filter((f) => f.id !== sourceId);
  save(data);
  return data;
}

// ----- profiles ------------------------------------------------------------

export interface ProfileAccountInput {
  label: string;
  provider?: string;
  kind?: ProfileAccountKind | string;
  openedDate?: string;
  renewalDate?: string;
  closedDate?: string;
  login?: string;
  password?: string;
  url?: string;
  accountNumber?: string;
  value?: string;
  currency?: string;
  live?: ProfileAccount["live"];
  notes?: string;
}

export interface CreateProfileInput {
  kind: ProfileKind;
  displayName: string;
  role?: ProfileRole | string;
  headline?: string;
  avatar?: string;
  fields?: { label?: unknown; value?: unknown; type?: unknown }[];
  accounts?: ProfileAccountInput[];
  tags?: string[];
  notes?: string;
}

function cleanRole(raw?: string): ProfileRole | undefined {
  return PROFILE_ROLES.some((r) => r.value === raw) ? (raw as ProfileRole) : undefined;
}

function makeAccount(input: ProfileAccountInput, ts = nowIso()): ProfileAccount {
  return {
    id: uid("acct"),
    label: input.label.trim() || "Account",
    provider: input.provider?.trim() || undefined,
    kind: accountKindFrom(input.kind),
    openedDate: input.openedDate?.trim() || undefined,
    renewalDate: input.renewalDate?.trim() || undefined,
    login: input.login?.trim() || undefined,
    password: input.password || undefined,
    url: input.url?.trim() || undefined,
    accountNumber: input.accountNumber?.trim() || undefined,
    value: input.value?.trim() || undefined,
    currency: input.currency?.trim() || "USD",
    live: input.live ?? { provider: "manual", currency: input.currency?.trim() || "USD", status: "manual" },
    notes: input.notes?.trim() || undefined,
    createdAt: ts,
    updatedAt: ts,
  };
}

function profileNoteItem(profile: Profile, existing?: Item): Item {
  const ts = nowIso();
  const title = `${profile.displayName} — ${profile.kind === "business" ? "Business" : "Person"} profile`;
  const body = buildProfileNoteBody(profile);
  const tags = dedupeTags(["profile", profile.kind, ...(profile.role ? [profile.role] : []), ...profile.tags]);
  if (existing) {
    existing.title = title;
    existing.body = body;
    existing.summary = profile.headline?.trim() || `${profileKindLabel(profile.kind)} profile`;
    existing.kind = "note";
    existing.folderId = profile.folderId;
    existing.tags = tags;
    existing.profileId = profile.id;
    existing.updatedAt = ts;
    return existing;
  }
  return {
    id: uid("itm"),
    title,
    body,
    summary: profile.headline?.trim() || `${profileKindLabel(profile.kind)} profile`,
    kind: "note",
    source: "manual",
    folderId: profile.folderId,
    tags,
    profileId: profile.id,
    fields: {},
    createdAt: ts,
    updatedAt: ts,
  };
}

function profileKindLabel(kind: ProfileKind): string {
  return kind === "business" ? "Business" : "Person";
}

/** Keep the folder-note in lockstep with the profile card. */
function syncProfileNote(data: RecallData, profile: Profile): void {
  const existing = profile.itemId ? data.items.find((it) => it.id === profile.itemId) : undefined;
  if (existing) {
    profileNoteItem(profile, existing);
  } else {
    const item = profileNoteItem(profile);
    profile.itemId = item.id;
    data.items.push(item);
  }
}

/**
 * Create a profile with everything it needs to be findable: a folder under
 * Profiles, a searchable note in that folder, and the structured card itself.
 * Missing blueprint fields become explicit empty placeholders.
 */
export function createProfile(input: CreateProfileInput): { data: RecallData; profile: Profile } {
  const data = load();
  const displayName = input.displayName.trim().slice(0, 120) || "New profile";
  const kind: ProfileKind = input.kind === "business" ? "business" : "person";
  const folderId = ensurePath(data, profileFolderPath(kind, displayName), false);
  const profileIcon = kind === "business" ? "building" : "users";
  const folder = data.folders.find((f) => f.id === folderId);
  if (folder) {
    folder.icon = profileIcon;
    if (!folder.description) {
      folder.description =
        kind === "business" ? "Business profile, domains and accounts" : "Person profile and accounts";
    }
  }
  const branch = folder?.parentId ? data.folders.find((f) => f.id === folder.parentId) : undefined;
  if (branch) branch.icon = profileIcon;
  const root = data.folders.find((f) => f.parentId === null && f.name === "Profiles");
  if (root) {
    root.icon = "users";
    if (!root.description) root.description = "People, businesses and the accounts that belong to them";
  }
  const now = nowIso();
  const profile: Profile = {
    id: uid("prf"),
    kind,
    role: kind === "person" ? cleanRole(typeof input.role === "string" ? input.role : undefined) : undefined,
    displayName,
    headline: input.headline?.trim() || undefined,
    avatar: input.avatar,
    folderId,
    fields: buildProfileFields(kind, input.fields ?? [], displayName),
    accounts: (input.accounts ?? []).slice(0, 24).map((a) => makeAccount(a, now)),
    tags: dedupeTags(input.tags ?? []),
    notes: input.notes?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
  data.profiles.push(profile);
  syncProfileNote(data, profile);
  save(data);
  return { data, profile };
}

export interface ProfilePatch {
  displayName?: string;
  legalName?: string;
  headline?: string;
  avatar?: string;
  role?: ProfileRole;
  tags?: string[];
  notes?: string;
}

export function updateProfile(id: string, patch: ProfilePatch): RecallData {
  const data = load();
  const profile = data.profiles.find((p) => p.id === id);
  if (!profile) return data;

  const nextName = patch.displayName?.trim().slice(0, 120);
  if (nextName && nextName !== profile.displayName) {
    // The folder is the profile's home. Renaming the card without renaming the
    // folder would leave two names for one subject, which is exactly the drift
    // this feature exists to prevent.
    const folder = data.folders.find((f) => f.id === profile.folderId);
    if (folder) folder.name = nextName;
    profile.displayName = nextName;
  }
  if (patch.legalName !== undefined) profile.legalName = patch.legalName.trim() || undefined;
  if (patch.headline !== undefined) profile.headline = patch.headline.trim() || undefined;
  if (patch.avatar !== undefined) profile.avatar = patch.avatar || undefined;
  if (patch.role !== undefined) profile.role = cleanRole(patch.role);
  if (patch.tags !== undefined) profile.tags = dedupeTags(patch.tags);
  if (patch.notes !== undefined) profile.notes = patch.notes.trim() || undefined;
  profile.updatedAt = nowIso();
  syncProfileNote(data, profile);
  save(data);
  return data;
}

/** Set a field by label; a new label becomes a new field. */
export function setProfileField(profileId: string, label: string, value: string): RecallData {
  const data = load();
  const profile = data.profiles.find((p) => p.id === profileId);
  if (!profile) return data;
  const cleanLabel = label.trim();
  if (!cleanLabel) return data;
  const existing = profile.fields.find((f) => f.label.toLowerCase() === cleanLabel.toLowerCase());
  if (existing) {
    existing.value = value.trim();
  } else {
    profile.fields.push({
      id: uid("pf"),
      label: cleanLabel,
      value: value.trim(),
      type: "text",
      sensitive: isSensitiveField({ label: cleanLabel, type: "text" }) || undefined,
    });
  }
  profile.updatedAt = nowIso();
  syncProfileNote(data, profile);
  save(data);
  return data;
}

export function removeProfileField(profileId: string, fieldId: string): RecallData {
  const data = load();
  const profile = data.profiles.find((p) => p.id === profileId);
  if (!profile) return data;
  profile.fields = profile.fields.filter((f) => f.id !== fieldId);
  profile.updatedAt = nowIso();
  syncProfileNote(data, profile);
  save(data);
  return data;
}

export function setProfileAvatar(profileId: string, avatar: string): RecallData {
  return updateProfile(profileId, { avatar });
}

export function addProfileAccount(
  profileId: string,
  input: ProfileAccountInput,
): { data: RecallData; account: ProfileAccount } | null {
  const data = load();
  const profile = data.profiles.find((p) => p.id === profileId);
  if (!profile) return null;
  const account = makeAccount(input);
  profile.accounts.push(account);
  profile.updatedAt = nowIso();
  syncProfileNote(data, profile);
  save(data);
  return { data, account };
}

export function updateProfileAccount(
  profileId: string,
  accountId: string,
  patch: Partial<ProfileAccountInput>,
): RecallData {
  const data = load();
  const profile = data.profiles.find((p) => p.id === profileId);
  const account = profile?.accounts.find((a) => a.id === accountId);
  if (!profile || !account) return data;
  if (patch.label !== undefined) account.label = patch.label.trim() || account.label;
  if (patch.provider !== undefined) account.provider = patch.provider.trim() || undefined;
  if (patch.kind !== undefined) account.kind = accountKindFrom(patch.kind);
  if (patch.openedDate !== undefined) account.openedDate = patch.openedDate.trim() || undefined;
  if (patch.renewalDate !== undefined) account.renewalDate = patch.renewalDate.trim() || undefined;
  if (patch.closedDate !== undefined) account.closedDate = patch.closedDate.trim() || undefined;
  if (patch.login !== undefined) account.login = patch.login.trim() || undefined;
  if (patch.password !== undefined) account.password = patch.password || undefined;
  if (patch.url !== undefined) account.url = patch.url.trim() || undefined;
  if (patch.accountNumber !== undefined) account.accountNumber = patch.accountNumber.trim() || undefined;
  if (patch.value !== undefined) account.value = patch.value.trim() || undefined;
  if (patch.currency !== undefined) account.currency = patch.currency.trim() || "USD";
  if (patch.notes !== undefined) account.notes = patch.notes.trim() || undefined;
  if (patch.live !== undefined) account.live = patch.live;
  account.updatedAt = nowIso();
  profile.updatedAt = account.updatedAt;
  syncProfileNote(data, profile);
  save(data);
  return data;
}

export function deleteProfileAccount(profileId: string, accountId: string): RecallData {
  const data = load();
  const profile = data.profiles.find((p) => p.id === profileId);
  if (!profile) return data;
  profile.accounts = profile.accounts.filter((a) => a.id !== accountId);
  profile.updatedAt = nowIso();
  syncProfileNote(data, profile);
  save(data);
  return data;
}

/**
 * Remove the card, its folder-note, and its folder only when nothing else was
 * ever put in it. A folder the user has used for other records is left alone.
 */
export function deleteProfile(id: string): RecallData {
  const data = load();
  const profile = data.profiles.find((p) => p.id === id);
  if (!profile) return data;
  data.profiles = data.profiles.filter((p) => p.id !== id);
  if (profile.itemId) data.items = data.items.filter((it) => it.id !== profile.itemId);
  const folderId = profile.folderId;
  if (folderId) {
    const hasChildren = data.folders.some((f) => f.parentId === folderId);
    const hasItems = data.items.some((it) => it.folderId === folderId);
    if (!hasChildren && !hasItems) data.folders = data.folders.filter((f) => f.id !== folderId);
  }
  save(data);
  return data;
}

/** Re-create the folder + note for a profile whose folder was deleted. */
export function repairProfileFolder(profileId: string): RecallData {
  const data = load();
  const profile = data.profiles.find((p) => p.id === profileId);
  if (!profile) return data;
  profile.folderId = ensurePath(data, profileFolderPath(profile.kind, profile.displayName), false);
  syncProfileNote(data, profile);
  profile.updatedAt = nowIso();
  save(data);
  return data;
}

// ----- agent action execution ---------------------------------------------

function pathLabel(path: string[]): string {
  return path.join(" › ") || "Inbox";
}

/**
 * Apply an agent-proposed action locally. Returns fresh data + a human note.
 * Nothing here runs without the user confirming it in the chat first.
 */
export interface ActionResult {
  data: RecallData;
  note: string;
  /** Set when the action wrote to a store the caller must also re-read. */
  calendarChanged?: boolean;
  photosChanged?: boolean;
}

export function executeAction(action: AgentAction): ActionResult {
  switch (action.type) {
    case "create_folder": {
      const { data } = ensureFolderPath(action.path, false);
      return { data, note: `Created folder ${pathLabel(action.path)}` };
    }

    case "move_item": {
      const { folderId } = ensureFolderPath(action.path, true);
      const data = moveItem(action.itemId, folderId);
      const it = data.items.find((x) => x.id === action.itemId);
      return { data, note: `Moved “${it?.title ?? "item"}” to ${pathLabel(action.path)}` };
    }

    case "move_items": {
      const { folderId } = ensureFolderPath(action.path, true);
      let data = load();
      let moved = 0;
      for (const id of action.itemIds) {
        if (data.items.some((x) => x.id === id)) {
          data = moveItem(id, folderId);
          moved++;
        }
      }
      return { data, note: `Moved ${moved} ${moved === 1 ? "item" : "items"} to ${pathLabel(action.path)}` };
    }

    case "add_tags": {
      const data = load();
      const it = data.items.find((x) => x.id === action.itemId);
      if (!it) return { data, note: "Item not found" };
      const next = setItemTags(action.itemId, [...it.tags, ...action.tags]);
      return { data: next, note: `Tagged “${it.title}” with ${action.tags.join(", ")}` };
    }

    case "remove_tags": {
      const data = load();
      const it = data.items.find((x) => x.id === action.itemId);
      if (!it) return { data, note: "Item not found" };
      const drop = action.tags.map((x) => x.toLowerCase());
      const next = setItemTags(
        action.itemId,
        it.tags.filter((t) => !drop.includes(t.toLowerCase())),
      );
      return { data: next, note: `Removed ${action.tags.join(", ")} from “${it.title}”` };
    }

    case "create_note": {
      const { folderId } = ensureFolderPath(action.path, true);
      const { data, item } = createItem({
        title: action.title,
        body: action.body,
        summary: action.body.slice(0, 160),
        kind: "note",
        source: "manual",
        folderId,
        tags: action.tags,
      });
      return { data, note: `Created note “${item.title}”` };
    }

    case "rename_item": {
      const data = updateItem(action.itemId, { title: action.title.trim() || "Untitled" });
      return { data, note: `Renamed to “${action.title}”` };
    }

    case "edit_note": {
      const before = load().items.find((x) => x.id === action.itemId);
      if (!before) return { data: load(), note: "Item not found" };
      const data = updateItem(action.itemId, { body: action.body });
      return { data, note: `Rewrote the body of “${before.title}”` };
    }

    case "rename_folder": {
      const data = renameFolder(action.folderId, action.name);
      return { data, note: `Renamed folder to “${action.name}”` };
    }

    case "move_folder": {
      const target = action.path.length ? ensureFolderPath(action.path, true).folderId : null;
      const data = moveFolder(action.folderId, target);
      const f = data.folders.find((x) => x.id === action.folderId);
      return { data, note: `Moved folder “${f?.name ?? ""}” to ${pathLabel(action.path)}` };
    }

    case "merge_folders": {
      const source = load().folders.find((f) => f.id === action.sourceId);
      const target = action.targetPath.length
        ? ensureFolderPath(action.targetPath, true).folderId
        : null;
      const data = mergeFolders(action.sourceId, target);
      return {
        data,
        note: `Merged “${source?.name ?? "folder"}” into ${pathLabel(action.targetPath)}`,
      };
    }

    case "delete_item": {
      const it = load().items.find((x) => x.id === action.itemId);
      const data = deleteItem(action.itemId);
      return { data, note: `Deleted “${it?.title ?? "item"}”` };
    }

    case "delete_folder": {
      const f = load().folders.find((x) => x.id === action.folderId);
      const data = deleteFolder(action.folderId);
      return { data, note: `Deleted folder “${f?.name ?? ""}” and everything inside it` };
    }

    case "create_event": {
      const { event } = calendar.createEvent({
        title: action.title,
        date: action.date,
        time: action.time ?? null,
        endTime: action.endTime ?? null,
        location: action.location,
        notes: action.notes,
        reminders: action.reminders,
        source: "agent",
      });
      return { data: load(), note: `Added “${event.title}” to the calendar`, calendarChanged: true };
    }

    case "update_event": {
      const before = calendar.getEvents().find((e) => e.id === action.eventId);
      if (!before) return { data: load(), note: "That event no longer exists" };
      calendar.updateEvent(action.eventId, {
        title: action.title,
        date: action.date,
        time: action.time,
        location: action.location,
        notes: action.notes,
        reminders: action.reminders,
      });
      return { data: load(), note: `Updated “${before.title}”`, calendarChanged: true };
    }

    case "delete_event": {
      const before = calendar.getEvents().find((e) => e.id === action.eventId);
      calendar.deleteEvent(action.eventId);
      return {
        data: load(),
        note: `Removed “${before?.title ?? "event"}” from the calendar`,
        calendarChanged: true,
      };
    }

    case "add_person": {
      const roles = ["self", "partner", "child", "relative", "friend", "other"] as const;
      const role = (roles as readonly string[]).includes(action.role)
        ? (action.role as (typeof roles)[number])
        : "other";
      createPerson({ name: action.name, role });
      return {
        data: load(),
        // Said plainly, because a person with no reference faces cannot be
        // recognised yet and silently doing nothing would look like a bug.
        note: `Added ${action.name} — add a few reference photos so I can recognise them`,
        photosChanged: true,
      };
    }

    case "create_profile": {
      const { data, profile } = createProfile({
        kind: action.kind,
        displayName: action.displayName,
        role: action.role,
        fields: action.fields,
        accounts: action.accounts,
        tags: action.tags,
      });
      return {
        data,
        note: `Created ${profile.displayName}'s ${profile.kind} profile — ${profile.fields.length} fields, ${profile.accounts.length} account${profile.accounts.length === 1 ? "" : "s"}`,
      };
    }

    case "update_profile_field": {
      const before = load().profiles.find((p) => p.id === action.profileId);
      const data = setProfileField(action.profileId, action.label, action.value);
      return {
        data,
        note: before
          ? `Updated ${before.displayName} — ${action.label}`
          : "Profile not found",
      };
    }

    case "add_profile_account": {
      const before = load().profiles.find((p) => p.id === action.profileId);
      const result = addProfileAccount(action.profileId, {
        label: action.label,
        provider: action.provider,
        kind: action.kind,
        openedDate: action.openedDate,
        renewalDate: action.renewalDate,
        login: action.login,
        value: action.value,
        currency: action.currency,
        url: action.url,
        notes: action.notes,
      });
      if (!result) return { data: load(), note: "Profile not found" };
      return {
        data: result.data,
        note: `Added ${result.account.label} to ${before?.displayName ?? "the profile"}`,
      };
    }

    case "update_profile_account": {
      const before = load().profiles.find((p) => p.id === action.profileId);
      const account = before?.accounts.find((a) => a.id === action.accountId);
      const data = updateProfileAccount(action.profileId, action.accountId, action.patch);
      return {
        data,
        note: account ? `Updated ${account.label}` : "Account not found",
      };
    }

    case "close_profile_account": {
      const before = load().profiles.find((p) => p.id === action.profileId);
      const account = before?.accounts.find((a) => a.id === action.accountId);
      const data = updateProfileAccount(action.profileId, action.accountId, { closedDate: action.closedDate });
      return {
        data,
        note: account
          ? `Closed ${account.label} — ended ${action.closedDate}`
          : "Account not found",
      };
    }

    case "delete_profile": {
      const before = load().profiles.find((p) => p.id === action.profileId);
      const data = deleteProfile(action.profileId);
      return { data, note: `Deleted ${before?.displayName ?? "the"} profile` };
    }

    default:
      return { data: load(), note: "Unknown action" };
  }
}
