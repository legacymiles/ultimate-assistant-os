#!/usr/bin/env node
// ---------------------------------------------------------------------------
// No dead ends, enforced — the ratchet on swallowed failures.
//
// The owner, 2026-12-24: "there should be way better error handling … things
// need to be identified and fixed quickly." The rule in CLAUDE.md is: never
// swallow. No empty `catch {}` on anything a person triggered, no
// `.catch(() => {})` on a request whose failure changes what they see — and if
// a failure genuinely is fine to ignore, SAY WHY in a comment on that line.
//
// This counts the swallows that have no reason written next to them, and
// fails when the number goes UP. The repo already had some when this was
// written; they are recorded in silent-failures.json as the line nobody may
// cross, so the rule starts biting today without a day spent paying off
// yesterday. Lower a number and commit it: the ratchet never lets it climb
// back. A swallow with a comment saying why is not counted at all.
//
//   node scripts/check-errors.mjs            check (what `npm run verify` runs)
//   node scripts/check-errors.mjs --list     show every counted line
//   node scripts/check-errors.mjs --update   re-record the baseline
// ---------------------------------------------------------------------------

import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const BASELINE = join(ROOT, "scripts", "silent-failures.json");

/** Patterns that throw a failure away. Each must leave the reason unwritten. */
const SWALLOWS = [
  // catch { }  /  catch (e) { }   — nothing inside but whitespace
  { name: "empty catch", re: /\bcatch\s*(?:\([^)]*\)\s*)?\{\s*\}/g },
  // .catch(() => {})  .catch(() => undefined)  .catch(() => null)  .catch(() => {})
  { name: "thrown-away rejection", re: /\.catch\s*\(\s*\(\s*[\w$]*\s*\)\s*=>\s*(?:\{\s*\}|undefined|null|void 0)\s*\)/g },
  // catch { /* ... */ } with only an ellipsis-style placeholder and no words
  { name: "wordless catch", re: /\bcatch\s*(?:\([^)]*\)\s*)?\{\s*(?:\/\/\s*(?:ignore|noop|nothing|empty)\s*|\/\*\s*(?:ignore|noop|nothing|empty)\s*\*\/\s*)\}/gi },
];

/** A reason, in words, inside or immediately above the swallow. */
function hasReason(source, index, end) {
  const inside = source.slice(index, end);
  const words = (comment) => (comment.match(/[A-Za-z]{3,}/g) ?? []).length >= 4;
  const insideComments = inside.match(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g) ?? [];
  if (insideComments.some(words)) return true;
  // Or the line(s) just above it.
  const before = source.slice(Math.max(0, index - 400), index);
  const lines = before.split("\n").slice(-3);
  return lines.some((l) => /^\s*(\/\/|\*)/.test(l) && words(l));
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

function lineOf(source, index) {
  return source.slice(0, index).split("\n").length;
}

const found = {};
const hits = [];
for (const file of walk(SRC)) {
  const source = readFileSync(file, "utf8");
  const key = relative(ROOT, file).split(sep).join("/");
  for (const { name, re } of SWALLOWS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(source))) {
      if (hasReason(source, m.index, m.index + m[0].length)) continue;
      found[key] = (found[key] ?? 0) + 1;
      hits.push(`${key}:${lineOf(source, m.index)}  ${name}`);
    }
  }
}

const total = Object.values(found).reduce((a, b) => a + b, 0);

if (process.argv.includes("--list")) {
  for (const h of hits.sort()) console.log(h);
  console.log(`\n${total} swallowed failure(s) with no reason written.`);
  process.exit(0);
}

if (process.argv.includes("--update")) {
  writeFileSync(BASELINE, `${JSON.stringify({ note: "Swallowed failures with no reason written, per file. The ratchet in scripts/check-errors.mjs fails when a number goes up. Lower one and commit it.", total, files: found }, null, 2)}\n`);
  console.log(`check:errors — baseline recorded: ${total} in ${Object.keys(found).length} file(s).`);
  process.exit(0);
}

let base = { files: {} };
try {
  base = JSON.parse(readFileSync(BASELINE, "utf8"));
} catch {
  console.error("check:errors — no baseline yet. Run: node scripts/check-errors.mjs --update");
  process.exit(1);
}

const worse = [];
for (const [file, n] of Object.entries(found)) {
  const allowed = base.files?.[file] ?? 0;
  if (n > allowed) worse.push(`  ${file}: ${n} swallowed failure(s), was ${allowed}`);
}

if (worse.length) {
  console.error("check:errors — new failures are being thrown away with no reason written:\n");
  console.error(worse.join("\n"));
  console.error(
    [
      "",
      "Every failure owes three things (CLAUDE.md › Errors: nothing fails silently):",
      "  1. a trace   — reportCaught(err, 'where') / reportServer, or showFailure(), which does both",
      "  2. plain words — what broke, in the person's language",
      "  3. a way out  — retry, go back, the other route. An error with no button is a dead end.",
      "",
      "If this one genuinely is fine to ignore, write WHY in a comment on it and it stops counting.",
      "To see every counted line: node scripts/check-errors.mjs --list",
      "",
    ].join("\n"),
  );
  process.exit(1);
}

const dropped = Object.entries(base.files ?? {}).filter(([f, n]) => (found[f] ?? 0) < n).length;
console.log(`check:errors — ok (${total} swallowed, none new${dropped ? `, ${dropped} file(s) now better — run --update to lock it in` : ""}).`);
