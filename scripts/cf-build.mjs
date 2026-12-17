#!/usr/bin/env node
// ---------------------------------------------------------------------------
// The Cloudflare build: `next build`, then OpenNext packages `.next` into the
// Worker. Both steps run under ONE build lock — `npm run cf:build` is
//
//   node scripts/build-lock.mjs node scripts/cf-build.mjs
//
// Why one lock around both. This used to be
// `npm run build && opennextjs-cloudflare build --skipNextBuild`, which held
// the lock for `next build` and released it before packaging. Several Claude
// sessions share this checkout and each one's Stop hook runs `npm run verify`,
// which ends in `next build` into the same `.next`. So a deploy could be
// reading `.next` while another session was rewriting it.
//
// What that shipped: a Worker whose bundled copy of Next's `next-server.js`
// never got OpenNext's patch (the one that makes `getMiddlewareManifest()`
// return null instead of `require()`ing a file workerd cannot load). Every
// request reaches `getMiddleware()` before anything else, so EVERY rendered
// page answered 500 with
//
//   Dynamic require of "/.next/server/middleware-manifest.json" is not supported
//
// in `wrangler tail`. It happened on 2026-12-08 (five deploys in a row) and
// again on 2026-12-09, and both times the site stayed down until the Worker
// was rolled back. The build itself is green every time — nothing fails, the
// bundle is simply built from a `.next` that changed underneath it.
//
// Holding the lock until the Worker is written means no other build can touch
// `.next` mid-package.
//
// Do not call `npm run build` from here: it takes the same lock and would wait
// on itself forever. `build-retry.mjs` is the unlocked inner build (it carries
// the Google Fonts retry), and `timeline-log.mjs` is what the `prebuild`
// lifecycle hook used to run for us before `npm run build` left this chain.
// ---------------------------------------------------------------------------

import { spawn } from "node:child_process";

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
    child.on("error", (e) => {
      process.stderr.write(`cf-build: couldn't start "${cmd}": ${e.message}\n`);
      resolve(1);
    });
    child.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

const steps = [
  // What `prebuild` did while cf:build still went through `npm run build`.
  // --quiet-fail: a missing git history (a shallow CI clone) must not fail a deploy.
  ["node", ["scripts/timeline-log.mjs", "--quiet-fail"]],
  ["node", ["scripts/build-retry.mjs"]],
  // Keeps the Worker under Cloudflare's upload limit. Must sit between these two.
  ["node", ["scripts/cf-strip-manifests.mjs"]],
  ["npx", ["opennextjs-cloudflare", "build", "--skipNextBuild"]],
];

for (const [cmd, args] of steps) {
  const code = await run(cmd, args);
  if (code !== 0) process.exit(code);
}
