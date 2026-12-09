#!/usr/bin/env node
// ---------------------------------------------------------------------------
// The design check — the half of Design Intelligence a builder cannot grade.
//
// Every Jarvis website build (App Builder, Client Review edits, Redesigner
// lanes) is told to run this against its running site before it reports. It
// loads each page in a real Chromium at phone and desktop width, scrolls it so
// reveal-on-scroll content actually shows, measures what is on screen, saves
// screenshots, and judges it with the rules in
// src/lib/design-intelligence/slop.ts — the same rules the tests pin down.
//
//   node design-check.mjs <url> [--important /,/pricing] [--paths /about]
//                         [--src <folder>] [--no-src] [--out <folder>]
//                         [--widths 390,1440] [--max-pages 6] [--json]
//                         [--mode build|redesign|review]
//
// --mode decides who is held to the bar. A build or a redesign (the default) holds
// EVERY page it opens to the standout and real-component rules, because a site whose
// home page was good and whose other fifteen screens were forgettable is what that
// costs otherwise. Legal and error pages are exempt and the report names them. A
// review of small edits to an existing site is held to neither.
//
// Since 2026-12-07 it also enforces the house standard the owner locked that day
// (`house-standard` skill, §2a and §3 — the Obvious Features Law): on a build or a
// redesign it FAILS a control with no readable word on it, text under 15px, a
// tappable thing under 44x44 or closer than 8px to its neighbour, a page with no
// `data-rail`, and a page whose `data-primary` count is not exactly 1. The counts go
// into report.json under `featureLegibility` and into a second summary line. A review
// counts the same numbers and gates on none of them, so one client edit is never
// blocked by shortfalls the site already had.
//
// Exit code: 0 pass · 1 fail · 2 could not run. The bridge sets
// JARVIS_DESIGN_CHECK to this file's path on every harness thread, so a build
// in any folder runs it as `node "$JARVIS_DESIGN_CHECK" http://localhost:3000`.
//
// It only reads pages and writes into its own output folder (under the system
// temp folder unless --out says otherwise), so it never leaves files in the
// repository being checked.
// ---------------------------------------------------------------------------

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadPlaywright } from "./playwright.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const RULES_URL = pathToFileURL(resolve(HERE, "../../src/lib/design-intelligence/slop.ts")).href;

/**
 * Loaded lazily so `--help` and argument errors never need Node's TypeScript support.
 *
 * The hub's package.json has no "type", so Node warns that it re-parsed
 * slop.ts as a module. The warning is true and harmless, and in a build's
 * terminal it reads like a failure — so that one warning is dropped.
 */
async function rules() {
  const emit = process.emitWarning;
  process.emitWarning = function (warning, ...rest) {
    const code = typeof rest[0] === "object" ? rest[0]?.code : rest[1];
    if (code === "MODULE_TYPELESS_PACKAGE_JSON" || /MODULE_TYPELESS_PACKAGE_JSON/.test(String(warning?.code ?? ""))) return;
    return emit.call(process, warning, ...rest);
  };
  try {
    return await import(RULES_URL);
  } finally {
    process.emitWarning = emit;
  }
}

// ----- arguments --------------------------------------------------------------------

/**
 * A route as the owner typed it.
 *
 * Git Bash on Windows rewrites any argument that starts with "/" into a
 * Windows path before Node sees it: `--important /` arrives as
 * `C:/Program Files/Git/`, and `/pricing` as `C:/Program Files/Git/pricing`.
 * The briefs tell every build to type exactly that, so the rewrite is undone
 * here rather than hoping each agent knows about MSYS_NO_PATHCONV.
 */
export function routeArg(v) {
  const s = String(v ?? "").trim().replace(/\\/g, "/");
  const msys = /^[a-z]:\/(?:.*\/)?Git\/?(.*)$/i.exec(s);
  if (msys) return `/${msys[1]}`;
  if (/^[a-z]:\//i.test(s)) return s; // a real Windows path: leave it, it will fail loudly
  if (s === "home") return "/";
  return s.startsWith("/") || /^https?:/i.test(s) ? s : `/${s}`;
}

const MODES = new Set(["build", "redesign", "review"]);

export function parseArgs(argv) {
  const o = { url: "", important: [], paths: [], src: process.cwd(), useSrc: true, out: "", widths: [390, 1440], maxPages: 0, json: false, mode: "build", dismiss: [] };
  const list = (v) => String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const routes = (v) => list(v).map(routeArg);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--important") o.important = routes(next());
    else if (a === "--paths") o.paths = routes(next());
    else if (a === "--src") o.src = next();
    else if (a === "--no-src") o.useSrc = false;
    else if (a === "--out") o.out = next();
    else if (a === "--widths") o.widths = list(next()).map(Number).filter((n) => n > 0);
    else if (a === "--max-pages") o.maxPages = Math.max(1, Number(next()) || 6);
    else if (a === "--mode") o.mode = MODES.has(next()) ? argv[i] : "build";
    else if (a === "--dismiss") o.dismiss = list(next());
    else if (a === "--json") o.json = true;
    else if (a === "--help" || a === "-h") o.help = true;
    else if (!a.startsWith("--") && !o.url) o.url = a;
  }
  return o;
}

// ----- source files -----------------------------------------------------------------

const SRC_EXT = /\.(tsx|jsx|ts|js|html|vue|svelte|astro|mdx|css|scss)$/i;
const SKIP_DIR = new Set(["node_modules", ".next", "dist", "build", "out", "coverage", ".git", ".vercel", ".turbo", "public"]);

