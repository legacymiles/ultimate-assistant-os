#!/usr/bin/env node
// click-audit — the mechanical enforcer of "no fake buttons, no dead links".
//
// Crawls a RUNNING app (or a served prototype) from a start URL, at phone and desktop width, and on
// every page it reaches:
//   - follows every same-origin link and fails any that answers >= 400
//   - clicks every visible button / role=button / link-without-href and FAILS any click that
//     changes nothing (no navigation, no DOM change, no request, no dialog, no new tab, no download)
//   - fails console errors, uncaught exceptions, same-origin 4xx/5xx, broken images,
//     placeholder copy (lorem ipsum, TODO, coming soon, Item 1), href="#" / javascript: links,
//     and horizontal overflow on the phone
//   - warns on tap targets under 32 px on the phone and on disabled controls
// Dead elements are outlined red in a full-page screenshot per page (the "dead-button heatmap").
//
//   node click-audit.mjs http://localhost:3000 [--max-pages 25] [--viewports phone,desktop]
//        [--out ./test-results/click-audit] [--setup login.journey.mjs] [--all]
//        [--sitemap docs/project/sitemap.json] [--max-clicks 40]
//
// --setup  runs a journey first in the same browser context (e.g. sign in), so pages behind auth
//          are audited too. --all also clicks destructive-looking controls (delete, sign out, pay…),
//          which are skipped by default. Exit code 1 when anything fails.
import fs from "node:fs";
import path from "node:path";
import { launch, parseArgs, VIEWPORTS, viewportList, ensureDir, slug, routeKey, loadJourneys, makeT, writeJSON } from "./lib.mjs";

const args = parseArgs();
const start = args._[0];
if (!start) {
  console.error("usage: click-audit.mjs <url> [--max-pages N] [--viewports phone,desktop] [--out dir] [--setup file] [--all] [--sitemap file]");
  process.exit(2);
}
const origin = new URL(start).origin;
const maxPages = Number(args["max-pages"] || 25);
const maxClicks = Number(args["max-clicks"] || 40);
const outDir = ensureDir(path.resolve(args.out || "test-results/click-audit"));
const DESTRUCTIVE = /\b(delete|remove|destroy|erase|sign ?out|log ?out|unsubscribe|pay|purchase|buy|checkout|send|publish|deactivate|cancel (my )?(account|subscription))\b/i;
const SIGN_OUT = /\b(sign ?out|log ?out)\b/i;
const PLACEHOLDER = /lorem ipsum|\bTODO\b|coming soon|\bItem [123]\b|placeholder text|your text here|\bfoo\b|\bbar baz\b/i;

const issues = [];
const routesSeen = new Set();
const add = (viewport, page, severity, kind, detail) => issues.push({ viewport, page, severity, kind, detail });

const browser = await launch();
const linkStatus = new Map();

