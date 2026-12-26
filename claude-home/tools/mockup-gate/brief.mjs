#!/usr/bin/env node
// brief.mjs -- the design brief, checked by a machine before any screen is drawn.
//
// The owner, 2026-12-26: "they need personality … its not using new, cool or
// unique components like dropdowns … every website has the same boring look
// with big blocks and tiles … it shouldnt have the exact same layout as before
// just square boring blocks with a new background color … it has to think of
// which design skills will be best for the users request."
//
// Measured that day: house-standard §2e (the Surprise Engine) had been in force
// for three days and the design bank held ONE line. The rule was prose. So:
//
//   node brief.mjs <brief.json>      check it; on pass, record it (the gate reads
//                                    the record) and add a line to the design bank
//   node brief.mjs --example         print a filled-in brief to copy
//   node brief.mjs --grammar         print the layouts, leads and component jobs
//
// The mockup gate will not let a page, component or stylesheet be written until
// (1) a design lead skill was really invoked in this session, (2) a brief naming
// that skill passed here, and (3) the boards were delivered.

import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STATE_DIR = process.env.MOCKUP_GATE_STATE || path.join(homedir(), ".claude", "state", "mockup-gate");
const BRIEFS = path.join(STATE_DIR, "briefs.jsonl");
const BANK = process.env.DESIGN_BANK || path.join(homedir(), ".claude", "aios", "design-bank.md");

export function loadGrammar(file = path.join(HERE, "grammar.json")) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

const words = (s) => String(s || "").toLowerCase().match(/[a-z0-9]+/g) || [];
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Two axis values are "the same" when they share half their words. */
export function similar(a, b) {
  const A = new Set(words(a).filter((w) => w.length > 2));
  const B = new Set(words(b).filter((w) => w.length > 2));
  if (!A.size || !B.size) return false;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size) >= 0.5;
}

export const AXES = ["ground", "palette", "type", "layout", "hero", "signature", "imagery", "motion"];

/** The last rows of the design bank, as axis objects. */
export function bankRows(md) {
  const rows = [];
  for (const line of String(md || "").split(/\r?\n/)) {
    if (!/^\|\s*\d{4}-\d{2}-\d{2}/.test(line)) continue;
    const c = line.split("|").slice(1, -1).map((x) => x.trim());
    if (c.length < 10) continue;
    const [date, app, ground, palette, type, layout, hero, signature, imagery, motion] = c;
    rows.push({ date, app, ground, palette, type, layout, hero, signature, imagery, motion });
  }
  return rows;
}

