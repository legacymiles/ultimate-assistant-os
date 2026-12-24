// ---------------------------------------------------------------------------
// jarvis-flow as a local HTTP endpoint, so the hub pages and Jarvis can draw
// too -- not just a Claude Code session with a shell.
//
//   node tools/jarvis-flow/flow-serve.mjs        # 127.0.0.1:3392
//
//   GET  /health   -> { ok, busy, uploads, drawer, pools }
//   GET  /quota    -> { ok, plan, pools }
//   POST /draw     -> { ok, images: [{ image: dataURL, ... }], log, notes }
//
// Binds 127.0.0.1 ONLY, and checks the remote address as well. An
// unauthenticated request here spends the owner's Nano Banana quota and drives
// a signed-in browser, so it must never be reachable from another machine.
// This mirrors tools/wangp-image/server.mjs, which guards GPU time the same
// way; the CORS shape is copied from it deliberately rather than invented.
//
// bighomieai.com runs on a Cloudflare Worker and cannot reach 127.0.0.1 -- the
// hub's design is that the PC asks and the hub never pushes. But the owner's
// BROWSER is on this machine, so a hub page can call this directly, which is
// what the Access-Control-Allow-Private-Network header is for. That is the
// same route src/lib/image-studio/styleprint/localDraw.ts already takes.
//
// One job at a time. The browser context is a single shared page and two
// concurrent sets would fight over it, so a second request gets a 429 and a
// sentence rather than a corrupted set.
// ---------------------------------------------------------------------------

import http from "node:http";
import { poolFromName, summary } from "./flow-quota.mjs";
import { drawSet } from "./flow-run.mjs";
import { close, running } from "./flow-profile.mjs";
import { loadLedger, plan, uploadsAllowed } from "./flow-store.mjs";
import { DRAWER, probe } from "./flow-wangp.mjs";

const PORT = Number(process.env.JARVIS_FLOW_PORT || 3392);

/** Chrome is shut after this long with nothing to draw -- it is ~400 MB idle. */
const IDLE_MS = 10 * 60 * 1000;

let busy = false;
let idleTimer = null;

function touchIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!busy && running()) close().catch(() => {});
  }, IDLE_MS);
  idleTimer.unref?.();
}

function send(res, code, body) {
  const text = JSON.stringify(body);
  res.writeHead(code, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

function poolsNow() {
  // summary() already carries the label and a ready-made sentence per pool.
  return summary(loadLedger(), plan(), Date.now());
}

function readBody(req, limit = 2 * 1024 * 1024) {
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

const server = http.createServer(async (req, res) => {
  // Same-machine only, belt and braces alongside the 127.0.0.1 bind.
  const remote = req.socket.remoteAddress || "";
  if (!remote.includes("127.0.0.1") && !remote.includes("::1")) {
    return send(res, 403, { ok: false, error: "This drawer only answers its own machine." });
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": req.headers.origin || "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      // Lets a hub page on https reach this loopback service. The bind and the
      // remote-address check above are what actually keep it private.
      "Access-Control-Allow-Private-Network": "true",
    });
    return res.end();
  }
  if (req.headers.origin) res.setHeader("Access-Control-Allow-Origin", req.headers.origin);

  const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);

  if (url.pathname === "/health") {
    const drawer = await probe();
    return send(res, 200, {
      ok: true,
      busy,
      // Whether the Flow lane may use a caller's reference picture. A caller
      // that sends refs while this is false would have them silently dropped
      // on the Flow lane, so it is reported rather than discovered.
      uploads: uploadsAllowed(),
      browserOpen: running(),
      drawer: { up: drawer.up, model: drawer.model, why: drawer.why, at: DRAWER },
      pools: poolsNow(),
    });
  }

  if (url.pathname === "/quota") {
    return send(res, 200, { ok: true, plan: plan(), pools: poolsNow() });
  }

  if (url.pathname === "/draw" && req.method === "POST") {
    if (busy) {
      return send(res, 429, {
        ok: false,
        error: "Already drawing a set — Flow and the card each do one at a time. Try again in a moment.",
      });
    }

    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (err) {
      return send(res, 400, { ok: false, error: `That was not JSON (${err.message}).` });
    }

    const prompt = String(body?.prompt || "").trim();
    if (!prompt) return send(res, 400, { ok: false, error: "Nothing to draw: send { prompt }." });

    // A caller that asks for 500 would spend the whole day's quota in one go.
    const count = Math.min(Math.max(Number(body?.count) || 1, 1), 20);
    const size = body?.size === "2k" ? "2k" : "1k";
    const pin = poolFromName(body?.model);
    const refs = Array.isArray(body?.refs) ? body.refs.slice(0, 8) : [];

    busy = true;
    clearTimeout(idleTimer);
    const log = [];
    try {
      const run = await drawSet(
      { prompt, count, size, pin, refs }, { onLine: (l) => log.push(l) });
      const images = run.images.map((i) => ({
        index: i.index,
        image: `data:${i.contentType};base64,${i.bytes.toString("base64")}`,
        lane: i.lane,
        pool: i.pool,
        label: i.label,
        why: i.why,
        left: i.left,
      }));
      return send(res, 200, {
        ok: images.length > 0,
        drawn: images.length,
        asked: run.steps,
        images,
        notes: run.notes,
        log,
        // A set can come back partly drawn; say so rather than implying all is well.
        error: images.length ? null : run.fatal?.why || "Nothing was drawn.",
      });
    } catch (err) {
      return send(res, 500, { ok: false, error: String(err?.message || err), log });
    } finally {
      busy = false;
      touchIdle();
    }
  }

  send(res, 404, { ok: false, error: "No such endpoint. Try /health, /quota, or POST /draw." });
});

// A second start (the Startup shortcut plus a hand-run, say) must not crash with
// a stack trace: the first one is already answering, so this one just steps aside.
server.on("error", (e) => {
  if (e && e.code === "EADDRINUSE") {
    console.log(`[jarvis-flow] already running on 127.0.0.1:${PORT}, nothing to start`);
    process.exit(0);
  }
  throw e;
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[jarvis-flow] drawing on http://127.0.0.1:${PORT}  (GET /health, GET /quota, POST /draw)`);
  touchIdle();
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    await close().catch(() => {});
    process.exit(0);
  });
}
