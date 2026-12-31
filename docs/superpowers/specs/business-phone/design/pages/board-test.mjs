// node board-test.mjs [out-dir]: opens every page inside page-board.html, reports script errors and unanswered links.
import { createRequire } from "node:module"; import path from "node:path"; import os from "node:os"; import { pathToFileURL } from "node:url";
const { chromium } = createRequire(path.join(os.homedir(), ".claude/tools/dev-team/package.json"))("playwright-core");
let b; for (const channel of ["chrome", "msedge"]) try { b = await chromium.launch({ channel }); break; } catch {}
const t = await b.newPage({ viewport: { width: 1440, height: 900 } }); let bad = 0, cur = "board";
t.on("pageerror", (e) => { bad++; console.log("FAIL", cur, e.message); }); t.on("console", (m) => { if (m.type() === "error") { bad++; console.log("FAIL", cur, m.text().slice(0, 200)); } });
await t.goto(pathToFileURL(path.resolve("page-board.html")).href); await t.waitForTimeout(600); const out = process.argv[2]; if (out) await t.screenshot({ path: out + "/board.png" });
const ids = await t.$$eval("[data-o]", (x) => x.map((e) => e.dataset.o));
for (const m of ["l", "p"]) for (const id of ids) { cur = id + "/" + m; await t.evaluate(([id, m]) => { mode = m; open_(id); }, [id, m]); await t.waitForTimeout(450);
  const f = t.frames().find((x) => x !== t.mainFrame()); const n = await f.evaluate(() => (document.querySelector("main")?.innerText || document.body.innerText).trim().length); if (n < 200) { bad++; console.log("FAIL", cur, "nearly empty", n); } }
cur = "walk"; await t.evaluate(() => { mode = "l"; open_("home"); }); await t.waitForTimeout(700); if (out) await t.screenshot({ path: out + "/board-home.png" });
if (ids.includes("lines")) { await t.frameLocator("#st iframe").locator("header a[href='lines.html']").first().click(); await t.waitForTimeout(500); const now = await t.textContent("#wid"); if (now !== "lines") { bad++; console.log("FAIL link did not move:", now); } }
await b.close(); console.log(ids.length, "screens in the board,", bad, "faults"); process.exit(bad ? 1 : 0);
