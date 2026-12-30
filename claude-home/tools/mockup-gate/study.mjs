#!/usr/bin/env node
// study.mjs -- look at real sites BEFORE the first concept.
//
// The owner, 2026-12-30: "even research before coming up with the first concept. it can look at my
// idea and look at multiple similiar websites and how they look and feel." An emailing app had come
// back as a paper island and then a wallet: nobody had looked at an email app first.
//
//   node study.mjs --kind email-productivity --dir design/study         the kind's own list (kinds.json)
//   node study.mjs https://linear.app https://hey.com --dir design/study   any sites you name
//   ... --fresh        ignore the cache        ... --jobs 4   how many at once (1-6)
//
// Every site is photographed at 1440 (first screen, middle, footer) and 390, all in one Chrome, a few
// at a time, and its fonts, colours, menu words, headings and motion libraries are read off the page.
// Output: <dir>/study.json, <dir>/contact.jpg (LOOK AT IT with Read) and <dir>/index.html.
// Photographs are cached for 30 days machine-wide, so the second build of a kind studies in a second.
// brief.mjs checks that the sites a brief names were really photographed here.
//
// It looks like a visitor and stops where it is told to: a site that answers 403/429 or shows a
// bot check is recorded as "blocked" and left alone. Never work around that.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CACHE = process.env.DESIGN_STUDY_CACHE || path.join(homedir(), ".claude", "state", "design-study");
const MAX_AGE = 30 * 24 * 3600e3;

/** One key per page: no tracking tail, no trailing slash, no www. */
export function siteKey(u) {
  try {
    const x = new URL(/^https?:/i.test(u) ? u : `https://${u}`);
    return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/+$/, "")).toLowerCase();
  } catch {
    return "";
  }
}
const folder = (u) => path.join(CACHE, createHash("sha1").update(siteKey(u)).digest("hex").slice(0, 16));

/** The cached study of a page, or null when it was never looked at (or too long ago). */
export function studied(u, maxAge = MAX_AGE) {
  if (!siteKey(u)) return null;
  try {
    const s = JSON.parse(fs.readFileSync(path.join(folder(u), "study.json"), "utf8"));
    return Date.now() - Date.parse(s.at) < maxAge ? s : null;
  } catch {
    return null;
  }
}

/** Runs in the page: what the site is made of. */
function readPage() {
  const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4; };
  const text = (sel, n) => [...new Set([...document.querySelectorAll(sel)].filter(seen).map((e) => e.innerText.trim().replace(/\s+/g, " ")).filter((t) => t && t.length < 90))].slice(0, n);
  const fonts = {}, colours = {};
  for (const el of [...document.querySelectorAll("h1,h2,h3,p,a,button,section,header,footer,main,body")].slice(0, 600)) {
    if (!seen(el)) continue;
    const s = getComputedStyle(el);
    const f = s.fontFamily.split(",")[0].replace(/["']/g, "").trim();
    fonts[f] = (fonts[f] || 0) + 1;
    for (const c of [s.backgroundColor, s.color]) if (!/, 0\)$/.test(c)) colours[c] = (colours[c] || 0) + 1;
  }
  const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
  const src = [...document.scripts].map((s) => s.src).join(" ") + " " + Object.keys(window).filter((k) => /^(gsap|ScrollTrigger|lenis|__THREE__|THREE|Lottie|rive|Motion)$/i.test(k)).join(" ");
  const h1 = document.querySelector("h1");
  return {
    title: document.title.slice(0, 120),
    nav: text("header a, nav a, header button, nav button", 14),
    headings: text("h1, h2", 12),
    buttons: text("button, a[class*=btn i], a[class*=button i]", 10),
    fonts: top(fonts, 4),
    colours: top(colours, 6),
    h1px: h1 ? Math.round(parseFloat(getComputedStyle(h1).fontSize)) : null,
    motion: ["gsap", "ScrollTrigger", "lenis", "three", "spline", "rive", "lottie", "framer-motion"].filter((k) => new RegExp(k, "i").test(src)),
    media: { images: document.images.length, videos: document.querySelectorAll("video").length, canvas: document.querySelectorAll("canvas").length },
    tall: Math.round(document.documentElement.scrollHeight / innerHeight * 10) / 10,
  };
}

async function studyOne(browser, url) {
  const dir = folder(url);
  fs.mkdirSync(dir, { recursive: true });
  const out = { url, key: siteKey(url), at: new Date().toISOString(), shots: {} };
  const shot = async (page, name) => {
    await page.screenshot({ path: path.join(dir, `${name}.jpg`), type: "jpeg", quality: 72, timeout: 9000 });
    out.shots[name] = path.join(dir, `${name}.jpg`);
  };
  const desk = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const page = await ctx.newPage();
      const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
      if ([401, 403, 429, 503].includes(res?.status())) { out.blocked = `answered ${res.status()}`; return; }
      await page.waitForLoadState("load", { timeout: 6000 }).catch(() => {}); // a page that never settles is still worth a look
      await page.waitForTimeout(1200);
      if (/just a moment|attention required|verify you are human/i.test(await page.title())) { out.blocked = "bot check"; return; }
      await shot(page, "top");
      Object.assign(out, await page.evaluate(readPage));
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      for (const [name, y] of [["middle", Math.min(h * 0.35, 3200)], ["footer", h]]) {
        await page.evaluate((t) => window.scrollTo(0, t), y);
        await page.waitForTimeout(700);
        await shot(page, name);
      }
    } finally {
      await ctx.close();
    }
  };
  const phone = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    try {
      const page = await ctx.newPage();
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
      await page.waitForTimeout(1800);
      await shot(page, "phone");
    } finally {
      await ctx.close();
    }
  };
  const [d] = await Promise.allSettled([desk(), phone()]);
  if (d.status === "rejected") out.failed = String(d.reason?.message || d.reason).split("\n")[0].slice(0, 160);
  // Only a page that was really seen is kept: a failure is tried again next time.
  if (out.shots.top && !out.blocked) fs.writeFileSync(path.join(dir, "study.json"), JSON.stringify(out, null, 1));
  return out;
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const img = (f) => (f && fs.existsSync(f) ? `<img src="${pathToFileURL(f).href}">` : "<i></i>");

