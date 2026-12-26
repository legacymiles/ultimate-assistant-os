#!/usr/bin/env node
// ---------------------------------------------------------------------------
// app-gaps — what every shipped app PROMISED and never delivered.
//
// The owner, 2026-12-26: "the websites that are being built are missing a lot
// … i want to just start a new session and have this be like A ongoing thing to
// improve my code and websites from the ground up instead of prompting every
// fix."
//
// That is the half a hook cannot do. The mockup gate stops the NEXT build from
// skipping its boards; this finds what the LAST fifty builds quietly dropped,
// so it is found by machine instead of by the owner noticing weeks later.
//
// Everything it counts is already written down, by us, in the app's own record:
//
//   unbuilt   bullets under "Requested, not built yet" — promises in writing
//   behind    app edits logged AFTER the record's `Record reviewed:` date, so
//             the record no longer describes the app
//   notests   a record whose generated Tests block is empty
//   norecord  a catalog app with no record at all
//
// Nothing here is a guess and nothing needs a browser or a model, which is why
// it can run unattended every night. The things that DO need a browser — dead
// controls, real journeys — stay with click-audit.mjs and journeys.mjs.
//
//   node scripts/app-gaps.mjs                  the table, worst first
//   node scripts/app-gaps.mjs --top 10         just the worst ten
//   node scripts/app-gaps.mjs --app motion-lab one app, with its promises listed
//   node scripts/app-gaps.mjs --json           for the 24/7 agent that files them
// ---------------------------------------------------------------------------

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// --- the pure half, exported so src/lib/timeline/appGaps.test.ts can hold it
//     to real examples instead of trusting it. -------------------------------

/** The text under one `## heading`, up to the next `## ` of the same level. */
export function section(md, heading) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading}`.toLowerCase());
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

/**
 * Promises in writing. Only the BOLD lead of a top-level bullet counts: the
 * records wrap, and counting every `- ` line turned one promise into four.
 */
export function parsePromises(md) {
  const body = section(md, "Requested, not built yet") || section(md, "Requested");
  const out = [];
  for (const line of body.split("\n")) {
    const m = /^- \*\*(.+?)\*\*/.exec(line.trim());
    if (m) out.push(m[1].trim());
    else {
      // A promise written without bold still counts, as long as it is a
      // top-level bullet and not a wrapped continuation line.
      const plain = /^- (?!\s)(.{8,})$/.exec(line);
      if (plain && !/^\s/.test(line)) out.push(plain[1].replace(/\*\*/g, "").trim().slice(0, 120));
    }
  }
  return out;
}

/** `Record reviewed: 2026-12-23` → "2026-12-23". */
export function parseReviewed(md) {
  const m = /^Record reviewed:\s*(\d{4}-\d{2}-\d{2})/m.exec(md.replace(/\r\n/g, "\n"));
  return m ? m[1] : null;
}

/** The generated Tests block. Empty means nothing about this app is tested. */
export function parseTests(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((l) => l.trim().toLowerCase() === "### tests");
  if (start < 0) return [];
  const out = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,3} /.test(line) || line.includes("code:end")) break;
    const m = /^- `(.+?)`/.exec(line.trim());
    if (m) out.push(m[1]);
  }
  return out;
}

/**
 * Worst first. An app with no record at all is the worst case, because nobody
 * can even say what it was supposed to do; after that, promises in writing
 * outweigh a stale record, and a stale record outweighs missing tests.
 */
export function rank(rows) {
  return [...rows]
    .map((r) => ({
      ...r,
      score: (r.norecord ? 20 : 0) + r.unbuilt * 3 + Math.min(r.behind, 12) + (r.notests ? 5 : 0),
    }))
    .sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
}

// --- the runner -------------------------------------------------------------

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const argv = process.argv.slice(2);
  const flag = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i < 0 ? null : (argv[i + 1] ?? true);
  };

  const { PROJECTS } = await import(pathToFileURL(path.join(ROOT, "src/lib/catalog.ts")).href);
  const edits = JSON.parse(readFileSync(path.join(ROOT, "src/lib/timeline/feature-log.json"), "utf8"));

  const rows = PROJECTS.map((p) => {
    const file = path.join(ROOT, "docs", "apps", `${p.slug}.md`);
    if (!existsSync(file)) {
      return { slug: p.slug, title: p.title, unbuilt: 0, behind: 0, notests: true, norecord: true, promises: [] };
    }
    const md = readFileSync(file, "utf8");
    const reviewed = parseReviewed(md);
    const promises = parsePromises(md);
    const behind = reviewed ? edits.filter((e) => e.slug === p.slug && e.date > reviewed).length : 0;
    return {
      slug: p.slug,
      title: p.title,
      unbuilt: promises.length,
      behind,
      notests: parseTests(md).length === 0,
      norecord: false,
      promises,
      reviewed,
    };
  });

  const ranked = rank(rows);

  if (flag("app")) {
    const one = ranked.find((r) => r.slug === flag("app"));
    if (!one) {
      console.error(`No app "${flag("app")}". Try: ${ranked.slice(0, 8).map((r) => r.slug).join(", ")}…`);
      process.exit(1);
    }
    console.log(`${one.title} (${one.slug}) — score ${one.score}`);
    console.log(`  record reviewed ${one.reviewed ?? "never"} · ${one.behind} edit(s) since · ${one.notests ? "NO TESTS" : "tested"}`);
    console.log(`  ${one.unbuilt} thing(s) promised in writing and not built:`);
    for (const p of one.promises) console.log(`   - ${p}`);
    process.exit(0);
  }

  if (flag("json")) {
    console.log(JSON.stringify({ at: new Date().toISOString(), apps: ranked }, null, 1));
    process.exit(0);
  }

  const top = Number(flag("top") || 0) || ranked.length;
  const shown = ranked.slice(0, top);
  const pad = (s, n) => String(s).padEnd(n).slice(0, n);
  console.log(`${pad("app", 26)} ${pad("unbuilt", 8)} ${pad("behind", 7)} ${pad("tests", 6)} score`);
  console.log("-".repeat(60));
  for (const r of shown) {
    console.log(
      `${pad(r.slug, 26)} ${pad(r.norecord ? "—" : r.unbuilt, 8)} ${pad(r.behind, 7)} ${pad(r.norecord ? "NO RECORD" : r.notests ? "none" : "ok", 6)} ${r.score}`,
    );
  }
  const totals = ranked.reduce(
    (a, r) => ({ unbuilt: a.unbuilt + r.unbuilt, notests: a.notests + (r.notests ? 1 : 0), behind: a.behind + (r.behind > 0 ? 1 : 0) }),
    { unbuilt: 0, notests: 0, behind: 0 },
  );
  console.log(
    `\n${ranked.length} apps · ${totals.unbuilt} things promised in writing and not built · ` +
      `${totals.behind} records behind the code · ${totals.notests} with no tests`,
  );
  console.log(`One app in detail: node scripts/app-gaps.mjs --app <slug>`);
}