/** The files a build wrote, read as text — bounded so a monorepo cannot stall the check. */
export function readSources(root, limit = 600) {
  const files = [];
  const walk = (dir) => {
    if (files.length >= limit) return;
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (files.length >= limit) return;
      if (e.name.startsWith(".") && e.name !== ".") continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIR.has(e.name)) walk(p);
      } else if (SRC_EXT.test(e.name)) {
        try {
          if (statSync(p).size > 400_000) continue;
          files.push({ path: relative(root, p).replace(/\\/g, "/"), text: readFileSync(p, "utf8") });
        } catch {
          /* unreadable file: skip */
        }
      }
    }
  };
  walk(root);
  return files;
}

// ----- the in-page measurement ------------------------------------------------------

/**
 * Runs inside the page. Everything it needs is in here — no closures over Node.
 * Returns a PageSnapshot (see slop.ts) minus url/width/consoleErrors.
 */
function measure() {
  /** Opacity as seen: the product of every ancestor's. A menu faded to 0 is not on screen. */
  const seenOpacity = (el) => {
    let o = 1;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  };
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    // Over 2px: screen-reader-only text (clipped to 1px) is not something a visitor reads.
    if (r.width <= 2 || r.height <= 2) return false;
    // Pushed off the side (closed drawers, slid-out menus).
    if (r.right <= 0 || r.left >= window.innerWidth) return false;
    if (el.closest("[aria-hidden=true], [inert], dialog:not([open])")) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || seenOpacity(el) <= 0.1) return false;
    // Clipped away by a parent (the other slides of a carousel, a collapsed panel).
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const o = getComputedStyle(n);
      if (/hidden|clip/.test(o.overflowX + o.overflowY)) {
        const c = n.getBoundingClientRect();
        if (r.right <= c.left + 1 || r.left >= c.right - 1 || r.bottom <= c.top + 1 || r.top >= c.bottom - 1) return false;
      }
    }
    return true;
  };
  /**
   * Pictures that text may sit on without being their child: a hero photo, a
   * video, a canvas gradient, a background-image layer. Text over one of these
   * has no knowable contrast, so it is skipped rather than guessed at.
   */
  const media = [...document.querySelectorAll("img, video, canvas, picture, svg, [style*=background-image]")]
    .concat([...document.querySelectorAll("body *")].filter((n) => {
      const bi = getComputedStyle(n).backgroundImage;
      return bi && bi !== "none";
    }).slice(0, 300))
    .map((n) => ({ n, r: n.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 40 && r.height > 24);
  const overMedia = (el) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    return media.some(({ n, r: m }) => !n.contains(el) && !el.contains(n) && x >= m.left && x <= m.right && y >= m.top && y <= m.bottom);
  };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
  const rgba = (s) => {
    const t = String(s || "");
    // Chrome reports anything built with color-mix() as color(srgb r g b / a),
    // with 0-1 components. Missing that read a card's cream text against the
    // paper behind its gradient and called 6:1 text unreadable (found by the
    // Cook Connect session, 2026-12-02).
    const c = /color\(srgb\s+([^)]+)\)/i.exec(t);
    if (c) {
      const p = c[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      if (p.length < 3 || p.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
      const a = p.length > 3 && Number.isFinite(p[3]) ? p[3] : 1;
      return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a };
    }
    const m = /rgba?\(([^)]+)\)/.exec(t);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    if (p.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 && Number.isFinite(p[3]) ? p[3] : 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  /**
   * The opaque colour stops of a gradient: [] when it paints only transparency,
   * null when the layer is a photo or anything else whose colour cannot be read.
   *
   * getComputedStyle normalises every colour to rgb()/rgba(), so the stops are
   * there to be read. Before this, ANY background-image made the text unknowable
   * and it was skipped silently, which left every gradient a blind spot where a
   * contrast bug could hide (probed 2026-12-02: two unreadable pale-on-pale
   * sentences on gradients produced no finding at all).
   */
  const stopsOf = (bi) => {
    if (!bi || bi === "none") return [];
    if (/url\(/i.test(bi)) return null;
    if (!/gradient\(/i.test(bi)) return null;
    const out = [];
    // Every colour the gradient names. One we cannot read makes the whole thing
    // unknowable: walking past it would grade the text against whatever is
    // behind, which is how a readable card got called unreadable.
    for (const t of bi.match(/(?:rgba?|color|lab|lch|oklab|oklch|hwb|hsla?)\([^)]*\)/gi) ?? []) {
      const c = rgba(t);
      if (!c) return null;
      if (c.a > 0.5) out.push(c);
    }
    return out;
  };
  /**
   * Every colour that could be behind an element: one for a solid, several for a
   * gradient, null when it cannot be known. A gradient of transparencies decides
   * nothing, so the walk carries on to what is behind it.
   */
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      const stops = stopsOf(cs.backgroundImage);
      if (stops === null) return null;
      if (stops.length) return stops;
      const c = rgba(cs.backgroundColor);
      if (c && c.a > 0.5) return [c];
    }
    return [{ r: 255, g: 255, b: 255, a: 1 }];
  };

  const textEls = [...document.body.querySelectorAll("*")].filter((el) => ownText(el) && vis(el)).slice(0, 1500);
  const fonts = new Set();
  const sizes = new Set();
  let lowContrast = 0;
  let unreadable = 0;
  let gradientRisk = 0;
  for (const el of textEls) {
    const cs = getComputedStyle(el);
    fonts.add(cs.fontFamily);
    sizes.add(Math.round(parseFloat(cs.fontSize)));
    const fgRaw = rgba(cs.color);
    if (overMedia(el)) continue;
    const bgs = bgOf(el);
    // Text clipped to a gradient paints with a transparent colour: unknowable, skip it.
    if (!fgRaw || !bgs || fgRaw.a < 0.15) continue;
    // Against each candidate colour, blended the way semi-transparent text is seen.
    let worst = Infinity;
    let best = 0;
    for (const bg of bgs) {
      const fg = {
        r: fgRaw.r * fgRaw.a + bg.r * (1 - fgRaw.a),
        g: fgRaw.g * fgRaw.a + bg.g * (1 - fgRaw.a),
        b: fgRaw.b * fgRaw.a + bg.b * (1 - fgRaw.a),
      };
      const L1 = lum(fg);
      const L2 = lum(bg);
      const r = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      if (r < worst) worst = r;
      if (r > best) best = r;
    }
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.6 && Number(cs.fontWeight) >= 700);
    const aa = large ? 3 : 4.5;
    const floor = large ? 2 : 3;
    // The best case is what is certain: a gradient no part of which reads is a real
    // fault. Failing one end of it is a risk, not a fact — which part of a gradient
    // sits under a given word cannot be measured from CSS — so that only warns, and
    // a hero running dark to light is never failed for its light end.
    if (best < aa) lowContrast++;
    if (best < floor) unreadable++;
    else if (bgs.length > 1 && worst < aa) gradientRisk++;
  }

  // Card grids: a container of ≥3 same-shaped, boxed children that are big enough to be cards.
  const counted = new Set();
  let cardGrids = 0;
  for (const el of document.body.querySelectorAll("*")) {
    if ([...counted].some((c) => c.contains(el))) continue;
    const kids = [...el.children].filter(vis);
    if (kids.length < 3) continue;
    const sig = (k) => `${k.tagName}|${k.className && typeof k.className === "string" ? k.className : ""}`;
    if (!sig(kids[0]).split("|")[1]) continue;
    if (!kids.every((k) => sig(k) === sig(kids[0]))) continue;
    const r0 = kids[0].getBoundingClientRect();
    if (r0.height < 90 || r0.width < 120) continue;
    if (!kids.every((k) => Math.abs(k.getBoundingClientRect().width - r0.width) < r0.width * 0.12)) continue;
    const cs = getComputedStyle(kids[0]);
    const boxed = parseFloat(cs.borderTopLeftRadius) > 0 && (cs.boxShadow !== "none" || parseFloat(cs.borderTopWidth) > 0 || (rgba(cs.backgroundColor)?.a ?? 0) > 0);
    if (!boxed) continue;
    counted.add(el);
    cardGrids++;
  }

  // ----- the Obvious Features Law, measured (house-standard §3) ---------------------
  //
  // 15px text · 44×44 targets · 8px gaps · a word on every control · a Feature Rail ·
  // one primary action. Half a pixel of slack on each number, which is what clamp(),
  // rem on a non-16px root, percentage gaps and a fractional device pixel ratio cost;
  // slop.ts holds the constants and says why. 14px type and a 4px gap still fail.
  const FLOOR_TEXT = 15 - 0.5;
  const FLOOR_TARGET = 44 - 0.5;
  const FLOOR_GAP = 8 - 0.5;

  /** Enough of an element to find it again in the source. */
  const selOf = (el) => {
    let out = el.tagName.toLowerCase();
    if (el.id) out += `#${el.id}`;
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean) : [];
    for (const c of cls.slice(0, 2)) out += `.${c}`;
    const role = el.getAttribute("role");
    if (role) out += `[role=${role}]`;
    const label = (el.getAttribute("aria-label") || "").trim();
    if (label) out += `[aria-label="${label.slice(0, 40)}"]`;
    return out;
  };

  /**
   * The words on a control a visitor can actually read.
   *
   * Screen-reader-only text (clipped to 1px), text inside an aria-hidden span and
   * text at font-size 0 are all invisible, so none of them is a label — which is
   * exactly how an icon button passes an accessibility linter and still hides its
   * feature from the person looking at the screen.
   */
  const shownText = (el) => {
    if (el.tagName === "INPUT") return String(el.value ?? "").trim();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let out = "";
    while (out.length < 80 && walk.nextNode()) {
      const t = walk.currentNode.textContent.replace(/\s+/g, " ").trim();
      if (!t) continue;
      const p = walk.currentNode.parentElement;
      if (!p || !vis(p) || parseFloat(getComputedStyle(p).fontSize) < 1) continue;
      out += (out ? " " : "") + t;
    }
    return out.trim();
  };
  /** A label is a word or a number. "×", "→" and an emoji are not labels. */
  const isWord = (t) => /[\p{L}\p{N}]/u.test(t);
  /** What assistive tech would call it: the tooltip half of the three exemptions. */
  const ariaName = (el) => {
    const direct = (el.getAttribute("aria-label") || "").trim();
    if (direct) return direct;
    const by = (el.getAttribute("aria-labelledby") || "").trim();
    if (!by) return "";
    return by
      .split(/\s+/)
      .map((id) => ((document.getElementById(id) || {}).textContent || "").trim())
      .filter(Boolean)
      .join(" ");
  };
  const nameOf = (el) => {
    const aria = ariaName(el);
    if (aria) return aria;
    const title = (el.getAttribute("title") || "").trim();
    if (title) return title;
    const img = el.querySelector("img[alt]");
    const alt = img ? (img.getAttribute("alt") || "").trim() : "";
    if (alt) return alt;
    const svgTitle = el.querySelector("svg title");
    const svgText = svgTitle ? (svgTitle.textContent || "").trim() : "";
    if (svgText) return svgText;
    return String(el.getAttribute("value") || "").trim();
  };

  const CLOSE_NAME = /\b(close|dismiss|cancel)\b/i;
  const BACK_NAME = /\b(back|previous|go back)\b/i;
  const PALETTE_NAME = /(⌘|cmd|ctrl)\s*\+?\s*k\b|command (palette|menu|bar)/i;
  /** A picture big enough to be its own label: a logo mark, a gallery tile, a video card. */
  const pictureTile = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 64 || r.height < 64) return false;
    return [...el.querySelectorAll("img, picture, video, canvas")].some((m) => {
      const b = m.getBoundingClientRect();
      return b.width * b.height >= r.width * r.height * 0.6;
    });
  };
  /**
   * The only controls allowed to carry no word: close, back and the ⌘K palette —
   * each only with an aria-label, as the law says — plus the two cases where there
   * is nothing to label, a link home behind a brand mark and a picture tile.
   */
  const exemptControl = (el) => {
    const aria = ariaName(el);
    if (aria && (CLOSE_NAME.test(aria) || BACK_NAME.test(aria) || PALETTE_NAME.test(aria))) return true;
    if (aria && el.hasAttribute("data-palette")) return true;
    if (!nameOf(el)) return false;
    if (el.tagName === "A") {
      try {
        const u = new URL(el.getAttribute("href"), location.href);
        if (u.origin === location.origin && (u.pathname === "/" || u.pathname === "") && !u.search) return true;
      } catch {
        /* a href we cannot parse is not a brand mark */
      }
    }
    return pictureTile(el);
  };

  /** A link inside running text cannot be 44px tall, and is not a feature anybody hunts for. */
  const inProse = (el) => {
    if (el.tagName !== "A") return false;
    if (el.closest("p")) return true;
    if (getComputedStyle(el).display !== "inline") return false;
    const p = el.parentElement;
    return Boolean(p) && [...p.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
  };

  const tappable = [...document.querySelectorAll("button, [role=button], a[href], input[type=button], input[type=submit], input[type=reset], summary")]
    .filter((el) => vis(el) && !inProse(el));

  // Counted in full, sampled for the message: a capped count read as a total would be
  // a number the report could not stand behind.
  let unlabelled = 0;
  const unlabelledWorst = [];
  for (const el of tappable) {
    const shown = shownText(el);
    if (isWord(shown) || exemptControl(el)) continue;
    unlabelled++;
    if (unlabelledWorst.length >= 5) continue;
    const name = nameOf(el);
    unlabelledWorst.push(`${selOf(el)} (${name ? `label hidden from sight: "${name.slice(0, 30)}"` : "no accessible name at all"})`);
  }

  const tiny = [];
  for (const el of textEls) {
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (!(size >= 1) || size >= FLOOR_TEXT) continue;
    const words = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join(" ")
      .replace(/\s+/g, " ")
      .slice(0, 40);
    tiny.push({ size, line: `${Math.round(size * 10) / 10}px ${selOf(el)} — ${words}` });
  }
  tiny.sort((a, b) => a.size - b.size);

  const small = [];
  for (const el of tappable) {
    const r = el.getBoundingClientRect();
    if (r.width >= FLOOR_TARGET && r.height >= FLOOR_TARGET) continue;
    const words = (shownText(el) || nameOf(el)).slice(0, 24);
    small.push({ area: r.width * r.height, line: `${Math.round(r.width)}×${Math.round(r.height)} ${selOf(el)}${words ? ` — ${words}` : ""}` });
  }
  small.sort((a, b) => a.area - b.area);

  // Gaps, pair by pair. Two controls count as neighbours when they overlap by at least
  // half on the other axis — side by side in a row, or stacked in a column. Controls
  // that SHARE an edge are one surface, not a tight gap: dense table rows and segmented
  // controls do that deliberately (the owner's "dense beats sparse in a data table"),
  // and anything too small is already named by the 44px rule. Only a visible gap that
  // is too small to aim between is a mis-tap, so only 0.5px–8px is counted.
  // Bounded by the first 300 controls on the page, so a list of thousands cannot stall
  // the check. Every pair among those is examined and counted; five are kept to show.
  const boxes = tappable.slice(0, 300).map((el) => ({ el, r: el.getBoundingClientRect() }));
  const gaps = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const yOver = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      const xOver = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      let gap = null;
      let axis = "";
      if (yOver > 0 && yOver >= Math.min(a.r.height, b.r.height) * 0.5) {
        gap = a.r.left < b.r.left ? b.r.left - a.r.right : a.r.left - b.r.right;
        axis = "across";
      } else if (xOver > 0 && xOver >= Math.min(a.r.width, b.r.width) * 0.5) {
        gap = a.r.top < b.r.top ? b.r.top - a.r.bottom : a.r.top - b.r.bottom;
        axis = "down";
      }
      if (gap === null || gap <= 0.5 || gap >= FLOOR_GAP) continue;
      // With the words on each side: a row of buttons sharing their classes is
      // otherwise reported as "button.flex and button.flex", three times over.
      const named = (el) => {
        const words = (shownText(el) || nameOf(el)).slice(0, 18);
        return `${selOf(el)}${words ? ` ("${words}")` : ""}`;
      };
      gaps.push({ gap, line: `${Math.round(gap * 10) / 10}px ${axis} between ${named(a.el)} and ${named(b.el)}` });
    }
  }
  gaps.sort((a, b) => a.gap - b.gap);

  const railEls = [...document.querySelectorAll("[data-rail]")].filter(vis);
  const primaryEls = [...document.querySelectorAll("[data-primary]")].filter(vis);

  const imgs = [...document.images];
  const targets = [...document.querySelectorAll("a[href], button, [role=button]")].filter((el) => vis(el) && !el.closest("p"));
  const buttons = [...document.querySelectorAll("button, [role=button], a")]
    .filter(vis)
    .map((el) => getComputedStyle(el).backgroundColor)
    .filter((c) => (rgba(c)?.a ?? 0) > 0.5)
    .slice(0, 30);
  // Only what never stops: a reveal that finishes is motion with meaning, a loop on every logo is noise.
  const animTargets = new Set(
    (document.getAnimations?.() ?? [])
      .filter((a) => a.playState === "running" && a.effect?.getTiming?.().iterations === Infinity)
      .map((a) => a.effect && a.effect.target)
      .filter(Boolean),
  );
  let bodyBg = getComputedStyle(document.body).backgroundColor;
  if ((rgba(bodyBg)?.a ?? 0) === 0) bodyBg = getComputedStyle(document.documentElement).backgroundColor;
  const standoutEls = [...document.querySelectorAll("[data-standout]")];

  return {
    // One line per visible element's own text, so a stand-in LABEL ("Feature 1") is its own
    // line and "grow your company" inside a sentence is not mistaken for one.
    text: textEls
      .map((el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" "))
      .join("\n")
      .slice(0, 60_000),
    fonts: [...fonts],
    fontSizes: [...sizes].sort((a, b) => a - b),
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    brokenImages: imgs.filter((i) => i.complete && i.getAttribute("src") && i.naturalWidth === 0).length,
    imagesMissingAlt: imgs.filter((i) => !i.hasAttribute("alt")).length,
    standouts: standoutEls.map((el) => el.getAttribute("data-standout") || ""),
    standoutVisible: standoutEls.some(vis),
    components: [...document.querySelectorAll("[data-component]")].filter(vis).map((el) => (el.getAttribute("data-component") || "").trim()).filter(Boolean),
    hasCanvas: !!document.querySelector("canvas"),
    hasVideo: !!document.querySelector("video"),
    cardGrids,
    animated: animTargets.size,
    lowContrast,
    unreadable,
    gradientRisk,
    // WCAG 2.2 AA target size: 24px. Kept as it was: it is what a review still warns on.
    smallTargets: targets.filter((el) => el.getBoundingClientRect().height < 24).length,
    // The house standard's own floors.
    unlabelled,
    unlabelledWorst,
    tinyText: tiny.length,
    tinyTextWorst: tiny.slice(0, 5).map((t) => t.line),
    tinyTargets: small.length,
    tinyTargetsWorst: small.slice(0, 5).map((t) => t.line),
    tightGaps: gaps.length,
    tightGapsWorst: gaps.slice(0, 5).map((g) => g.line),
    rails: railEls.length,
    railNames: railEls.map((el) => (el.getAttribute("data-rail") || "").trim()),
    primaries: primaryEls.length,
    bodyBg,
    buttonBgs: buttons,
    h1Count: document.querySelectorAll("h1").length,
    links: [...document.querySelectorAll("a[href]")].map((a) => a.href),
  };
}