function sheet(rows) {
  return `<!doctype html><meta charset="utf-8"><title>Study</title><style>
body{margin:0;padding:20px;background:#f4f5f7;color:#14161a;font:15px/1.4 system-ui;width:1560px}
.r{display:grid;grid-template-columns:230px 440px 440px 270px 128px;gap:10px;margin-bottom:14px;background:#fff;padding:12px;border-radius:10px}
img,i{width:100%;height:275px;object-fit:cover;object-position:top;display:block;border-radius:5px;background:#e4e6ea}
b{font-size:19px;display:block;margin-bottom:6px;overflow-wrap:anywhere}p{margin:0 0 6px}u{display:inline-block;width:22px;height:22px;border-radius:50%;border:1px solid #0002;margin-right:3px}
</style>${rows.map((s) => `<div class="r"><div><b>${esc(s.key)}</b><p>${esc((s.fonts || []).slice(0, 3).join(" · "))}</p><p>${(s.colours || []).map((c) => `<u style="background:${esc(c)}"></u>`).join("")}</p><p>h1 ${s.h1px || "?"}px · ${s.media?.images ?? 0} img · ${s.media?.videos ?? 0} video</p><p>${esc((s.motion || []).join(", "))}</p></div>${["top", "middle", "footer", "phone"].map((k) => img(s.shots?.[k])).join("")}</div>`).join("")}`;
}

/** Study every url, a few at a time. Cached ones cost nothing. */
export async function study(urls, { dir, jobs = 4, fresh = false } = {}) {
  const started = Date.now();
  const list = [...new Map(urls.filter((u) => siteKey(u)).map((u) => [siteKey(u), /^https?:/i.test(u) ? u : `https://${u}`])).values()];
  const done = list.map((u) => (fresh ? null : studied(u)));
  const todo = list.map((u, i) => [u, i]).filter(([, i]) => !done[i]);
  let browser = null;
  if (todo.length || dir) {
    const { launch } = await import(pathToFileURL(path.join(HERE, "..", "dev-team", "lib.mjs")).href);
    browser = await launch();
  }
  try {
    const queue = [...todo];
    const n = Math.max(1, Math.min(6, Number(jobs) || 4));
    await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => {
      for (let next; (next = queue.shift()); ) {
        const [u, i] = next;
        done[i] = await studyOne(browser, u);
        const s = done[i];
        console.log(`  ${s.blocked ? "blocked" : s.failed ? "failed " : "looked "} ${s.key}${s.blocked ? ` (${s.blocked})` : s.failed ? ` (${s.failed})` : ""}`);
      }
    }));
    if (dir) {
      fs.mkdirSync(dir, { recursive: true });
      const good = done.filter((s) => s.shots?.top && !s.blocked);
      fs.writeFileSync(path.join(dir, "study.json"), JSON.stringify(done, null, 1));
      fs.writeFileSync(path.join(dir, "index.html"), sheet(good));
      if (good.length) {
        const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
        await page.goto(pathToFileURL(path.resolve(dir, "index.html")).href, { waitUntil: "load" });
        await page.screenshot({ path: path.join(dir, "contact.jpg"), type: "jpeg", quality: 70, fullPage: true });
      }
    }
  } finally {
    await browser?.close();
  }
  return { sites: done, cached: list.length - todo.length, seconds: Math.round((Date.now() - started) / 100) / 10 };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const argv = process.argv.slice(2);
  const val = (f) => { const i = argv.indexOf(f); return i > -1 ? argv[i + 1] : undefined; };
  const flagged = new Set(["--kind", "--dir", "--jobs"].map(val).filter(Boolean));
  const urls = argv.filter((a) => !a.startsWith("--") && !flagged.has(a));
  const kind = val("--kind");
  if (kind) {
    const k = JSON.parse(fs.readFileSync(path.join(HERE, "kinds.json"), "utf8")).kinds[kind];
    if (!k) { console.error(`study: no kind "${kind}" - node brief.mjs --kinds lists them`); process.exit(1); }
    urls.push(...k.look_at);
  }
  if (!urls.length) { console.error("usage: study.mjs [--kind <id>] [url ...] --dir <folder> [--fresh] [--jobs 4]"); process.exit(1); }
  const dir = path.resolve(val("--dir") || "design/study");
  const r = await study(urls, { dir, jobs: val("--jobs"), fresh: argv.includes("--fresh") });
  const good = r.sites.filter((s) => s.shots?.top && !s.blocked).length;
  console.log(`study: ${good} of ${r.sites.length} sites looked at in ${r.seconds}s (${r.cached} from the cache).\nNow LOOK: Read ${path.join(dir, "contact.jpg")}`);
  process.exit(good ? 0 : 1);
}
