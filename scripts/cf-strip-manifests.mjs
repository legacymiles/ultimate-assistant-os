#!/usr/bin/env node
// Runs between `next build` and the OpenNext packaging (see cf-build.mjs).
//
// Next writes a ~55 KB `route_client-reference-manifest.js` beside EVERY API
// route: the map of which React components a browser downloads for a page. An
// API route renders no page, so nothing reads the maps, yet OpenNext bundles all
// of them. On 2026-12-17 that was 22.6 MiB across 429 routes, and it pushed the
// Worker over Cloudflare's 64 MiB upload limit (68.83 MiB, deploys rejected).
// Emptying the maps brought the same build to 46.41 MiB.
//
// The copy that matters is under `.next/standalone` (`output: "standalone"`).
// Stripping `.next/server` changes nothing in the Worker.
//
// Only API route manifests are touched. Page manifests are what pages hydrate
// from and must stay exactly as Next wrote them.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHAPE = /^([\s\S]*?__RSC_MANIFEST\[("(?:[^"\\]|\\.)*")\]=)(\{[\s\S]*\});?\s*$/;

/** The manifest with its component maps emptied, or null if it isn't the shape we know. */
export function stubManifest(source) {
  const m = SHAPE.exec(source);
  if (!m) return null;
  let manifest;
  try {
    manifest = JSON.parse(m[3]);
  } catch {
    return null;
  }
  const stub = { moduleLoading: manifest.moduleLoading ?? { prefix: "/_next/" } };
  for (const key of Object.keys(manifest)) if (key !== "moduleLoading") stub[key] = {};
  return `${m[1]}${JSON.stringify(stub)};`;
}

/** Empties every API route manifest under `apiDir`. */
export function stripApiManifests(apiDir) {
  const result = { files: 0, stripped: 0, savedBytes: 0 };
  if (!fs.existsSync(apiDir)) return result;
  for (const name of fs.readdirSync(apiDir, { recursive: true })) {
    if (path.basename(name) !== "route_client-reference-manifest.js") continue;
    const file = path.join(apiDir, name);
    const source = fs.readFileSync(file, "utf8");
    result.files++;
    const stub = stubManifest(source);
    if (stub === null) continue;
    fs.writeFileSync(file, stub);
    result.stripped++;
    result.savedBytes += Buffer.byteLength(source) - Buffer.byteLength(stub);
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const distDir = process.env.NEXT_DIST_DIR || ".next";
  const r = stripApiManifests(path.join(distDir, "standalone", distDir, "server", "app", "api"));
  console.log(
    `cf-strip-manifests: emptied ${r.stripped} of ${r.files} API route manifests, ` +
      `${(r.savedBytes / 1048576).toFixed(1)} MiB saved`,
  );
  if (r.files === 0 || r.stripped < r.files) {
    console.warn(
      "cf-strip-manifests: WARNING - Next's output is not the shape this expects. " +
        "The Worker may be over Cloudflare's size limit.",
    );
  }
}