/** Pure: every reason this brief fails. Empty array = pass. */
export function checkBrief(b, g, recent = []) {
  const fail = [];
  if (!b || typeof b !== "object") return ["the brief is not a JSON object"];
  if (!String(b.app || "").trim()) fail.push("app: name the app or site");

  // 1. Personality, from THIS request.
  const p = b.personality || {};
  if (words(p.for).length < 3) fail.push("personality.for: who it is for, in a few words (e.g. 'creators filming daily shorts')");
  const feel = (Array.isArray(p.feeling) ? p.feeling : String(p.feeling || "").split(/[,;/]+/)).map((x) => String(x).trim()).filter(Boolean);
  if (feel.length < 3) fail.push("personality.feeling: three words for how it should FEEL");
  const bland = feel.filter((f) => g.bland_feelings.includes(f.toLowerCase()));
  if (feel.length >= 3 && feel.length - bland.length < 2)
    fail.push(`personality.feeling: ${bland.join(", ")} describe every website ever made - use words that only fit this one (e.g. 'backstage, electric, mischievous')`);
  if (words(p.metaphor).length < 4) fail.push("personality.metaphor: the world this site lives in, in one phrase (e.g. 'a TV control room ten seconds before going live')");
  if (words(p.voice).length < 3) fail.push("personality.voice: how the copy talks (e.g. 'a hype producer in your ear, short and cheeky')");

  // 2. The design skill, chosen for this request.
  const lead = String(b.lead?.skill || "").trim();
  if (!lead) fail.push("lead.skill: name the design skill that leads this build");
  else if (!g.leads[lead]) fail.push(`lead.skill: "${lead}" is not a design lead. Pick one of: ${Object.keys(g.leads).filter((k) => !/alias/.test(g.leads[k])).join(", ")}`);
  if (words(b.lead?.why).length < 6) fail.push("lead.why: one sentence on why THIS skill fits THIS request");

  // 3. Layout: not the tile grid, and not the last build's.
  const layout = String(b.layout || "").trim();
  const custom = /^custom:/i.test(layout);
  if (!layout) fail.push(`layout: pick an archetype (node brief.mjs --grammar) or "custom: <what it is>"`);
  else if (g.banned_layouts.some((x) => norm(layout) === norm(x) || norm(layout).startsWith(norm(x))))
    fail.push(`layout: "${layout}" is the boring default the owner named - pick an archetype`);
  else if (custom && words(layout).length < 7) fail.push("layout: a custom layout needs a real description (six words or more)");
  else if (!custom && !g.layouts[norm(layout)]) fail.push(`layout: "${layout}" is not in the grammar - use an id from --grammar, or "custom: <description>"`);

  // 4. Three directions that differ in LAYOUT, not colour.
  const dirs = Array.isArray(b.directions) ? b.directions : [];
  if (dirs.length !== 3) fail.push("directions: exactly three (As asked / Polished / Bold), each {name, layout, lead}");
  else {
    const lays = new Set(dirs.map((d) => norm(d.layout)));
    if (lays.size < 3) fail.push("directions: the three must use three DIFFERENT layouts - a new background colour is not a new direction");
    const leads = new Set(dirs.map((d) => String(d.lead || "").trim()).filter(Boolean));
    if (leads.size < 2) fail.push("directions: draw them from at least two different design skills");
    for (const d of dirs) if (d.lead && !g.leads[d.lead]) fail.push(`directions: "${d.lead}" is not a design lead`);
    for (const d of dirs) if (g.banned_layouts.some((x) => norm(d.layout) === norm(x))) fail.push(`directions: "${d.layout}" is the tile-grid default`);
  }

  // 5. The signature moment.
  if (words(b.signature).length < 6) fail.push("signature: the one interaction nobody else has, in a sentence");

  // 6. Components that are not cards.
  const comps = Array.isArray(b.components) ? b.components : [];
  if (comps.length < 4) fail.push("components: at least four, each {name, registry, job}");
  else {
    const reg = (r) => g.registries.includes(String(r || "").toLowerCase()) || /^https?:\/\//.test(String(r || ""));
    const bad = comps.filter((c) => !c.name || !reg(c.registry) || !g.component_jobs.includes(String(c.job || "").toLowerCase()));
    if (bad.length) fail.push(`components: ${bad.map((c) => c.name || "?").join(", ")} need a name, a known registry (or URL) and a job from --grammar`);
    const real = comps.filter((c) => String(c.registry || "").toLowerCase() !== "custom");
    if (real.length < 3) fail.push("components: at least three from a real registry (Magic UI, Aceternity, 21st.dev, React Bits, Origin UI…), not all hand-made");
    const jobs = new Set(comps.map((c) => String(c.job || "").toLowerCase()));
    if (jobs.size < 3) fail.push("components: cover at least three different jobs");
    if (![...jobs].some((j) => g.control_jobs.includes(j)))
      fail.push("components: at least one is a CONTROL (dropdown, menu, select, picker, command, tabs, toggle, input, drawer) - the owner named default dropdowns as the problem");
    if (comps.filter((c) => String(c.job).toLowerCase() === "card").length > 1) fail.push("components: one card style at most - cards are what every site already has");
    // The pieces every AI-made site already uses: allowed, but only with a reason.
    const worn = comps.filter((c) => (g.overused || []).some((o) => String(c.name || "").toLowerCase().includes(o)) && words(c.reason).length < 6);
    if (worn.length) fail.push(`components: ${worn.map((c) => c.name).join(", ")} - on every AI-made site already. Swap for something that acts out this site's world, or add "reason" (why it belongs HERE, six words or more)`);
  }

  // 7. The owner's own sources (owner, 2026-12-26: "it has to use the websites that i gave u
  //    before for components and ideas like, 21st.dev, awwards, etc.").
  const refs = Array.isArray(b.references) ? b.references : [];
  const host = (r) => String(r.url || r.source || "").toLowerCase();
  const isGallery = (r) => (g.reference_galleries || []).some((d) => host(r).includes(d));
  const isRegistry = (r) => (g.reference_registries || []).some((d) => host(r).includes(d));
  if (!refs.some(isGallery)) fail.push("references: at least one site you really looked at on Awwwards, Codrops, Godly, Siteinspire, Lapa… - {url, took: what you are taking from it}");
  if (!refs.some(isRegistry)) fail.push("references: at least one component page on 21st.dev, Magic UI, Aceternity, React Bits, Kokonut, Cult, Skiper… - {url, took}");
  const vague = refs.filter((r) => words(r.took).length < 4);
  if (vague.length) fail.push(`references: say what you are taking from ${vague.map(host).join(", ")} (four words or more)`);

  // 8. Generated assets from the owner's free studio - never a plain page (owner: "i have really
  //    cool design skills that should be using my h3 video to make super cool scroll videos, or loops").
  const assets = (Array.isArray(b.assets) ? b.assets : []).map((a) => String(a.skill || a).trim());
  if (!assets.some((a) => (g.asset_skills || []).includes(a)))
    fail.push(`assets: name at least one asset skill this build uses ({skill, makes}) - ${(g.asset_skills || []).slice(0, 10).join(", ")}…`);

  // 9. Novelty against the last three builds.
  const ax = b.axes || {};
  const missing = AXES.filter((k) => !String(ax[k] || "").trim());
  if (missing.length) fail.push(`axes: fill ${missing.join(", ")} (they go into the design bank)`);
  else {
    // One row per app (its newest), so a re-planned build is not counted twice.
    const latest = [...new Map(recent.map((r) => [r.app, r])).values()];
    for (const r of latest.slice(-3)) {
      const same = AXES.filter((k) => similar(ax[k], r[k]));
      const differ = AXES.length - same.length;
      if (differ < 4) fail.push(`axes: only ${differ} of 8 differ from ${r.app} (${r.date}) - same ${same.join(", ")}. Change at least four, including ground and layout`);
      else if (same.includes("ground")) fail.push(`axes.ground: same ground as ${r.app} (${r.date}) - "${r.ground}"`);
      else if (same.includes("layout")) fail.push(`axes.layout: same layout as ${r.app} (${r.date}) - "${r.layout}"`);
    }
  }
  return fail;
}

