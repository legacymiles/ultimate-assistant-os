// ---------------------------------------------------------------------------
// gflow video as a local HTTP endpoint — and the home of the accounts popup.
//
//   node tools/gflow-video/video-serve.mjs      # 127.0.0.1:3394
//
//   GET  /health              { ok, busy, accounts, clipsLeft, needAccount, signingIn }
//   GET  /popup               the "add another Google account" popup page
//   POST /accounts/add        new account slot + Google's real sign-in window
//   POST /accounts/:id/signin sign an existing account back in
//   GET  /accounts/status?id= is that window signed in yet? + a live picture
//   POST /accounts/:id/remove take an account off the roster (profile kept)
//   POST /make                { prompt, count, model, seconds, res, aspect, startFrame, endFrame, refs, wait }
//   GET  /clip/<file>         a finished clip
//
// 127.0.0.1 only, plus a remote-address check, exactly like gflow image's
// endpoint: an unauthenticated request here spends the owner's video credits
// and drives signed-in Google browsers, so it must never answer another
// machine. Its own port (3394) so it never fights gflow image (3392).
//
// The CLI starts this same server in-process when it needs the popup and no
// endpoint is running (`startServer({ embedded: true })`), so the popup works
// from a Claude Code session with nothing else started. Embedded, /make is off:
// one driver per browser.
// ---------------------------------------------------------------------------

import { createReadStream, existsSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { clipsLeft, summary } from "./video-quota.mjs";
import { makeClips } from "./video-run.mjs";
import { close, openAccountId, readEmail, running, shot, showSignin, signedIn } from "./video-profile.mjs";
import { CLIPS_DIR, accountById, accountNeeded, addAccount, clearNeedAccount, ensureHome, loadAccounts, removeAccount, updateAccount } from "./video-store.mjs";
import { PORT } from "./video-notify.mjs";
import { popupHtml } from "./video-popup.mjs";

let busy = false;
let signingIn = null;
/** When the current sign-in window opened, and when it last looked signed in. */
let openedAt = 0;
let firstYes = 0;
/** A make job waiting on the popup, so the popup can say "your videos are waiting". */
let waiting = false;

function send(res, code, body) {
  const text = JSON.stringify(body);
  res.writeHead(code, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text), "Cache-Control": "no-store" });
  res.end(text);
}

