#!/usr/bin/env node
// Queue a live site's pictures and video, see how they are doing, or draw one again.
//
//   node tools/site-media/site-media.mjs plan design/brief.json --site roam   its "media" list, drawn one by one
//   node tools/site-media/site-media.mjs status [--site roam]
//   node tools/site-media/site-media.mjs redraw hero --site roam
//   node tools/site-media/site-media.mjs local design/brief.json --out public/media   draw the stills now, into a folder
//
// The page needs one line: <script src="https://bighomieai.com/site-media.js" data-site="roam" defer></script>
// and data-media="<slot>" on each <img>, <video> or box. The PC helper does the drawing.

import fs from "node:fs";
import path from "node:path";
import { findConnector } from "../jarvis-bridge/agents-wake.mjs";
import { ask, drawImage } from "../jarvis-bridge/site-media.mjs";

const argv = process.argv.slice(2);
const val = (f) => { const i = argv.indexOf(f); return i > -1 ? argv[i + 1] : undefined; };
const [op, what] = argv;
const site = val("--site");
const stop = (words) => { console.error(`site-media: ${words}`); process.exit(1); };
const media = () => { const b = JSON.parse(fs.readFileSync(what, "utf8")); return Array.isArray(b) ? b : b.media; };

if (op === "local") {
  const out = path.resolve(val("--out") || "media");
  fs.mkdirSync(out, { recursive: true });
  for (const m of media().filter((x) => x.type === "image")) {
    const shows = Array.isArray(m.shows) ? m.shows : Array.from({ length: m.count || 1 }, () => m.shows);
    for (const [i, prompt] of shows.entries()) {
      const name = shows.length > 1 ? `${m.slot}-${i + 1}` : m.slot;
      if (fs.readdirSync(out).some((f) => path.parse(f).name === name)) continue;
      const art = await drawImage({ prompt, width: m.width || 1024, height: m.height || 768 });
      fs.writeFileSync(path.join(out, `${name}.${art.ext}`), art.bytes);
      console.log(`${name}  ${art.engine}`);
    }
  }
  process.exit(0);
}

const conn = findConnector();
if (!conn) stop('no jarvis-memory connector on this PC (Jarvis › Memory › "Same memory everywhere")');
const show = (slots) => slots.forEach((s) => console.log(`  ${s.status.padEnd(8)} ${s.kind.padEnd(6)} ${s.id}${s.error ? `  (${s.error})` : ""}`));
try {
  if (op === "plan" && what && site) {
    const { slots } = await ask(conn, { op: "plan", site, media: media() });
    console.log(`${site}: ${slots.length} slots`); show(slots);
  } else if (op === "status") {
    const { sites } = await ask(conn, { op: "status", site });
    if (!sites.length) console.log("Nothing planned yet.");
    for (const s of sites) { console.log(`${s.slug}: ${s.slots.filter((x) => x.status === "ready").length} of ${s.slots.length} on the site`); show(s.slots); }
  } else if (op === "redraw" && what && site) {
    await ask(conn, { op: "redraw", site, slot: what }); console.log(`${what} goes back in line; the old one stays until it lands.`);
  } else stop("plan <brief.json> --site <slug> | status [--site <slug>] | redraw <slot> --site <slug> | local <brief.json> --out <dir>");
} catch (e) {
  stop(e.message);
}
