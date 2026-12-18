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
 * Is this profile signed in to Flow?
 *
 * Measured against the live page on 2026-12-18, not guessed. A signed-out visit
 * to flow.google.com REDIRECTS to flow.google.com/about — a marketing page
 * ("Your AI creative studio...", Pricing, Academy) carrying a Sign in link to
 * accounts.google.com/ServiceLogin. That redirect is the reliable signal.
 *
 * The first version of this asked only "is a Sign in control visible?" and
 * answered "signed in: yes" on an empty profile that could not possibly be,
 * because it judged the page before the header had rendered. Hence both the
 * settle below and the URL check first: a URL is true the instant it is read,
 * a selector is only true once the page agrees.
 *
 * Deliberately NOT a selector for the signed-IN app shell — that is the part
 * Google redesigns, and treating "I did not recognise the UI" as "signed out"
 * would send the owner to sign in again for no reason.
 */
export async function signedIn(page) {
  // Let a redirect and the header land before judging either.
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(2500);

  const url = page.url();
  if (/accounts\.google\.com|ServiceLogin|[?&]signin/.test(url)) return false;
  // The signed-out landing page. `/about` is only ever served to a visitor
  // Flow does not recognise.
  if (/flow\.google\.com\/about\b/.test(url)) return false;

  const signInControl = await page
    .locator('a[href*="accounts.google.com"]:visible, button:has-text("Sign in"):visible')
    .first()
    .count()
    .catch(() => 0);

  return signInControl === 0;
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
