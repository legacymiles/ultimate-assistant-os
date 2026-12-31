// Photographs real pages of the running site and reports faults, at 1440 and 390.
//   node docs/superpowers/specs/business-phone/check-live.mjs login pricing dashboard/calls admin/plans [--base http://localhost:3467] [--out dir]
import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
const { chromium } = createRequire(path.join(os.homedir(), ".claude/tools/dev-team/package.json"))("playwright-core");
const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(n); return i < 0 ? d : argv.splice(i, 2)[1]; };
const base = opt("--base", "http://localhost:3467"), out = path.resolve(opt("--out", ".next-preview-shots")); fs.mkdirSync(out, { recursive: true });
const url = (p) => base + (p === "home" ? "/apps/business-phone" : p.startsWith("admin") ? "/apps/business-phone-admin" + p.slice(5) : "/apps/business-phone/" + p);
let b; if (process.env.CHROME_PATH) b = await chromium.launch({ executablePath: process.env.CHROME_PATH }); else for (const channel of ["chrome", "msedge"]) try { b = await chromium.launch({ channel }); break; } catch (e) { if (channel === "msedge") throw e; }
let bad = 0; const say = (p, w, m) => { bad++; console.log(`FAIL ${p} @${w}: ${m}`); };
for (const p of argv) {
  await fetch(url(p)).catch(() => 0); // compile first
  await Promise.all([[1440, 900], [390, 844]].map(async ([w, h]) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce" }), t = await c.newPage(), errs = [];
    t.on("pageerror", (e) => errs.push(e.message)); t.on("console", (m) => m.type() === "error" && errs.push(m.text())); t.on("response", (r) => r.status() >= 400 && r.status() !== 503 && errs.push(`${r.status()} ${r.url()}`));
    try {
      await t.goto(url(p), { waitUntil: "load", timeout: 90000 }); await t.waitForFunction(() => !document.querySelector(".wait-line"), null, { timeout: 45000 }); await t.waitForTimeout(700);
      errs.filter((e) => !/503/.test(e)).forEach((e) => say(p, w, "console: " + e.slice(0, 220)));
      const r = await t.evaluate(() => { const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && !e.closest("[hidden],[inert],dialog:not([open]),.skip"); }; const W = innerWidth, o = [], root = document.querySelector(".bp"); if (!root) return ["not our page"];
        const name = (e) => `<${e.tagName.toLowerCase()}> ${(e.getAttribute("aria-label") || e.textContent || e.name || "").trim().slice(0, 40)}`;
        if (document.documentElement.scrollWidth > W + 1) o.push("page scrolls sideways: " + document.documentElement.scrollWidth);
        for (const e of root.querySelectorAll("*")) { if (!vis(e) || e.closest(".word,.tabs,canvas,svg")) continue; const r = e.getBoundingClientRect(); if (r.right > W + 2 && r.width < W * 3) { o.push("past the right edge: " + name(e)); break; } }
        for (const e of root.querySelectorAll("button,a,input,select,textarea,summary")) { if (!vis(e) || (e.closest("p") && e.tagName === "A")) continue; const r = (/checkbox|radio/.test(e.type) ? e.closest("label") || e : e).getBoundingClientRect(); if (r.height < 43.5) o.push(`target ${Math.round(r.height)}px high: ${name(e)}`); }
        for (const e of root.querySelectorAll("main *")) { if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue; const s = getComputedStyle(e); if (parseFloat(s.fontSize) < 15.9) o.push("text under 16px: " + name(e)); if (e.scrollWidth > e.clientWidth + 2 && s.overflow === "hidden" && s.textOverflow !== "ellipsis") o.push("cut text: " + name(e)); }
        for (const e of root.querySelectorAll("input,select,textarea")) if (vis(e) && !e.labels?.length && !e.getAttribute("aria-label")) o.push("no label: " + name(e));
        for (const i of document.images) if (i.src && !i.naturalWidth && i.loading !== "lazy") o.push("broken picture " + i.src);
        if ([...document.querySelectorAll("h1")].filter((e) => e.getClientRects().length && !e.closest("[hidden],[inert],dialog:not([open])")).length !== 1) o.push("needs exactly one h1");
        const txt = root.innerText; if (/—/.test(txt)) o.push("em dash in the copy"); if (/telnyx|twilio/i.test(txt) && !location.pathname.includes("-admin")) o.push("provider name shown to a customer"); if (/\bbooked\b/i.test(txt)) o.push("says booked"); if (/undefined|NaN|\[object|Invalid Date/.test(txt)) o.push("broken value on the page"); if (/mockup/i.test(txt)) o.push("mentions a mockup");
        if (!root.querySelector("[data-standout]")) o.push("no data-standout"); if (!root.querySelector("[data-component]")) o.push("no data-component");
        for (const a of root.querySelectorAll("a[href]")) if (/^(#|javascript:.*)$/.test(a.getAttribute("href")) || a.getAttribute("href") === "") o.push("dead link: " + name(a));
        return [...new Set(o)].slice(0, 14); });
      r.forEach((m) => say(p, w, m));
      // Pictures below the fold load when they are reached, so walk down once before the photograph.
      await t.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } await Promise.all([...document.images].map((i) => i.complete || new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 5000); }))); scrollTo(0, 0); });
      await t.addStyleTag({ content: "nextjs-portal{display:none}" }); await t.waitForTimeout(300);
      await t.screenshot({ path: path.join(out, `${p.replace(/\?.*/, "-open").replace(/\W+/g, "-")}-${w}.png`), fullPage: true });
    } catch (e) { say(p, w, e.message.slice(0, 200)); }
    await c.close();
  }));
}
await b.close(); console.log(`${argv.length} pages, ${bad} faults, pictures in ${out}`); process.exit(bad ? 1 : 0);