export const EXAMPLE = {
  app: "Creator Studio",
  request: "a content creator studio page - it should feel exciting, with personality",
  personality: {
    for: "creators who film, cut and post short videos every day",
    feeling: ["backstage", "electric", "mischievous"],
    metaphor: "a TV control room ten seconds before going live",
    voice: "a hype producer in your ear - short, cheeky, counts you in",
  },
  lead: { skill: "interactive-web-studio", why: "the signature is a live on-air mechanic with sound and motion, which is its speciality" },
  specialists: ["animate", "promo-poster", "dataviz"],
  layout: "control-room",
  directions: [
    { name: "As asked", layout: "control-room", lead: "interactive-web-studio" },
    { name: "Polished", layout: "broadcast-ticker", lead: "cinematic-ui" },
    { name: "Bold", layout: "kinetic-poster", lead: "awwwards" },
  ],
  references: [
    { url: "https://www.awwwards.com/sites/messenger", took: "a world you move through instead of stacked sections" },
    { url: "https://kokonutui.com/docs/components/status-island", took: "the render queue living in a morphing status pill" },
  ],
  assets: [
    { skill: "promo-poster", makes: "key art for each show in the scene switcher" },
    { skill: "h3-scroll-world", makes: "a looping studio fly-through behind the GO LIVE moment" },
  ],
  signature: "press GO LIVE and the whole studio counts down, the tally lights go red and your drafts roll like a broadcast",
  components: [
    { name: "Scene-switcher nav (Morphic Navbar)", registry: "kokonut", job: "navigation" },
    { name: "Render queue in a Status Island", registry: "kokonut", job: "feedback" },
    { name: "Animated dropdown with layout morph", registry: "motion-primitives", job: "dropdown" },
    { name: "Command palette", registry: "cmdk", job: "command" },
    { name: "Number Flow view counter", registry: "number-flow", job: "text" },
    { name: "Clip Trimmer on a real filmstrip", registry: "kokonut", job: "media" },
  ],
  axes: {
    ground: "cyclorama off-white studio wall with tungsten light spill",
    palette: "tally-light red + chroma-key green on graphite ink",
    type: "condensed grotesk display + SMPTE timecode mono for every number",
    layout: "control-room monitors around a programme feed",
    hero: "GO LIVE countdown that lights the whole page",
    signature: "tally lights and a live timecode on every draft",
    imagery: "promo-poster key art per show, real creator thumbnails",
    motion: "snappy cuts with a broadcast wipe, springy knobs",
  },
  dir: "docs/project/design",
};

