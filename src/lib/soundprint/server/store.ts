// ---------------------------------------------------------------------------
// Soundprint's one door to persistence.
//
// Each Soundprint is its own server document (`soundprint:<owner>:<id>`) and
// each account has one index of summaries (`soundprint-index:<owner>`) the
// library draws from — so opening the library never reads every conversation,
// and one long chat never makes another Soundprint slow to save. No migration:
// server_docs is RLS-on with no policy, so only these routes, which check the
// caller first, can read a row.
//
// The songs themselves are bytes, not JSON. They go to the private
// `soundprint-audio` bucket under the owner's id, never into a document.
//
// The rule that matters most lives in `putWorking`: a write from the browser
// can change the WORKING copy — the sources, the chat, the spec being edited —
// and never a saved version. Versions are only ever appended, by `saveVersion`,
// when the person presses Save. A chat turn cannot overwrite a Soundprint they
// already saved.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";
import { deleteDoc, readDoc, readDocStrict, writeDoc } from "@/lib/server/docStore";
import { deleteBlob, ensureBucket } from "@/lib/server/blobStore";
import { reportServer } from "@/lib/site-errors/store";
import { coerceSpec, namesFromFiles, saveVersion, summaryOf } from "../spec";
import type { ChatTurn, Moment, ParentPrint, SoundprintRecord, SoundprintSummary, SoundSource } from "../types";

export const BUCKET = "soundprint-audio";
export const DIR = path.join(process.cwd(), ".data", "soundprint");

/** One song file. Long enough for a full mix as WAV; anything larger is a video or an album. */
export const MAX_AUDIO_BYTES = 60 * 1024 * 1024;
export const MAX_SOURCES = 6;
const MAX_CHAT = 400;
const MAX_RECORD_CHARS = 1_800_000;

// "." not ":" — the local fallback writes these as file names, and Windows refuses ":".
const indexName = (owner: string) => `soundprint-index.${owner}.json`;
const recordName = (owner: string, id: string) => `soundprint.${owner}.${id}.json`;

export class StoreError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function newId(prefix = "sp"): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const SAFE_ID = /^[a-z]{2,3}_[a-z0-9]{6,24}$/;
export function validId(id: unknown): id is string {
  return typeof id === "string" && SAFE_ID.test(id);
}

export function audioKey(owner: string, recordId: string, sourceId: string, ext: string): string {
  const e = ext.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  return `${owner.replace(/[^a-zA-Z0-9-]/g, "")}/${recordId}/${sourceId}.${e}`;
}

/** A key belongs to an owner only when it sits under their folder. */
export function ownsKey(owner: string, key: string): boolean {
  return key.startsWith(`${owner.replace(/[^a-zA-Z0-9-]/g, "")}/`) && !key.includes("..");
}

// ----- the index ----------------------------------------------------------------

