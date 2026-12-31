#!/usr/bin/env node
// board — the design review board: every screen of the app side by side, phone and desktop, live.
//
//   node board.mjs design [--out design/board.html] [--sitemap docs/project/sitemap.json]
//   node board.mjs design --shown "how it was delivered"   record that the owner really saw it
//   node board.mjs design --check                         fail unless every screen exists AND it was shown
//   node board.mjs design --skip "why"                     record that this change has nothing visible
//
// The owner, 2026-12-24: "i havent seen one mock up". The board was being built and left on
// disk. A file on disk is not shown, so --check is what fails when that happens again: it is
// cited by the ship gate and the auditor, and "done" is not said while it is red.
//
// Reads design/screens.json (the screen manifest written in Phase 3 — Prompt-to-UI's pattern):
//   { "project": "Shelf", "screens": [ { "id": "design-system", "file": "screens/design-system.html", "title": "Design system" },
//                                     { "id": "home", "file": "screens/home.html", "title": "Home", "page": "home" } ] }
// and writes one self-contained board.html. Each screen card shows its id (the handle the owner uses
// to ask for a change to ONE screen: "home: make the hero shorter"), a phone frame (390) and a desktop
// frame (1440) of the real file, and an Open link. The design-system screen always leads.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

// This file keeps its own copy of parseArgs instead of importing it from lib.mjs,
// because lib.mjs loads playwright-core at module level. board.mjs renders HTML and
// reads a manifest - it needs no browser, and `--check` is a GATE: it has to run in a
// fresh clone, a cloud session or CI with nothing installed. (2026-12-24)
function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

const args = parseArgs();
const dir = path.resolve(args._[0] || "design");
// Every delivery is ALSO recorded machine-wide, because the mockup-gate hook
// (~/.claude/tools/mockup-gate/gate.mjs) is the thing that actually blocks a build until the
// owner has seen a board, and it has to find the receipt without knowing which folder this
// board happened to live in. The folder receipt stays the human-readable one.
const LEDGER = path.join(process.env.MOCKUP_GATE_STATE || path.join(os.homedir(), ".claude", "state", "mockup-gate"), "deliveries.jsonl");
function record(entry) {
  try {
    fs.mkdirSync(path.dirname(LEDGER), { recursive: true });
    fs.appendFileSync(LEDGER, `${JSON.stringify({ at: new Date().toISOString(), dir, session: process.env.CLAUDE_CODE_SESSION_ID || undefined, ...entry })}\n`);
  } catch {
    // Best effort: without it the gate simply stays shut, which is the safe direction.
  }
}

// The escape hatch, with the reason written down. Deliberately BEFORE the manifest is read:
// a change with nothing visible has no board folder at all, so requiring screens.json here
// would make the honest way out the only impossible one.
if (args.skip) {
  const why = String(args.skip);
  if (why.trim().split(/\s+/).length < 3) {
    console.error("board --skip: say WHY in words, e.g. --skip \"pure backend, nothing on screen changes\".");
    process.exit(1);
  }
  record({ how: `SKIPPED: ${why}`, skipped: true });
  console.log(`board: skip recorded - ${why}`);
  process.exit(0);
}

const manifest = JSON.parse(fs.readFileSync(path.join(dir, "screens.json"), "utf8"));
const out = path.resolve(args.out || path.join(dir, "board.html"));
const receipt = path.join(dir, "shown.json");

// Record a delivery. Only ever called AFTER really putting the board in front of the owner —
// SendUserFile, a published artifact, or the bake-off in one of their apps.
if (args.shown) {
  const was = fs.existsSync(receipt) ? JSON.parse(fs.readFileSync(receipt, "utf8")) : { deliveries: [] };
  was.deliveries.push({ at: new Date().toISOString(), how: String(args.shown), screens: manifest.screens.length });
  fs.writeFileSync(receipt, JSON.stringify(was, null, 1));
  record({ how: String(args.shown), screens: manifest.screens.length });
  console.log(`board: shown recorded (${was.deliveries.length}) → ${receipt}`);
  process.exit(0);
}

