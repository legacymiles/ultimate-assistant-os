// ---------------------------------------------------------------------------
// Draws the pictures and video a LIVE site is still waiting for.
//
// The owner, 2026-12-30: "the next step is to have a que for auto adding the
// images and videos to the website after it is live."
//
// Same shape as download-queue.mjs: the hub cannot reach this PC, so this loop
// asks for one slot, draws it free on this machine and hands the file back. The
// page swaps it in by itself (public/site-media.js).
//
// Polite by design. It draws one thing at a time, waits its turn when the card
// is busy (a busy card costs the slot nothing), stops below 15 GB of free disk,
// and only offers what is really up: it never starts WanGP on its own.
//   pictures  gflow :3392 when it answers, else Flux 2 on :3391
//   video     gflow video first (free Google Flow credits, tools/gflow-video),
//             else MiniMax H3 through tools/h3-render when WanGP's MCP is on :42004
// ---------------------------------------------------------------------------

import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, statfs, writeFile } from "node:fs/promises";
import net from "node:net";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findConnector } from "./agents-wake.mjs";

export const IDLE_MS = 60_000;
export const BUSY_MS = 2_000;
export const ERROR_MS = 120_000;
export const MIN_FREE = 15 * 1024 ** 3;

const GFLOW = "http://127.0.0.1:3392";
const FLUX = "http://127.0.0.1:3391";
const H3 = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "h3-render", "render.mjs");
const GFLOW_VIDEO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "gflow-video");
const log = (...p) => console.log(`[site media] ${new Date().toISOString()} ${p.join(" ")}`);

/** The card is doing something else. Not a failure: the slot goes back in line. */
export class Busy extends Error {}

export async function ask(conn, body, fetchImpl = fetch) {
  const res = await fetchImpl(`${conn.hub}/api/site-media/runner`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${conn.token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${body.op} → ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return res.json();
}

const health = (url) =>
  fetch(`${url}/health`, { signal: AbortSignal.timeout(2500) }).then((r) => (r.ok ? r.json() : null), () => null);
const portOpen = (port) =>
  new Promise((done) => {
    const s = net.connect({ host: "127.0.0.1", port, timeout: 1500 });
    const end = (ok) => { s.destroy(); done(ok); };
    s.on("connect", () => end(true)).on("error", () => end(false)).on("timeout", () => end(false));
  });

/** Has some gflow video account the credits for one clip? Read from disk, no browser. */
export async function flowVideoReady() {
  try {
    const [{ loadAccounts }, { pickAccount }] = await Promise.all([import("../gflow-video/video-store.mjs"), import("../gflow-video/video-quota.mjs")]);
    return Boolean(pickAccount(loadAccounts(), 10, Date.now()).account);
  } catch {
    return false; // this checkout has no gflow video: H3 is still there
  }
}

/** What this PC could draw right now. */
export async function canDraw() {
  const { bavail, bsize } = await statfs(homedir());
  if (bavail * bsize < MIN_FREE) return { can: [], why: "under 15 GB free on the disk" };
  const [flow, flux, h3, flowVideo] = await Promise.all([health(GFLOW), health(FLUX), portOpen(42004), flowVideoReady()]);
  if (flow?.busy || flux?.busy) return { can: [], why: "the card is busy" };
  const can = [];
  if (flow?.ok || flux?.ok) can.push("image");
  if (flowVideo || h3) can.push("video");
  return { can, why: can.length ? "" : "no drawer is running" };
}

const fromDataUrl = (u) => {
  const m = /^data:image\/(\w+);base64,(.+)$/s.exec(u || "");
  if (!m) throw new Error("the drawer answered without a picture");
  return { bytes: Buffer.from(m[2], "base64"), ext: m[1] === "jpeg" ? "jpg" : m[1], type: `image/${m[1]}` };
};

async function post(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(12 * 60_000) });
  if (res.status === 429) throw new Busy("the card is busy");
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `the drawer answered ${res.status}`);
  return out;
}

export async function drawImage(job) {
  const flow = await health(GFLOW);
  if (flow?.ok) {
    try {
      const shape = job.height > job.width ? "Vertical composition, subject centred. " : "";
      const got = (await post(`${GFLOW}/draw`, { prompt: (shape + job.prompt).replace(/\s+/g, " "), count: 1 })).images?.[0];
      return { ...fromDataUrl(got?.image), engine: got?.label || "gflow" };
    } catch (e) {
      if (e instanceof Busy) throw e;
      log(`gflow could not (${e.message}); trying Flux`);
    }
  }
  const out = await post(`${FLUX}/generate`, { prompt: job.prompt, width: job.width, height: job.height });
  return { ...fromDataUrl(out.image), engine: "Flux 2" };
}

