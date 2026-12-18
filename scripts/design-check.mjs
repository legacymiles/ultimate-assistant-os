#!/usr/bin/env node
// ---------------------------------------------------------------------------
// `npm run design:check` — the design check, from any checkout, with nothing
// to set up first.
//
// The check itself lives in tools/jarvis-bridge/design-check.mjs and needs the
// bridge's OWN Playwright (tools/jarvis-bridge/playwright.mjs explains why it
// must not be resolved any other way). On a harness thread the bridge is
// already installed and sets JARVIS_DESIGN_CHECK, so everything works. In a
// plain Claude Code session it does not: `node_modules/` is gitignored, so
// EVERY new worktree starts without the bridge's packages, and the check dies
// with "Playwright is not installed" before it opens a single page.
//
// That is how a gate goes quiet. On 2026-12-17 ten of this repo's twelve
// worktrees could not run it, and a studio shipped with no real component on
// any page — exactly what the check exists to catch. A check that is one
// forgotten install away from never running is a check nobody runs.
//
// So this does the install instead of telling someone to. Chromium itself is
// cached per machine (%LOCALAPPDATA%\ms-playwright), not per checkout, so the
// first run in a new worktree costs a few seconds and later ones nothing.
//
//   npm run design:check -- http://localhost:3000 --mode build --important /
//
// Every argument is passed straight through; see the header of
// tools/jarvis-bridge/design-check.mjs for all of them. Exit code is the
// check's own: 0 pass · 1 fail · 2 could not run.
// ---------------------------------------------------------------------------

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const bridge = join(root, "tools", "jarvis-bridge");
const check = join(bridge, "design-check.mjs");
const args = process.argv.slice(2);

if (!existsSync(check)) {
  console.error(`The design check isn't in this checkout (looked in ${bridge}).`);
  process.exit(2);
}

if (!args.length) {
  console.error("Which site? Give it a URL:\n  npm run design:check -- http://localhost:3000 --mode build --important /");
  process.exit(2);
}

// The bridge's own copy, resolved from the bridge folder — never hoisted, and
// never the stray playwright-extra in the home folder.
if (!existsSync(join(bridge, "node_modules", "playwright", "package.json"))) {
  console.log("Installing the bridge's browser packages (first run in this checkout)…");
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const install = spawnSync(npm, ["install"], { cwd: bridge, stdio: "inherit", shell: process.platform === "win32" });
  if (install.status !== 0) {
    console.error("\nThat install failed, so the check cannot run. Try it by hand in tools/jarvis-bridge.");
    process.exit(2);
  }
  // The browser binary lives in a per-machine cache, so this is usually a
  // no-op; it is here so a machine that has never had one still works.
  spawnSync(npm, ["run", "install-browser"], { cwd: bridge, stdio: "inherit", shell: process.platform === "win32" });
}

const run = spawnSync(process.execPath, [check, ...args], { stdio: "inherit" });
process.exit(run.status ?? 2);
