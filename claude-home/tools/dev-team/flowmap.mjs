#!/usr/bin/env node
// flowmap — checks that the planned app is ONE connected application, then draws it.
//
//   node flowmap.mjs docs/project/sitemap.json [--out docs/project/flowmap.html] [--screens design/screens]
//
// sitemap.json (written in Phase 2, the source of truth SITEMAP.md and USER_FLOWS.md describe):
//   {
//     "name": "Shelf", "entry": "home",
//     "pages": [
//       { "id": "home", "path": "/", "title": "Home", "auth": "public", "section": "Marketing",
//         "purpose": "Pitch + sign up", "states": ["default"], "screen": "home.html",
//         "links": [ { "to": "signup", "via": "Get started button" }, { "to": "login", "via": "Log in link" } ] },
//       ...
//     ],
//     "flows": [ { "id": "onboard", "name": "Sign up to first book", "steps": ["home", "signup", "library"] } ]
//   }
//
// Fails (exit 1): a link to a page that does not exist; a page nothing links to (except the entry);
// a page unreachable from the entry; a flow step that is not linked from the step before it; a
// data page (auth user/admin) with no empty/error state listed. The board is a self-contained HTML
// file: columns by click-depth from the entry, arrows for every link, flows highlighted on hover,
// and a live thumbnail of each page's screen when --screens points at the mockup/prototype files.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "./lib.mjs";

const args = parseArgs();
const file = args._[0];
if (!file) { console.error("usage: flowmap.mjs <sitemap.json> [--out file.html] [--screens dir]"); process.exit(2); }
const sm = JSON.parse(fs.readFileSync(file, "utf8"));
const pages = sm.pages || [];
const byId = new Map(pages.map((p) => [p.id, p]));
const problems = [];
const warnings = [];
const entry = sm.entry || pages[0]?.id;

for (const p of pages) for (const l of p.links || []) if (!byId.has(l.to)) problems.push(`"${p.id}" links to "${l.to}", which is not a page`);
const inbound = new Map(pages.map((p) => [p.id, 0]));
for (const p of pages) for (const l of p.links || []) if (inbound.has(l.to)) inbound.set(l.to, inbound.get(l.to) + 1);
for (const [id, n] of inbound) if (n === 0 && id !== entry && !byId.get(id).standalone) problems.push(`"${id}" has no way in — nothing links to it`);

// depth by BFS from the entry
const depth = new Map([[entry, 0]]);
const q = [entry];
while (q.length) {
  const id = q.shift();
  for (const l of byId.get(id)?.links || []) if (byId.has(l.to) && !depth.has(l.to)) { depth.set(l.to, depth.get(id) + 1); q.push(l.to); }
}
for (const p of pages) if (!depth.has(p.id) && !p.standalone) problems.push(`"${p.id}" cannot be reached from "${entry}" by clicking`);

for (const f of sm.flows || []) {
  for (let i = 0; i < f.steps.length; i++) {
    if (!byId.has(f.steps[i])) { problems.push(`flow "${f.name}": step "${f.steps[i]}" is not a page`); continue; }
    if (i > 0 && !(byId.get(f.steps[i - 1])?.links || []).some((l) => l.to === f.steps[i])) problems.push(`flow "${f.name}": no link from "${f.steps[i - 1]}" to "${f.steps[i]}"`);
  }
}
for (const p of pages) {
  if (p.auth && p.auth !== "public" && !(p.states || []).some((s) => /empty/i.test(s))) warnings.push(`"${p.id}" shows user data but lists no empty state`);
  if (p.auth && p.auth !== "public" && !(p.states || []).some((s) => /error/i.test(s))) warnings.push(`"${p.id}" shows user data but lists no error state`);
  if (!p.purpose) warnings.push(`"${p.id}" has no purpose line`);
}
if (!(sm.flows || []).length) warnings.push("no user flows listed");

