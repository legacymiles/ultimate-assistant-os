// ---------------------------------------------------------------------------
// The VFX pass — between "every event to its own clip" and "join them" in
// edit.mjs. The studio's planner (src/lib/seedance/vfx/plan.ts) writes technique
// uses onto the cut; vfx/compositor.py puts them into the picture with the
// performer cut out, the camera tracked and the light read from the shot.
//
// Two promises live here:
//   - the original is never lost: every shot is kept untouched as raw-<i>.mp4,
//     and the same cut without effects is rendered as before.mp4;
//   - the report says what is REALLY in the picture. A technique that had to be
//     swapped or left out says so, with the reason, and the page shows it.
//
// Runs on WanGP's Python, which already has OpenCV, NumPy and onnxruntime, so
// there is nothing to install.
// ---------------------------------------------------------------------------

import { spawn } from "node:child_process";
import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = join(dirname(fileURLToPath(import.meta.url)), "vfx");
const PY = process.env.VFX_PYTHON || join(process.env.WANGP_DIR || "C:\\pinokio\\api\\wan\\app", "venv", "Scripts", "python.exe");
const CUTOUT = [join(homedir(), ".u2net", "u2net.onnx"), process.env.VFX_U2NET].filter(Boolean);

/** Whether this PC can composite, and in plain words why not. */
export function vfxReady() {
  if (!existsSync(PY)) return { ok: false, why: "WanGP's Python isn't on this PC, and the effects engine runs on it." };
  if (!CUTOUT.some((p) => existsSync(p))) return { ok: true, cutout: false, why: "The cut-out model isn't on this PC, so effects that go behind or around the performer are swapped for ones that don't need it." };
  return { ok: true, cutout: true, models: vfxModels() };
}

/** The three models behind depth, hands and clean-up. Missing ones only take away the effects that stand on them. */
const MODELS = { depth: "depth/depth_anything_v2_small.onnx", pose: "pose/dw-ll_ucoco_384.onnx", clean: "clean/lama_fp32.onnx" };
export function vfxModels(root = process.env.VFX_MODELS || join(homedir(), ".cache", "music-video-studio-vfx")) {
  return Object.fromEntries(Object.entries(MODELS).map(([k, f]) => [k, existsSync(join(root, f))]));
}

const n = (x, d) => (Number.isFinite(Number(x)) ? Number(x) : d);

/** Does this cut ask for any compositing at all? */
export const wantsVfx = (edl) => edl.events.some((e) => e.vfx?.length || e.vfxIn);

/**
 * The compositor's job for a cut. Pure. `tl` is timeline(edl); files are the
 * per-event clips. A use that needs another shot's picture is pointed at that
 * shot's untouched copy, never at the file another worker may be writing.
 */
export function vfxJob(edl, tl, { dir, w, h, fps }) {
  const events = tl.events.map((ev, i) => {
    const e = edl.events[i];
    const uses = (e.vfx ?? []).map((u) => ({ id: u.id, intensity: n(u.intensity, 0.7), fromSec: n(u.fromSec, 0), toSec: n(u.toSec, e.durSec), params: u.params ?? {} }));
    const others = [...new Set((e.vfx ?? []).map((u) => u.with).filter((k) => Number.isInteger(k) && k !== i && k >= 0 && k < tl.events.length))].map((k) => `raw-${k}.mp4`);
    return { i, file: `ev-${i}.mp4`, frames: ev.frames, handle: ev.handle, uses, ...(others.length ? { others } : {}) };
  });
  const transitions = [];
  tl.events.forEach((ev, i) => {
    const t = edl.events[i].vfxIn;
    if (i > 0 && t?.id && ev.transIn?.frames >= 3) transitions.push({ i, id: t.id, frames: ev.transIn.frames, intensity: n(t.intensity, 0.8) });
  });
  return { dir, w, h, fps, seed: n(edl.seed, 1), events, transitions };
}

