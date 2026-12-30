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
import { close, knownSession, running, shot, showSignin, signedIn, verifySignedIn } from "./flow-profile.mjs";
import { clearSignin, loadLedger, needSignin, plan, signinNeeded, uploadsAllowed } from "./flow-store.mjs";
import { notifySignedOut } from "./flow-notify.mjs";
import { DRAWER, probe } from "./flow-wangp.mjs";

const PORT = Number(process.env.JARVIS_FLOW_PORT || 3392);

/** Chrome is shut after this long with nothing to draw -- it is ~400 MB idle. */
const IDLE_MS = 10 * 60 * 1000;

let busy = false;
let idleTimer = null;
/** True while a sign-in window is open and being waited on. */
let signingIn = false;
let warmTimer = null;

/**
 * Keep the Google session alive, and find out it has died BEFORE a workflow does.
 *
 * The owner, 2026-12-24: *"they should both stay signed in. i shouldnt be
 * getting errors to sign in on my workflows."* A Google session that nothing
 * ever visits is a session that quietly expires; the first thing to notice used
 * to be a draw, which is the worst possible moment. So every few hours, while
 * nothing is drawing, the profile visits Flow: that refreshes Google's own
 * session cookies the way any real visit does, and if it has lapsed anyway the
 * standing note is written NOW — while the owner is not waiting on anything —
 * so the popup can ask them at their leisure instead of in the middle of a job.
 *
 * Chrome is closed again afterwards unless it was already open. ~400 MB is not
 * worth holding for a check.
 */
// 90 minutes, not four hours. This is the ONLY detector that runs when nobody
// is drawing, so the gap between Google dropping the session and the owner being
// told is this number. Four hours of silence was measured on 2026-12-29 as eight
// hours of silence, because a visit that found it dead only wrote a file.
const WARM_MS = Number(process.env.JARVIS_FLOW_WARM_MS || 90 * 60 * 1000);

async function keepWarm() {
  if (busy || signingIn) return;
  const wasOpen = running();
  try {
    const ok = await verifySignedIn();
    if (ok) {
      clearSignin();
      console.log("[jarvis-flow] session checked — still signed in");
    } else {
      needSignin("Google has signed the Flow profile out. Nano Banana needs you to sign in again; until then pictures come from your own card.");
      console.log("[jarvis-flow] session checked — SIGNED OUT, telling the owner");
      // The whole point of checking while nothing is waiting: the owner can be
      // told at their leisure instead of mid-job. Telling them is this call --
      // before it existed, "a sign-in is waiting in Jarvis" meant a JSON file
      // nobody was looking at.
      const told = await notifySignedOut({ source: "the background session check", onLine: (l) => console.log(`[jarvis-flow] ${l}`) });
      if (!told.told) console.log(`[jarvis-flow] could not reach the owner: toast ${told.toastWhy ?? "-"} / queue ${told.queueWhy ?? "-"}`);
    }
  } catch (e) {
    console.log(`[jarvis-flow] session check could not run: ${e?.message ?? e}`);
  } finally {
    if (!wasOpen && !busy && !signingIn) await close().catch(() => {});
  }
}