export async function listSummaries(owner: string): Promise<SoundprintSummary[]> {
  const doc = await readDoc<{ items: SoundprintSummary[] }>(indexName(owner), DIR);
  return (doc?.items ?? []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function writeSummary(owner: string, rec: SoundprintRecord | null, removeId?: string): Promise<void> {
  // Strict: a failed read treated as "empty" and written back would wipe the
  // whole library from the index.
  const doc = (await readDocStrict<{ items: SoundprintSummary[] }>(indexName(owner), DIR)) ?? { items: [] };
  const id = rec?.id ?? removeId;
  const items = doc.items.filter((s) => s.id !== id);
  if (rec) items.unshift(summaryOf(rec));
  if (!(await writeDoc(indexName(owner), DIR, { items }))) throw new StoreError(503, "The library index couldn't be saved. Your Soundprint is safe; try again.");
}

// ----- records ------------------------------------------------------------------

export async function getRecord(owner: string, id: string): Promise<SoundprintRecord | null> {
  if (!validId(id)) return null;
  const rec = await readDocStrict<SoundprintRecord>(recordName(owner, id), DIR);
  // The document name already scopes it to the owner; this is the second lock.
  return rec && rec.ownerId === owner ? rec : null;
}

async function writeRecord(rec: SoundprintRecord): Promise<SoundprintRecord> {
  const text = JSON.stringify(rec);
  if (text.length > MAX_RECORD_CHARS) {
    throw new StoreError(413, "This Soundprint has grown too large to save — start a new one from it with Duplicate.");
  }
  if (!(await writeDoc(recordName(rec.ownerId, rec.id), DIR, rec))) {
    throw new StoreError(503, "The Soundprint couldn't be saved — the database didn't answer. Nothing was lost on this screen; try again.");
  }
  await writeSummary(rec.ownerId, rec);
  return rec;
}

export async function createRecord(owner: string, parents: ParentPrint[] = []): Promise<SoundprintRecord> {
  const at = new Date().toISOString();
  return writeRecord({
    id: newId(),
    ownerId: owner,
    status: "draft",
    createdAt: at,
    updatedAt: at,
    sources: [],
    parents,
    spec: null,
    chat: [],
    versions: [],
  });
}

// ----- cleaning what the browser sends --------------------------------------------

const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanMoment(v: unknown): Moment | null {
  if (!v || typeof v !== "object") return null;
  const m = v as Record<string, unknown>;
  const kinds = ["section", "drop", "vocal-in", "silence", "peak", "build", "heard"];
  if (!kinds.includes(String(m.kind))) return null;
  return {
    id: s(m.id, 40) || newId("mo"),
    atSec: num(m.atSec),
    ...(m.endSec !== undefined ? { endSec: num(m.endSec) } : {}),
    label: s(m.label, 120),
    kind: m.kind as Moment["kind"],
    ...(m.detail ? { detail: s(m.detail, 400) } : {}),
    evidence: m.evidence === "heard" ? "heard" : "measured",
    confidence: Math.max(0, Math.min(1, num(m.confidence, 0.5))),
  };
}

function cleanSource(owner: string, recordId: string, v: unknown): SoundSource | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!validId(o.id)) return null;
  const key = s(o.audioKey, 200);
  return {
    id: o.id,
    name: s(o.name, 80) || "Untitled song",
    fileName: s(o.fileName, 200),
    mime: s(o.mime, 80),
    bytes: num(o.bytes),
    durationSec: num(o.durationSec),
    // A key outside this owner's folder is somebody else's song — refuse it rather than store a pointer to it.
    // (A duplicate keeps the original's key, so the record id in the path may be another of theirs.)
    ...(key && ownsKey(owner, key) ? { audioKey: key } : {}),
    peaks: (Array.isArray(o.peaks) ? o.peaks : []).slice(0, 800).map((p) => Math.round(Math.max(0, Math.min(1, num(p))) * 1000) / 1000),
    measured: o.measured && typeof o.measured === "object" ? (o.measured as SoundSource["measured"]) : null,
    hearing: o.hearing && typeof o.hearing === "object" ? (o.hearing as SoundSource["hearing"]) : null,
    relistens: (Array.isArray(o.relistens) ? o.relistens : []).slice(-12) as SoundSource["relistens"],
    moments: (Array.isArray(o.moments) ? o.moments : []).map(cleanMoment).filter((m): m is Moment => !!m).slice(0, 60),
    notes: (Array.isArray(o.notes) ? o.notes : []).map((n) => s(n, 300)).filter(Boolean).slice(0, 8),
    addedAt: s(o.addedAt, 40) || new Date().toISOString(),
  };
}

function cleanTurn(v: unknown): ChatTurn | null {
  if (!v || typeof v !== "object") return null;
  const t = v as Record<string, unknown>;
  const text = s(t.text, 8000);
  if (!text || (t.role !== "user" && t.role !== "jarvis")) return null;
  return {
    id: s(t.id, 40) || newId("ct"),
    role: t.role,
    text,
    at: s(t.at, 40),
    ...(t.brain ? { brain: s(t.brain, 20) } : {}),
    ...(t.note ? { note: s(t.note, 400) } : {}),
    ...(Array.isArray(t.changed) ? { changed: t.changed.map((c) => s(c, 30)).slice(0, 20) } : {}),
    ...(Array.isArray(t.suggestions) ? { suggestions: t.suggestions.map((c) => s(c, 300)).slice(0, 4) } : {}),
    ...(t.moment && typeof t.moment === "object" ? { moment: t.moment as ChatTurn["moment"] } : {}),
    ...(t.listened && typeof t.listened === "object" ? { listened: t.listened as ChatTurn["listened"] } : {}),
  };
}

export interface WorkingPatch {
  sources?: unknown[];
  spec?: unknown;
  chat?: unknown[];
}

/**
 * Save the working copy. Never touches `versions` or `status` — that is what
 * makes "a chat edit cannot overwrite a saved Soundprint" true by
 * construction.
 */
export async function putWorking(owner: string, id: string, patch: WorkingPatch): Promise<SoundprintRecord> {
  const rec = await getRecord(owner, id);
  if (!rec) throw new StoreError(404, "That Soundprint isn't in your library any more.");
  const sources = Array.isArray(patch.sources)
    ? patch.sources.map((x) => cleanSource(owner, id, x)).filter((x): x is SoundSource => !!x).slice(0, MAX_SOURCES)
    : rec.sources;
  const names = namesFromFiles(sources.map((x) => x.fileName));
  const spec = patch.spec === undefined ? rec.spec : patch.spec === null ? null : coerceSpec(patch.spec, { names }, rec.spec ?? undefined);
  const chat = Array.isArray(patch.chat) ? patch.chat.map(cleanTurn).filter((x): x is ChatTurn => !!x).slice(-MAX_CHAT) : rec.chat;
  return writeRecord({ ...rec, sources, spec, chat, updatedAt: new Date().toISOString() });
}

