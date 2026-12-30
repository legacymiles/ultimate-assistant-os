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
import { signInHref } from "./flow-draw.mjs";
import { PROFILE_DIR, ensureOut, loadSession, saveSession } from "./flow-store.mjs";

export const FLOW_URL = "https://flow.google.com";



/** Far enough off-screen that no real monitor arrangement shows it. */
const OFFSCREEN = "--window-position=-3000,-3000";

let context = null;
let launchedVisible = null;

/**
 * The last verdict a REAL check reached, and when.
 *
 * `/health` is polled by hub pages; opening a 400 MB Chrome to answer it would
 * be worse than not answering. So a check that really happened is remembered
 * here and reported with its age, and the caller decides whether that is fresh
 * enough. "I last knew at 11:04" is honest; "signed in" from no evidence is the
 * lie this file has already told twice (see readSession below).
 */
let lastSession = { state: "unknown", at: 0 };

/**
 * What we last really knew, with its age in ms. Opens nothing.
 *
 * The newer of this process's own verdict and the one on disk, because another
 * process may have checked since -- a `flow.mjs status`, a CLI draw, a second
 * helper. See the long note on saveSession in flow-store.mjs for the bug that
 * taught us: the endpoint reported "out" for a session the owner had already
 * signed back in to, because the process that found out was not this one.
 */
export function knownSession(now = Date.now()) {
  const stored = loadSession();
  const best = stored && stored.at > lastSession.at ? stored : lastSession;
  return { state: best.state, at: best.at, ageMs: best.at ? now - best.at : null };
}

/** Record a verdict a real check reached -- here and for every other process. */
function remember(state, now = Date.now()) {
  if (state === "in" || state === "out") {
    lastSession = { state, at: now };
    saveSession(state, now);
  }
  return state;
}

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
export async function openFlow({ visible, url } = {}) {
  const cx = await openContext({ visible });
  const page = cx.pages()[0] ?? (await cx.newPage());
  // An explicit url is always gone to. Only the default is skipped when the tab
  // is already on Flow — asking for the sign-in page and being left on whatever
  // was open is how the window ends up showing the wrong thing.
  if (url) await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  else if (!page.url().startsWith(FLOW_URL)) {
    await page.goto(FLOW_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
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
  if (urls.some((u) => readSession(u) === "in")) {
    remember("in");
    return true;
  }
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
  if (verdict === "in") {
    remember("in");
    return true;
  }
  const other = await signedIn(cx);
  if (!other && verdict === "out") remember("out");
  return other;
}

/**
 * Put the REAL Google sign-in screen in front of the owner, on screen.
 *
 * The owner, 2026-12-24: *"even if i have to sign in. please make a pop up
 * screen of the actual login screen or something."* This is that screen — not a
 * mirror of it, not a page that asks them to go and run a command. A context
 * already open was launched off-screen and cannot be moved, so it is closed and
 * reopened visible; `wantsVisible` is what tells us that is needed.
 *
 * It never types anything. Sign-in and Google's agreements are the owner's, by
 * hand, in a window they can see — see API.md §10.
 */
export async function showSignin({ url } = {}) {
  if (wantsVisible(true)) await close();
  const page = await openFlow({ visible: true, ...(url ? { url } : {}) });

  // Land ON the login box, not on the marketing page with a Sign in control
  // somewhere in its header. Measured 2026-12-24: signed out, flow.google.com
  // redirects to /about, and that is what the window showed — being asked to
  // sign in and then having to hunt for where is exactly the unfriendliness
  // this is meant to remove. The link is read off the page rather than written
  // down, because its parameters are Google's to change (see signInHref).
  // Settle BEFORE judging. `domcontentloaded` fires while the tab is still on
  // flow.google.com/ and the bounce to /about has not happened yet — and
  // flow.google.com/ reads as "in". So this guard looked at a signed-OUT
  // profile, saw "in", skipped the login step and left the window on the
  // marketing page. Twice. `verifySignedIn` already waits for exactly this
  // reason; the wait is not optional, it is the measurement.
  await page.waitForTimeout(3500);
  if (!url && readSession(page.url()) !== "in") {
    // The header is rendered by the app, not served in the HTML, so a link read
    // the instant DOMContentLoaded fires finds nothing — which is how the first
    // attempt at this quietly left the window on the marketing page. Tried a
    // few times rather than once, because "not there yet" and "not there" look
    // identical from a single read.
    let href = "";
    for (let i = 0; i < 6 && !href; i += 1) {
      await page.waitForTimeout(1000);
      href = await signInHref(page);
    }
    if (href) await page.goto(href, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => {});
  }

  // A window parked at -3000,-3000 for its whole life is no use to anybody if
  // it opens behind the browser the owner is reading this in.
  await page.bringToFront().catch(() => {});
  return page;
}

/**
 * A picture of what the sign-in window is showing right now, as a data URL.
 *
 * So the hub popup can prove the real window is open and say which step it is
 * on. Never written to disk, never logged: it is a live view of the owner's own
 * screen, served over loopback to their own browser and thrown away.
 */
export async function shot() {
  if (!context) return null;
  const page = context.pages()[0];
  if (!page) return null;
  try {
    const buf = await page.screenshot({ type: "jpeg", quality: 55, scale: "css" });
    return { url: page.url(), image: `data:image/jpeg;base64,${buf.toString("base64")}` };
  } catch {
    return { url: page.url(), image: null };
  }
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
