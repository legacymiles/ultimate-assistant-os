import "server-only";

// The sample preview's Drive. Real state changes on local disk: resumable
// offsets, a quota, checksums, a bin, files going missing. No Google.
// It refuses to run once real accounts are configured.

import { createHash, randomUUID } from "node:crypto";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { sampleMode } from "../repo";
import { DriveError, type DriveApi, type DriveFile, type UploadStatus } from "./types";

export const FAKE_UPLOAD_PATH = "/api/images-videos/drive/fake-upload/";
const DEFAULT_LIMIT = 15 * 1024 ** 3;

interface FakeFile extends Omit<DriveFile, "parents"> { account: string; parent: string | null; folderKey?: string; blob: boolean; mime: string; /** A seeded file: which sample picture stands in for its bytes. */ picture?: string }
interface State {
  accounts: Record<string, { email: string; limit: number; used: number; signedOut?: boolean }>;
  files: Record<string, FakeFile>;
  uploads: Record<string, { account: string; name: string; mime: string; bytes: number; parent: string; offset: number; fileId?: string; expired?: boolean }>;
}

const root = () => path.join(process.env.IMAGES_VIDEOS_DATA_DIR || process.env.RECALL_DATA_DIR || path.join(process.cwd(), ".data"), "fake-drive");
const blobPath = (id: string) => path.join(root(), id.replace(/[^a-z0-9-]/gi, ""));
const G = globalThis as unknown as { __ivFake?: { dir: string; state: State }; __ivFakeLock?: Promise<unknown> };

function guard() {
  if (!sampleMode()) throw new Error("The pretend Drive is switched off once real accounts are connected.");
}

/** A fresh pretend Drive already holds what the sample shoebox says it does. */
async function seeded(): Promise<State> {
  const state: State = { accounts: {}, files: {}, uploads: {} };
  const { seedDb } = await import("../../seed");
  const db = seedDb();
  const drives = new Map((db.media_drives ?? []).map((d) => [d.id, d]));
  const folder = (account: string, id: string, name: string, parent: string | null, folderKey?: string) => {
    state.files[id] ??= { id, account, name, mime: "folder", parent, folderKey, size: 0, sha256: null, md5: null, trashed: false, blob: false };
  };
  for (const d of drives.values()) {
    state.accounts[d.google_sub] = { email: d.email, limit: d.limit_bytes ?? DEFAULT_LIMIT, used: d.used_bytes ?? 0 };
    if (d.root_folder_id) folder(d.google_sub, d.root_folder_id, "Shoebox", null, `root:${d.user_id}`);
  }
  for (const l of db.media_locations ?? []) {
    const d = drives.get(l.drive_id);
    if (!d) continue;
    folder(d.google_sub, l.folder_id, l.folder_path.split("/").pop()!, d.root_folder_id);
    state.files[l.drive_file_id] = {
      id: l.drive_file_id, account: d.google_sub, name: l.drive_file_id, mime: "image/jpeg", parent: l.folder_id, size: l.bytes, sha256: l.sha256, md5: l.md5,
      trashed: false, blob: false, picture: l.drive_file_id.replace(/^sample-/, "").replace(/[^\w-]/g, ""),
    };
  }
  return state;
}

/** One change at a time, read from and written back to disk. */
async function withState<T>(work: (s: State) => Promise<T> | T): Promise<T> {
  guard();
  const run = (G.__ivFakeLock ?? Promise.resolve()).catch(() => { /* its own caller got the error */ }).then(async () => {
    const dir = root();
    if (G.__ivFake?.dir !== dir) {
      const raw = await fs.readFile(path.join(dir, "state.json"), "utf8").catch((e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return null; throw e; });
      G.__ivFake = { dir, state: raw ? JSON.parse(raw) : await seeded() };
    }
    const out = await work(G.__ivFake.state);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, "state.json"), JSON.stringify(G.__ivFake.state));
    return out;
  });
  G.__ivFakeLock = run;
  return run;
}

const account = (s: State, token: string) => {
  const key = token.replace(/^(access|refresh):/, "");
  const a = (s.accounts[key] ??= { email: `${key}@sample.invalid`, limit: DEFAULT_LIMIT, used: 0 });
  if (a.signedOut) throw new DriveError("needs_signin", "Google asks you to sign in to this Drive again.");
  return { key, a };
};
const mine = (s: State, token: string, id: string) => {
  const f = s.files[id];
  return f && f.account === account(s, token).key ? f : null;
};
const plain = (f: FakeFile): DriveFile => ({ id: f.id, name: f.name, size: f.size, sha256: f.sha256, md5: f.md5, trashed: f.trashed, parents: f.parent ? [f.parent] : [] });

async function checksums(file: string) {
  const sha = createHash("sha256"), md5 = createHash("md5");
  for await (const c of createReadStream(file)) { sha.update(c as Buffer); md5.update(c as Buffer); }
  return { sha256: sha.digest("hex"), md5: md5.digest("hex") };
}

