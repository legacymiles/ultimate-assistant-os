// node tools/images-videos-sort/run.mjs <scratch folder> [samples noflip memes thousand]
// Real Chrome, the real worker and models, a static server on 8797. Writes <scratch>/proof.json.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "./build.mjs";
import { serve } from "./server.mjs";

const [out, ...want] = process.argv.slice(2);
const on = (w) => !want.length || want.includes(w);
const { chromium } = await import(pathToFileURL(path.join(os.homedir(), ".claude/tools/dev-team/node_modules/playwright-core/index.mjs")).href);
await build(path.join(out, "built"));
const server = await serve(path.join(out, "built"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const report = {};

async function fresh() {
  const context = await browser.newContext();
  const page = await context.newPage();
  const outside = [], errors = [];
  context.on("request", (r) => { if (!/^(http:\/\/127\.0\.0\.1:8797|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:8797/");
  await page.waitForFunction(() => window.proof);
  page.setDefaultTimeout(0);
  return { context, page, outside, errors };
}
const requests = (from) => server.log.slice(from).map((l) => l.replace("GET ", "")).filter((u) => !/^\/(samples|page\.js|$)/.test(u));

try {
  if (on("samples")) {
    for (const faceGrouping of [false, true]) {
      const t = await fresh(), from = server.log.length;
      const r = await t.page.evaluate((o) => window.proof.samples(o), { faceGrouping });
      const key = faceGrouping ? "facesOn" : "facesOff";
      report[key] = { ...r, requests: requests(from), outside: t.outside, errors: t.errors };
      if (faceGrouping) {
        report.faces = await t.page.evaluate(() => window.proof.faceTable());
        report.name = await t.page.evaluate(() => window.proof.nameThenNext());
        // The same files again: nothing new, nothing doubled, no model run.
        const again = await t.page.evaluate(() => window.proof.samples({ faceGrouping: true }));
        report.again = { ms: again.ms, files: again.files, doubles: again.doubles, piles: again.piles.map((p) => `${p.label} ${p.n}`) };
      }
      await t.context.close();
    }
  }
  if (on("noflip")) {
    const t = await fresh();
    await t.page.evaluate(() => window.proof.samples({ faceGrouping: true, workerUrl: "/worker-noflip.js" }));
    report.noflip = await t.page.evaluate(() => window.proof.faceTable());
    delete report.noflip.who;
    await t.context.close();
  }
  if (on("memes")) {
    const t = await fresh();
    report.memes = { ...(await t.page.evaluate(() => window.proof.memeRun())), errors: t.errors };
    await t.context.close();
  }
  if (on("thousand")) {
    const faces = process.env.IV_FACES !== "0";
    const t = await fresh(), from = server.log.length;
    const cdp = await browser.newBrowserCDPSession();
    let peak = 0, start = 0;
    const measure = async () => {
      const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
      const ids = processInfo.map((p) => p.id).join(",");
      return Number(execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${ids} -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum`]).toString()) / 1e6;
    };
    const timer = setInterval(async () => {
      if (!(await t.page.evaluate(() => window.generated).catch(() => false))) return;
      const m = await measure().catch(() => 0);
      start ||= m;
      peak = Math.max(peak, m);
    }, 5000);
    const r = await t.page.evaluate(([n, f]) => window.proof.thousand(n, f), [Number(process.env.IV_COUNT ?? 1000), faces]);
    clearInterval(timer);
    const log = requests(from);
    report[process.env.IV_COUNT ? "purity" : faces ? "thousand" : "thousandOff"] = { ...r, chromeMB: { atStart: Math.round(start), peak: Math.round(peak), end: Math.round(await measure()) }, requests: log.filter((u) => !u.startsWith("/samples")), outside: t.outside, errors: t.errors };
    await t.context.close();
  }
} finally {
  await browser.close();
  await server.close();
  const file = path.join(out, "proof.json");
  const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  fs.writeFileSync(file, JSON.stringify({ ...old, ...report }, null, 1));
}
console.log(JSON.stringify(report));