/**
 * Click away anything that covers the page before it is measured.
 *
 * A first-run modal is not what the page looks like, but it is what a fresh
 * browser profile sees — Jarvis opens its setup wizard over every tab, so the
 * check was grading the wizard. Opt-in and best effort: a selector that matches
 * nothing, or a click that changes nothing, costs one tick and is not an error.
 */
async function dismissOverlays(page, selectors) {
  for (const sel of selectors) {
    const el = page.locator(sel).first();
    if (!(await el.count().catch(() => 0))) continue;
    await el.click({ timeout: 2_000 }).catch(() => null);
    await page.waitForTimeout(400);
  }
}

/** Scroll the whole page so reveal-on-scroll content is actually on screen when measured. */
async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    const max = Math.min(document.documentElement.scrollHeight, 30_000);
    for (let y = 0; y < max; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(500);
}

// ----- the browser ------------------------------------------------------------------

/**
 * Playwright's own Chromium, else the Chrome or Edge already on this machine.
 *
 * A Playwright update wants a new Chromium build and nobody downloads it, so
 * the check quietly stopped running (found 30 Nov 2026) and every build that
 * skipped it looked fine. The installed browsers draw the same page.
 */
/** The launch that worked, so a missing Chromium is not re-attempted on every call. */
let launchChoice = null;