// With --setup the app is crawled twice per viewport: as a guest (public pages, sign-in/up forms that
// redirect once signed in) and as the signed-in user. Results are merged.
const passes = [];
for (const v of viewportList(args.viewports)) for (const mode of args.setup ? ["guest", "user"] : ["guest"]) passes.push([v, mode]);
for (const [vpBase, mode] of passes) {
  const vpName = mode === "user" ? `${vpBase}·user` : vpBase;
  const context = await browser.newContext({ ...VIEWPORTS[vpBase], acceptDownloads: true });
  const page = await context.newPage();
  let current = "";
  const consoleErrs = [];
  page.on("console", (m) => { if (m.type() === "error" && !/favicon\.ico/.test(m.location()?.url || "")) consoleErrs.push(m.text()); });
  page.on("pageerror", (e) => consoleErrs.push("Uncaught: " + e.message));
  page.on("response", (r) => {
    const u = r.url();
    if (u.startsWith(origin) && r.status() >= 400 && !/favicon\.ico$/.test(u)) add(vpName, current, "fail", "http-error", `${r.status()} ${u.replace(origin, "")}`);
  });
  page.on("dialog", (d) => (d.type() === "beforeunload" ? d.accept() : d.dismiss()).catch(() => {})); // "unsaved changes" must not trap the crawl

  if (mode === "user") {
    const [setup] = await loadJourneys([args.setup]);
    current = "(setup)";
    try {
      await setup.run({ page, base: origin, t: makeT(page), step: async (_n, fn) => fn(), viewport: vpName });
    } catch (e) {
      add(vpName, "(setup)", "fail", "setup-failed", e.message.split("\n")[0]);
    }
  }

  const queue = [start];
  const visited = new Set();
  let signOutSeen = null;
  while (queue.length && visited.size < maxPages) {
    const url = queue.shift();
    const key = routeKey(url);
    if (visited.has(key)) continue;
    visited.add(key);
    routesSeen.add(key);
    current = key;
    consoleErrs.length = 0;
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
    } catch (e) {
      add(vpName, key, "fail", "page-load", e.message.split("\n")[0]);
      continue;
    }
    if (new URL(page.url()).origin !== origin) continue;
    // A redirect (e.g. /login → /library when signed in) is audited under where it LANDED.
    const landed = routeKey(page.url());
    if (landed !== key) {
      routesSeen.delete(key);
      if (visited.has(landed)) continue;
      visited.add(landed);
      routesSeen.add(landed);
      current = landed;
    }

    // ---- page-level checks
    const facts = await page.evaluate(({ phone, placeholderSrc }) => {
      const placeholder = new RegExp(placeholderSrc, "i");
      const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
      const text = document.body ? document.body.innerText : "";
      const ph = text.split("\n").find((l) => placeholder.test(l));
      const links = [...document.querySelectorAll("a[href]")].map((a) => ({ href: a.href, raw: a.getAttribute("href"), text: (a.innerText || a.getAttribute("aria-label") || "").trim().slice(0, 40), vis: vis(a) }));
      const brokenImgs = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && vis(i)).map((i) => i.currentSrc || i.src).slice(0, 10);
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      const tiny = phone ? [...document.querySelectorAll("a[href],button,[role=button],input,select,textarea")].filter((el) => { if (!vis(el)) return false; const r = el.getBoundingClientRect(); return Math.min(r.width, r.height) < 32 && el.type !== "checkbox" && el.type !== "radio"; }).map((el) => (el.innerText || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30)).slice(0, 8) : [];
      const disabled = [...document.querySelectorAll("button[disabled],[aria-disabled=true]")].filter(vis).map((el) => (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 30)).slice(0, 8);
      return { ph, links, brokenImgs, overflow, tiny, disabled, title: document.title };
    }, { phone: vpBase === "phone", placeholderSrc: PLACEHOLDER.source });

    if (facts.ph) add(vpName, key, "fail", "placeholder-copy", facts.ph.trim().slice(0, 80));
    for (const src of facts.brokenImgs) add(vpName, key, "fail", "broken-image", src);
    if (facts.overflow && vpBase === "phone") add(vpName, key, "fail", "horizontal-overflow", "page scrolls sideways at 390 px");
    if (facts.tiny.length) add(vpName, key, "warn", "tiny-tap-target", facts.tiny.join(" · "));
    if (facts.disabled.length) add(vpName, key, "warn", "disabled-control", facts.disabled.join(" · "));

    for (const l of facts.links) {
      if (!l.vis) continue;
      if (l.raw === "#" || /^javascript:/i.test(l.raw || "")) continue; // judged by clicking below
      let u;
      try { u = new URL(l.href); } catch { add(vpName, key, "fail", "bad-link", l.raw); continue; }
      if (u.origin !== origin || /^(mailto|tel):/.test(u.protocol)) continue;
      if (!u.hash.startsWith("#/")) {
        const target = u.origin + u.pathname + u.search;
        if (!linkStatus.has(target)) {
          const r = await context.request.get(target, { timeout: 15000, maxRedirects: 5 }).catch((e) => ({ status: () => 0, err: e.message }));
          linkStatus.set(target, r.status());
        }
        const st = linkStatus.get(target);
        if (st === 0 || st >= 400) { add(vpName, key, "fail", "dead-link", `"${l.text}" → ${u.pathname}${u.search} (${st || "no answer"})`); continue; }
      }
      if (!visited.has(routeKey(u.href))) queue.push(u.href);
    }

    // ---- click every non-link control and check that something happens
    const count = await page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.pointerEvents !== "none"; };
      const els = [...document.querySelectorAll('button, [role=button], input[type=submit], input[type=button], summary, [onclick], a[href="#"], a[href^="javascript:"], a:not([href])[tabindex]')]
        .filter((el) => vis(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true");
      els.forEach((el, i) => el.setAttribute("data-audit-id", String(i)));
      return els.length;
    });
    const dead = [];
    for (let i = 0; i < Math.min(count, maxClicks); i++) {
      const sel = `[data-audit-id="${i}"]`;
      const el = page.locator(sel).first();
      if (!(await el.count())) continue;
      const label = ((await el.innerText().catch(() => "")) || (await el.getAttribute("aria-label")) || (await el.getAttribute("title")) || (await el.evaluate((n) => n.tagName))).trim().replace(/\s+/g, " ").slice(0, 40);
      if (SIGN_OUT.test(label)) { signOutSeen ||= { url, label }; continue; } // clicked once at the end of the pass
      if (!args.all && DESTRUCTIVE.test(label)) { add(vpName, key, "warn", "skipped-destructive", `"${label}" (run with --all on test data to click it)`); continue; }
      if (!(await el.isVisible().catch(() => false))) continue;

      const before = page.url();
      let requests = 0, popups = 0, downloads = 0;
      const onReq = (r) => { if (!/\.(png|jpe?g|webp|gif|svg|woff2?|ico)(\?|$)/.test(r.url())) requests++; };
      const onPopup = () => popups++;
      const onDl = () => downloads++;
      page.on("request", onReq); context.on("page", onPopup); page.on("download", onDl);
      await page.evaluate(() => {
        window.__auditMut = 0;
        window.__auditObs?.disconnect();
        window.__auditObs = new MutationObserver((ms) => { for (const m of ms) if (!(m.type === "attributes" && m.attributeName?.startsWith("data-audit"))) window.__auditMut++; });
        window.__auditObs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      }).catch(() => {});
      const invalidForm = await el.evaluate((n) => { const f = n.form || n.closest("form"); return !!(f && (n.type === "submit" || n.tagName === "BUTTON" && !n.type || n.type === "submit") && !f.checkValidity()); }).catch(() => false);
      let clickErr = null;
      try { await el.click({ timeout: 3000 }); } catch (e) { clickErr = e.message.split("\n")[0]; }
      await page.waitForTimeout(700);
      await page.waitForLoadState("domcontentloaded", { timeout: 4000 }).catch(() => {});
      const mut = await page.evaluate(() => window.__auditMut || 0).catch(() => 1); // navigation wiped the counter = something happened
      page.off("request", onReq); context.off("page", onPopup); page.off("download", onDl);
      const navigated = page.url() !== before;
      const effect = navigated || mut > 0 || requests > 0 || popups > 0 || downloads > 0 || invalidForm;
      if (clickErr) add(vpName, key, "fail", "unclickable", `"${label}": ${clickErr.slice(0, 90)}`);
      else if (!effect) { add(vpName, key, "fail", "dead-button", `"${label}" — clicking it changes nothing`); dead.push(i); }

      // restore a clean page for the next control
      if (navigated) {
        if (new URL(page.url()).origin === origin && !visited.has(routeKey(page.url()))) queue.push(page.url());
        await page.goto(url, { waitUntil: "domcontentloaded" }).catch(() => {});
        await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
      } else {
        await page.keyboard.press("Escape").catch(() => {});
      }
      const still = await page.locator(sel).count();
      if (!still) {
        await page.evaluate(() => {
          const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.pointerEvents !== "none"; };
          const els = [...document.querySelectorAll('button, [role=button], input[type=submit], input[type=button], summary, [onclick], a[href="#"], a[href^="javascript:"], a:not([href])[tabindex]')].filter((el) => vis(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true");
          els.forEach((el, i) => el.setAttribute("data-audit-id", String(i)));
        }).catch(() => {});
      }
    }
    if (count > maxClicks) add(vpName, key, "warn", "click-cap", `${count} controls, only the first ${maxClicks} clicked (--max-clicks)`);

    for (const msg of consoleErrs.splice(0)) add(vpName, key, "fail", "console-error", msg.slice(0, 160));

    // heatmap screenshot of dead controls
    if (dead.length) {
      await page.goto(url, { waitUntil: "domcontentloaded" }).catch(() => {});
      await page.evaluate((ids) => {
        const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.pointerEvents !== "none"; };
        const els = [...document.querySelectorAll('button, [role=button], input[type=submit], input[type=button], summary, [onclick], a[href="#"], a[href^="javascript:"], a:not([href])[tabindex]')].filter((el) => vis(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true");
        for (const i of ids) if (els[i]) { els[i].style.outline = "4px solid #ff2d55"; els[i].style.outlineOffset = "2px"; els[i].style.boxShadow = "0 0 0 9999px rgba(255,45,85,0.0), 0 0 24px #ff2d55"; }
      }, dead).catch(() => {});
      await page.screenshot({ path: path.join(outDir, `dead-${vpName}-${slug(key)}.png`), fullPage: true }).catch(() => {});
    }
  }
  // Sign-out is clicked last, once, so it cannot end the signed-in crawl early.
  if (signOutSeen) {
    await page.goto(signOutSeen.url, { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
    const before = page.url();
    const cookiesBefore = JSON.stringify(await context.cookies());
    let navigated = false;
    const onNav = (f) => { if (f === page.mainFrame()) navigated = true; };
    page.on("framenavigated", onNav);
    const ctl = page.getByRole("button", { name: signOutSeen.label }).or(page.getByRole("link", { name: signOutSeen.label })).first();
    try {
      await ctl.click({ timeout: 3000 });
      await page.waitForTimeout(900);
      page.off("framenavigated", onNav);
      const sessionChanged = JSON.stringify(await context.cookies()) !== cookiesBefore;
      if (mode === "user" && !sessionChanged && !navigated) add(vpName, routeKey(before), "fail", "dead-button", `"${signOutSeen.label}" — clicking it neither ended the session nor navigated`);
      else if (mode === "user" && !sessionChanged) add(vpName, routeKey(before), "warn", "sign-out-keeps-session", `"${signOutSeen.label}" navigated but the session cookie did not change — check the server really ends the session`);
    } catch (e) { add(vpName, routeKey(before), "fail", "unclickable", `"${signOutSeen.label}": ${e.message.split("\n")[0].slice(0, 90)}`); }
  }
  if (queue.length) add(vpName, "(crawl)", "warn", "page-cap", `stopped at ${maxPages} pages; ${queue.length} links not visited (--max-pages)`);
  await context.close();
}
await browser.close();

// ---- compare with the planned sitemap
if (args.sitemap) {
  const sm = JSON.parse(fs.readFileSync(args.sitemap, "utf8"));
  const planned = (sm.pages || []).filter((p) => p.path && !p.path.includes(":") && !p.path.includes("[")).map((p) => ({ id: p.id, key: routeKey(origin + p.path), auth: p.auth }));
  for (const p of planned) if (!routesSeen.has(p.key)) add("all", p.key, p.auth && p.auth !== "public" && !args.setup ? "warn" : "fail", "planned-page-unreachable", `"${p.id}" is in the sitemap but no link reaches it${p.auth && p.auth !== "public" && !args.setup ? " (behind sign-in: pass --setup)" : ""}`);
  const plannedKeys = new Set(planned.map((p) => p.key));
  for (const k of routesSeen) if (!plannedKeys.has(k)) add("all", k, "warn", "unplanned-page", "reachable but not in the sitemap — add it to SITEMAP or remove it");
}

const fails = issues.filter((i) => i.severity === "fail");
const warns = issues.filter((i) => i.severity === "warn");
const result = { url: start, at: new Date().toISOString(), pages: [...routesSeen], fails: fails.length, warns: warns.length, issues };
writeJSON(path.join(outDir, "click-audit.json"), result);
const md = [
  `# Click audit — ${start}`,
  ``,
  `${new Date().toLocaleString()} · ${routesSeen.size} pages · **${fails.length} fail** · ${warns.length} warn`,
  ``,
  `Pages reached: ${[...routesSeen].map((r) => "`" + r + "`").join(", ")}`,
  ``,
  fails.length ? `## Fails\n\n| Viewport | Page | Kind | Detail |\n|---|---|---|---|\n${fails.map((i) => `| ${i.viewport} | \`${i.page}\` | ${i.kind} | ${i.detail.replace(/\|/g, "\\|")} |`).join("\n")}` : "## Fails\n\nNone.",
  ``,
  warns.length ? `## Warnings\n\n| Viewport | Page | Kind | Detail |\n|---|---|---|---|\n${warns.map((i) => `| ${i.viewport} | \`${i.page}\` | ${i.kind} | ${i.detail.replace(/\|/g, "\\|")} |`).join("\n")}` : "",
].join("\n");
fs.writeFileSync(path.join(outDir, "click-audit.md"), md);
console.log(`click-audit: ${routesSeen.size} pages, ${fails.length} fail, ${warns.length} warn → ${path.join(outDir, "click-audit.md")}`);
for (const f of fails.slice(0, 25)) console.log(`  FAIL [${f.viewport}] ${f.page} ${f.kind}: ${f.detail}`);
process.exit(fails.length ? 1 : 0);