/**
 * What really happened, use by use, from the compositor's own report. Pure.
 *   done     in the picture as asked
 *   swapped  something else that this shot can carry was used, and why
 *   skipped  left out, and why
 *   failed   it broke; the shot is as it was without it
 */
export function vfxOutcome(edl, report) {
  const uses = [];
  const shots = new Map(report.filter((r) => !r.transition).map((r) => [r.i, r]));
  const joins = new Map(report.filter((r) => r.transition).map((r) => [r.i, r]));
  const judge = (r, id) => {
    if (!r) return { state: "failed", why: "the effects engine never got to this shot" };
    const bad = r.failed?.find((f) => f.asked === id);
    if (bad) return { state: "failed", why: bad.why };
    const note = r.notes?.find((x) => x.asked === id);
    if (note) return note.used ? { state: "swapped", used: note.used, why: note.why } : { state: "skipped", why: note.why };
    return { state: "done" };
  };
  edl.events.forEach((e, i) => {
    for (const u of e.vfx ?? []) uses.push({ event: e.id, atSec: Math.round((e.atSec + n(u.fromSec, 0)) * 100) / 100, technique: u.technique ?? u.id, effect: u.id, ...judge(shots.get(i), u.id) });
    if (e.vfxIn) uses.push({ event: e.id, atSec: e.atSec, technique: e.vfxIn.technique ?? e.vfxIn.id, effect: e.vfxIn.id, ...judge(joins.get(i), e.vfxIn.id) });
  });
  const count = (s) => uses.filter((u) => u.state === s).length;
  const moved = report.filter((r) => Number.isFinite(r.changed));
  return { ok: count("done") + count("swapped") > 0, uses, done: count("done"), swapped: count("swapped"), skipped: count("skipped"), failed: count("failed"), shotsTouched: moved.filter((r) => r.changed >= 0.1).length, shots: edl.events.length };
}

/** Run one of vfx/*.py on a job file; every stdout line is one JSON object. */
export function runPy(script, jobFile, onLine = () => {}, { signal } = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(PY, ["-u", join(HERE, script), jobFile], { windowsHide: true, signal, env: { ...process.env, PYTHONIOENCODING: "utf8", PYTHONDONTWRITEBYTECODE: "1", VFX_BOSS_PID: String(process.pid) } });
    let buf = "";
    let err = "";
    let last = null;
    p.stdout.on("data", (c) => {
      buf += c;
      for (let k; (k = buf.indexOf("\n")) >= 0; ) {
        const line = buf.slice(0, k).trim();
        buf = buf.slice(k + 1);
        if (!line.startsWith("{")) continue;
        try {
          last = JSON.parse(line);
          onLine(last);
        } catch {
          /* a library printed something of its own */
        }
      }
    });
    p.stderr.on("data", (c) => (err = (err + c).slice(-6000)));
    p.on("error", fail);
    p.on("close", (code) => {
      if (code === 0 && last?.done) return ok({ last, log: err });
      fail(new Error(err.trim().split("\n").pop()?.slice(0, 300) || `the effects engine stopped (${code})`));
    });
  });
}

/** Keep every shot as it was, then composite in place. Returns the outcome. */
export async function compositeEvents({ edl, tl, dir, w, h, fps, onProgress = () => {} }) {
  tl.events.forEach((_, i) => copyFileSync(join(dir, `ev-${i}.mp4`), join(dir, `raw-${i}.mp4`)));
  writeFileSync(join(dir, "vfx.json"), JSON.stringify(vfxJob(edl, tl, { dir, w, h, fps }), null, 1));
  const { last, log } = await runPy("compositor.py", join(dir, "vfx.json"), (m) => m.p !== undefined && onProgress(m.p, m.say));
  const out = vfxOutcome(edl, last.report);
  writeFileSync(join(dir, "vfx-report.json"), JSON.stringify({ ...out, raw: last.report, log }, null, 1));
  return out;
}
