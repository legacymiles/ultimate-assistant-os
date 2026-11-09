#!/usr/bin/env node
/**
 * Run the prebuilt Next.js standalone output as a real local server.
 *
 * Next's standalone bundle does NOT read .env files at runtime (the build only
 * inlines NEXT_PUBLIC_*), so every server-side key has to be in the process
 * environment before server.js is loaded. This launcher parses this repo's
 * .env.local and hands the values over.
 *
 * Vercel-only entries are dropped for the same reason deploy/deploy.ps1 drops
 * them: a stale VERCEL_OIDC_TOKEN means nothing off Vercel and would only
 * confuse the app.
 *
 *   node scripts/run-site.cjs
 *   PORT=8080 node scripts/run-site.cjs
 */
const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const envPath = path.join(repoRoot, ".env.local");
const standaloneDir = path.join(repoRoot, ".next", "standalone");
const serverFile = path.join(standaloneDir, "server.js");

if (!fs.existsSync(serverFile)) {
  console.error(`No standalone build at ${serverFile}`);
  console.error("Build it first:  $env:NEXT_STANDALONE=1; npm run build");
  process.exit(1);
}

const DROP = /^(VERCEL_OIDC_TOKEN|VERCEL_URL|VERCEL_ENV|VERCEL_GIT_)/;

function parseEnv(text) {
  const out = Object.create(null);
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eq = line.indexOf("=");
    if (eq === -1) continue;

    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (DROP.test(key)) continue;

    let value = line.slice(eq + 1).trim();

    // Strip one layer of matching quotes, unescaping the usual sequences.
    const quoted =
      (value.startsWith('"') && value.endsWith('"') && value.length > 1) ||
      (value.startsWith("'") && value.endsWith("'") && value.length > 1);
    if (quoted) {
      const quote = value[0];
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value
          .replace(/\\n/g, "\n")
          .replace(/\\r/g, "\r")
          .replace(/\\t/g, "\t")
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, "\\");
      }
    }
    // A trailing " # comment" outside quotes is not part of the value.
    out[key] = value;
  }
  return out;
}

if (fs.existsSync(envPath)) {
  const vars = parseEnv(fs.readFileSync(envPath, "utf8"));
  let loaded = 0;
  for (const [key, value] of Object.entries(vars)) {
    // An explicit environment variable wins over the file.
    if (process.env[key] === undefined) {
      process.env[key] = value;
      loaded += 1;
    }
  }
  console.log(`[run-site] loaded ${loaded} vars from .env.local`);
} else {
  console.warn("[run-site] .env.local not found — starting with the current environment");
}

process.env.NODE_ENV = "production";
process.env.PORT = process.env.PORT || "3000";
// Bind loopback only: the tunnel connects to us, nothing else should.
process.env.HOSTNAME = process.env.HOSTNAME || "127.0.0.1";

// This build has experimental.trustHostHeader=false, so Next ignores the Host
// header and derives every redirect origin from the address it bound to —
// giving http://localhost:3000/login to a visitor on bighomieai.com, i.e. a
// redirect to the visitor's own machine. start-server.js computes that value
// and assigns process.env.__NEXT_PRIVATE_ORIGIN once the socket is listening,
// so a single assignment here would be overwritten. process.env rejects
// accessor descriptors, so instead re-assert the value on a timer; every reader
// consults this variable per request, which is what makes redirects use the
// public domain.
const publicOrigin = process.env.PUBLIC_ORIGIN || "https://bighomieai.com";
process.env.__NEXT_PRIVATE_ORIGIN = publicOrigin;
const originTimer = setInterval(() => {
  if (process.env.__NEXT_PRIVATE_ORIGIN !== publicOrigin) {
    process.env.__NEXT_PRIVATE_ORIGIN = publicOrigin;
  }
}, 100);
originTimer.unref();
console.log(`[run-site] public origin pinned to ${publicOrigin}`);

// server.js resolves .next and public relative to the working directory.
process.chdir(standaloneDir);

// Next's standalone output carries server.js and the traced node_modules, but it
// does NOT carry the client build's static assets or public/. Without them every
// /_next/static/* request 404s and the page renders unstyled and inert (React
// never hydrates). Copy them in on every start, so a plain `npm run build` can
// never leave a bundle that looks fine in HTML and is dead in a browser. The copy
// is small and overwrites by hash, so stale chunks never shadow fresh ones.
function syncAssets() {
  const pairs = [
    [path.join(repoRoot, ".next", "static"), path.join(standaloneDir, ".next", "static")],
    [path.join(repoRoot, "public"), path.join(standaloneDir, "public")],
  ];
  for (const [from, to] of pairs) {
    if (!fs.existsSync(from)) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.cpSync(from, to, { recursive: true, force: true });
  }
  console.log("[run-site] synced /_next/static and /public into the standalone bundle");
}

syncAssets();

console.log(`[run-site] http://${process.env.HOSTNAME}:${process.env.PORT}`);
require(serverFile);