export async function openBrowser(chromium, extra = {}) {
  let first;
  for (const options of launchChoice ? [launchChoice] : [{}, { channel: "chrome" }, { channel: "msedge" }]) {
    try {
      const browser = await chromium.launch({ headless: true, ...extra, ...options });
      launchChoice = options;
      return browser;
    } catch (e) {
      first ??= e;
    }
  }
  // A remembered choice can stop working (a browser uninstalled mid-run): forget it
  // and try the whole list once more before giving up.
  if (launchChoice) {
    launchChoice = null;
    return openBrowser(chromium, extra);
  }
  throw first;
}

// ----- are the components real? -----------------------------------------------------

/**
 * A `data-component` is the builder's own word. Magic UI and Aceternity publish
 * every item at a fixed address, so the name is looked up: one they have never
 * heard of was made up. No network is not the builder's fault, so it warns.
 */
export async function checkComponents(refs, { fetcher = fetch, urlOf, where }) {
  const found = [];
  for (const ref of refs) {
    const url = urlOf(ref);
    if (!url) continue;
    let status = 0;
    try {
      status = (await fetcher(url, { method: "GET", signal: AbortSignal.timeout(10_000) })).status;
    } catch {
      status = 0;
    }
    // Aceternity answers 401 for a name it does not have.
    if (status === 404 || status === 401) {
      found.push({ rule: "unknown-component", severity: "fail", where, message: `"${ref}" is not a component in that registry.`, fix: "Use a real item (search with the Magic UI or shadcn MCP, or the registry's site) and put its exact name in data-component." });
    } else if (status !== 200) {
      found.push({ rule: "component-unchecked", severity: "warn", where, message: `"${ref}" could not be looked up (${status || "no network"}).`, fix: "Run the check again with a connection so the component's name is verified." });
    }
  }
  return found;
}

