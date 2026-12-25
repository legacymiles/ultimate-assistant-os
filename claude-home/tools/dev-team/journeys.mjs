#!/usr/bin/env node
// journeys — runs the app's user journeys in a real browser, black-box, at phone and desktop width.
//
//   node journeys.mjs http://localhost:3000 tests/journeys [--viewports phone,desktop]
//        [--out ./test-results/journeys] [--only signup] [--headed]
//
// A journey is a plain ES module in tests/journeys/*.journey.mjs — no test framework to install:
//
//   export default {
//     name: "Sign up, add a book, it survives a reload",
//     covers: ["F1", "F3"],                 // PROJECT_SPEC feature ids this proves (acceptance matrix)
//     viewports: ["phone", "desktop"],      // optional; default both
//     async run({ page, base, t, step }) {
//       await step("open sign up", async () => { await page.goto(base + "/signup"); await t.see("Create account"); });
//       await step("submit", async () => { ... await t.url(/dashboard/); });
//       await step("persists after reload", async () => { await page.reload(); await t.see("Dune"); });
//     },
//   };
//
// Every journey gets a fresh browser context (fresh cookies/storage). Console errors and uncaught
// exceptions FAIL the journey unless it sets `allowConsoleErrors: true`. A screenshot is saved after
// every step and on failure. Writes journeys.json + journeys.md; exit 1 when any journey fails.
import fs from "node:fs";
import path from "node:path";
import { launch, parseArgs, VIEWPORTS, viewportList, ensureDir, slug, loadJourneys, makeT, writeJSON } from "./lib.mjs";

const args = parseArgs();
const [base, ...paths] = args._;
if (!base || !paths.length) {
  console.error("usage: journeys.mjs <base-url> <journey files or dirs...> [--viewports phone,desktop] [--out dir] [--only text]");
  process.exit(2);
}
const origin = base.replace(/\/+$/, "");
const outDir = ensureDir(path.resolve(args.out || "test-results/journeys"));
// Each run starts clean: old screenshots (above all *-FAILED.png) never sit beside a newer green run.
for (const f of fs.readdirSync(outDir)) if (/\.png$/.test(f) || /^journeys\.(json|md)$/.test(f)) fs.rmSync(path.join(outDir, f), { force: true });
let journeys = await loadJourneys(paths);
if (args.only) journeys = journeys.filter((j) => j.name.toLowerCase().includes(String(args.only).toLowerCase()));
const wanted = viewportList(args.viewports);

const browser = await launch();
const results = [];
for (const j of journeys) {
  for (const vp of j.viewports ? j.viewports.filter((v) => wanted.includes(v)) : wanted) {
    const context = await browser.newContext({ ...VIEWPORTS[vp] });
    const page = await context.newPage();
    const errors = [];
    // 4xx answers are expected in unhappy-path journeys (wrong password = 401, duplicate = 409) and the
    // journey asserts them itself; a 5xx or a real JavaScript error still fails the journey.
    page.on("console", (m) => { if (m.type() === "error" && !/favicon\.ico/.test(m.location()?.url || "") && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())) errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push("Uncaught: " + e.message));
    page.on("dialog", (d) => d.accept().catch(() => {}));
    const steps = [];
    const id = `${slug(j.name)}-${vp}`;
    let n = 0;
    const step = async (name, fn) => {
      const t0 = Date.now();
      n++;
      try {
        await fn();
        const shot = path.join(outDir, `${id}-${String(n).padStart(2, "0")}.png`);
        await page.screenshot({ path: shot }).catch(() => {});
        steps.push({ name, ok: true, ms: Date.now() - t0, shot });
      } catch (e) {
        const shot = path.join(outDir, `${id}-${String(n).padStart(2, "0")}-FAILED.png`);
        await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
        steps.push({ name, ok: false, ms: Date.now() - t0, shot, error: e.message.split("\n")[0], url: page.url() });
        throw e;
      }
    };
    const t0 = Date.now();
    let ok = true, error = null;
    try {
      await j.run({ page, base: origin, t: makeT(page), step, viewport: vp, context });
      if (errors.length && !j.allowConsoleErrors) { ok = false; error = "console errors: " + errors.slice(0, 3).join(" | ").slice(0, 300); }
    } catch (e) {
      ok = false;
      error = e.message.split("\n")[0];
    }
    results.push({ name: j.name, file: path.basename(j.file), covers: j.covers || [], viewport: vp, ok, error, ms: Date.now() - t0, steps, consoleErrors: errors.slice(0, 10) });
    console.log(`${ok ? "PASS" : "FAIL"} [${vp}] ${j.name}${ok ? "" : " — " + error}`);
    await context.close();
  }
}
await browser.close();

const failed = results.filter((r) => !r.ok);
writeJSON(path.join(outDir, "journeys.json"), { base: origin, at: new Date().toISOString(), passed: results.length - failed.length, failed: failed.length, results });
const md = [
  `# Journeys — ${origin}`,
  ``,
  `${new Date().toLocaleString()} · **${results.length - failed.length} passed** · **${failed.length} failed**`,
  ``,
  `| Result | Viewport | Journey | Covers | Time | Failure |`,
  `|---|---|---|---|---|---|`,
  ...results.map((r) => `| ${r.ok ? "PASS" : "**FAIL**"} | ${r.viewport} | ${r.name} | ${r.covers.join(", ")} | ${(r.ms / 1000).toFixed(1)} s | ${r.ok ? "" : `step "${r.steps.find((s) => !s.ok)?.name || "?"}": ${(r.error || "").replace(/\|/g, "\\|")}`} |`),
].join("\n");
fs.writeFileSync(path.join(outDir, "journeys.md"), md);
console.log(`journeys: ${results.length - failed.length} passed, ${failed.length} failed → ${path.join(outDir, "journeys.md")}`);
process.exit(failed.length ? 1 : 0);
