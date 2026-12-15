#!/usr/bin/env node
// Capture the roster sheet (?lineup=holy|fallen) — the characters' QA evidence.
//   node tools/game-qa/lineup.mjs --base http://localhost:3299 --out <dir>
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const base = arg("base", "http://localhost:3299"); const out = arg("out"); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.GAME_QA_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 2400, height: 900 } });
const errs = []; p.on("console", (m) => m.type() === "error" && errs.push(m.text().slice(0, 200)));
for (const skin of ["holy", "fallen"]) {
  await p.goto(`${base}/apps/gods-army?lineup=${skin}`, { timeout: 180000 });
  await p.waitForFunction(() => window.__gameQA?.ready, null, { timeout: 180000 });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `${out}/lineup-${skin}.png` });
  console.log(skin, JSON.stringify(await p.evaluate(() => ({ n: window.__gameQA.fighters.length, missing: window.__gameQA.missingAssets, errors: window.__gameQA.errors, clips: window.__gameQA.fighters.map((f) => `${f.fighterId}:${f.clips.length}`) }))));
}
console.log("console errors:", errs.slice(0, 5));
await b.close();