async function receive(sid: string, piece: Uint8Array | null, start: number, total: number): Promise<UploadStatus> {
  return withState(async (s) => {
    const u = s.uploads[sid];
    if (!u || u.expired) return { state: "gone" };
    if (u.fileId) return { state: "done", file: plain(s.files[u.fileId]) };
    const { a } = account(s, u.account);
    if (total !== u.bytes) throw new DriveError("refused", "The size does not match what was promised.");
    if (piece) {
      // A gap is not accepted: the sender is told where to carry on from.
      if (start !== u.offset) return { state: "open", offset: u.offset };
      if (a.used + u.offset + piece.length > a.limit) throw new DriveError("full", "That Drive is full.");
      await fs.mkdir(root(), { recursive: true });
      await fs.appendFile(blobPath(sid), piece);
      u.offset += piece.length;
    }
    if (u.offset < u.bytes) return { state: "open", offset: u.offset };
    const sums = await checksums(blobPath(sid));
    u.fileId = sid;
    a.used += u.bytes;
    s.files[sid] = { id: sid, account: u.account, name: u.name, mime: u.mime, parent: u.parent, size: u.bytes, trashed: false, blob: true, ...sums };
    return { state: "done", file: plain(s.files[sid]) };
  });
}

const sidOf = (url: string) => url.slice(url.lastIndexOf("/") + 1);

export const fakeDrive: DriveApi = {
  authUrl: ({ redirectUri, state }) => `${redirectUri}?${new URLSearchParams({ code: "sample", state })}`,
  async exchangeCode() {
    return withState((s) => {
      // A signed-out sample Drive is the one being reconnected; otherwise a new one.
      const out = Object.entries(s.accounts).find(([, a]) => a.signedOut);
      const sub = out?.[0] ?? `sample-${Object.keys(s.accounts).length + 1}`;
      const a = (s.accounts[sub] ??= { email: `${sub}@sample.invalid`, limit: DEFAULT_LIMIT, used: 0 });
      a.signedOut = false;
      return { refreshToken: `refresh:${sub}`, accessToken: `access:${sub}`, expiresIn: 3600, scopes: ["openid", "email", "https://www.googleapis.com/auth/drive.file"], sub, email: a.email };
    });
  },
  refresh: (t) => withState((s) => ({ accessToken: `access:${account(s, t).key}`, expiresIn: 3600 })),
  revoke: async () => true,
  quota: (t) => withState((s) => {
    const { key, a } = account(s, t);
    const trash = Object.values(s.files).filter((f) => f.account === key && f.trashed).reduce((n, f) => n + f.size, 0);
    return { limit: a.limit, used: a.used, trash };
  }),
  findFolder: (t, key) => withState((s) => {
    const who = account(s, t).key;
    return Object.values(s.files).find((f) => f.account === who && f.folderKey === key && !f.trashed)?.id ?? null;
  }),
  createFolder: (t, name, parent, key) => withState((s) => {
    const id = randomUUID();
    s.files[id] = { id, account: account(s, t).key, name, mime: "folder", parent, folderKey: key, size: 0, sha256: null, md5: null, trashed: false, blob: false };
    return id;
  }),
  startUpload: (t, file) => withState((s) => {
    const { key, a } = account(s, t);
    if (a.used + file.bytes > a.limit) throw new DriveError("full", "That Drive is full.");
    const sid = randomUUID();
    s.uploads[sid] = { account: key, name: file.name, mime: file.mime, bytes: file.bytes, parent: file.parent, offset: 0 };
    return FAKE_UPLOAD_PATH + sid;
  }),
  uploadStatus: (url, total) => receive(sidOf(url), null, 0, total),
  putPiece: (url, piece, start, total) => receive(sidOf(url), piece, start, total),
  get: (t, id) => withState((s) => { const f = mine(s, t, id); return f ? plain(f) : null; }),
  setTrashed: (t, id, trashed) => withState((s) => {
    const f = mine(s, t, id);
    if (!f) throw new DriveError("not_found", "Drive doesn't have that file.");
    f.trashed = trashed;
  }),
  async media(t, id, range) {
    const f = await withState((s) => mine(s, t, id));
    // Seeded files have no bytes of their own: their sample picture stands in (so a seeded video does not play).
    const stored = f?.blob ? blobPath(id) : f?.picture ? path.join(process.cwd(), "public", "images-videos", "sample", `${f.picture}.jpg`) : null;
    if (!f || !stored) throw new DriveError("not_found", "Drive doesn't have that file.");
    const size = f.blob ? f.size : (await fs.stat(stored).catch(() => { throw new DriveError("not_found", "That sample picture is not there."); })).size;
    const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
    let from = 0, to = size - 1, status = 200;
    if (m && (m[1] || m[2])) {
      from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      status = 206;
      if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    }
    const body = Readable.toWeb(createReadStream(stored, { start: from, end: to })) as ReadableStream;
    const headers: Record<string, string> = { "content-length": String(to - from + 1), "accept-ranges": "bytes" };
    if (status === 206) headers["content-range"] = `bytes ${from}-${to}/${size}`;
    return new Response(body, { status, headers });
  },
};

// ----- levers for tests and the preview ---------------------------------------

export const fakeControls = {
  setQuota: (sub: string, limit: number, used = 0) => withState((s) => { s.accounts[sub] = { ...s.accounts[sub], email: s.accounts[sub]?.email ?? `${sub}@sample.invalid`, limit, used }; }),
  signOut: (sub: string, out = true) => withState((s) => { if (s.accounts[sub]) s.accounts[sub].signedOut = out; }),
  lose: (fileId: string) => withState((s) => { delete s.files[fileId]; }),
  corrupt: (fileId: string) => withState((s) => { if (s.files[fileId]) s.files[fileId].sha256 = "0".repeat(64); }),
  expire: (url: string) => withState((s) => { const u = s.uploads[sidOf(url)]; if (u) u.expired = true; }),
};