/** One clip on the free Flow credits, through gflow video's own command line. */
export async function drawFlowVideo(job) {
  const dir = await mkdtemp(path.join(tmpdir(), "site-media-flow-"));
  try {
    const args = [path.join(GFLOW_VIDEO, "video.mjs"), "make", String(job.prompt).replace(/\s+/g, " "), "--no-wait", "--out", dir];
    if (job.height > job.width) args.push("--portrait");
    await new Promise((ok, no) => {
      const p = spawn(process.execPath, args, { windowsHide: true, timeout: 20 * 60_000 });
      let tail = "";
      for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { tail = (tail + d).slice(-600); });
      p.on("error", no).on("close", (code) => {
        if (code === 0) return ok();
        const e = new Error(tail.trim().split("\n").pop() || `gflow video stopped (${code})`);
        e.out = code === 3 || code === 4; // out of credits, or peak hours: nothing wrong with the slot
        no(e);
      });
    });
    const file = (await readdir(dir)).find((f) => /\.(mp4|webm)$/i.test(f));
    if (!file) throw new Error("gflow video finished without a clip");
    const ext = file.toLowerCase().endsWith(".webm") ? "webm" : "mp4";
    return { bytes: await readFile(path.join(dir, file)), ext, type: `video/${ext}`, engine: "gflow video (Veo 3.1 Lite)" };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** gflow video first; the owner's own card when Flow cannot. */
export async function drawVideo(job, { ready = flowVideoReady, flow = drawFlowVideo, h3 = drawH3Video, h3Up = () => portOpen(42004), onLog = log } = {}) {
  if (!(await ready())) return h3(job);
  try {
    return await flow(job);
  } catch (e) {
    if (await h3Up()) {
      onLog(`gflow video could not (${e.message}); making it on H3`);
      return h3(job);
    }
    // Out of credits with no H3 running: the slot waits its turn instead of failing.
    throw e.out ? new Busy(e.message) : e;
  }
}

export async function drawH3Video(job) {
  const base = path.join(tmpdir(), `site-media-${process.pid}-${Date.now()}`);
  await writeFile(`${base}.txt`, job.prompt);
  try {
    await new Promise((ok, no) => {
      const p = spawn(process.execPath, [H3, "--where", "local", "--prompt-file", `${base}.txt`, "--out", `${base}.mp4`], { windowsHide: true, timeout: 40 * 60_000 });
      let tail = "";
      for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { tail = (tail + d).slice(-400); });
      p.on("error", no).on("close", (code) => (code === 0 ? ok() : no(new Error(tail.trim().split("\n").pop() || `H3 stopped (${code})`))));
    });
    return { bytes: await readFile(`${base}.mp4`), ext: "mp4", type: "video/mp4", engine: "MiniMax H3" };
  } finally {
    await Promise.all([rm(`${base}.txt`, { force: true }), rm(`${base}.mp4`, { force: true })]);
  }
}

async function handBack(conn, job, art, fetchImpl) {
  const at = { site: job.site, slot: job.id };
  const to = await ask(conn, { op: "sign", ...at, ext: art.ext }, fetchImpl);
  if (to.url) {
    // Straight to Storage: a deployed function body caps at 4.5 MB.
    const put = await fetchImpl(to.url, { method: "PUT", headers: { "Content-Type": art.type, "x-upsert": "true" }, body: art.bytes });
    if (!put.ok) throw new Error(`storage → ${put.status}`);
    await ask(conn, { op: "done", ...at, ext: art.ext, engine: art.engine }, fetchImpl);
    return;
  }
  const form = new FormData();
  form.set("site", job.site); form.set("slot", job.id); form.set("engine", art.engine);
  form.set("file", new Blob([art.bytes], { type: art.type }), `${job.id}.${art.ext}`);
  const res = await fetchImpl(`${conn.hub}/api/site-media/runner`, { method: "POST", headers: { Authorization: `Bearer ${conn.token}` }, body: form });
  if (!res.ok) throw new Error(`upload → ${res.status}`);
}

/** One slot, start to finish. */
export async function fillOnce({ conn, fetchImpl = fetch, able = canDraw, image = drawImage, video = drawVideo, onLog = log }) {
  const { can, why } = await able();
  if (!can.length) return { idle: true, why };
  const { job } = await ask(conn, { op: "claim", can }, fetchImpl);
  if (!job) return { idle: true };
  const at = { site: job.site, slot: job.id };
  try {
    const art = await (job.kind === "video" ? video : image)(job);
    await handBack(conn, job, art, fetchImpl);
    onLog(`${job.site} › ${job.id} is on the site (${art.engine})`);
    return { done: true, job };
  } catch (e) {
    const busy = e instanceof Busy;
    if (!busy) onLog(`${job.site} › ${job.id} failed: ${e.message}`);
    await ask(conn, busy ? { op: "release", ...at } : { op: "fail", ...at, error: e.message }, fetchImpl)
      .catch((x) => onLog(`could not say so either (${x.message}); the hub hands it out again in 45 minutes`));
    return busy ? { idle: true, why: e.message } : { failed: true, job };
  }
}

/** Keep going for as long as this helper lives. Never throws. */
export function startSiteMedia({ onLog = log, findHub = findConnector, fill = fillOnce, startMs = 15_000 } = {}) {
  let timer, stopped = false, said = "";
  // Say a thing once, not every minute.
  const once = (words) => { if (words && words !== said) { said = words; onLog(words); } };
  const tick = async () => {
    let wait = ERROR_MS;
    try {
      const conn = findHub();
      if (!conn) once("no hub to ask yet (Jarvis › Memory › Same memory everywhere)");
      else {
        const r = await fill({ conn, onLog });
        once(r.idle ? r.why || `watching ${conn.hub}` : "");
        wait = r.idle ? IDLE_MS : BUSY_MS;
      }
    } catch (e) {
      once(`paused: ${e.message}`);
    }
    if (!stopped) timer = setTimeout(tick, wait);
  };
  timer = setTimeout(tick, startMs);
  return () => { stopped = true; clearTimeout(timer); };
}
