// node check.mjs [page ...]  : photographs each page at 1440 and 390 and reports faults. No args = every page.
import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import { fileURLToPath, pathToFileURL } from "node:url";
const rq = createRequire(path.join(os.homedir(), ".claude/tools/dev-team/package.json")); const { chromium } = rq("playwright-core");
const here = path.dirname(fileURLToPath(import.meta.url)); const args = process.argv.slice(2);
const pages = args.length ? args.map((a) => a.replace(/\.html$/, "")) : fs.readdirSync(here).filter((f) => f.endsWith(".html") && !/^(board|page-board)/.test(f)).map((f) => f.slice(0, -5));
fs.mkdirSync(path.join(here, "shots"), { recursive: true });
let b; for (const channel of ["chrome", "msedge"]) try { b = await chromium.launch({ channel }); break; } catch {}
let bad = 0; const say = (p, w, m) => { bad++; console.log(`FAIL ${p} @${w}: ${m}`); };
const one = async (p) => { for (const [w, h] of [[1440, 900], [390, 844]]) {
  const c = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" }), t = await c.newPage(); const errs = [];
  t.on("pageerror", (e) => errs.push(e.message)); t.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await t.goto(pathToFileURL(path.join(here, p + ".html")).href, { waitUntil: "load" }); await t.evaluate(() => document.fonts.ready); await t.waitForTimeout(500);
  errs.forEach((e) => say(p, w, "console: " + e.slice(0, 200)));
  const r = await t.evaluate(() => { const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !e.closest("[hidden],dialog:not([open])"); }; const W = innerWidth, o = [];
    const name = (e) => `<${e.tagName.toLowerCase()}> ${(e.getAttribute("aria-label") || e.textContent || e.name || "").trim().slice(0, 40)}`;
    if (document.documentElement.scrollWidth > W + 1) o.push("page scrolls sideways: " + document.documentElement.scrollWidth);
    for (const e of document.querySelectorAll("main *,header *,footer *,aside *")) { if (!vis(e) || e.closest(".word,.tabs,canvas,svg")) continue; const r = e.getBoundingClientRect(); if (r.right > W + 2 && r.width < W * 3 && !e.closest("[data-scroll]")) { o.push("past the right edge: " + name(e)); break; } }
    for (const e of document.querySelectorAll("button,a,input,select,textarea,summary")) { if (!vis(e) || e.closest("p,td small") && e.tagName === "A") continue; const r = (e.type === "checkbox" || e.type === "radio" ? e.closest("label") || e : e).getBoundingClientRect(); if (r.height < 43.5) o.push(`target ${Math.round(r.height)}px high: ${name(e)}`); }
    for (const e of document.querySelectorAll("main *")) { if (!vis(e) || !e.childNodes.length || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue; if (parseFloat(getComputedStyle(e).fontSize) < 15.9) o.push("text under 16px: " + name(e)); if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow === "hidden" && getComputedStyle(e).textOverflow !== "ellipsis") o.push("cut text: " + name(e)); }
    for (const e of document.querySelectorAll("input,select,textarea")) if (vis(e) && !e.labels?.length && !e.getAttribute("aria-label")) o.push("no label: " + name(e));
    for (const i of document.images) if (!i.naturalWidth) o.push("broken picture " + i.src);
    if (document.querySelectorAll("h1").length !== 1 && !document.querySelector("[hidden] h1")) o.push("needs exactly one h1");
    const txt = document.body.innerText; if (/—/.test(txt)) o.push("em dash in the copy"); if (/telnyx|twilio/i.test(txt) && document.body.dataset.shell !== "admin") o.push("provider name shown to a customer"); if (/\bbook(ed|s)\b/i.test(txt)) o.push("says booked: it is a request the business confirms");
    if (!document.querySelector("[data-standout]")) o.push("no data-standout"); if (!document.querySelector("[data-component]")) o.push("no data-component");
    return { o: [...new Set(o)].slice(0, 14), links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")) }; });
  r.o.forEach((m) => say(p, w, m));
  if (w === 1440) for (const l of new Set(r.links)) { if (/^(#$|javascript)/.test(l) || l === "") say(p, w, "dead link " + l); else if (!/^(https?|mailto|tel|sms|#)/.test(l) && !fs.existsSync(path.join(here, l.split(/[?#]/)[0]))) say(p, w, "MISSING PAGE " + l); }
  await t.screenshot({ path: path.join(here, "shots", `${p}-${w}.png`), fullPage: true }); await c.close(); } };
const q = [...pages]; await Promise.all([1, 2, 3].map(async () => { while (q.length) { const p = q.shift(); try { await one(p); } catch (e) { say(p, 0, e.message.slice(0, 200)); } } }));
await b.close(); console.log(`${pages.length} pages, ${bad} faults`); process.exit(bad ? 1 : 0);
