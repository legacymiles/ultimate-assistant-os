// The Battle screen's map cards, shot from a real match on each map.
//
//   node tools/game-qa/projects/gods-army/map-cards.mjs [--base http://localhost:3299] [--only fort,zoo]
//
// Needs a DEV server (window.__gaStill is dev-only): opens a 3v3 on each map,
// lets the bots get into the fight, parks the camera at a high corner of the
// map looking across it, hides every overlay, and writes
// public/game-studio/assets/maps/<id>.webp (960x540).
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..", "..");
const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const base = arg("base", "http://localhost:3299");

// Hand-placed per map: where a trailer would open. y is height in metres.
const SHOTS = {
  megamart: { x: -27, y: 6.2, z: -29, tx: 6, ty: 1.2, tz: 4, fov: 0.95 },
  zoo: { x: -27, y: 13, z: -28, tx: 2, ty: 0, tz: 3, fov: 0.9 },
  paradise: { x: -26, y: 12, z: -27, tx: 2, ty: 0, tz: 2, fov: 0.9 },
  woods: { x: -25, y: 9, z: -27, tx: 2, ty: 1.4, tz: 3, fov: 0.95 },
  halloween: { x: -27, y: 12, z: -28, tx: 2, ty: 0, tz: 3, fov: 0.9 },
  alley: { x: -26, y: 15, z: -26, tx: 2, ty: 0, tz: 2, fov: 1.0 },
  fort: { x: -41, y: 17, z: -40, tx: 0, ty: 2.5, tz: 2, fov: 0.85 },
};
const only = (arg("only", "") || "").split(",").filter(Boolean);
const todo = Object.keys(SHOTS).filter((m) => !only.length || only.includes(m));

// Every Chromium Playwright downloaded, newest first; a half-installed one
// will not start, so take the first that does (same as playtest.mjs).
const pw = join(os.homedir(), "AppData", "Local", "ms-playwright");
const chromes = process.env.GAME_QA_CHROME
  ? [process.env.GAME_QA_CHROME]
  : existsSync(pw)
    ? readdirSync(pw)
        .filter((d) => /^chromium-\d+$/.test(d))
        .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))
        .map((d) => join(pw, d, "chrome-win64", "chrome.exe"))
        .filter((p) => existsSync(p))
    : [];
let browser;
for (const executablePath of chromes.length ? chromes : [undefined]) {
  try {
    browser = await chromium.launch({
      executablePath,
      args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
    });
    break;
  } catch {
    console.error(`chromium at ${executablePath} would not start`);
  }
}
if (!browser) throw new Error("No Chromium would start. Run: npx playwright install chromium");
const tmp = join(os.tmpdir(), "ga-map-cards");
mkdirSync(tmp, { recursive: true });
for (const id of todo) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`${base}/apps/gods-army?play=werewolf&map=${id}&mode=t3v3`, { timeout: 240_000 });
  await page.waitForFunction(() => window.__gameQA?.ready === true, null, { timeout: 240_000 });
  // Let the bots leave spawn and start shooting.
  await page.waitForTimeout(9000);
  await page.evaluate((s) => (window.__gaStill = s), SHOTS[id]);
  await page.addStyleTag({ content: "body *{visibility:hidden!important}" });
  // Only the arena's own canvas: the minimap is a canvas too.
  await page.evaluate(() => {
    const all = [...document.querySelectorAll("canvas")];
    const big = all.reduce((a, c) => (c.clientWidth * c.clientHeight > a.clientWidth * a.clientHeight ? c : a));
    big.setAttribute("data-card", "1");
    big.style.setProperty("visibility", "visible", "important");
  });
  await page.waitForTimeout(1500);
  const png = join(tmp, `${id}.png`);
  await page.locator("canvas[data-card]").screenshot({ path: png });
  const out = join(repo, "public", "game-studio", "assets", "maps", `${id}.webp`);
  execFileSync("python", ["-c", `from PIL import Image; Image.open(r"${png}").convert("RGB").resize((960,540), Image.LANCZOS).save(r"${out}", "WEBP", quality=82)`]);
  console.log(`${id}: ${out}`);
  await page.close();
}
await browser.close();
rmSync(tmp, { recursive: true, force: true });
