// Shared by the Drive tests: the uploader engine talking to the real route
// handlers in sample mode.

import { GET as uploadsGet, POST as uploadsPost } from "@/app/api/images-videos/uploads/route";
import { DELETE as oneDelete, GET as oneGet, POST as onePost } from "@/app/api/images-videos/uploads/[id]/route";
import { PUT as fakePut } from "@/app/api/images-videos/drive/fake-upload/[sid]/route";
import { memoryStore, type UploadStore } from "../../upload/store";
import { hashBlob } from "../../upload/sha256";
import { createUploader } from "../../upload/uploader";
import { SAMPLE_USER } from "../access";

export const ORIGIN = "http://app.test";

async function call<T>(method: string, p: string, body?: unknown): Promise<T> {
  const req = new Request(`${ORIGIN}/api/images-videos/${p}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { origin: ORIGIN } });
  const one = /^uploads\/([^?]+)/.exec(p);
  const ctx = { params: Promise.resolve(one ? { id: one[1] } : {}) };
  const handler = one ? { GET: oneGet, POST: onePost, DELETE: oneDelete }[method]! : { GET: uploadsGet, POST: uploadsPost }[method]!;
  const res = await (handler as (r: Request, c: unknown) => Promise<Response>)(req, ctx);
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { code: data.code, status: res.status, button: data.button });
  return data as T;
}
export const api = {
  get: <T>(p: string) => call<T>("GET", p),
  post: <T>(p: string, b?: unknown) => call<T>("POST", p, b ?? {}),
  del: <T>(p: string) => call<T>("DELETE", p),
};

/** A browser resolves the sample upload address against the page; here its route is called. */
const browserFetch: typeof fetch = async (url, init) => {
  if (!String(url).startsWith("/")) return fetch(url, init);
  return fakePut(new Request(ORIGIN + url, init), { params: Promise.resolve({ sid: String(url).split("/").pop()! }) });
};

export function testUploader(store: UploadStore = memoryStore(), doFetch: typeof fetch = browserFetch) {
  const reported: unknown[] = [];
  const u = createUploader({ api, store, fetch: doFetch, hash: hashBlob, sleep: async () => {}, report: (e) => reported.push(e) });
  return { u, store, reported };
}

export const fileRow = (over: Record<string, unknown>) => ({
  user_id: SAMPLE_USER, created_at: new Date().toISOString(), kind: "video", mime: "video/mp4", name: "clip.mp4", bytes: 10, sha256: null, width: null, height: null,
  duration_ms: null, taken_at: null, taken_at_source: "file", place: null, source: "upload", room_id: null, uploaded_by: null, approved_at: new Date().toISOString(),
  device_ref: null, phone_state: "unknown", phash: null, sharpness: null, duplicate_of: null, extra_decision: null, legacy_item_id: null, trashed_at: null, ...over,
});
export const driveRow = (over: Record<string, unknown>) => ({
  user_id: SAMPLE_USER, created_at: new Date().toISOString(), label: null, scopes: "drive.file", root_folder_id: null, limit_bytes: null, used_bytes: 0,
  trash_bytes: 0, measured_at: null, state: "ready", last_error: null, ...over,
});