// ----- the Feature Legibility pass --------------------------------------------------

/**
 * The counts house-standard §5 asks a build to write down instead of the word "done".
 *
 * One row per page, from the pages the run opened:
 *  - unlabelled icons and text under 15px: the worst of the widths opened, because a
 *    label that disappears on a phone is still a label nobody can read;
 *  - targets and gaps: the phone pass only (≤480px), where a thumb has to hit them;
 *  - rails and primaries: the widest width, where the rail is designed to land, and
 *    only on pages held to the rule — boilerplate (legal, privacy, terms, 404) is
 *    exempt and listed by name.
 *
 * `blocking` is true for a build or a redesign, where these are fails. A review of a
 * client's edits only counts them, so an edit is never blocked by a 13px footer the
 * site already had.
 */
export function featureLegibility(pages, { mode = "build", exempt = [] } = {}) {
  const blocking = mode === "build" || mode === "redesign";
  const skip = new Set(exempt);
  const rows = new Map();
  for (const p of pages ?? []) {
    const row = rows.get(p.path) ?? { path: p.path, unlabelled: 0, textUnder15: 0, smallTargets: 0, tightGaps: 0, rails: 0, primaries: 0, widest: -1 };
    row.unlabelled = Math.max(row.unlabelled, p.unlabelled ?? 0);
    row.textUnder15 = Math.max(row.textUnder15, p.tinyText ?? 0);
    if (p.width <= 480) {
      row.smallTargets = Math.max(row.smallTargets, p.tinyTargets ?? 0);
      row.tightGaps = Math.max(row.tightGaps, p.tightGaps ?? 0);
    }
    if (p.width > row.widest) {
      row.widest = p.width;
      row.rails = p.rails ?? 0;
      row.primaries = p.primaries ?? 0;
    }
    rows.set(p.path, row);
  }
  const all = [...rows.values()];
  const held = all.filter((r) => !skip.has(r.path));
  const sum = (k) => all.reduce((n, r) => n + r[k], 0);
  const out = {
    mode,
    blocking,
    unlabelledIcons: sum("unlabelled"),
    textUnder15: sum("textUnder15"),
    smallTargets: sum("smallTargets"),
    tightGaps: sum("tightGaps"),
    rails: { ok: blocking ? held.filter((r) => r.rails > 0).length : 0, held: blocking ? held.length : 0 },
    primaries: { ok: blocking ? held.filter((r) => r.primaries === 1).length : 0, held: blocking ? held.length : 0 },
    exempt: [...skip].sort(),
    pages: all.map(({ widest, ...r }) => r),
  };
  out.pass =
    out.unlabelledIcons === 0 &&
    out.textUnder15 === 0 &&
    out.smallTargets === 0 &&
    out.tightGaps === 0 &&
    out.rails.ok === out.rails.held &&
    out.primaries.ok === out.primaries.held;
  return out;
}

