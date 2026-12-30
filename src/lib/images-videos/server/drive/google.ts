// Google Drive over plain fetch, so it runs on Cloudflare Workers.
// Nothing here logs: tokens and upload links never reach an error message.

import { DriveError, type DriveApi, type DriveFile, type UploadStatus } from "./types";

export const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/drive.file"];
export const DRIVE_SCOPE = SCOPES[2];
const FOLDER = "application/vnd.google-apps.folder";
const FIELDS = "id,name,size,sha256Checksum,md5Checksum,trashed,parents";

export interface GoogleOptions {
  clientId: () => string;
  clientSecret: () => string;
  authBase?: string;
  tokenUrl?: string;
  revokeUrl?: string;
  apiBase?: string;
  uploadBase?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- Google's JSON */
const toFile = (j: any): DriveFile => ({
  id: String(j.id),
  name: String(j.name ?? ""),
  size: Number(j.size ?? 0),
  sha256: j.sha256Checksum ?? null,
  md5: j.md5Checksum ?? null,
  trashed: Boolean(j.trashed),
  parents: Array.isArray(j.parents) ? j.parents.map(String) : [],
});

async function problem(res: Response): Promise<DriveError> {
  const body = (await res.json().catch(() => null /* no JSON in the answer: the status below decides */)) as any;
  const reason: string = body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? (typeof body?.error === "string" ? body.error : "");
  if (res.status === 401 || reason === "invalid_grant") return new DriveError("needs_signin", "Google asks you to sign in to this Drive again.");
  if (/storageQuota|teamDriveFileLimit/i.test(reason)) return new DriveError("full", "That Drive is full.");
  if (res.status === 404) return new DriveError("not_found", "Drive doesn't have that file.");
  if (res.status === 429 || /rateLimit|userRateLimit/i.test(reason)) return new DriveError("rate", "Google asked us to slow down.");
  if (res.status >= 500) return new DriveError("unreachable", `Google Drive is having trouble (${res.status}).`);
  return new DriveError("refused", `Google Drive said no (${res.status}${reason ? `, ${reason}` : ""}).`);
}

export function createGoogle(o: GoogleOptions): DriveApi {
  const api = o.apiBase ?? "https://www.googleapis.com/drive/v3";
  const up = o.uploadBase ?? "https://www.googleapis.com/upload/drive/v3";
  const tokenUrl = o.tokenUrl ?? "https://oauth2.googleapis.com/token";
  const doFetch: typeof fetch = o.fetch ?? ((...a) => fetch(...a));
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const timeout = o.timeoutMs ?? 30_000;

  /** One request, retried with backoff while Google is busy or the line drops. */
  async function send(url: string, init: RequestInit, tries = 4): Promise<Response> {
    for (let i = 1; ; i++) {
      let res: Response | null = null;
      try {
        res = await doFetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(timeout) });
      } catch {
        if (i >= tries) throw new DriveError("unreachable", "We couldn't reach Google Drive.");
      }
      if (res && res.status !== 429 && res.status < 500) return res;
      if (res && i >= tries) throw await problem(res);
      await sleep(400 * 2 ** (i - 1) + Math.random() * 200);
    }
  }

  async function json(token: string, url: string, init: RequestInit = {}, tries?: number): Promise<any> {
    const res = await send(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } }, tries);
    if (!res.ok) throw await problem(res);
    return res.json();
  }

  const form = (body: Record<string, string>): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });

  async function status(res: Response): Promise<UploadStatus> {
    if (res.status === 200 || res.status === 201) return { state: "done", file: toFile(await res.json()) };
    if (res.status === 308) {
      const m = /bytes=0-(\d+)/.exec(res.headers.get("range") ?? "");
      return { state: "open", offset: m ? Number(m[1]) + 1 : 0 };
    }
    if (res.status === 404 || res.status === 410) return { state: "gone" };
    throw await problem(res);
  }

  return {
    authUrl({ redirectUri, state, challenge }) {
      const q = new URLSearchParams({
        client_id: o.clientId(), redirect_uri: redirectUri, response_type: "code", scope: SCOPES.join(" "),
        access_type: "offline", prompt: "consent select_account", state, code_challenge: challenge, code_challenge_method: "S256",
      });
      return `${o.authBase ?? "https://accounts.google.com/o/oauth2/v2/auth"}?${q}`;
    },

    async exchangeCode({ code, verifier, redirectUri }) {
      // A code works once, so this is never retried.
      const res = await send(tokenUrl, form({
        grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri,
        client_id: o.clientId(), client_secret: o.clientSecret(),
      }), 1);
      if (!res.ok) throw await problem(res);
      const j = (await res.json()) as any;
      // The id token came straight from Google over TLS, so its payload is read, not re-verified.
      const who = JSON.parse(Buffer.from(String(j.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8") || "{}");
      if (!who.sub) throw new DriveError("refused", "Google did not say whose Drive that is.");
      return {
        refreshToken: j.refresh_token ?? null, accessToken: j.access_token, expiresIn: Number(j.expires_in ?? 3600),
        scopes: String(j.scope ?? "").split(" "), sub: String(who.sub), email: String(who.email ?? ""),
      };
    },

    async refresh(refreshToken) {
      const res = await send(tokenUrl, form({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: o.clientId(), client_secret: o.clientSecret() }));
      if (!res.ok) throw await problem(res);
      const j = (await res.json()) as any;
      return { accessToken: j.access_token, expiresIn: Number(j.expires_in ?? 3600) };
    },

    async revoke(token) {
      try {
        const res = await send(o.revokeUrl ?? "https://oauth2.googleapis.com/revoke", form({ token }), 2);
        // 400 = already revoked, which is what was wanted.
        return res.ok || res.status === 400;
      } catch (e) {
        if (e instanceof DriveError) return false;
        throw e;
      }
    },

    async quota(token) {
      const q = (await json(token, `${api}/about?fields=storageQuota`)).storageQuota ?? {};
      return { limit: q.limit === undefined ? null : Number(q.limit), used: Number(q.usage ?? 0), trash: Number(q.usageInDriveTrash ?? 0) };
    },

    async findFolder(token, key) {
      const q = new URLSearchParams({
        q: `mimeType='${FOLDER}' and trashed=false and appProperties has { key='ivKey' and value='${key.replace(/['\\]/g, "")}' }`,
        fields: "files(id)", orderBy: "createdTime", pageSize: "1", spaces: "drive",
      });
      return (await json(token, `${api}/files?${q}`)).files?.[0]?.id ?? null;
    },

    async createFolder(token, name, parent, key) {
      const res = await json(token, `${api}/files?fields=id`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}), appProperties: { ivKey: key } }),
      }, 1);
      return String(res.id);
    },

    async startUpload(token, file, origin) {
      const res = await send(`${up}/files?uploadType=resumable&fields=${FIELDS}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json; charset=UTF-8",
          "x-upload-content-type": file.mime,
          "x-upload-content-length": String(file.bytes),
          // Google only lets this origin use the link it hands back.
          origin,
        },
        body: JSON.stringify({ name: file.name, mimeType: file.mime, parents: [file.parent], appProperties: file.appProperties }),
      });
      if (!res.ok) throw await problem(res);
      const link = res.headers.get("location");
      if (!link) throw new DriveError("unreachable", "Google did not open the upload.");
      return link;
    },

    async uploadStatus(url, total) {
      return status(await send(url, { method: "PUT", headers: { "content-range": `bytes */${total}` } }));
    },

    async putPiece(url, piece, start, total) {
      return status(await send(url, {
        method: "PUT",
        headers: { "content-range": `bytes ${start}-${start + piece.length - 1}/${total}` },
        body: piece as BodyInit,
      }, 1));
    },

    async get(token, fileId) {
      try {
        return toFile(await json(token, `${api}/files/${encodeURIComponent(fileId)}?fields=${FIELDS}`));
      } catch (e) {
        if (e instanceof DriveError && e.kind === "not_found") return null;
        throw e;
      }
    },

    async setTrashed(token, fileId, trashed) {
      await json(token, `${api}/files/${encodeURIComponent(fileId)}?fields=id`, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ trashed }),
      });
    },

    async media(token, fileId, range) {
      // No timeout on the body: a long video is meant to take a long time.
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), timeout);
      let res: Response;
      try {
        res = await doFetch(`${api}/files/${encodeURIComponent(fileId)}?alt=media`, {
          headers: { authorization: `Bearer ${token}`, ...(range ? { range } : {}) },
          signal: stop.signal,
        });
      } catch {
        throw new DriveError("unreachable", "We couldn't reach Google Drive.");
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok && res.status !== 416) throw await problem(res);
      return res;
    },
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
