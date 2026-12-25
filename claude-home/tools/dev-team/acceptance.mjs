#!/usr/bin/env node
// acceptance — the Project Auditor's evidence: every approved feature against the tests that prove it.
//
//   node acceptance.mjs docs/project [--journeys test-results/journeys/journeys.json]
//        [--audit test-results/click-audit/click-audit.json]
//
// Reads the feature table in PROJECT_SPEC.md (rows like `| F3 | Search books | must | approved | … |`),
// the journey results (each journey declares `covers: ["F3"]`) and the click-audit, and writes
// ACCEPTANCE_REPORT.md next to the spec:
//   VERIFIED  every journey covering it passed on every viewport it ran
//   FAILING   at least one covering journey failed
//   UNTESTED  no journey covers it  — never reported as working
// Verdict SHIP-READY only when every approved must-feature is VERIFIED, the click-audit has 0 fails, the
// Security and Design gate boxes in ACCEPTANCE_CHECKLIST.md are all ticked, and the results are newer
// than the last code change. Tests green but a gate open = "TESTS PASS — NOT SHIP-READY YET".
// The auditor then fills the human half (limitations, security, deployment) — this never invents it.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "./lib.mjs";

const args = parseArgs();
const docs = path.resolve(args._[0] || "docs/project");
const statePath = path.join(docs, "STATE.json");
const root = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8")).root : path.resolve(docs, "../..");
const spec = fs.readFileSync(path.join(docs, "PROJECT_SPEC.md"), "utf8");
const features = [];
for (const line of spec.split("\n")) {
  const m = line.match(/^\|\s*(F\d+)\s*\|([^|]*)\|([^|]*)\|([^|]*)\|/);
  if (m) features.push({ id: m[1], name: m[2].trim(), priority: m[3].trim().toLowerCase(), status: m[4].trim().toLowerCase() });
}
const inScope = features.filter((f) => !/rejected|out|later|suggested$/.test(f.status));
const jPath = path.resolve(args.journeys || path.join(root, "test-results/journeys/journeys.json"));
const aPath = path.resolve(args.audit || path.join(root, "test-results/click-audit/click-audit.json"));
const journeys = fs.existsSync(jPath) ? JSON.parse(fs.readFileSync(jPath, "utf8")) : null;
const audit = fs.existsSync(aPath) ? JSON.parse(fs.readFileSync(aPath, "utf8")) : null;

const rows = inScope.map((f) => {
  const runs = (journeys?.results || []).filter((r) => (r.covers || []).includes(f.id));
  const verdict = !runs.length ? "UNTESTED" : runs.every((r) => r.ok) ? "VERIFIED" : "FAILING";
  return { ...f, runs, verdict };
});
// ---- gates the tests cannot see: ticked by the auditor in ACCEPTANCE_CHECKLIST.md
const checklistPath = path.join(docs, "ACCEPTANCE_CHECKLIST.md");
const checklist = fs.existsSync(checklistPath) ? fs.readFileSync(checklistPath, "utf8") : "";
const gate = (title) => {
  const m = checklist.match(new RegExp("## " + title + "[^\\n]*\\n([\\s\\S]*?)(?=\\n## |$)"));
  if (!m) return { open: true, why: "section missing" };
  const boxes = m[1].match(/^- \[[ xX]\]/gm) || [];
  const open = boxes.filter((b) => b.includes("[ ]")).length;
  return { open: !boxes.length || open > 0, why: boxes.length ? `${open}/${boxes.length} unticked` : "no boxes" };
};
const security = gate("Security gate");
const design = gate("Design gate");
// ---- freshness: results must be newer than the last code change
let stale = [];
try {
  const { execFileSync } = await import("node:child_process");
  const g = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  const lastCode = g("log", "-1", "--format=%cI", "--", ".", ":!docs", ":!test-results");
  for (const [label, r] of [["journeys", journeys], ["click-audit", audit]]) if (r && lastCode && new Date(r.at) < new Date(lastCode)) stale.push(`${label} ran before the last code commit (${lastCode})`);
  if (g("status", "--porcelain", "--", ".", ":!docs", ":!test-results")) stale.push("uncommitted code changes — results may not reflect them");
} catch { /* not a git repo: freshness unknown */ }
const mustBad = rows.filter((r) => /must/.test(r.priority) && r.verdict !== "VERIFIED");
const auditFails = audit ? audit.fails : null;
const testsPass = journeys && audit && !mustBad.length && auditFails === 0;
const shipReady = testsPass && !security.open && !design.open && !stale.length;
const verdict = shipReady ? "SHIP-READY ✓" : testsPass ? "TESTS PASS — NOT SHIP-READY YET" : "NOT READY ✗";
const count = (v) => rows.filter((r) => r.verdict === v).length;

