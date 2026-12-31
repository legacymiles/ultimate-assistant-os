// One file the owner can open anywhere: every screen inlined, so the board
// works from a chat attachment, a download or a USB stick — no sibling files,
// no server. board.html (board.mjs) stays as the linked version for local work.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(here, "..", "screens.json"), "utf8"));
const tokens = readFileSync(join(here, "tokens.css"), "utf8");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const cards = manifest.screens
  .map((s) => {
    const html = readFileSync(join(here, "..", s.file), "utf8")
      .replace('<link rel="stylesheet" href="tokens.css">', `<style>${tokens}</style>`);
    const doc = esc(html);
    return `<section class="card" id="${s.id}">
  <header><span class="id">${s.id}</span><h2>${esc(s.title)}</h2></header>
  <div class="frames">
    <figure class="phone"><div class="vp"><iframe srcdoc="${doc}" title="${s.id} phone" loading="lazy"></iframe></div><figcaption>Phone · 390</figcaption></figure>
    <figure class="desk"><div class="vp"><iframe srcdoc="${doc}" title="${s.id} desktop" loading="lazy"></iframe></div><figcaption>Desktop · 1440</figcaption></figure>
  </div>
</section>`;
  })
  .join("\n");

writeFileSync(
  join(here, "..", "board-standalone.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(manifest.project)}</title><style>
:root{color-scheme:light}*{box-sizing:border-box}
body{margin:0;background:#15120c;color:#F8F2E6;font:16px/1.5 ui-sans-serif,system-ui,"Segoe UI",sans-serif}
.top{position:sticky;top:0;z-index:3;padding:16px 26px;background:rgba(21,18,12,.92);backdrop-filter:blur(14px);border-bottom:1px solid rgba(248,242,230,.14)}
.top h1{margin:0 0 6px;font-size:21px;letter-spacing:-.02em}
.top nav{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}
.top nav a{color:#F3C65E;text-decoration:none;padding:6px 11px;border-radius:9px;background:rgba(243,198,94,.12);font-size:13px}
.hint{color:rgba(248,242,230,.62);font-size:13.5px}
.card{padding:26px;border-bottom:1px solid rgba(248,242,230,.1)}
.card header{display:flex;gap:13px;align-items:baseline;flex-wrap:wrap;margin-bottom:14px}
.card h2{margin:0;font-size:19px;font-weight:600}
.id{font:600 12px ui-monospace,monospace;padding:4px 10px;border-radius:7px;background:#E01B22;color:#fff}
.frames{display:flex;gap:24px;align-items:flex-start;overflow-x:auto;padding-bottom:6px}
figure{margin:0}figcaption{font-size:12.5px;color:rgba(248,242,230,.55);margin-top:7px}
.vp{position:relative;overflow:hidden;border-radius:18px;border:1px solid rgba(248,242,230,.18);background:#fff;box-shadow:0 18px 50px rgba(0,0,0,.5)}
.phone .vp{width:292px;height:632px}.phone iframe{width:390px;height:844px;transform:scale(.75);transform-origin:0 0;border:0}
.desk .vp{width:864px;height:540px}.desk iframe{width:1440px;height:900px;transform:scale(.6);transform-origin:0 0;border:0}
</style></head><body>
<div class="top"><h1>${esc(manifest.project)} · ${manifest.screens.length} screens</h1>
<span class="hint">The picked style — direction 1, marigold and crimson — on every screen a visitor walks through. Each card shows the real file at phone and desktop width. To change one, say "<b>screen-id</b>: the change" and only that file is touched.</span>
<nav>${manifest.screens.map((s) => `<a href="#${s.id}">${s.id}</a>`).join("")}</nav></div>
${cards}
</body></html>
`,
);
console.log(`standalone board: ${manifest.screens.length} screens inlined`);
