#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Game Studio playtest — launch the game in real Chromium, play it, capture
// it, measure it. Nothing here is a score: it records what happened.
//
//   node tools/game-qa/playtest.mjs --url "http://localhost:3299/apps/gods-army?play=werewolf&map=megamart"
//        [--project gods-army] [--seconds 20] [--width 1600 --height 900] [--record]
//
// Output: tools/game-qa/projects/<project>/runs/<run-id>/{run.json, *.png}
// --record also saves the run on the Game Studio project, from inside the page
// (same-origin, so it uses the signed-in session).
//
// The game exposes window.__gameQA (renderer metrics) and, in dev, window.__gaState
// (the live sim) — the checks below read those, never pixels.
// ---------------------------------------------------------------------------

import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const flag = (k) => process.argv.includes(`--${k}`);

const url = arg("url");
if (!url) {
  console.error("--url is required");
  process.exit(2);
}
const project = arg("project", "gods-army");
const seconds = Number(arg("seconds", "20"));
const width = Number(arg("width", "1600"));
const height = Number(arg("height", "900"));
const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}`;
const out = join(here, "projects", project, "runs", runId);
mkdirSync(out, { recursive: true });

/** Every Chromium Playwright has downloaded on this PC, newest first. */
function chromes() {
  if (process.env.GAME_QA_CHROME) return [process.env.GAME_QA_CHROME];
  const base = join(os.homedir(), "AppData", "Local", "ms-playwright");
  if (!existsSync(base)) return [undefined];
  const dirs = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  const found = dirs.map((d) => join(base, d, "chrome-win64", "chrome.exe")).filter((p) => existsSync(p));
  return found.length ? found : [undefined];
}

// A half-installed download fails to start ("side-by-side configuration is
// incorrect" on Windows), so try each one and use the first that launches.
let browser;
for (const executablePath of chromes()) {
  try {
    browser = await chromium.launch({
      executablePath,
      headless: !flag("headed"),
      args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--autoplay-policy=no-user-gesture-required"],
    });
    break;
  } catch (e) {
    console.error(`chromium at ${executablePath} would not start: ${String(e.message).split("\n")[0]}`);
  }
}
if (!browser) throw new Error("No Chromium would start. Run: npx playwright install chromium");
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text().slice(0, 300));
});
page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${String(e.message).slice(0, 300)}`));
// Chrome's console line for a failed request has no URL; record which file it was.
page.on("response", (r) => {
  if (r.status() >= 400) consoleErrors.push(`http ${r.status()}: ${r.url().replace(/^https?:\/\/[^/]+/, "").slice(0, 200)}`);
});

const captures = [];
const uploads = [];
const shot = async (label) => {
  const file = `${String(captures.length).padStart(2, "0")}-${label}.png`;
  await page.screenshot({ path: join(out, file) });
  if (flag("record")) {
    const jpg = await page.screenshot({ type: "jpeg", quality: 78 });
    uploads.push({ label, dataUrl: `data:image/jpeg;base64,${jpg.toString("base64")}` });
  }
  captures.push({ kind: "image", path: `tools/game-qa/projects/${project}/runs/${runId}/${file}`, label });
};
const qa = () => page.evaluate(() => (window.__gameQA ? JSON.parse(JSON.stringify(window.__gameQA)) : null));
const sim = () =>
  page.evaluate(() => {
    const s = window.__gaState;
    if (!s) return null;
    const me = s.actors.find((a) => a.id === s.youId);
    return {
      t: s.t,
      phase: s.phase,
      me: me && { x: me.pos.x, z: me.pos.z, y: me.y, ammo: me.ammo, hp: me.hp, abilityUntil: me.abilityUntil, damage: me.damage, alive: me.alive, fired: me.shotsFired ?? 0, hits: me.shotsHit ?? 0, heads: me.heads ?? 0, kills: me.kills ?? 0 },
      botDamage: s.actors.filter((a) => a.bot).reduce((n, a) => n + a.damage, 0),
      shots: s.shots.length,
      feed: s.feed.length,
      teams: [...new Set(s.actors.map((a) => a.team))].length,
    };
  });