function readBody(req, limit = 40 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > limit) {
        reject(new Error("request too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function health() {
  const accounts = loadAccounts();
  const need = accountNeeded();
  return {
    ok: true,
    busy,
    signingIn,
    accounts: summary(accounts, Date.now()),
    clipsLeft: clipsLeft(accounts, Date.now()),
    needAccount: need ? { why: need.why, since: need.since, waiting } : null,
    waitingForAccount: waiting,
  };
}

/**
 * Signed in, and STAYING signed in — not the half-second where it only looks it.
 *
 * Measured 2026-12-30 on the first real press of "Add another Google account":
 * a fresh profile's tab sits on flow.google.com/ for a moment before bouncing
 * to /about, and flow.google.com/ reads as signed IN. The watcher saw that,
 * "finished" the sign-in, and closed the window while it was still loading —
 * "Target page, context or browser has been closed". gflow image's skill
 * warns about exactly this bounce; a URL read once is not a verdict. So: never
 * in the first ten seconds, and only after two looks at least three apart.
 */
async function confirmSignedIn(id) {
  const now = Date.now();
  if (now - openedAt < 10_000) return false;
  if (!(await signedIn(id).catch(() => false))) {
    firstYes = 0;
    return false;
  }
  if (!firstYes) firstYes = now;
  return now - firstYes >= 3000;
}

function startedSignin(id) {
  signingIn = id;
  openedAt = Date.now();
  firstYes = 0;
}

/**
 * Once the sign-in window says yes: read the address, record it, and CLOSE the
 * window. Closing matters — the account's profile is locked while its Chrome
 * is open, and the job waiting on this account has to open that same profile.
 */
async function finishSignin(id) {
  const email = await readEmail(id).catch(() => "");
  updateAccount(id, (a) => ({ ...a, email: email || a.email, session: { state: "in", at: Date.now() }, exhaustedUntil: null }));
  if (clipsLeft(loadAccounts(), Date.now()) > 0) clearNeedAccount();
  signingIn = null;
  await close().catch(() => {});
  return email;
}

export function startServer({ port = PORT, embedded = false } = {}) {
  ensureHome();
  const server = http.createServer(async (req, res) => {
    const remote = req.socket.remoteAddress || "";
    if (!remote.includes("127.0.0.1") && !remote.includes("::1")) {
      return send(res, 403, { ok: false, error: "gflow video only answers its own machine." });
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": req.headers.origin || "*",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        "Access-Control-Allow-Private-Network": "true",
      });
      return res.end();
    }
    if (req.headers.origin) res.setHeader("Access-Control-Allow-Origin", req.headers.origin);

    const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    const path = url.pathname;

    try {
      if (path === "/health" || path === "/accounts") return send(res, 200, { ...health(), embedded });

      if (path === "/popup" || path === "/") {
        const page = popupHtml();
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(page), "Cache-Control": "no-store" });
        return res.end(page);
      }

      if (path === "/accounts/add" && req.method === "POST") {
        // Busy making a video → the browser is in use. Busy WAITING for an
        // account → the job has closed its browser and is waiting on exactly
        // this button, so it must be allowed.
        if (busy && !waiting) return send(res, 429, { ok: false, error: "A video is being made right now and the sign-in window would fight it for the browser. It will ask again when it needs to." });
        let label = "";
        try {
          label = String(JSON.parse((await readBody(req)) || "{}")?.label || "").slice(0, 60);
        } catch {
          /* no label is fine */
        }
        const acct = addAccount({ label });
        startedSignin(acct.id);
        try {
          await showSignin(acct.id);
        } catch (err) {
          // No window means no sign-in: take the empty slot back off the
          // roster rather than leave an account that can never make a clip.
          signingIn = null;
          removeAccount(acct.id);
          throw err;
        }
        return send(res, 200, { ok: true, id: acct.id, label: acct.label });
      }

      const m = /^\/accounts\/([a-z0-9-]+)\/(signin|remove)$/i.exec(path);
      if (m && req.method === "POST") {
        const [, id, action] = m;
        if (!accountById(id)) return send(res, 404, { ok: false, error: "No such account." });
        if (action === "remove") {
          if (running(id)) await close();
          return send(res, 200, { ok: removeAccount(id) });
        }
        if (busy && !waiting) return send(res, 429, { ok: false, error: "A video is being made right now — try again in a moment." });
        startedSignin(id);
        await showSignin(id);
        return send(res, 200, { ok: true, id });
      }

      if (path === "/accounts/status") {
        const id = url.searchParams.get("id") || signingIn || openAccountId();
        if (!id) return send(res, 200, { ok: true, signedIn: false, signingIn: null });
        // `signedIn` (reads every tab's URL), never `verifySignedIn` (navigates
        // and would yank the owner off Google's login page mid-sign-in).
        const inOk = running(id) ? (signingIn === id ? await confirmSignedIn(id) : await signedIn(id).catch(() => false)) : accountById(id)?.session?.state === "in";
        const view = running(id) ? await shot().catch(() => null) : null;
        let email = accountById(id)?.email || "";
        if (inOk && signingIn === id) email = (await finishSignin(id)) || email;
        return send(res, 200, { ok: true, id, signedIn: inOk, signingIn, email, at: view?.url ?? null, image: view?.image ?? null });
      }

      if (path === "/signin/close" && req.method === "POST") {
        signingIn = null;
        await close().catch(() => {});
        return send(res, 200, { ok: true });
      }

      const c = /^\/clip\/([A-Za-z0-9._-]+\.(mp4|webm))$/.exec(path);
      if (c) {
        const file = join(CLIPS_DIR, c[1]);
        if (!existsSync(file)) return send(res, 404, { ok: false, error: "No such clip." });
        res.writeHead(200, { "Content-Type": c[2] === "webm" ? "video/webm" : "video/mp4", "Content-Length": statSync(file).size });
        return createReadStream(file).pipe(res);
      }

      if (path === "/make" && req.method === "POST") {
        if (embedded) return send(res, 409, { ok: false, error: "This is the popup helper inside a CLI run; start `node video-serve.mjs` to make videos over HTTP." });
        if (busy) return send(res, 429, { ok: false, error: "Already making a video — Flow makes one at a time. Try again when it finishes." });
        let body;
        try {
          body = JSON.parse(await readBody(req));
        } catch (err) {
          return send(res, 400, { ok: false, error: `That was not JSON (${err.message}).` });
        }
        const prompt = String(body?.prompt || "").trim();
        if (!prompt) return send(res, 400, { ok: false, error: "Nothing to make: send { prompt }." });

        busy = true;
        const log = [];
        const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
        const made = [];
        try {
          const run = await makeClips(
            {
              prompt,
              count: body.count,
              model: body.model,
              seconds: body.seconds,
              res: body.res,
              aspect: body.aspect,
              startFrame: body.startFrame,
              endFrame: body.endFrame,
              refs: Array.isArray(body.refs) ? body.refs.slice(0, 3) : [],
            },
            {
              onLine: (l) => log.push(l),
              // A page or app calling this has the owner at the screen: wait for
              // the popup by default. `wait: false` for unattended callers.
              wait: body.wait !== false,
              waitMinutes: Math.min(Math.max(Number(body.waitMinutes) || 15, 1), 30),
              onWaiting: (v) => {
                waiting = v;
              },
              onClip: (v) => {
                const name = `gflow-video-${stamp}-${String(v.index).padStart(2, "0")}.${v.ext}`;
                writeFileSync(join(CLIPS_DIR, name), v.bytes);
                made.push({ index: v.index, file: join(CLIPS_DIR, name), url: `http://127.0.0.1:${port}/clip/${name}`, model: v.model, seconds: v.seconds, res: v.res, account: v.account, left: v.left });
                return `saved ${name}`;
              },
            },
          );
          return send(res, 200, {
            ok: made.length > 0,
            made: made.length,
            asked: run.asked,
            clips: made,
            needAccount: run.needAccount,
            peak: run.peak,
            notes: run.notes,
            log,
            error: made.length ? null : run.needAccount ? "Every video account is out of credits — add another account in the popup." : run.peak ? "Flow is turning free accounts away during peak hours (about 2-5 PM UTC)." : "No video was made — see the log.",
          });
        } finally {
          busy = false;
          waiting = false;
          await close().catch(() => {});
        }
      }

      return send(res, 404, { ok: false, error: "No such endpoint. Try /health, /popup, POST /make, POST /accounts/add." });
    } catch (err) {
      if (signingIn && /accounts/.test(path)) signingIn = null;
      return send(res, 500, { ok: false, error: String(err?.message || err) });
    }
  });

  // The popup polls /accounts/status, but the owner may close the popup the
  // moment they have signed in. The helper checks the window itself too, so a
  // finished sign-in is always noticed and its window always closed — a job
  // waiting on the roster must never wait on a popup nobody is looking at.
  const watch = setInterval(async () => {
    if (!signingIn || !running(signingIn)) return;
    if (await confirmSignedIn(signingIn)) await finishSignin(signingIn).catch(() => {});
  }, 4000);
  watch.unref?.();
  server.on("close", () => clearInterval(watch));

  return new Promise((resolve, reject) => {
    server.on("error", (e) => reject(e));
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

/** Mark a job as waiting on the popup (the CLI's embedded server reads this). */
export function setWaiting(v) {
  waiting = Boolean(v);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  startServer()
    .then(() => console.log(`[gflow-video] on http://127.0.0.1:${PORT}  (GET /health, GET /popup, POST /make, POST /accounts/add)`))
    .catch((e) => {
      if (e?.code === "EADDRINUSE") {
        console.log(`[gflow-video] already running on 127.0.0.1:${PORT}, nothing to start`);
        process.exit(0);
      }
      throw e;
    });
  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, async () => {
      await close().catch(() => {});
      process.exit(0);
    });
  }
}
