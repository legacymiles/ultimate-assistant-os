import { createRequire } from "node:module"; import path from "node:path"; import os from "node:os"; import { pathToFileURL } from "node:url";
const { chromium } = createRequire(path.join(os.homedir(), ".claude/tools/dev-team/package.json"))("playwright-core");
const b = await chromium.launch({ channel: "chrome" }), t = await b.newPage({ viewport: { width: 1440, height: 900 } }); const at = () => t.textContent("#wid"), f = t.frameLocator("#st iframe"); let bad = 0;
const ok = async (n, want) => { await t.waitForTimeout(900); const g = await at(); console.log(g === want ? "ok  " : (bad++, "FAIL"), n, "->", g); };
await t.goto(pathToFileURL(path.resolve("page-board.html")).href); await t.click('[data-o="home"]'); await t.waitForTimeout(600);
await f.locator("header a", { hasText: "Pricing" }).click(); await ok("home > pricing", "pricing");
await f.locator("a,button", { hasText: "Choose AI Receptionist" }).first().click(); await ok("pricing > choose plan", "start");
await f.locator("header a", { hasText: "Login" }).click(); await ok("start > login", "login");
await f.locator("input[type=email]").first().fill("a@shop.example"); await f.locator("input[type=password]").first().fill("mockup-only-1"); await f.locator("button", { hasText: /^Sign in$/ }).click(); await t.waitForTimeout(2500); await ok("login > sign in", "overview");
await f.locator("aside a,aside button", { hasText: "Phone Numbers" }).click(); await ok("overview > numbers", "numbers");
await f.locator("main a", { hasText: "Open" }).first().click(); await ok("numbers > one number", "number-detail");
for (const n of ["AI Receptionist", "Billing"]) { await f.locator("aside a", { hasText: n }).click(); await ok("sidebar " + n, n === "Billing" ? "billing" : "riley"); }
await t.click("#back"); await ok("Back", "riley"); await t.click("#close"); console.log((await t.isVisible("#b")) ? "ok   all pages" : (bad++, "FAIL close")); await b.close(); console.log(bad, "faults");
