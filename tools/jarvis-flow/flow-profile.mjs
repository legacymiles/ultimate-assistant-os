// ---------------------------------------------------------------------------
// The browser that holds the throwaway Google account.
//
// Owner, 2026-12-18: "lets just use another gmail ... i dont want to risk my
// main account." That sentence is this file's whole design:
//
//   - Its OWN profile directory, `out/chrome-profile`, never the bridge's
//     `out/browser-profile`. The bridge's profile is signed into the owner's
//     real Google account and is used for video-grab cookies; one shared
//     profile would mean one shared account, which is the risk the separate
//     Gmail exists to avoid.
//   - Its OWN module-level context, for the same reason — `browser.mjs` keeps a
//     single `context` bound to its profile, so it cannot hold two.
//
// Headful, positioned off-screen. The owner asked for no visible window, and
// true headless is the profile Google challenges hardest; a real window parked
// at -3000,-3000 gets an unwatched desktop without the detection penalty.
// `--headless` is therefore deliberately NOT passed. JARVIS_FLOW_VISIBLE=1
// brings it on screen, which is what sign-in and recon need.
//
// Real Chrome (`channel: "chrome"`) is preferred over Playwright's bundled
// Chromium: it carries a normal Chrome build fingerprint. Bundled Chromium is
// the fallback so a machine without Chrome still works.
//
// Playwright comes from the BRIDGE's copy on purpose — see the long note in
// ../jarvis-bridge/playwright.mjs about a bare import finding a stray
// C:\Users\honey\node_modules. jarvis-flow is a sibling folder, so it would
// walk into exactly the same trap.
// ---------------------------------------------------------------------------

import { mkdirSync } from "node:fs";

import { INSTALL_PLAYWRIGHT, loadPlaywright } from "../jarvis-bridge/playwright.mjs";
import { PROFILE_DIR, ensureOut } from "./flow-store.mjs";

export const FLOW_URL = "https://flow.google.com";

/** Far enough off-screen that no real monitor arrangement shows it. */
const OFFSCREEN = "--window-position=-3000,-3000";

let context = null;
let launchedVisible = null;

export function running() {
  return context !== null;
}

/**
 * Launch (or reuse) the Flow browser.
 *
 * `visible` is honoured on first launch only — a context already open cannot be
 * moved on screen, so a caller that needs to see it closes first. That is
 * explicit rather than silent: `wantsVisible` tells you when it matters.
 */
export async function openContext({ visible = process.env.JARVIS_FLOW_VISIBLE === "1" } = {}) {
  if (context) return context;

  let pw;
  try {
    pw = await loadPlaywright();
  } catch {
    throw new Error(`${INSTALL_PLAYWRIGHT} jarvis-flow borrows the bridge's copy, so install it there.`);
  }

  ensureOut();
  mkdirSync(PROFILE_DIR, { recursive: true });

  const base = {
    headless: false,
    viewport: null,
    args: [
      "--disable-blink-features=AutomationControlled",
      "--window-size=1440,960",
      ...(visible ? [] : [OFFSCREEN]),
    ],
  };

  // Real Chrome first, bundled Chromium second. A machine with neither gets a
  // plain sentence rather than Playwright's stack trace.
  const attempts = [{ ...base, channel: "chrome" }, base];
  let lastErr = null;
  for (const options of attempts) {
    try {
      context = await pw.chromium.launchPersistentContext(PROFILE_DIR, options);
      launchedVisible = visible;
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!context) {
    throw new Error(
      `Could not start a browser for Flow. Install Google Chrome, or run \`npm run install-browser\` in tools/jarvis-bridge. (${lastErr?.message ?? "no reason given"})`,
    );
  }

  return context;
}

/** True when the open context is not in the visibility the caller needs. */
export function wantsVisible(visible) {
  return context !== null && launchedVisible !== visible;
}

/** A page on Flow. Reuses the context's existing tab rather than piling them up. */
export async function openFlow({ visible, url = FLOW_URL } = {}) {
  const cx = await openContext({ visible });
  const page = cx.pages()[0] ?? (await cx.newPage());
  if (!page.url().startsWith(FLOW_URL)) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  }
  return page;
}

/**
 * What a URL says about the session. PURE, so it is unit-tested rather than
 * believed.
 *
 * Measured against the live site on 2026-12-18, both ways:
 *   - signed OUT, flow.google.com redirects to flow.google.com/about — the
 *     marketing page (Pricing, Academy, "Your AI creative studio...").
 *   - signed IN, it stays on flow.google.com/ and renders the app
 *     ("Hi <name>! What should we create?", Quick Flows, Projects).
 *
 * Two earlier versions of this got it wrong and both reported a confident
 * answer, which is why the rule now lives in a pure function with tests:
 *
 *   1. "Is a Sign in control visible?" said "signed in: yes" on an empty
 *      profile, because it judged before the header rendered.
 *   2. The same check is ALSO wrong signed in: the account menu is itself a
 *      link to accounts.google.com, so the selector matches either way.
 *
 * A URL is true the instant it is read. A selector is only true once the page
 * agrees, and this page agrees to the same thing in both states.
 */
export function readSession(url) {
  if (/accounts\.google\.com|ServiceLogin|[?&]signin/.test(url)) return "out";
  if (/^https?:\/\/flow\.google\.com\/about\b/.test(url)) return "out";
  if (/^https?:\/\/flow\.google\.com(\/($|[?#])|\/(project|tools|session)|\/?$)/.test(url)) return "in";
  return "unknown";
}

/**
 * Signed in, judged WITHOUT navigating.
 *
 * Every tab is checked, not just `pages()[0]`. The sign-in journey can end in a
 * tab Google opened — which is exactly what happened on the first real run: the
 * owner signed in successfully while the poll sat watching the original tab,
 * still on /about, reporting "Waiting" for as long as it was allowed to.
 *
 * Non-destructive on purpose: the sign-in poll calls this every few seconds,
 * and a version that navigated would yank the owner off the Google login page
 * mid-sign-in.
 */
export async function signedIn(context = null) {
  const cx = context ?? (await openContext({}));
  const urls = cx.pages().map((p) => p.url());
  if (urls.some((u) => readSession(u) === "in")) return true;
  return false;
}

/**
 * Signed in, settled definitively, by navigating to Flow's home and seeing
 * where it lands. Costs a page load, so it is for `status` and for the check
 * before a draw — never for the poll.
 */
export async function verifySignedIn(context = null) {
  const cx = context ?? (await openContext({}));
  const page = cx.pages()[0] ?? (await cx.newPage());
  await page.goto(`${FLOW_URL}/`, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const verdict = readSession(page.url());
  // An unrecognised URL is reported as signed out only if no other tab says
  // otherwise — "I did not recognise this" must never be louder than "a tab is
  // demonstrably in the app".
  return verdict === "in" ? true : signedIn(cx);
}

export async function close() {
  if (!context) return;
  try {
    await context.close();
  } finally {
    context = null;
    launchedVisible = null;
  }
}