function scheduleWarm() {
  clearInterval(warmTimer);
  warmTimer = setInterval(() => void keepWarm(), WARM_MS);
  warmTimer.unref?.();
}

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
      // What is known about the Google session WITHOUT opening a 400 MB Chrome
      // to find out. `state` is the last real verdict, `ageMs` how old it is,
      // and `needsSignin` the standing note any process can have written. A
      // caller shows the sign-in button off this, before a draw rather than
      // after one.
      session: {
        ...knownSession(),
        needsSignin: Boolean(signinNeeded()),
        why: signinNeeded()?.why ?? "",
        signingIn,
      },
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
        // The set finished on the local card, and Nano Banana wants a sign-in.
        // This is what turns an error the owner could do nothing about into a
        // button they can press.
        signinWanted: Boolean(run.signinWanted),
        signedOut: Boolean(run.signedOut),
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

  // ----- signing in, as a real window the owner can see --------------------
  //
  // The owner asked for "a pop up screen of the actual login screen". This
  // opens exactly that: Google's own page, in the Flow profile's own Chrome,
  // on screen and in front. Nothing here types, and nothing accepts a term on
  // the owner's behalf — see API.md §10.
  if (url.pathname === "/signin" && req.method === "POST") {
    if (busy) {
      return send(res, 429, {
        ok: false,
        error: "A set is drawing right now. The sign-in window would fight it for the browser — try again in a moment.",
      });
    }
    try {
      signingIn = true;
      const page = await showSignin();
      return send(res, 200, {
        ok: true,
        at: page.url(),
        said: "Google's sign-in window is open on your screen. Sign in with the separate Gmail and this page will notice by itself.",
      });
    } catch (err) {
      signingIn = false;
      return send(res, 500, { ok: false, error: `Could not open the sign-in window: ${err?.message ?? err}` });
    }
  }

  // Polled by the popup while the owner signs in. Judges on the URL across
  // every tab (never a selector -- API.md trap 7) and clears the standing note
  // the moment it is really back.
  if (url.pathname === "/signin/status") {
    // `signedIn`, NEVER `verifySignedIn`. The second one NAVIGATES to Flow's
    // home to settle the question, and flow-profile.mjs says in so many words
    // why that must not happen here — it yanks the owner off the Google login
    // page mid-sign-in. Measured on 2026-12-24 doing exactly that: the window
    // opened on the login box, the popup polled two seconds later, and the next
    // screenshot was back on the marketing page. The non-destructive check
    // reads the URL of every tab instead, which is all this needs.
    const inOk = await signedIn().catch(() => false);
    if (inOk) {
      clearSignin();
      signingIn = false;
    }
    const view = await shot().catch(() => null);
    return send(res, 200, {
      ok: true,
      signedIn: inOk,
      signingIn,
      // A live picture of that window, so the popup can show the owner the real
      // screen rather than claim one exists. Never stored, never logged.
      at: view?.url ?? null,
      image: view?.image ?? null,
    });
  }

  // ----- the Windows notification's "Sign in now" button -------------------
  //
  // A toast action can only open a URL, so it opens this one. GET on purpose:
  // a notification click is a browser navigation and cannot POST. Safe to make
  // a GET -- it is loopback-only, it spends nothing, and all it does is bring a
  // window the owner just asked for onto the screen. The page it answers with
  // is deliberately plain; the owner's business is in the Chrome window this
  // opens, not in this tab.
  if (url.pathname === "/signin/open") {
    let said = "";
    if (busy) {
      said = "A set is drawing right now, so the window would fight it for the browser. Try again in a moment.";
    } else {
      try {
        signingIn = true;
        await showSignin();
        said = "Google's sign-in window is open on your screen. Sign in with the separate Gmail — this page notices by itself.";
      } catch (err) {
        signingIn = false;
        said = `Could not open the sign-in window: ${err?.message ?? err}`;
      }
    }
    const page = `<!doctype html><meta charset="utf-8"><title>Nano Banana sign-in</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0f;color:#f4f4f6;
font:16px/1.6 ui-sans-serif,system-ui,sans-serif}main{max-width:34rem;padding:2rem;text-align:center}
h1{font-size:1.4rem;font-weight:600;margin:0 0 .75rem}p{margin:0 0 1rem;color:#b9b9c6}
b{color:#8ef5c0;font-weight:600}</style>
<main><h1>Nano Banana sign-in</h1><p>${said.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c])}</p>
<p id="s">Checking…</p></main>
<script>
const s=document.getElementById("s");
setInterval(async()=>{try{const r=await fetch("/signin/status",{cache:"no-store"});const j=await r.json();
s.innerHTML=j.signedIn?"<b>Signed in. Nano Banana is back — you can close this.</b>":"Waiting for the sign-in to finish…";
}catch{s.textContent="The jarvis-flow helper is not answering.";}},3000);
</script>`;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": Buffer.byteLength(page) });
    return res.end(page);
  }

  // Done with the window: park it off-screen again.
  if (url.pathname === "/signin/close" && req.method === "POST") {
    signingIn = false;
    await close().catch(() => {});
    return send(res, 200, { ok: true });
  }

  send(res, 404, { ok: false, error: "No such endpoint. Try /health, /quota, POST /draw, POST /signin, or GET /signin/open." });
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
  console.log(`[jarvis-flow] drawing on http://127.0.0.1:${PORT}  (GET /health, GET /quota, POST /draw, POST /signin, GET /signin/open)`);
  touchIdle();
  scheduleWarm();
  // One check a minute after start, so a session that died while the PC was off
  // is known about before the first job of the day rather than by failing it.
  setTimeout(() => void keepWarm(), 60_000).unref?.();
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    await close().catch(() => {});
    process.exit(0);
  });
}
