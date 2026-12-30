// node shoot.mjs <outDir> page[#hash] … : photographs at 1440 and 390, reports errors, sideways scroll and small controls.
import { createRequire } from "node:module"; import path from "node:path"; import { homedir } from "node:os"; import fs from "node:fs";
const lib = [path.join(homedir(), ".claude/tools/dev-team/"), path.resolve("../../../../../../")].map((d) => createRequire(path.join(d, "x.js")));
let pw; for (const r of lib) for (const n of ["playwright-core", "playwright"]) { try { pw ??= r(n); } catch { /* next place */ } }
const [out, ...pages] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const b = await pw.chromium.launch({ channel: "chrome" });
await Promise.all(pages.flatMap((p) => [[1440, 900], [390, 844]].map(async ([width, height]) => {
  const pg = await b.newPage({ viewport: { width, height } }); const bad = [];
  pg.on("pageerror", (e) => bad.push(e.message)); pg.on("requestfailed", (r) => bad.push("missing " + r.url()));
  const [f, h] = p.split("#"); await pg.goto("file:///" + path.resolve("screens", f).replace(/\\/g, "/") + (h ? "#" + h : "")); await pg.waitForTimeout(1500);
  const m = await pg.evaluate(() => ({ side: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll("button,a,input")].filter((x) => { const r = x.getBoundingClientRect(); return r.width && (r.height < 32); }).length }));
  await pg.screenshot({ path: path.join(out, `${f.replace(".html", "")}${h ? "-" + h : ""}-${width}.png`) });
  console.log(p, width, JSON.stringify(m), bad.join(" | ") || "no errors"); await pg.close();
}))); await b.close();