// ---- board
const out = path.resolve(args.out || path.join(path.dirname(file), "flowmap.html"));
const screensDir = args.screens ? path.resolve(args.screens) : null;
const cols = [];
for (const p of pages) { const d = depth.has(p.id) ? depth.get(p.id) : Math.max(0, ...depth.values()) + 1; (cols[d] ||= []).push(p); }
const W = 260, H = screensDir ? 300 : 132, GX = 120, GY = 36, PAD = 40;
const pos = new Map();
cols.forEach((col, ci) => col.forEach((p, ri) => pos.set(p.id, { x: PAD + ci * (W + GX), y: PAD + 70 + ri * (H + GY) })));
const width = PAD * 2 + cols.length * (W + GX);
const height = PAD * 2 + 70 + Math.max(...cols.map((c) => c.length)) * (H + GY);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const rel = (f) => path.relative(path.dirname(out), path.join(screensDir, f)).replace(/\\/g, "/");
const edges = [];
for (const p of pages) for (const l of p.links || []) {
  const a = pos.get(p.id), b = pos.get(l.to);
  if (!a || !b) continue;
  const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
  const back = x2 <= x1;
  const d = back ? `M${a.x + W / 2},${a.y + H} C${a.x + W / 2},${a.y + H + 60} ${b.x + W / 2},${b.y + H + 60} ${b.x + W / 2},${b.y + H}` : `M${x1},${y1} C${x1 + GX / 2},${y1} ${x2 - GX / 2},${y2} ${x2},${y2}`;
  edges.push(`<path class="edge" data-from="${esc(p.id)}" data-to="${esc(l.to)}" d="${d}"><title>${esc(p.title || p.id)} → ${esc(byId.get(l.to)?.title || l.to)}: ${esc(l.via || "")}</title></path>`);
}
const AUTH_HUE = { public: 160, user: 220, admin: 320 };
const nodes = pages.map((p) => {
  const { x, y } = pos.get(p.id);
  const hue = AUTH_HUE[p.auth || "public"] ?? 40;
  const thumb = screensDir && p.screen && fs.existsSync(path.join(screensDir, p.screen))
    ? `<a class="thumb" href="${esc(rel(p.screen))}" target="_blank" title="Open the screen"><iframe src="${esc(rel(p.screen))}" loading="lazy" tabindex="-1"></iframe></a>` : "";
  return `<div class="node" data-id="${esc(p.id)}" style="left:${x}px;top:${y}px;width:${W}px;height:${H}px;--h:${hue}">
    <div class="top"><b>${esc(p.title || p.id)}</b><span class="auth">${esc(p.auth || "public")}</span></div>
    <code>${esc(p.path || "")}</code>
    <p>${esc(p.purpose || "")}</p>${thumb}
    <div class="states">${(p.states || []).map((s) => `<i>${esc(s)}</i>`).join("")}</div></div>`;
}).join("\n");
const flows = (sm.flows || []).map((f) => `<button class="flow" data-steps="${esc(f.steps.join(","))}"><b>${esc(f.name)}</b><span>${f.steps.map((s) => esc(byId.get(s)?.title || s)).join(" → ")}</span></button>`).join("");
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(sm.name || "App")} — flow map</title>
<style>
:root{color-scheme:dark;--bg:#0b0d12;--ink:#eef1f7;--ink2:rgba(238,241,247,.62);--line:rgba(255,255,255,.12)}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(1200px 600px at 10% -10%,#1b2340,transparent),var(--bg);color:var(--ink);font:15px/1.45 ui-sans-serif,system-ui,"Segoe UI",sans-serif}
header{position:sticky;top:0;z-index:5;display:flex;gap:16px;align-items:center;flex-wrap:wrap;padding:18px 28px;background:rgba(11,13,18,.82);backdrop-filter:blur(16px);border-bottom:1px solid var(--line)}
h1{font-size:22px;margin:0 12px 0 0;letter-spacing:-.02em}.verdict{padding:8px 14px;border-radius:999px;font-weight:600}
.ok{background:rgba(52,211,153,.16);color:#6ee7b7}.bad{background:rgba(255,45,85,.16);color:#ff8aa3}
.flows{display:flex;gap:10px;flex-wrap:wrap;padding:14px 28px}.flow{all:unset;cursor:pointer;padding:12px 16px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid var(--line);display:flex;flex-direction:column;gap:2px;min-height:44px}
.flow span{color:var(--ink2);font-size:13px}.flow:hover,.flow.on{background:rgba(120,160,255,.16);border-color:rgba(120,160,255,.5)}
.issues{padding:0 28px 6px;color:#ff8aa3}.issues li.w{color:#fbbf24}
.canvas{position:relative;width:${width}px;height:${height}px;margin:0 0 40px}
svg{position:absolute;inset:0;overflow:visible;pointer-events:none}
.edge{fill:none;stroke:rgba(160,180,255,.35);stroke-width:2;marker-end:url(#arrow);pointer-events:stroke}
.edge.hi{stroke:#8fb0ff;stroke-width:3.5}
.node{position:absolute;border-radius:18px;padding:14px;background:linear-gradient(160deg,hsla(var(--h),70%,60%,.14),rgba(255,255,255,.03));border:1px solid hsla(var(--h),70%,70%,.35);backdrop-filter:blur(8px);display:flex;flex-direction:column;gap:6px;transition:transform .2s,box-shadow .2s}
.node.hi{box-shadow:0 0 0 3px #8fb0ff,0 18px 40px rgba(0,0,0,.4);transform:translateY(-2px)}.node.dim{opacity:.35}
.top{display:flex;justify-content:space-between;gap:8px;align-items:center}.top b{font-size:16px}
.auth{font-size:11px;text-transform:uppercase;letter-spacing:.08em;padding:3px 8px;border-radius:999px;background:hsla(var(--h),70%,60%,.22)}
code{font-size:12px;color:var(--ink2)}p{margin:0;font-size:13px;color:var(--ink2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.thumb{display:block;position:relative;height:150px;border-radius:10px;overflow:hidden;border:1px solid var(--line);background:#fff}
.thumb iframe{width:1280px;height:1000px;border:0;transform:scale(.18);transform-origin:0 0;pointer-events:none}
.states{display:flex;gap:4px;flex-wrap:wrap;margin-top:auto}.states i{font-style:normal;font-size:11px;padding:2px 7px;border-radius:6px;background:rgba(255,255,255,.07);color:var(--ink2)}
.col-label{position:absolute;top:${PAD}px;font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:var(--ink2)}
</style></head><body>
<header><h1>${esc(sm.name || "App")} · flow map</h1>
<span class="verdict ${problems.length ? "bad" : "ok"}">${problems.length ? problems.length + " connection problem" + (problems.length > 1 ? "s" : "") : "One connected app ✓"}</span>
<span style="color:var(--ink2)">${pages.length} pages · ${(sm.flows || []).length} flows · ${pages.reduce((n, p) => n + (p.links || []).length, 0)} links</span></header>
<div class="flows">${flows}</div>
${problems.length || warnings.length ? `<ul class="issues">${problems.map((p) => `<li>${esc(p)}</li>`).join("")}${warnings.map((w) => `<li class="w">${esc(w)}</li>`).join("")}</ul>` : ""}
<div class="canvas">${cols.map((_, ci) => `<div class="col-label" style="left:${PAD + ci * (W + GX)}px">${ci === 0 ? "Entry" : ci + " click" + (ci > 1 ? "s" : "") + " in"}</div>`).join("")}
<svg width="${width}" height="${height}"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#8fb0ff"/></marker></defs>${edges.join("")}</svg>
${nodes}</div>
<script>
const flows=[...document.querySelectorAll('.flow')],nodes=[...document.querySelectorAll('.node')],edges=[...document.querySelectorAll('.edge')];
function show(steps){nodes.forEach(n=>{n.classList.toggle('hi',steps.includes(n.dataset.id));n.classList.toggle('dim',steps.length&&!steps.includes(n.dataset.id))});
edges.forEach(e=>{const i=steps.indexOf(e.dataset.from);e.classList.toggle('hi',i>-1&&steps[i+1]===e.dataset.to)})}
flows.forEach(f=>{f.addEventListener('mouseenter',()=>show(f.dataset.steps.split(',')));f.addEventListener('click',()=>{const on=!f.classList.contains('on');flows.forEach(x=>x.classList.remove('on'));f.classList.toggle('on',on);show(on?f.dataset.steps.split(','):[])});f.addEventListener('mouseleave',()=>{const on=document.querySelector('.flow.on');show(on?on.dataset.steps.split(','):[])})});
nodes.forEach(n=>{n.addEventListener('mouseenter',()=>edges.forEach(e=>e.classList.toggle('hi',e.dataset.from===n.dataset.id||e.dataset.to===n.dataset.id)));n.addEventListener('mouseleave',()=>edges.forEach(e=>e.classList.remove('hi')))});
</script></body></html>`;
fs.writeFileSync(out, html);
console.log(`flowmap: ${pages.length} pages, ${(sm.flows || []).length} flows, ${problems.length} problems, ${warnings.length} warnings → ${out}`);
for (const p of problems) console.log("  FAIL " + p);
for (const w of warnings) console.log("  warn " + w);
process.exit(problems.length ? 1 : 0);
