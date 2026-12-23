// ---------------------------------------------------------------------------
// Parked social downloads, drained by this PC whenever it is awake.
//
// The problem this solves, in the owner's words (2026-12-23): "i noticed it
// doesnt work still because my laptop needs to be open ... can we do it so it
// auto saves the video and does the video download automatically when the
// computer opens?"
//
// The browser's PC route is a fetch to http://127.0.0.1:42020, and on a phone
// that address is the phone — so a phone has never been able to reach this
// helper, lid open or shut. Instead the hub now parks the link as a job, and
// this loop asks for one, downloads it with the same yt-dlp this helper already
// keeps up to date, and puts the file in Storage for whichever screen asked.
//
// It runs inside the bridge rather than as its own program, because the bridge
// already re-points its own Startup shortcut at itself (selfheal.mjs). That is
// what makes "when the computer opens" true without anybody starting anything:
// sign in, the bridge comes up, the queue drains.
//
// Sleep needs no special handling. The loop simply stops with the machine and
// the next tick after waking claims the next job; a job this helper was holding
// when the lid closed is handed back out by the hub's own stale rule
// (social-import/downloadQueue.ts, STALE_RUNNING_MS).
// ---------------------------------------------------------------------------

// Blob, FormData and fetch are globals in the Node this helper runs on. They
// are NOT exports of node:buffer — importing FormData from there yields
// undefined, which turns the no-Storage path into a TypeError at the moment it
// is needed and nowhere else. Caught by download-queue.test.mjs.
import { findConnector } from "./agents-wake.mjs";
import { grabVideo } from "./video-grab.mjs";

/** Quiet poll. One small request, no model, no program started. */
export const IDLE_MS = 20_000;
/** After a job, ask again at once — a queue is usually more than one video. */
export const BUSY_MS = 1_000;
/** The hub refused or the network is down: back off, but keep trying. */
export const ERROR_MS = 60_000;

/**
 * A video big enough to be worth having, small enough not to wedge the helper.
 * Storage takes the file itself, so this is only about memory here.
 */
export const MAX_BYTES = 300 * 1024 * 1024;

const log = (...parts) => console.log(`[downloads] ${new Date().toISOString()} ${parts.join(" ")}`);

/** One call to the runner door. Never throws; returns null on any refusal. */
async function ask(conn, body, fetchImpl) {
  const res = await fetchImpl(`${conn.hub}/api/social-import/queue/runner`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${conn.token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${body.op} → ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return res.json();
}

/**
 * Claim one job, download it, hand the file back.
 *
 * Returns what to do next, so the caller owns the timing and this stays
 * testable: { idle } when there was nothing to do, { done } after a video,
 * { failed } when the job failed but the loop is healthy.
 */
export async function drainOnce({ conn, profileDir, fetchImpl = fetch, grab = grabVideo, onLog = log } = {}) {
  const { job } = await ask(conn, { op: "claim" }, fetchImpl);
  if (!job) return { idle: true };

  onLog(`taking ${job.platform} ${job.url}`);
  let got;
  try {
    got = await grab({ url: job.url, profileDir, maxBytes: MAX_BYTES });
  } catch (e) {
    const why = e?.message ? String(e.message) : String(e);
    onLog(`could not download: ${why}`);
    await ask(conn, { op: "fail", id: job.id, error: why }, fetchImpl).catch(() => undefined);
    return { failed: true, job };
  }

  const bytes = Buffer.from(got.video, "base64");
  try {
    const target = await ask(conn, { op: "sign", id: job.id }, fetchImpl);
    if (target?.url) {
      // Straight from this PC to Storage: a deployed function body caps at
      // 4.5 MB, so the file must not go through the site at all.
      const put = await fetchImpl(target.url, {
        method: "PUT",
        headers: { "Content-Type": got.contentType || "video/mp4", "x-upsert": "true" },
        body: bytes,
      });
      if (!put.ok) throw new Error(`storage → ${put.status}`);
      await ask(conn, { op: "done", id: job.id, bytes: bytes.length }, fetchImpl);
    } else {
      // A hub with no Storage (someone running it locally): send the bytes.
      const form = new FormData();
      form.set("id", job.id);
      form.set("file", new Blob([bytes], { type: got.contentType || "video/mp4" }), `${job.id}.${got.ext || "mp4"}`);
      const res = await fetchImpl(`${conn.hub}/api/social-import/queue/runner`, {
        method: "POST",
        headers: { Authorization: `Bearer ${conn.token}` },
        body: form,
      });
      if (!res.ok) throw new Error(`upload → ${res.status}`);
    }
  } catch (e) {
    const why = e?.message ? String(e.message) : String(e);
    onLog(`downloaded but could not hand it back: ${why}`);
    await ask(conn, { op: "fail", id: job.id, error: `downloaded, but storing it failed: ${why}` }, fetchImpl).catch(
      () => undefined,
    );
    return { failed: true, job };
  }

  onLog(`saved ${(bytes.length / 1024 / 1024).toFixed(1)} MB for ${job.app}`);
  return { done: true, job, bytes: bytes.length };
}

/** How long to wait before asking again. */
export function nextDelay(outcome) {
  if (!outcome || outcome.error) return ERROR_MS;
  if (outcome.idle) return IDLE_MS;
  return BUSY_MS;
}

/**
 * Keep draining for as long as this process lives.
 *
 * Returns a stop function. Never throws: a hub that is down, a token that was
 * revoked and a laptop with no network all look the same from here, and none of
 * them is a reason to take the bridge down with it.
 */
export function startDrain({
  profileDir,
  onLog = log,
  findHub = findConnector,
  // Injectable so the loop's own behaviour — what it says, and when it asks
  // again — can be tested without a hub or yt-dlp.
  drain = drainOnce,
  startMs = 2_000,
} = {}) {
  let timer = null;
  let stopped = false;
  // Said once each, not every tick: a quiet poll should not fill the log, but a
  // loop that says NOTHING cannot be told apart from one that never started.
  // The bridge's own start-hidden.vbs makes the point — "a hidden process with
  // nowhere to write is a process you cannot debug".
  let saidWatching = false;
  let saidNoHub = false;

  const tick = async () => {
    if (stopped) return;
    let delay = ERROR_MS;
    try {
      const conn = findHub();
      if (!conn) {
        // Nothing to talk to yet: the owner has not set up "Same memory
        // everywhere". Not an error, but it IS why nothing downloads.
        if (!saidNoHub) {
          saidNoHub = true;
          onLog("no hub to ask: set up Jarvis › Memory › \"Same memory everywhere\" and parked videos will drain");
        }
        delay = ERROR_MS;
      } else {
        const outcome = await drain({ conn, profileDir, onLog });
        if (!saidWatching) {
          saidWatching = true;
          saidNoHub = false;
          onLog(`watching ${conn.hub} for parked downloads`);
        }
        delay = nextDelay(outcome);
      }
    } catch (e) {
      onLog(`paused: ${e?.message ?? e}`);
      delay = ERROR_MS;
    }
    if (!stopped) timer = setTimeout(() => void tick(), delay);
  };

  timer = setTimeout(() => void tick(), startMs);
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