// The gate. Two ways to be red, and the message says which.
if (args.check) {
  const gone = manifest.screens.filter((s) => !fs.existsSync(path.join(dir, s.file)));
  const shown = fs.existsSync(receipt) && (JSON.parse(fs.readFileSync(receipt, "utf8")).deliveries || []).length > 0;
  if (gone.length) console.error(`board --check: ${gone.length} screen(s) in the manifest have no file: ${gone.map((s) => s.id).join(", ")}`);
  if (!shown) console.error(`board --check: the board was never shown to the owner. A file on disk is not shown — send it\n  (SendUserFile ${path.join(dir, "board.html")}, or publish it and give the link), then record it:\n  node board.mjs ${path.relative(process.cwd(), dir) || "."} --shown "how you delivered it"`);
  if (gone.length || !shown) process.exit(1);
  console.log(`board --check: ${manifest.screens.length} screens, all present, shown to the owner.`);
  process.exit(0);
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const screens = [...manifest.screens].sort((a, b) => (a.id === "design-system" ? -1 : b.id === "design-system" ? 1 : 0));
const missing = screens.filter((s) => !fs.existsSync(path.join(dir, s.file)));
const rel = (f) => path.relative(path.dirname(out), path.join(dir, f)).replace(/\\/g, "/");
const cards = screens.map((s) => `<section class="card" id="${esc(s.id)}">
  <header><span class="id">${esc(s.id)}</span><h2>${esc(s.title || s.id)}</h2>${s.note ? `<p>${esc(s.note)}</p>` : ""}<a class="open" href="${esc(rel(s.file))}" target="_blank">Open ↗</a></header>
  ${fs.existsSync(path.join(dir, s.file)) ? `<div class="frames">
    <figure class="phone"><div class="vp"><iframe src="${esc(rel(s.file))}" loading="lazy" title="${esc(s.id)} phone"></iframe></div><figcaption>Phone · 390</figcaption></figure>
    <figure class="desk"><div class="vp"><iframe src="${esc(rel(s.file))}" loading="lazy" title="${esc(s.id)} desktop"></iframe></div><figcaption>Desktop · 1440</figcaption></figure>
  </div>` : `<div class="missing">Missing file: ${esc(s.file)}</div>`}
</section>`).join("\n");
const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(manifest.project || "App")} — screens</title><style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0a0b0f;color:#eef1f7;font:16px/1.5 ui-sans-serif,system-ui,"Segoe UI",sans-serif}
.top{position:sticky;top:0;z-index:3;display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:18px 28px;background:rgba(10,11,15,.85);backdrop-filter:blur(14px);border-bottom:1px solid rgba(255,255,255,.1)}
.top h1{margin:0;font-size:24px;letter-spacing:-.02em}.top nav{display:flex;gap:8px;flex-wrap:wrap}.top nav a{color:#cfd8ff;text-decoration:none;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.06);min-height:40px;display:inline-flex;align-items:center}
.hint{color:rgba(238,241,247,.6);font-size:14px}.card{padding:28px;border-bottom:1px solid rgba(255,255,255,.08)}
.card header{display:flex;gap:14px;align-items:baseline;flex-wrap:wrap;margin-bottom:16px}.card h2{margin:0;font-size:22px}.card p{margin:0;color:rgba(238,241,247,.6)}
.id{font:600 13px ui-monospace,monospace;padding:4px 10px;border-radius:8px;background:rgba(143,176,255,.16);color:#a9c1ff}.open{margin-left:auto;color:#a9c1ff}
.frames{display:flex;gap:28px;align-items:flex-start;overflow-x:auto}figure{margin:0}figcaption{font-size:13px;color:rgba(238,241,247,.55);margin-top:8px}
.vp{position:relative;overflow:hidden;border-radius:22px;border:1px solid rgba(255,255,255,.14);background:#fff;box-shadow:0 20px 60px rgba(0,0,0,.45)}
.phone .vp{width:292px;height:632px}.phone iframe{width:390px;height:844px;transform:scale(.75);transform-origin:0 0;border:0}
.desk .vp{width:864px;height:540px}.desk iframe{width:1440px;height:900px;transform:scale(.6);transform-origin:0 0;border:0}
.missing{padding:40px;border:2px dashed #ff8aa3;color:#ff8aa3;border-radius:16px}
</style></head><body>
<div class="top"><h1>${esc(manifest.project || "App")} · ${screens.length} screens</h1>
<nav>${screens.map((s) => `<a href="#${esc(s.id)}">${esc(s.title || s.id)}</a>`).join("")}</nav>
<span class="hint">To change one screen, say "<b>screen-id</b>: the change". Only that file is edited.</span></div>
${cards}</body></html>`;
fs.writeFileSync(out, html);
console.log(`board: ${screens.length} screens${missing.length ? `, ${missing.length} MISSING (${missing.map((m) => m.id).join(", ")})` : ""} → ${out}`);
process.exit(missing.length ? 1 : 0);