let launched = false;
const samples = [];
const t0 = Date.now();
try {
  // A dev server compiles each route the first time it is asked for, and
  // recompiles after every edit (18 s measured for God's Army's region check):
  // a game that waits on one of those stalls in a way no player ever sees.
  // --warm asks for them first (comma-separated paths on the game's origin,
  // e.g. --warm api/gods-army/region).
  for (const path of (arg("warm", "") || "").split(",").filter(Boolean)) {
    const t = Date.now();
    // Git Bash turns "/api/x" into "C:/Program Files/Git/api/x": undo that,
    // and take the path with or without its leading slash.
    const clean = path.replace(/^[A-Za-z]:\/.*?\/Git(?=\/)/, "").replace(/^\/?/, "/");
    const r = await fetch(new URL(clean, url), { signal: AbortSignal.timeout(240_000) }).catch((e) => ({ status: String(e) }));
    console.error(`warmed ${path}: ${r.status} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
  // A dev server mid-recompile can hand out a half-written chunk; reload up to twice.
  for (let attempt = 0; ; attempt++) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180_000 });
    try {
      await page.waitForFunction(() => window.__gameQA?.ready === true, null, { timeout: attempt < 2 ? 75_000 : 180_000 });
      break;
    } catch (e) {
      if (attempt >= 2) throw e;
      consoleErrors.length = 0;
    }
  }
  launched = true;
  // A real player clicks "Click to fight" to hand the game the mouse. In
  // headless Chrome pointer lock may be refused; the game then falls back to
  // drag-to-look, and aiming below uses whichever sensitivity is live.
  let lookSens = 0.0024;
  let pointerLocked = false;
  try {
    const veil = await page.waitForSelector(".ga-veil", { timeout: 8000 });
    await veil.click();
    await page.waitForTimeout(400);
    const locked = await page.evaluate(() => document.pointerLockElement != null);
    lookSens = locked ? 0.0024 : 0.0024 * 1.6;
    pointerLocked = locked;
    console.error(`mouse: ${locked ? "pointer lock" : "drag-to-look"}`);
  } catch {
    console.error("no Click to fight veil (touch or already captured)");
  }
  // Watch every frame in the page — a 0.8 s hop or a short ability can fall
  // between two quarter-second samples on a slow machine.
  await page.evaluate(() => {
    const w = (window.__qaWatch = { maxY: 0, abilityOn: false, readyAt: null, reloaded: false, locked: 0, lockRange: 0, spawnShield: false, redeployed: [], roundEnded: null, rounds: 0 });
    const seenFighter = {};
    const tick = () => {
      const s = window.__gaState;
      const me = s?.actors.find((a) => a.id === s.youId);
      if (s) {
        w.rounds = s.rounds;
        if (s.lastRound && !w.roundEnded) w.roundEnded = { n: s.lastRound.n, winner: s.lastRound.winner, banner: !!document.querySelector(".ga-round-banner") };
        if (s.lastRound && w.roundEnded && !w.roundEnded.banner) w.roundEnded.banner = !!document.querySelector(".ga-round-banner");
        for (const a of s.actors) {
          // The same player back on the field as a different fighter = the squad deployed its next one.
          if (a.alive && seenFighter[a.id] && seenFighter[a.id] !== a.fighterId && a.squadLost > 0) {
            if (!w.redeployed.some((r) => r.id === a.id)) w.redeployed.push({ id: a.id, from: seenFighter[a.id], to: a.fighterId });
          }
          if (a.alive) seenFighter[a.id] = a.fighterId;
        }
      }
      const lock = document.querySelector(".ga-lock[data-on]");
      if (lock) {
        w.locked += 1;
        if (lock.getAttribute("data-range") === "1") w.lockRange += 1;
      }
      if (me) {
        // Path walked, not start-to-end: a new round puts everyone back on their pad.
        if (me.alive && w.last && s.phase === "live") {
          const step = Math.hypot(me.pos.x - w.last.x, me.pos.z - w.last.z);
          if (step < 3) w.path = (w.path ?? 0) + step;
        }
        w.last = { x: me.pos.x, z: me.pos.z };
        if (me.reloadAt > 0) w.reloaded = true;
        if (s.phase === "live" && me.shieldUntil > s.t) w.spawnShield = true;
        w.maxY = Math.max(w.maxY, me.y);
        // Total turn swept by the camera, either way round: proves the player can turn around.
        if (w.lastYaw !== undefined) {
          let dy = me.yaw - w.lastYaw;
          while (dy > Math.PI) dy -= 2 * Math.PI;
          while (dy < -Math.PI) dy += 2 * Math.PI;
          w.turn = (w.turn ?? 0) + dy;
          w.maxTurn = Math.max(w.maxTurn ?? 0, Math.abs(w.turn));
        }
        w.lastYaw = me.yaw;
        // A cooldown starting is the proof: instant abilities have no duration.
        if (w.readyAt !== null && me.abilityReadyAt > w.readyAt + 0.01) w.abilityOn = true;
        w.readyAt = me.abilityReadyAt;
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  const loadedAt = Date.now();
  await page.waitForTimeout(1500);
  await shot("spawn");

  // Play like a person would: walk, turn toward the nearest enemy, hold fire,
  // use the ability, boost-jump, strafe — the moves in the reference clips.
  const box = { x: width * 0.75, y: height * 0.5 };
  let mouseX = box.x;
  // Aim like a person: an enemy you can actually see goes under the crosshair,
  // up/down as well as left/right, corrected in a few small flicks.
  const aimAtVisible = async () => {
    if (!pointerLocked) return false;
    let found = false;
    for (let pass = 0; pass < 3; pass++) {
      const t = await page.evaluate(() => window.__gaAimHelp?.() ?? null);
      if (!t) return found;
      found = true;
      const k = Math.tan(t.fov / 2) / (t.h / 2);
      const yaw = Math.atan(t.dx * k);
      const pitch = Math.atan(t.dy * k);
      if (Math.abs(yaw) < 0.004 && Math.abs(pitch) < 0.004) return true;
      await page.evaluate(
        ([mx, my]) => {
          for (let i = 0; i < 4; i++) document.dispatchEvent(new MouseEvent("mousemove", { movementX: mx / 4, movementY: my / 4, bubbles: true }));
        },
        [yaw / lookSens, pitch / lookSens],
      );
      await page.waitForTimeout(90);
    }
    return found;
  };
  const aim = async () => {
    if (await aimAtVisible()) return;
    // Look-drag toward the nearest living enemy (6 ms of yaw per pixel, as useControls).
    const d = await page.evaluate(() => {
      const s = window.__gaState;
      const me = s?.actors.find((a) => a.id === s.youId);
      if (!me) return 0;
      let best = null, bd = 1e9;
      for (const o of s.actors) {
        if (!o.alive || o.team === me.team) continue;
        const dd = Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z);
        if (dd < bd) { bd = dd; best = o; }
      }
      if (!best) return 0;
      let delta = Math.atan2(best.pos.x - me.pos.x, best.pos.z - me.pos.z) - me.yaw;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      return delta;
    });
    const px = Math.max(-300, Math.min(300, -d / lookSens));
    if (pointerLocked) {
      // Headless Chrome reports no movementX under pointer lock, so hand the
      // game's own mousemove handler the deltas a real mouse would.
      await page.evaluate((dx) => {
        for (let i = 0; i < 6; i++) document.dispatchEvent(new MouseEvent("mousemove", { movementX: dx / 6, movementY: 0, bubbles: true }));
      }, px);
      return;
    }
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      mouseX += px / steps;
      await page.mouse.move(mouseX, box.y);
    }
    if (mouseX < width * 0.5 || mouseX > width - 10) {
      // Re-centre the drag without turning: lift, move, press again.
      await page.mouse.up();
      mouseX = box.x;
      await page.mouse.move(mouseX, box.y);
      await page.mouse.down();
    }
  };
  // One full turn on the spot, the way a player checks behind them.
  const spin = async () => {
    // 1.4 turns asked for: the camera eases toward the mouse, so ~80% of it lands.
    const total = (2 * Math.PI * 1.4) / lookSens;
    for (let i = 0; i < 16; i++) {
      if (pointerLocked) {
        await page.evaluate((dx) => document.dispatchEvent(new MouseEvent("mousemove", { movementX: dx, movementY: 0, bubbles: true })), total / 16);
      } else {
        mouseX += total / 16;
        if (mouseX > width - 10) { await page.mouse.up(); mouseX = 10; await page.mouse.move(mouseX, box.y); await page.mouse.down(); }
        await page.mouse.move(mouseX, box.y);
      }
      await page.waitForTimeout(30);
    }
  };
  const plan = [
    { at: 0.5, do: async () => page.keyboard.down("w") },
    { at: 2.5, do: async () => shot("walk") },
    { at: 3, do: async () => { await page.mouse.move(box.x, box.y); await page.mouse.down(); } },
    { at: 3.2, do: aim },
    { at: 4.5, do: async () => { await aim(); await shot("fire"); } },
    { at: 5.5, do: async () => page.keyboard.press("e") },
    { at: 6.1, do: async () => shot("ability") },
    { at: 6.6, do: async () => page.keyboard.press(" ") },
    { at: 6.95, do: async () => shot("jump") },
    { at: 7.2, do: async () => { await page.keyboard.up("w"); await page.keyboard.down("a"); } },
    { at: 8.5, do: async () => { await aim(); await shot("strafe"); } },
    { at: 9.0, do: spin },
    { at: 9.5, do: async () => { await page.keyboard.up("a"); await page.keyboard.down("w"); } },
    ...Array.from({ length: Math.max(0, Math.floor((seconds - 10) / 0.6)) }, (_, i) => ({ at: 10 + i * 0.6, do: aim })),
    { at: seconds * 0.7, do: async () => shot("fight") },
    { at: seconds - 0.5, do: async () => { await page.mouse.up(); await page.keyboard.up("w"); await shot("end"); } },
  ].sort((x, y) => x.at - y.at);
  const start = Date.now();
  let next = 0;
  while ((Date.now() - start) / 1000 < seconds) {
    const el = (Date.now() - start) / 1000;
    while (next < plan.length && plan[next].at <= el) await plan[next++].do();
    samples.push({ at: el, qa: await qa(), sim: await sim() });
    await page.waitForTimeout(250);
  }
  void loadedAt;
} catch (e) {
  consoleErrors.push(`playtest: ${e instanceof Error ? e.message : e}`);
  await shot("failure").catch(() => {});
}

// ---- measure ---------------------------------------------------------------
const fpsList = samples.map((s) => s.qa?.fps).filter((n) => typeof n === "number" && n > 0).slice(2);
const sorted = [...fpsList].sort((a, b) => a - b);
const fps = sorted.length
  ? { avg: Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length), p5: sorted[Math.floor(sorted.length * 0.05)], min: sorted[0] }
  : null;
const watch = launched ? await page.evaluate(() => window.__qaWatch).catch(() => null) : null;
const lastQa = samples.map((s) => s.qa).filter(Boolean).pop() ?? null;
const sims = samples.map((s) => s.sim).filter(Boolean);
const first = sims.find((s) => s.me);
const lastSim = sims[sims.length - 1];
const maxFeed = sims.reduce((m, x) => Math.max(m, x?.feed ?? 0), 0);
const moved = watch?.path ?? (first && lastSim?.me ? Math.hypot(lastSim.me.x - first.me.x, lastSim.me.z - first.me.z) : 0);
const fired = sims.some((s, i) => i > 0 && s.me && sims[i - 1].me && s.me.ammo < sims[i - 1].me.ammo);
const ability = !!watch?.abilityOn || sims.some((s) => s.me && s.me.abilityUntil > (first?.me?.abilityUntil ?? 0));
const jumped = (watch?.maxY ?? 0) > 0.25 || sims.some((s) => s.me && s.me.y > 0.25);
const skins = new Set((lastQa?.fighters ?? []).map((f) => f.skin));
const rigsOk = (lastQa?.fighters ?? []).filter((f) => f.clips.includes("idle") && (f.clips.includes("walk") || f.clips.includes("walk_f")));

const squadMode = (watch?.rounds ?? 0) > 0;
const youSeen = samples.map((x) => x.qa?.youAt).filter((v) => typeof v === "number");
const youMissing = lastQa?.youMissing ?? 0;
const checks = [
  { id: "reloaded", label: "Reload", pass: !!watch?.reloaded, detail: watch?.reloaded ? "emptied the magazine and RELOADING showed" : "never reloaded" },
  { id: "locked", label: "Soft lock-on", pass: (watch?.locked ?? 0) > 0, detail: `brackets on screen ${watch?.locked ?? 0} frames, IN RANGE ${watch?.lockRange ?? 0}` },
  { id: "spawn-shield", label: "Spawn protection", pass: !!watch?.spawnShield, detail: watch?.spawnShield ? "shield up on deploy" : "no shield seen" },
  ...(squadMode
    ? [
        { id: "redeployed", label: "Squad deploys the next fighter", pass: (watch?.redeployed ?? []).length > 0, detail: (watch?.redeployed ?? []).map((r) => `${r.id}: ${r.from}→${r.to}`).join(", ") || "nobody fell and came back" },
        { id: "round-ended", label: "A round ended with its banner", pass: !!watch?.roundEnded?.banner, detail: watch?.roundEnded ? `round ${watch.roundEnded.n} → ${watch.roundEnded.winner}, banner ${watch.roundEnded.banner ? "shown" : "missing"}` : "no round ended" },
      ]
    : []),
  { id: "launched", label: "Game launched and the arena loaded", pass: launched, detail: launched ? `ready in ${lastQa?.loadSeconds ?? "?"} s` : "never became ready" },
  { id: "moved", label: "Player moved", pass: moved > 2, detail: `${moved.toFixed(1)} m` },
  { id: "fired", label: "Weapons fired", pass: fired, detail: fired ? "ammo dropped while firing" : "no ammo change seen" },
  (() => {
    // Gunplay that lands: the player's own rounds hitting fighters, measured by the sim.
    const m = lastSim?.me;
    const shots = m?.fired ?? 0;
    const hits = m?.hits ?? 0;
    const pct = shots ? Math.round((hits / shots) * 100) : 0;
    return {
      id: "landed",
      label: "Shots landed",
      // A slow gun (sniper, heavy) fires few rounds: judge it on its hit rate.
      pass: (shots >= 20 && hits >= 5) || (shots >= 10 && hits >= 3 && hits / shots >= 0.15),
      detail: `${shots} rounds fired, ${hits} hit (${pct}%), ${m?.heads ?? 0} headshots, ${Math.round(m?.damage ?? 0)} damage, ${m?.kills ?? 0} kills`,
    };
  })(),
  { id: "ability", label: "Ability triggered", pass: ability, detail: ability ? "abilityUntil advanced" : "no ability seen" },
  { id: "turned", label: "Turned all the way round", pass: (watch?.maxTurn ?? 0) >= 2 * Math.PI * 0.95, detail: `swept ${Math.round(((watch?.maxTurn ?? 0) * 180) / Math.PI)}°` },
  { id: "jumped", label: "Boost jump", pass: jumped, detail: jumped ? `left the floor (${(watch?.maxY ?? 0).toFixed(2)} m)` : "never left the floor" },
  { id: "bots-damage", label: "Bots fight back", pass: (lastSim?.botDamage ?? 0) > 0, detail: `${Math.round(lastSim?.botDamage ?? 0)} damage by bots` },
  // Entries expire after a few seconds, so count the most seen at any point, not the last sample.
  { id: "killfeed", label: "Kill feed fills", pass: maxFeed > 0, detail: `${maxFeed} entries at most` },
  {
    id: "you-on-screen",
    label: "You can see your own fighter",
    pass: youSeen.length > 0 && youMissing < 90,
    detail: youSeen.length
      ? `seen in ${youSeen.length}/${samples.length} samples, lowest ${Math.max(...youSeen).toFixed(2)} of the screen; ${youMissing} frames off screen`
      : "your fighter was never on screen",
  },
  { id: "faction-vision", label: "Both faction looks on screen", pass: skins.has("holy") && skins.has("fallen"), detail: [...skins].join(", ") || "no fighters" },
  { id: "rigs", label: "Every fighter rigged with idle + walk", pass: !!lastQa?.fighters?.length && rigsOk.length === lastQa.fighters.length, detail: `${rigsOk.length}/${lastQa?.fighters?.length ?? 0}` },
  { id: "assets", label: "No missing assets", pass: !(lastQa?.missingAssets ?? []).length, detail: (lastQa?.missingAssets ?? []).join(", ") || "all loaded" },
];

const run = {
  id: runId,
  at: new Date().toISOString(),
  url,
  build: process.env.GAME_QA_BUILD ?? "local",
  launched,
  seconds: Math.round((Date.now() - t0) / 1000),
  fps,
  drawCalls: lastQa?.drawCalls,
  triangles: lastQa?.triangles,
  consoleErrors: [...new Set([...consoleErrors, ...(lastQa?.errors ?? [])])].slice(0, 30),
  checks,
  captures,
  renderer: lastQa ? `${lastQa.renderer} · ${lastQa.gpu}` : undefined,
};
const timeline = samples.map((x) => ({ at: Math.round(x.at * 10) / 10, fps: x.qa?.fps, drawCalls: x.qa?.drawCalls, triangles: x.qa?.triangles, fighters: x.qa?.fighters?.length }));
writeFileSync(join(out, "run.json"), JSON.stringify({ run, qa: lastQa, samples: samples.length, timeline }, null, 2));

if (flag("record") && launched) {
  const res = await page
    .evaluate(async ({ project, run, uploads }) => {
      const r = await fetch("/api/game-studio", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "record_run", id: project, run, images: uploads }) });
      return { status: r.status, body: (await r.text()).slice(0, 300) };
    }, { project, run, uploads })
    .catch((e) => ({ status: 0, body: String(e) }));
  console.log(`record: ${res.status} ${res.status === 200 ? "saved on the project" : res.body}`);
}

await browser.close();
console.log(JSON.stringify({ out, launched, fps, drawCalls: run.drawCalls, triangles: run.triangles, renderer: run.renderer, checks: checks.map((c) => `${c.pass ? "PASS" : "FAIL"} ${c.id}: ${c.detail}`), errors: run.consoleErrors.slice(0, 8) }, null, 2));
