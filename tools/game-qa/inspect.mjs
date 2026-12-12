#!/usr/bin/env node
// Close-up turnaround of every fighter in a running match — what the QA pass
// looks at to judge characters, separate from the in-game camera.
//   node tools/game-qa/inspect.mjs --url <match url> --out <dir>
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const url = arg("url"); const out = arg("out"); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.GAME_QA_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 960, height: 640 } });
await p.goto(url, { timeout: 180000 });
await p.waitForFunction(() => window.__gameQA?.ready && window.__gameQA.fighters.length >= 6, null, { timeout: 180000 });
await p.waitForTimeout(2500);
const names = await p.evaluate(() => {
  const { scene, engine } = window.__ga;
  engine.stopRenderLoop();
  document.querySelectorAll("body *").forEach((el) => { if (!el.closest(".ga-arena")) el.style.visibility = "hidden"; });
  document.querySelectorAll(".ga-arena, .ga-arena *").forEach((el) => (el.style.visibility = "visible"));
  return scene.transformNodes.filter((n) => n.name.startsWith("fighter:")).map((n) => n.name);
});
for (const name of names) {
  await p.evaluate((name) => {
    const { scene, camera } = window.__ga;
    const r = scene.getTransformNodeByName(name);
    const { min, max } = r.getHierarchyBoundingVectors(true);
    const h = Math.max(1, max.y - min.y);
    const P = r.position;
    const yaw = r.rotation.y + 0.7;
    camera.position.set(P.x + Math.sin(yaw) * h * 2.2, P.y + h * 0.75, P.z + Math.cos(yaw) * h * 2.2);
    camera.setTarget(new camera.position.constructor(P.x, P.y + h * 0.45, P.z));
    for (let i = 0; i < 4; i++) scene.render();
  }, name);
  await p.screenshot({ path: `${out}/${name.replace(":", "-")}.png` });
}
console.log(names.join(" "));
await b.close();
