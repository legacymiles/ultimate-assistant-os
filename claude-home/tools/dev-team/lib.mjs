// Shared helpers for the dev-team tools. No project dependencies: these tools test any app
// black-box through its URL, so they work for Next.js, a static prototype, Python, anything.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export const VIEWPORTS = {
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  desktop: { viewport: { width: 1440, height: 900 } },
};

/** Launch the system Chrome (no browser download), falling back to Playwright's cached Chromium. */
export async function launch() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  for (const exe of candidates) {
    if (fs.existsSync(exe)) return chromium.launch({ executablePath: exe, headless: true });
  }
  const cache = path.join(os.homedir(), "AppData/Local/ms-playwright");
  if (fs.existsSync(cache)) {
    const dirs = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    for (const d of dirs) {
      const exe = path.join(cache, d, "chrome-win64", "chrome.exe");
      const exe2 = path.join(cache, d, "chrome-win", "chrome.exe");
      for (const e of [exe, exe2]) if (fs.existsSync(e)) return chromium.launch({ executablePath: e, headless: true });
    }
  }
  throw new Error("No Chrome/Chromium found. Set CHROME_PATH to a chrome.exe.");
}

/** Tiny argv parser: positional args + --flag value / --flag (boolean). */
export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

export function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); return dir; }

export function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "root";
}

/** Canonical key for a same-origin URL. Keeps "#/route" hashes (hash-routed prototypes), drops plain anchors. */
export function routeKey(u) {
  const url = new URL(u);
  const hash = url.hash.startsWith("#/") ? url.hash : "";
  return url.pathname.replace(/\/+$/, "") + url.search + hash || "/";
}

export function viewportList(arg) {
  const names = String(arg || "phone,desktop").split(",").map((s) => s.trim()).filter(Boolean);
  for (const n of names) if (!VIEWPORTS[n]) throw new Error(`Unknown viewport "${n}" (use phone, desktop)`);
  return names;
}

/** Load journey modules from files or directories (*.journey.mjs). Each exports default {name, run} or an array. */
export async function loadJourneys(paths) {
  const files = [];
  for (const p of paths) {
    const abs = path.resolve(p);
    if (fs.statSync(abs).isDirectory()) {
      for (const f of fs.readdirSync(abs).sort()) if (/\.journey\.m?js$/.test(f)) files.push(path.join(abs, f));
    } else files.push(abs);
  }
  const journeys = [];
  for (const f of files) {
    const mod = await import("file:///" + f.replace(/\\/g, "/"));
    const list = Array.isArray(mod.default) ? mod.default : mod.default ? [mod.default] : mod.journeys || [];
    for (const j of list) journeys.push({ ...j, file: f });
  }
  return journeys;
}

/** Assertion helpers handed to every journey. Each waits (auto-retry) like Playwright's own expect. */
export function makeT(page, timeout = 6000) {
  const loc = (x) => (typeof x === "string" || x instanceof RegExp ? page.getByText(x).first() : x);
  return {
    async see(x, opts = {}) { await loc(x).waitFor({ state: "visible", timeout: opts.timeout ?? timeout }); },
    async notSee(x, opts = {}) { await loc(x).waitFor({ state: "hidden", timeout: opts.timeout ?? timeout }); },
    async url(re, opts = {}) { await page.waitForURL(re, { timeout: opts.timeout ?? timeout }); },
    async count(locator, n, opts = {}) {
      const end = Date.now() + (opts.timeout ?? timeout);
      let c;
      while (Date.now() < end) { c = await locator.count(); if (c === n) return; await page.waitForTimeout(150); }
      throw new Error(`expected ${n} elements, found ${c}`);
    },
    ok(cond, msg = "expected condition to be true") { if (!cond) throw new Error(msg); },
    eq(a, b, msg) { if (a !== b) throw new Error(msg || `expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); },
    uniq(prefix = "t") { return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`; },
  };
}

export function writeJSON(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); }
