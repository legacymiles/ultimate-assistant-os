#!/usr/bin/env node
// project — the project's memory and phase state, so any session can pick up exactly where the last stopped.
//
//   node project.mjs init <root> --name "Shelf" [--docs docs/project] [--depth commercial] [--stack "Next.js + Supabase"]
//        copies the doc templates (never overwrites), writes STATE.json, git-inits a new folder, registers it
//   node project.mjs status [root]          phases, which docs are still unfilled, the next step
//   node project.mjs last                   status of the most recently touched project on this machine
//   node project.mjs list                   every registered project
//   node project.mjs phase <phase> <pending|in_progress|done|approved|blocked> [note] [--root dir]
//   node project.mjs set <key> <value> [--root dir]     e.g. set app.url http://localhost:3000, set app.start "npm run dev"
//
// Phases, in order: discover, architecture, design, prototype, build, test, repair, ship.
// Approval gates (the owner must say yes): discover (features), design (look), prototype (experience).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs, slug } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(os.homedir(), ".claude/skills/app-pipeline/templates");
const REGISTRY = path.join(HERE, "projects.json");
const PHASES = ["discover", "architecture", "design", "prototype", "build", "test", "repair", "ship"];
const GATES = new Set(["discover", "design", "prototype"]);
const NEXT = {
  discover: "Run /discover — spec + feature picks, then the owner approves the feature list",
  architecture: "Run /architecture — sitemap.json, flow map (must say 'One connected app'), data model",
  design: "Run /design — DESIGN_SYSTEM.md + design-system screen first, then every screen; owner picks/approves",
  prototype: "Run /prototype — wire the screens with real links and interactions; click-audit must be 0 fail",
  build: "Run /build — data first, then the main page on real data, forms, other pages, auth, integrations",
  test: "Run /test — journeys + click-audit on the RUNNING app, phone and desktop",
  repair: "Run /repair — fix each failure at its root, rerun it, then the full suite",
  ship: "Run /ship-app — acceptance report against PROJECT_SPEC, security gate, deploy status",
};

const args = parseArgs();
const [cmd, ...pos] = args._;
const now = () => new Date().toISOString();
const readReg = () => (fs.existsSync(REGISTRY) ? JSON.parse(fs.readFileSync(REGISTRY, "utf8")) : []);
const writeReg = (r) => fs.writeFileSync(REGISTRY, JSON.stringify(r, null, 2));

function findState(root) {
  const tries = [];
  if (root) tries.push(path.resolve(root));
  else {
    let d = process.cwd();
    while (true) { tries.push(d); const up = path.dirname(d); if (up === d) break; d = up; }
  }
  for (const r of tries) {
    for (const docs of ["docs/project", "."]) {
      const f = path.join(r, docs, "STATE.json");
      if (fs.existsSync(f)) return f;
    }
    // inside the plugins app: docs/superpowers/specs/<slug>/STATE.json
    const specs = path.join(r, "docs/superpowers/specs");
    if (fs.existsSync(specs)) {
      const hits = fs.readdirSync(specs).map((d) => path.join(specs, d, "STATE.json")).filter((f) => fs.existsSync(f));
      if (hits.length) return hits.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    }
  }
  if (!root) { const reg = readReg().sort((a, b) => b.updated.localeCompare(a.updated)); const cwd = process.cwd().toLowerCase(); const hit = reg.find((p) => cwd.startsWith(p.root.toLowerCase())); if (hit) return path.join(hit.docs, "STATE.json"); }
  return null;
}
const load = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
function save(f, s) {
  s.updated = now();
  fs.writeFileSync(f, JSON.stringify(s, null, 2));
  const reg = readReg().filter((p) => p.docs.toLowerCase() !== path.dirname(f).toLowerCase());
  reg.push({ name: s.name, root: s.root, docs: path.dirname(f), phase: s.phase, updated: s.updated });
  writeReg(reg);
}

function status(f) {
  const s = load(f);
  const docs = path.dirname(f);
  console.log(`\n${s.name}  ·  depth ${s.depth}  ·  ${s.stack || "stack not chosen"}\nroot  ${s.root}\ndocs  ${docs}\n`);
  for (const p of PHASES) {
    const st = s.phases[p]?.status || "pending";
    const mark = { done: "✓", approved: "✓✓", in_progress: "▶", blocked: "✗", pending: "·" }[st] || "·";
    console.log(`  ${mark.padEnd(2)} ${p.padEnd(13)} ${st}${GATES.has(p) ? "  (owner approval gate)" : ""}${s.phases[p]?.note ? "  — " + s.phases[p].note : ""}`);
  }
  const unfilled = fs.readdirSync(docs).filter((d) => d.endsWith(".md")).map((d) => [d, (fs.readFileSync(path.join(docs, d), "utf8").match(/\{\{[^}]+\}\}/g) || []).length]).filter(([, n]) => n);
  if (unfilled.length) console.log(`\n  docs still holding template blanks: ${unfilled.map(([d, n]) => `${d} (${n})`).join(", ")}`);
  if (s.app?.url) console.log(`\n  app: ${s.app.url}${s.app.start ? `  (start: ${s.app.start})` : ""}`);
  const next = PHASES.find((p) => !["done", "approved"].includes(s.phases[p]?.status));
  console.log(`\n  next: ${next ? NEXT[next] : "Shipped. Changes go through /discover (delta) → the phase they touch."}\n`);
}