export async function saveRecordVersion(owner: string, id: string, note: string): Promise<SoundprintRecord> {
  const rec = await getRecord(owner, id);
  if (!rec) throw new StoreError(404, "That Soundprint isn't in your library any more.");
  try {
    return await writeRecord(saveVersion(rec, note, new Date().toISOString()));
  } catch (e) {
    if (e instanceof StoreError) throw e;
    throw new StoreError(400, (e as Error).message);
  }
}

/** Put an old version back as the working copy. Saved versions stay as they were. */
export async function restoreRecordVersion(owner: string, id: string, version: number): Promise<SoundprintRecord> {
  const rec = await getRecord(owner, id);
  if (!rec) throw new StoreError(404, "That Soundprint isn't in your library any more.");
  const v = rec.versions.find((x) => x.version === version);
  if (!v) throw new StoreError(404, `There is no version ${version}.`);
  return writeRecord({ ...rec, spec: v.spec, updatedAt: new Date().toISOString() });
}

export async function renameRecord(owner: string, id: string, name: string): Promise<SoundprintRecord> {
  const rec = await getRecord(owner, id);
  if (!rec) throw new StoreError(404, "That Soundprint isn't in your library any more.");
  if (!rec.spec) throw new StoreError(400, "Analyse a song before naming its Soundprint.");
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 60);
  if (!clean) throw new StoreError(400, "A Soundprint needs a name.");
  // A name is a label, not content: it changes on every saved version too, so Create Music
  // shows the new name. Nothing else in a saved version is touched.
  return writeRecord({
    ...rec,
    spec: { ...rec.spec, name: clean },
    versions: rec.versions.map((v) => ({ ...v, spec: { ...v.spec, name: clean } })),
    updatedAt: new Date().toISOString(),
  });
}

/** A copy that starts as a draft with the same sources (same audio — never re-uploaded), chat and working spec. */
export async function duplicateRecord(owner: string, id: string): Promise<SoundprintRecord> {
  const rec = await getRecord(owner, id);
  if (!rec) throw new StoreError(404, "That Soundprint isn't in your library any more.");
  const at = new Date().toISOString();
  return writeRecord({
    ...rec,
    id: newId(),
    status: "draft",
    createdAt: at,
    updatedAt: at,
    spec: rec.spec ? { ...rec.spec, name: `${rec.spec.name} (copy)`.slice(0, 60) } : null,
    // A copy of a saved Soundprint is ready to use: its latest saved version becomes the copy's version 1.
    ...(() => {
      const last = rec.versions[rec.versions.length - 1];
      if (!last) return { versions: [] };
      const spec = { ...last.spec, name: `${last.spec.name} (copy)`.slice(0, 60) };
      return { status: "saved" as const, versions: [{ ...last, version: 1, savedAt: at, note: `Copied from ${last.spec.name} v${last.version}`.slice(0, 120), spec }] };
    })(),
  });
}

/** Snapshot saved Soundprints at their latest saved version, to combine into a new draft. */
export async function parentsFor(owner: string, ids: string[]): Promise<ParentPrint[]> {
  const out: ParentPrint[] = [];
  for (const id of ids.slice(0, 4)) {
    const rec = await getRecord(owner, id);
    const last = rec?.versions[rec.versions.length - 1];
    if (!rec || !last) throw new StoreError(400, "Only saved Soundprints can be combined — save it first.");
    out.push({ id: rec.id, name: last.spec.name, version: last.version, spec: last.spec });
  }
  return out;
}

export async function deleteRecord(owner: string, id: string): Promise<void> {
  const rec = await getRecord(owner, id);
  if (!rec) return;
  // A duplicate points at the same audio; only remove a file no other Soundprint of theirs still uses.
  const others = (await listSummaries(owner)).filter((x) => x.id !== id);
  const stillUsed = new Set<string>();
  let unsure = false;
  for (const o of others) {
    try {
      const r = await getRecord(owner, o.id);
      for (const src of r?.sources ?? []) if (src.audioKey) stillUsed.add(src.audioKey);
    } catch (err) {
      // Can't tell whether that one still plays this audio: keep the files rather than break it.
      unsure = true;
      await reportServer(err, "soundprint/delete check");
    }
  }
  if (!unsure) for (const src of rec.sources) if (src.audioKey && !stillUsed.has(src.audioKey)) await deleteBlob(BUCKET, src.audioKey, path.join(DIR, "audio"));
  if (!(await deleteDoc(recordName(owner, id), DIR))) throw new StoreError(503, "The Soundprint couldn't be deleted — try again.");
  await writeSummary(owner, null, id);
}

export function prepareBucket(): Promise<boolean> {
  return ensureBucket(BUCKET);
}
