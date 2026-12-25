#!/usr/bin/env node
// checkpoint — a git save point at the end of every phase or working step, and a safe way back.
//
//   node checkpoint.mjs save "phase 5: auth works"     commit everything as "checkpoint: …" (local only, never pushed)
//   node checkpoint.mjs list                           the checkpoints on this branch, newest first
//   node checkpoint.mjs diff <ref>                     what changed since that checkpoint (stat)
//   node checkpoint.mjs restore <ref>                  put the files back as they were at <ref>, as a NEW commit
//
// restore never rewrites history: it refuses on a dirty tree (save first), checks out every file
// from <ref>, deletes files added since, and commits "rollback: to <ref>". The bad attempt stays in
// history, so a rollback can itself be rolled back. <ref> is a sha or a list number ("2").
// Run it from inside the project. Respects git hooks (never --no-verify).
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const [cmd, ...rest] = process.argv.slice(2);
const fail = (m) => { console.error("checkpoint: " + m); process.exit(1); };
try { git("rev-parse", "--is-inside-work-tree"); } catch { fail("not inside a git repo — run `git init` first (the pipeline does this in Phase 1)"); }

const list = () => {
  const out = (() => { try { return git("log", "--grep=^checkpoint:", "--grep=^rollback:", "--format=%h|%cr|%s", "-n", "50"); } catch { return ""; } })();
  return out ? out.split("\n").map((l) => { const [sha, when, subject] = l.split("|"); return { sha, when, subject }; }) : [];
};
const resolve = (ref) => { const cps = list(); if (/^\d{1,2}$/.test(ref) && cps[Number(ref) - 1]) return cps[Number(ref) - 1].sha; return git("rev-parse", "--short", ref); };

if (cmd === "save") {
  const label = rest.join(" ").trim() || "work in progress";
  git("add", "-A");
  const staged = git("diff", "--cached", "--name-only");
  if (!staged) { console.log("checkpoint: nothing changed since the last one"); process.exit(0); }
  git("commit", "-m", `checkpoint: ${label}`);
  console.log(`checkpoint saved ${git("rev-parse", "--short", "HEAD")} — ${label} (${staged.split("\n").length} files)`);
} else if (cmd === "list") {
  const cps = list();
  if (!cps.length) console.log("no checkpoints on this branch yet");
  cps.forEach((c, i) => console.log(`${String(i + 1).padStart(2)}. ${c.sha}  ${c.when.padEnd(16)} ${c.subject}`));
} else if (cmd === "diff") {
  if (!rest[0]) fail("diff needs a ref");
  console.log(git("diff", "--stat", resolve(rest[0])));
} else if (cmd === "restore") {
  if (!rest[0]) fail("restore needs a ref (sha or list number)");
  if (git("status", "--porcelain")) fail("there are unsaved changes — run `checkpoint save \"before rollback\"` first so nothing is lost");
  const ref = resolve(rest[0]);
  const added = git("diff", "--name-only", "--diff-filter=A", ref, "HEAD").split("\n").filter(Boolean);
  git("checkout", ref, "--", ".");
  for (const f of added) if (fs.existsSync(f)) fs.rmSync(f, { force: true });
  git("add", "-A");
  if (!git("diff", "--cached", "--name-only")) { console.log("checkpoint: already identical to " + ref); process.exit(0); }
  git("commit", "-m", `rollback: to ${ref}`);
  console.log(`rolled back to ${ref} as new commit ${git("rev-parse", "--short", "HEAD")} (${added.length} added files removed). Undo with: checkpoint restore ${git("rev-parse", "--short", "HEAD~1")}`);
} else {
  console.log("usage: checkpoint.mjs save <label> | list | diff <ref> | restore <ref>");
  process.exit(cmd ? 1 : 0);
}