/** The one line house-standard §5 wants in the report, beside the design check's own. */
export function legibilityLine(f) {
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  const counts = [
    n(f.unlabelledIcons, "unlabelled icon", "unlabelled icons"),
    `${f.textUnder15} text<15px`,
    n(f.smallTargets, "small target", "small targets"),
    n(f.tightGaps, "tight gap", "tight gaps"),
  ];
  if (!f.blocking) {
    return `Feature legibility (review: counted, not gated): ${counts.join(" · ")}`;
  }
  return `Feature legibility: ${f.pass ? "PASS" : "FAIL"} · ${counts.join(" · ")} · rails ${f.rails.ok}/${f.rails.held} · primaries ${f.primaries.ok}/${f.primaries.held}`;
}

// ----- the run ----------------------------------------------------------------------

export function samePath(base, href) {
  try {
    const u = new URL(href, base);
    const b = new URL(base);
    if (u.origin !== b.origin) return null;
    if (/\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3)$/i.test(u.pathname)) return null;
    // The query is part of the page. An app whose screens are one route and a
    // ?v= switch (Cook Connect: 16 screens, one path) was scored as ONE page
    // before this, so 15 of them were never opened and it still read 10/10.
    // The hash is dropped on purpose: #section anchors are the same page.
    return `${u.pathname || "/"}${u.search}`;
  } catch {
    return null;
  }
}

/** A file-name-safe slug for a path that may carry a query, so ?v=explore gets its own screenshot. */
export function pathSlug(path) {
  if (path === "/") return "home";
  const s = String(path ?? "").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "");
  return (s || "home").slice(0, 60);
}

/**
 * Check a running site. Returns { verdict, pages, out, text }.
 * `chromium` can be injected (tests); otherwise Playwright is loaded from this folder.
 * `launch` replaces both: the verify gate passes its own, which opens the
 * browser without the bridge's keys in its environment.
 *
 * `browser` hands over an already-open browser, which this function then uses and
 * leaves open — the caller owns it. Three calls in one test used to mean three cold
 * launches, which is most of why that test took 93s on a loaded machine.
 *
 * `prefix` goes in front of every file written to `out`, so the gate can keep
 * these screenshots beside its own home-1280.jpg / home-390.jpg without one
 * overwriting the other. `follow: false` opens only the pages it was given.
 */