const md = `# Acceptance report — ${path.basename(root)}

Generated ${new Date().toLocaleString()} by acceptance.mjs from the test evidence. The sections under
"Auditor's notes" are written by the Project Auditor, never by this script.

## Verdict: ${verdict}

- Features in scope: **${rows.length}** · verified **${count("VERIFIED")}** · failing **${count("FAILING")}** · untested **${count("UNTESTED")}**
- Journeys: ${journeys ? `**${journeys.passed} passed**, **${journeys.failed} failed** (${journeys.base})` : "**not run** — no journeys.json"}
- Click audit: ${audit ? `**${audit.fails} fail**, ${audit.warns} warn across ${audit.pages.length} pages` : "**not run** — no click-audit.json"}
- Security gate: ${security.open ? `**open** (${security.why})` : "passed"} · Design gate: ${design.open ? `**open** (${design.why})` : "passed"}
${stale.length ? `- **Stale evidence:** ${stale.join("; ")} — rerun journeys and click-audit` : "- Evidence is newer than the last code change"}
${mustBad.length ? `- Blocking: ${mustBad.map((r) => `${r.id} ${r.name} (${r.verdict})`).join("; ")}` : ""}

## Requirements matrix

| Feature | Priority | Status | Verdict | Proven by |
|---|---|---|---|---|
${rows.map((r) => `| ${r.id} ${r.name} | ${r.priority} | ${r.status} | **${r.verdict}** | ${r.runs.map((x) => `${x.ok ? "✓" : "✗"} ${x.name} (${x.viewport})`).join("<br>") || "—"} |`).join("\n")}

${audit && audit.fails ? `## Click-audit fails\n\n${audit.issues.filter((i) => i.severity === "fail").map((i) => `- [${i.viewport}] \`${i.page}\` ${i.kind}: ${i.detail}`).join("\n")}\n` : ""}
## Auditor's notes

### Known limitations
{{auditor: what is deliberately out, and what works only in demo mode (which key unlocks it)}}

### Missing functionality
{{auditor: anything approved that is not built — must match the UNTESTED/FAILING rows above}}

### Security concerns
{{auditor: result of the security gate — secrets in code, unauthenticated reads/writes, RLS, injection, debug flags}}

### Deployment status
{{auditor: where it runs (URL), what deploy step ran, what is still manual}}
`;
const out = path.join(docs, "ACCEPTANCE_REPORT.md");
// keep the auditor's written notes when regenerating the evidence half
let final = md;
if (fs.existsSync(out)) {
  const prev = fs.readFileSync(out, "utf8");
  const notes = prev.match(/## Auditor's notes[\s\S]*$/);
  if (notes && !notes[0].includes("{{auditor")) final = md.replace(/## Auditor's notes[\s\S]*$/, notes[0]);
}
fs.writeFileSync(out, final);
console.log(`acceptance: ${verdict} — security ${security.open ? "OPEN" : "ok"}, design ${design.open ? "OPEN" : "ok"}${stale.length ? ", STALE: " + stale.join("; ") : ""} — ${count("VERIFIED")}/${rows.length} verified, ${count("FAILING")} failing, ${count("UNTESTED")} untested → ${out}`);
for (const r of rows.filter((r) => r.verdict !== "VERIFIED")) console.log(`  ${r.verdict.padEnd(9)} ${r.id} ${r.name} [${r.priority}]`);
process.exit(shipReady ? 0 : 1);