if (cmd === "init") {
  const root = path.resolve(pos[0] || ".");
  const name = args.name || path.basename(root);
  const docs = path.resolve(root, args.docs || "docs/project");
  fs.mkdirSync(docs, { recursive: true });
  const copied = [];
  for (const t of fs.readdirSync(TEMPLATES)) {
    const src = path.join(TEMPLATES, t);
    if (!fs.statSync(src).isFile()) continue;
    const dst = path.join(docs, t);
    if (fs.existsSync(dst)) continue;
    fs.writeFileSync(dst, fs.readFileSync(src, "utf8").replaceAll("{{PROJECT_NAME}}", name).replaceAll("{{DATE}}", now().slice(0, 10)));
    copied.push(t);
  }
  let inRepo = true;
  try { execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: root, stdio: "ignore" }); } catch { inRepo = false; }
  if (!inRepo) execFileSync("git", ["init", "-q"], { cwd: root });
  const f = path.join(docs, "STATE.json");
  const s = fs.existsSync(f) ? load(f) : {
    name, slug: slug(name), root, created: now(), depth: args.depth || "commercial", stack: args.stack || "",
    phase: "discover", phases: Object.fromEntries(PHASES.map((p) => [p, { status: "pending" }])), app: {}, prototype: {},
  };
  s.phases.discover.status = s.phases.discover.status === "pending" ? "in_progress" : s.phases.discover.status;
  save(f, s);
  console.log(`project ${name}: ${copied.length ? "added " + copied.join(", ") : "docs already present"}${inRepo ? "" : " · git initialised"}`);
  status(f);
} else if (cmd === "status" || cmd === "last") {
  let f = cmd === "last" ? null : findState(pos[0]);
  if (cmd === "last" || !f) {
    const reg = readReg().sort((a, b) => b.updated.localeCompare(a.updated));
    if (!reg.length) { console.log("no projects registered yet — start one with /new-project"); process.exit(0); }
    f = path.join(reg[0].docs, "STATE.json");
  }
  if (!fs.existsSync(f)) { console.log("STATE.json missing at " + f); process.exit(1); }
  status(f);
} else if (cmd === "list") {
  for (const p of readReg().sort((a, b) => b.updated.localeCompare(a.updated))) console.log(`${p.updated.slice(0, 16).replace("T", " ")}  ${p.phase.padEnd(12)} ${p.name}  —  ${p.root}`);
} else if (cmd === "phase") {
  const [phase, st, ...note] = pos;
  if (!PHASES.includes(phase)) { console.error("phase must be one of " + PHASES.join(", ")); process.exit(1); }
  if (!["pending", "in_progress", "done", "approved", "blocked"].includes(st)) { console.error("status must be pending|in_progress|done|approved|blocked"); process.exit(1); }
  const f = findState(args.root);
  if (!f) { console.error("no STATE.json found — run project.mjs init first"); process.exit(1); }
  const s = load(f);
  s.phases[phase] = { status: st, at: now(), ...(note.length ? { note: note.join(" ") } : {}) };
  if (st === "in_progress") s.phase = phase;
  if (["done", "approved"].includes(st)) s.phase = PHASES.find((p) => !["done", "approved"].includes(s.phases[p]?.status)) || "ship";
  save(f, s);
  console.log(`${s.name}: ${phase} → ${st}. Now at: ${s.phase}`);
} else if (cmd === "set") {
  const [key, ...val] = pos;
  const f = findState(args.root);
  if (!f || !key) { console.error("usage: set <key> <value> (inside a project)"); process.exit(1); }
  const s = load(f);
  const parts = key.split(".");
  let o = s;
  for (const k of parts.slice(0, -1)) o = o[k] ||= {};
  o[parts.at(-1)] = val.join(" ");
  save(f, s);
  console.log(`${s.name}: ${key} = ${val.join(" ")}`);
} else {
  console.log("usage: project.mjs init <root> --name X | status [root] | last | list | phase <phase> <status> [note] | set <key> <value>");
}
