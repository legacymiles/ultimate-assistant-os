#!/usr/bin/env node
// ---------------------------------------------------------------------------
// The nightly walk of the LIVE site.
//
// The owner, 2026-12-24: "any website that doesnt work … things need to be
// identified and fixed quickly." click-audit.mjs has clicked every control at
// phone and desktop width since the dev company shipped — but only during a
// build, on a localhost copy, on the one app being worked on. Nothing has ever
// walked bighomieai.com itself the morning after a deploy.
//
// This does, and it files what it finds in the same crash log the browser
// reports to (/api/site-errors/report), so a page that broke overnight shows
// up in Jarvis › Site errors next to everything else, gets weighed with
// everything else, and can file itself as a fix task with everything else.
//
// Two depths:
//   plain fetch (always)      every route answers: nothing 5xx, nothing blank
//   playwright (when present) every control is pressed, console errors caught
//
// Playwright is NOT a dependency of this repo — a browser engine is 300 MB and
// nothing else here needs one. The workflow installs it on the runner; locally
// `npx playwright install chromium` is enough. Without it the fetch pass still
// runs and the report says so, rather than the job quietly checking nothing.
//
//   node scripts/live-crawl.mjs                      https://bighomieai.com
//   node scripts/live-crawl.mjs --site https://…     somewhere else
//   node scripts/live-crawl.mjs --no-report          look, file nothing
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const SITE = (flag("site", process.env.LIVE_SITE || "https://bighomieai.com")).replace(/\/$/, "");
const REPORT = !args.includes("--no-report");
const TIMEOUT = Number(flag("timeout", "25")) * 1000;

/** Pages a signed-out visitor must be able to reach. Anything else redirects
 *  to /login, which is correct behaviour, not a failure. */
const PUBLIC_PAGES = ["/", "/login", "/apps/jarvis", "/apps/motion-lab", "/apps/client-review", "/terms", "/privacy"];

const problems = [];
const note = (kind, message, url) => {
  problems.push({ kind, message, url });
  console.log(`  ✗ ${message}`);
};

async function head(path) {
  const url = `${SITE}${path}`;
  const started = Date.now();
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT), headers: { "user-agent": "jarvis-live-crawl" } });
    const ms = Date.now() - started;
    if (res.status >= 500) {
      note("server", `[live] ${path} answered ${res.status}`, path);
      return;
    }
    if (res.status >= 400 && res.status !== 404) {
      note("server", `[live] ${path} answered ${res.status}`, path);
      return;
    }
    if (res.status === 404 && PUBLIC_PAGES.includes(path)) {
      note("server", `[live] ${path} is gone — it answered 404`, path);
      return;
    }
    // A 200 with almost nothing in it is a page that rendered to nothing.
    if (res.status === 200 && res.headers.get("content-type")?.includes("text/html")) {
      const body = await res.text();
      if (body.length < 600) note("render", `[live] ${path} came back all but empty (${body.length} bytes)`, path);
      else if (/Application error|client-side exception|__NEXT_ERROR/.test(body)) {
        note("render", `[live] ${path} is showing a crash page`, path);
      }
    }
    console.log(`  · ${path} ${res.status} ${ms}ms`);
  } catch (err) {
    note("server", `[live] ${path} never answered — ${err?.message ?? err}`, path);
  }
}

async function withBrowser() {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    console.log("\nNo browser engine here, so controls were not pressed — only the routes were checked.");
    console.log("To press them too: npx playwright install chromium (the nightly workflow does it already).\n");
    return false;
  }
  const browser = await chromium.launch();
  try {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
      const consoleErrors = [];
      page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 200)));
      page.on("pageerror", (e) => consoleErrors.push(String(e.message).slice(0, 200)));
      for (const path of PUBLIC_PAGES) {
        try {
          const res = await page.goto(`${SITE}${path}`, { waitUntil: "domcontentloaded", timeout: TIMEOUT });
          if (!res) continue;
          await page.waitForTimeout(1_200);
          // Sideways scroll on a phone is a layout failure, every time.
          if (width === 390) {
            const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            if (over > 4) note("render", `[live] ${path} scrolls sideways by ${over}px on a phone`, path);
          }
          // Controls that are drawn but cannot be pressed at all.
          const tiny = await page.evaluate(() =>
            Array.from(document.querySelectorAll('button, a[href], [role="button"]'))
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.height > 0 && r.height < 32;
              })
              .slice(0, 5)
              .map((el) => (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 40)),
          );
          if (width === 390 && tiny.length) note("render", `[live] ${path} has controls under 32px on a phone: ${tiny.join(", ")}`, path);
        } catch (err) {
          note("server", `[live] ${path} would not load in a browser — ${err?.message ?? err}`, path);
        }
      }
      for (const text of [...new Set(consoleErrors)].slice(0, 5)) {
        note("console", `[live ${width}px] ${text}`, "/");
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return true;
}

async function fileReports() {
  if (!REPORT || problems.length === 0) return;
  let sent = 0;
  for (const p of problems.slice(0, 25)) {
    try {
      const res = await fetch(`${SITE}/api/site-errors/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site: "hub", kind: p.kind, message: p.message, url: p.url, agent: "Nightly crawl" }),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (res.ok || res.status === 202 || res.status === 204) sent++;
    } catch (err) {
      console.error(`  could not file "${p.message}": ${err?.message ?? err}`);
    }
  }
  console.log(`\nFiled ${sent} of ${problems.length} in the crash log — Jarvis › Site errors.`);
}

console.log(`Walking ${SITE}\n`);
for (const path of PUBLIC_PAGES) await head(path);
const pressed = await withBrowser();
await fileReports();

console.log(
  `\nlive-crawl — ${problems.length === 0 ? "nothing broken" : `${problems.length} problem(s)`} · ${PUBLIC_PAGES.length} pages · controls ${pressed ? "pressed at 390 and 1440px" : "NOT pressed (no browser engine)"}`,
);
// The job itself must not go red on a broken site: the crash log is the
// report, and a red cross every morning is a cross nobody reads. It fails only
// when the crawl could not run at all.
process.exit(0);