function record(b, file) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const entry = { at: new Date().toISOString(), app: b.app, lead: b.lead.skill, layout: b.layout, file: path.resolve(file) };
  fs.appendFileSync(BRIEFS, JSON.stringify(entry) + "\n");
  try {
    const ax = b.axes;
    const cell = (s) => String(s).replace(/\|/g, "/").replace(/\s+/g, " ").trim();
    const row = `| ${entry.at.slice(0, 10)} | ${cell(b.app)} | ${AXES.map((k) => cell(ax[k])).join(" | ")} | planned (lead ${cell(b.lead.skill)}) |`;
    // Re-running a brief for the same app replaces its planned line instead of adding another.
    const nl = /\r\n/.test(fs.readFileSync(BANK, "utf8")) ? "\r\n" : "\n";
    const kept = fs.readFileSync(BANK, "utf8").split(/\r?\n/).filter((l) => !(l.includes(`| ${cell(b.app)} |`) && /\| planned \(lead /.test(l)));
    while (kept.length && kept[kept.length - 1] === "") kept.pop();
    fs.writeFileSync(BANK, kept.join(nl) + nl + row + nl);
  } catch {
    // The bank is a convenience; the brief record above is what the gate reads.
  }
  return entry;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const arg = process.argv[2];
  const g = loadGrammar();
  if (!arg || arg === "--help") {
    console.log("usage: node brief.mjs <brief.json> | --example | --grammar");
    process.exit(arg ? 0 : 1);
  }
  if (arg === "--example") {
    console.log(JSON.stringify(EXAMPLE, null, 2));
    process.exit(0);
  }
  if (arg === "--grammar") {
    console.log("LEADS (pick the one that fits the request):");
    for (const [k, v] of Object.entries(g.leads)) if (!/^alias/.test(v)) console.log(`  ${k.padEnd(32)} ${v}`);
    console.log("\nLAYOUTS (never card-grid / tile-grid / hero-plus-cards):");
    for (const [k, v] of Object.entries(g.layouts)) console.log(`  ${k.padEnd(22)} ${v}`);
    console.log(`\nCOMPONENT JOBS: ${g.component_jobs.join(", ")}`);
    console.log(`CONTROLS (need one): ${g.control_jobs.join(", ")}`);
    console.log(`REGISTRIES: ${g.registries.join(", ")} (or a URL)`);
    console.log(`FEELING WORDS THAT FIT EVERY SITE (avoid): ${g.bland_feelings.join(", ")}`);
    process.exit(0);
  }
  let b;
  try {
    b = JSON.parse(fs.readFileSync(arg, "utf8"));
  } catch (e) {
    console.error(`brief: cannot read ${arg}: ${e.message}`);
    process.exit(1);
  }
  let recent = [];
  try {
    recent = bankRows(fs.readFileSync(BANK, "utf8")).filter((r) => r.app !== b.app);
  } catch {
    // No bank yet: nothing to differ from, which is fine for the first build.
  }
  const fail = checkBrief(b, g, recent);
  if (fail.length) {
    console.error(`brief: ${fail.length} problem(s) - fix and run again:\n` + fail.map((f) => `  ✗ ${f}`).join("\n"));
    process.exit(1);
  }
  const e = record(b, arg);
  console.log(`brief: passed - ${b.app}, lead ${e.lead}, layout ${e.layout}. Recorded for the mockup gate and added to the design bank.`);
  console.log("next: the three style directions (one per entry in directions), delivered, then board.mjs --shown.");
}
