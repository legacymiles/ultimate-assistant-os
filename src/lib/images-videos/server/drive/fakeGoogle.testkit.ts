// A stand-in for Google on 127.0.0.1, for tests: the token endpoint and the
// parts of Drive v3 that google.ts calls, including resumable uploads.

import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, promises as fs } from "node:fs";
import http from "node:http";
import path from "node:path";
import { createGoogle } from "./google";

interface GFile { id: string; name: string; parents: string[]; trashed: boolean; size: number; sha256?: string; md5?: string; ivKey?: string; path?: string }
interface Session { file: GFile; total: number; offset: number; origin: string }

export async function startFakeGoogle(dir: string) {
  const files = new Map<string, GFile>();
  const sessions = new Map<string, Session>();
  const state = {
    scope: "openid email https://www.googleapis.com/auth/drive.file",
    sub: "g-1",
    limit: 15 * 1024 ** 3,
    used: 0,
    challenge: "",
    /** Cut the line once this many bytes of an upload have arrived. */
    dropAt: 0,
    drops: 0,
    received: 0,
    origins: [] as string[],
    ranges: [] as string[],
  };
  const json = (res: http.ServerResponse, code: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(code, { "content-type": "application/json", ...headers });
    res.end(JSON.stringify(body));
  };
  const meta = (f: GFile) => ({ id: f.id, name: f.name, size: String(f.size), sha256Checksum: f.sha256, md5Checksum: f.md5, trashed: f.trashed, parents: f.parents });
  const body = async (req: http.IncomingMessage) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8");
  };
  let base = "";

  async function piece(req: http.IncomingMessage, res: http.ServerResponse, sid: string) {
    const s = sessions.get(sid);
    if (!s) return json(res, 404, { error: {} });
    const range = String(req.headers["content-range"]);
    const query = range.startsWith("bytes */");
    const status = () => {
      if (s.file.sha256) return json(res, 200, meta(s.file));
      // Range is left off data replies, the way a browser sees Google's; a status query has it.
      res.writeHead(308, query && s.offset ? { range: `bytes=0-${s.offset - 1}` } : {});
      res.end();
    };
    if (query) return status();
    const start = Number(/bytes (\d+)-/.exec(range)![1]);
    if (start !== s.offset) { req.resume(); req.on("end", status); return; }
    const out = createWriteStream(s.file.path!, { flags: "a" });
    const socket = req.socket;
    let got = 0, cut = false;
    for await (const c of req) {
      got += (c as Buffer).length;
      state.received += (c as Buffer).length;
      if (!out.write(c)) await new Promise<void>((r) => out.once("drain", () => r()));
      if (state.dropAt && s.offset + got >= state.dropAt) { cut = true; break; }
    }
    await new Promise<void>((r) => out.end(r));
    if (cut) {
      // Like Google: keeps whole 256 KiB blocks of what arrived, then the line is gone.
      s.offset = Math.floor((s.offset + got) / 262144) * 262144;
      await fs.truncate(s.file.path!, s.offset);
      state.dropAt = 0;
      state.drops++;
      socket.destroy();
      return;
    }
    s.offset += got;
    if (s.offset >= s.total) {
      const sha = createHash("sha256"), md5 = createHash("md5");
      for await (const c of createReadStream(s.file.path!)) { sha.update(c as Buffer); md5.update(c as Buffer); }
      Object.assign(s.file, { size: s.offset, sha256: sha.digest("hex"), md5: md5.digest("hex") });
      state.used += s.offset;
      files.set(s.file.id, s.file);
    }
    status();
  }

  const server = http.createServer((req, res) => void (async () => {
    const url = new URL(req.url!, base);
    const p = url.pathname;
    if (p === "/token") {
      const form = new URLSearchParams(await body(req));
      if (form.get("grant_type") === "authorization_code") {
        const want = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
        if (want !== state.challenge) return json(res, 400, { error: "invalid_grant" });
        const id = Buffer.from(JSON.stringify({ sub: state.sub, email: `${state.sub}@example.com` })).toString("base64url");
        return json(res, 200, { access_token: `access-${state.sub}`, refresh_token: `refresh-${state.sub}`, expires_in: 3600, scope: state.scope, id_token: `x.${id}.y` });
      }
      return json(res, 200, { access_token: `access-${state.sub}`, expires_in: 3600 });
    }
    if (p === "/revoke") return json(res, 200, {});
    const upload = /^\/upload\/session\/(.+)$/.exec(p);
    if (upload) return piece(req, res, upload[1]);
    if (!String(req.headers.authorization).startsWith("Bearer access-")) return json(res, 401, { error: {} });
    if (p === "/drive/v3/about") return json(res, 200, { storageQuota: { limit: String(state.limit), usage: String(state.used), usageInDriveTrash: "0" } });
    if (p === "/upload/drive/v3/files") {
      const m = JSON.parse(await body(req));
      const id = randomUUID(), sid = randomUUID();
      state.origins.push(String(req.headers.origin));
      sessions.set(sid, { total: Number(req.headers["x-upload-content-length"]), offset: 0, origin: String(req.headers.origin), file: { id, name: m.name, parents: m.parents, trashed: false, size: 0, path: path.join(dir, `g-${id}`) } });
      res.writeHead(200, { location: `${base}/upload/session/${sid}` });
      return res.end();
    }
    if (p === "/drive/v3/files" && req.method === "GET") {
      const key = /value='([^']+)'/.exec(url.searchParams.get("q") ?? "")?.[1];
      return json(res, 200, { files: [...files.values()].filter((f) => f.ivKey === key).map((f) => ({ id: f.id })) });
    }
    if (p === "/drive/v3/files") {
      const m = JSON.parse(await body(req));
      const id = randomUUID();
      files.set(id, { id, name: m.name, parents: m.parents ?? [], trashed: false, size: 0, ivKey: m.appProperties.ivKey });
      return json(res, 200, { id });
    }
    const one = files.get(decodeURIComponent(p.replace("/drive/v3/files/", "")));
    if (!one) return json(res, 404, { error: { errors: [{ reason: "notFound" }] } });
    if (req.method === "PATCH") { one.trashed = JSON.parse(await body(req)).trashed; return json(res, 200, { id: one.id }); }
    if (url.searchParams.get("alt") === "media") {
      const range = String(req.headers.range ?? "");
      if (range) state.ranges.push(range);
      const m = /^bytes=(\d+)-(\d*)$/.exec(range);
      const from = m ? Number(m[1]) : 0, to = m?.[2] ? Number(m[2]) : one.size - 1;
      res.writeHead(m ? 206 : 200, { "content-length": String(to - from + 1), ...(m ? { "content-range": `bytes ${from}-${to}/${one.size}` } : {}) });
      return createReadStream(one.path!, { start: from, end: to }).pipe(res);
    }
    return json(res, 200, meta(one));
  })().catch((e) => { console.error(e); res.destroy(); }));

  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const api = createGoogle({
    clientId: () => "test-client", clientSecret: () => "test-secret",
    authBase: `${base}/auth`, tokenUrl: `${base}/token`, revokeUrl: `${base}/revoke`,
    apiBase: `${base}/drive/v3`, uploadBase: `${base}/upload/drive/v3`,
  });
  return { base, api, files, state, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}