export async function designCheck(opts, deps = {}) {
  const { scanPage, scanSource, verdict, report, isComponentRef, componentUrl, isBoilerplatePage } = await rules();
  // A build or a redesign holds every page it opens to the bar; a review holds none.
  const everyPage = opts.mode === "build" || opts.mode === "redesign";
  const dismiss = opts.dismiss ?? [];
  // "Every page" needs room to find them: 6 was the old default and stopped at 6 screens.
  const maxPages = opts.maxPages || (everyPage ? 14 : 6);
  const base = new URL(opts.url);
  const out = opts.out || join(tmpdir(), "jarvis-design-check", `${base.hostname}-${base.port || "80"}-${Date.now()}`);
  mkdirSync(out, { recursive: true });

  let chromium = deps.chromium;
  if (!chromium && !deps.launch) {
    try {
      ({ chromium } = await loadPlaywright());
    } catch {
      throw new Error("Playwright is not installed in tools/jarvis-bridge. Run `npm install` then `npx playwright install chromium` there.");
    }
  }

  // A browser we were handed belongs to the caller; one we opened is ours to close.
  const borrowed = Boolean(deps.browser);
  const browser = deps.browser ?? (deps.launch ? await deps.launch() : await openBrowser(chromium));
  const prefix = String(opts.prefix ?? "").replace(/[^\w.-]/g, "");
  const findings = [];
  const pages = [];
  const componentRefs = new Set();
  const exempt = new Set();
  try {
    const start = `${base.pathname || "/"}${base.search}`;
    // Defaulting this to "/" put the site root in the queue even when the caller
    // aimed at one app, and under the every-page rule the root was then graded and
    // failed (found by the Cook Connect session, 2026-12-02). The page the run was
    // aimed at is the one that matters when nobody named any.
    const important = new Set((opts.important?.length ? opts.important : [start]).map((p) => samePath(base.href, p) ?? p));
    // The address the check was given is always checked, first, whatever else was asked for.
    const queue = [...new Set([start, ...important, ...(opts.paths ?? [])].map((p) => samePath(base.href, p) ?? p))];
    // Links are followed only inside the starting path's own section. A run aimed at
    // /apps/cook-connect used to climb its "back to Jarvis" link and grade eleven
    // other apps against this app's rules (found by the Cook Connect session,
    // 2026-12-02) while spending the page budget on none of its own screens. A run
    // that starts at the site root keeps the whole site, as before. Pages named in
    // --important or --paths are always kept, wherever they are.
    const bare = (p) => String(p ?? "").split("?")[0].replace(/\/+$/, "") || "/";
    const scope = bare(start);
    const inScope = (p) => scope === "/" || bare(p) === scope || bare(p).startsWith(`${scope}/`);
    const seen = new Set();
    const widths = opts.widths?.length ? opts.widths : [390, 1440];

    while (queue.length && seen.size < maxPages) {
      const path = queue.shift();
      if (seen.has(path)) continue;
      seen.add(path);
      const url = new URL(path, base).href;
      for (const width of widths) {
        const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 1 });
        const page = await context.newPage();
        const errors = [];
        page.on("console", (m) => {
          if (m.type() === "error") errors.push(m.text());
        });
        page.on("pageerror", (e) => errors.push(String(e?.message ?? e)));
        let status = 0;
        try {
          const res = await page.goto(url, { waitUntil: "networkidle", timeout: 45_000 }).catch(async () => page.goto(url, { waitUntil: "load", timeout: 45_000 }));
          status = res?.status() ?? 0;
          await page.waitForTimeout(1200);
          if (dismiss.length) await dismissOverlays(page, dismiss);
          await scrollThrough(page);
          const snap = await page.evaluate(measure);
          const shot = join(out, `${prefix}${pathSlug(path)}-${width}.jpg`);
          await page.screenshot({ path: shot, fullPage: true, type: "jpeg", quality: 55 }).catch(() => page.screenshot({ path: shot, type: "jpeg", quality: 55 }));
          // Every page on a build or redesign, the named ones on a review. Boilerplate
          // is let through either way, and recorded so it is never a silent skip.
          const widest = width === Math.max(...widths);
          const boilerplate = everyPage && isBoilerplatePage(path);
          if (boilerplate && widest) exempt.add(path);
          const isImportant = widest && !boilerplate && (everyPage || important.has(path));
          const snapshot = { url, width, ...snap, consoleErrors: errors };
          if (status >= 400) {
            findings.push({ rule: "page-status", severity: "fail", where: `${url} @ ${width}px`, message: `The page answered ${status}.`, fix: "Make the route exist and render." });
          }
          // The standout is judged once per page, at desktop width, where it is designed to land.
          // strict: the house standard's floors are fails on a build or a redesign.
          // features: the Feature Rail and the one primary action, judged once per
          // page at the widest width, where the rail is designed to land.
          findings.push(...scanPage(snapshot, { important: isImportant, components: everyPage, strict: everyPage, features: isImportant && everyPage }));
          for (const ref of snap.components) if (isComponentRef(ref)) componentRefs.add(ref);
          if (isImportant && snap.standouts.length) {
            const rm = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
            const rp = await rm.newPage();
            await rp.goto(url, { waitUntil: "load", timeout: 45_000 }).catch(() => null);
            await rp.waitForTimeout(800);
            if (dismiss.length) await dismissOverlays(rp, dismiss);
            const still = await rp.evaluate(() => [...document.querySelectorAll("[data-standout]")].some((el) => {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return r.width > 1 && r.height > 1 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
            })).catch(() => false);
            await rm.close();
            if (!still) {
              findings.push({ rule: "standout-reduced-motion", severity: "warn", where: `${url} @ ${width}px`, message: "With reduced motion on, the standout disappears.", fix: "Under prefers-reduced-motion show a still, legible version of the standout rather than nothing." });
            }
          }
          pages.push({
            path, width, status, screenshot: shot,
            standouts: snap.standouts, components: snap.components, cardGrids: snap.cardGrids,
            lowContrast: snap.lowContrast, fonts: snap.fonts.map((f) => f.split(",")[0].trim()),
            // The Feature Legibility counts for this page at this width.
            unlabelled: snap.unlabelled,
            tinyText: snap.tinyText,
            tinyTargets: snap.tinyTargets,
            tightGaps: snap.tightGaps,
            rails: snap.rails,
            railNames: snap.railNames,
            primaries: snap.primaries,
          });
          if (width === widths[0] && opts.follow !== false) {
            for (const href of snap.links) {
              const p = samePath(base.href, href);
              if (p && inScope(p) && !seen.has(p) && !queue.includes(p)) queue.push(p);
            }
          }
        } catch (e) {
          findings.push({ rule: "page-load", severity: "fail", where: `${url} @ ${width}px`, message: `The page did not load: ${String(e?.message ?? e).split("\n")[0]}`, fix: "Start the site and make this route load." });
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    if (!borrowed) await browser.close();
  }

  if (everyPage && componentRefs.size) {
    findings.push(...(await checkComponents(componentRefs, { fetcher: deps.fetcher, urlOf: componentUrl, where: base.href })));
  }

  if (opts.useSrc !== false && opts.src && existsSync(opts.src)) {
    findings.push(...scanSource(readSources(resolve(opts.src))));
  }

  // The same finding at two widths is one problem, not two.
  //
  // The legibility rules name their worst offenders, and a phone shows fewer controls
  // than a desktop does, so their messages differ between widths and the message-based
  // key below would let the same problem through twice. They are keyed on the rule and
  // the page alone, and the width with the WORSE count is the one kept — 61 pieces of
  // tiny type is the number to fix, not the 35 of them a phone had room for.
  const PER_PAGE = new Set(["unlabelled-control", "text-under-15px", "small-tap-targets", "tight-target-gaps"]);
  const count = (f) => Number(/^\d+/.exec(f.message)?.[0] ?? 0);
  const unique = [];
  const keys = new Map();
  for (const f of findings) {
    const page = f.where.replace(/ @ \d+px$/, "");
    const k = PER_PAGE.has(f.rule) ? `${f.rule}|${page}` : `${f.rule}|${page}|${f.message.replace(/\d+/g, "#")}`;
    const at = keys.get(k);
    if (at === undefined) {
      keys.set(k, unique.length);
      unique.push(f);
    } else if (PER_PAGE.has(f.rule) && count(f) > count(unique[at])) {
      unique[at] = f;
    }
  }
  const v = verdict(unique);
  const skipped = [...exempt].sort();
  const legibility = featureLegibility(pages, { mode: opts.mode ?? "build", exempt: skipped });
  const text = [
    report(v),
    legibilityLine(legibility),
    skipped.length ? `Not held to the standout, component or Feature Rail rules (boilerplate): ${skipped.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  writeFileSync(join(out, `${prefix}report.json`), JSON.stringify({ url: base.href, at: new Date().toISOString(), mode: opts.mode ?? "build", ...v, featureLegibility: legibility, exempt: skipped, pages }, null, 2));
  writeFileSync(join(out, `${prefix}report.txt`), `${text}\n\nScreenshots: ${out}\n`);
  return { verdict: v, legibility, pages, out, text };
}

// ----- CLI --------------------------------------------------------------------------

const HELP = `design check — judge a running site the way the owner would.

  node design-check.mjs <url> [--important /,/pricing] [--paths /about]
                        [--src <folder>] [--no-src] [--out <folder>]
                        [--widths 390,1440] [--max-pages 6] [--json]
                        [--mode build|redesign|review]

  --mode       build (default) and redesign hold EVERY page to the bar (a standout,
               a real data-component, a data-rail, one data-primary, and the house
               standard's floors: 15px text, 44x44 targets, 8px gaps, a word on
               every control); review (small edits) holds none of it, and counts
               the legibility numbers without gating on them
  --important  seeds the crawl, and in review mode picks the pages held to the bar
  --src        folder whose source is scanned for placeholder copy and tells (default: here)
  --dismiss    CSS selectors, comma separated, clicked once after each page loads —
               for a first-run modal that would otherwise be what gets graded
Exit 0 pass · 1 fail · 2 could not run.`;

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || !o.url) {
    console.log(HELP);
    process.exit(o.help ? 0 : 2);
  }
  try {
    new URL(o.url);
  } catch {
    console.error(`Not a URL: ${o.url}. Give the full address, e.g. http://localhost:3000`);
    process.exit(2);
  }
  try {
    const r = await designCheck(o);
    if (o.json) console.log(JSON.stringify({ ...r.verdict, featureLegibility: r.legibility, out: r.out, pages: r.pages }, null, 2));
    else console.log(`${r.text}\n\nScreenshots and report: ${r.out}`);
    process.exit(r.verdict.pass ? 0 : 1);
  } catch (e) {
    console.error(`The design check could not run: ${e?.message ?? e}`);
    process.exit(2);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
