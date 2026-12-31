// ---------------------------------------------------------------------------
// One Chrome per Google account — and only one of them open at a time.
//
// gflow image's flow-profile.mjs holds ONE context bound to ONE profile. Video
// needs several accounts, so this is the same file with the profile as an
// argument. The rules are copied, not re-derived, because every one of them was
// paid for (see flow-profile.mjs for the stories):
//
//   - headful, parked off-screen at -3000,-3000, never `--headless`
//   - real Chrome first, bundled Chromium second
//   - Playwright from the bridge's copy, never a bare import
//   - signed in is judged from the URL across EVERY tab (readSession), never a
//     selector; `signedIn` polls, `verifySignedIn` navigates and settles
//
// Only one account's browser is open at once: each is ~400 MB, and a clip is
// made by one account. Opening account B closes account A first.
// ---------------------------------------------------------------------------

import { mkdirSync } from "node:fs";

import { INSTALL_PLAYWRIGHT, loadPlaywright } from "../jarvis-bridge/playwright.mjs";
import { readSession } from "../jarvis-flow/flow-profile.mjs";
import { signInHref } from "../jarvis-flow/flow-draw.mjs";
import { ensureHome, profileDir, saveSession } from "./video-store.mjs";

export const FLOW_URL = "https://flow.google.com";
const OFFSCREEN = "--window-position=-3000,-3000";

/** { id, context, visible } of the one open browser, or null. */
let open = null;

export function openAccountId() {
  return open?.id ?? null;
}

export function running(id = null) {
  return open !== null && (id === null || open.id === id);
}

/** Launch (or reuse) the browser for one account. Closes any other first. */
export async function openContext(id, { visible = process.env.GFLOW_VIDEO_VISIBLE === "1" } = {}) {
  if (open && open.id === id && open.visible === visible) return open.context;
  if (open) await close();

  let pw;
  try {
    pw = await loadPlaywright();
  } catch {
    throw new Error(`${INSTALL_PLAYWRIGHT} gflow video borrows the bridge's copy, so install it there.`);
  }
  ensureHome();
  const dir = profileDir(id);
  mkdirSync(dir, { recursive: true });

  const base = {
    headless: false,
    viewport: null,
    acceptDownloads: true,
    args: ["--disable-blink-features=AutomationControlled", "--window-size=1440,960", ...(visible ? [] : [OFFSCREEN])],
  };
  let context = null;
  let lastErr = null;
  for (const options of [{ ...base, channel: "chrome" }, base]) {
    try {
      context = await pw.chromium.launchPersistentContext(dir, options);
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!context) {
    const msg = lastErr?.message ?? "no reason given";
    throw new Error(
      /existing browser session|already in use/i.test(msg)
        ? `This account's browser is already open in another process (a stale Chrome on ${dir}). Close that one and try again.`
        : `Could not start a browser for Flow. Install Google Chrome, or run \`npm run install-browser\` in tools/jarvis-bridge. (${msg})`,
    );
  }
  open = { id, context, visible };
  return context;
}

export async function openFlow(id, { visible, url } = {}) {
  const cx = await openContext(id, { visible });
  const page = cx.pages()[0] ?? (await cx.newPage());
  if (url) await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  else if (!page.url().startsWith(FLOW_URL)) await page.goto(FLOW_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
  return page;
}

/** Signed in, judged WITHOUT navigating — safe to poll during a sign-in. */
export async function signedIn(id) {
  if (!running(id)) return false;
  // Not saved to the roster here. A single read can be the half-second a fresh
  // tab sits on flow.google.com/ before bouncing to /about, and writing that
  // down would make an account that never signed in look usable. Callers
  // confirm it (video-serve confirmSignedIn, video.mjs signinFlow) and save.
  return open.context.pages().some((p) => readSession(p.url()) === "in");
}

/** Signed in, settled by going to Flow's home and seeing where it lands. */
export async function verifySignedIn(id) {
  const cx = await openContext(id, { visible: open?.id === id ? open.visible : false });
  const page = cx.pages()[0] ?? (await cx.newPage());
  await page.goto(`${FLOW_URL}/`, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const verdict = readSession(page.url());
  if (verdict === "in") {
    saveSession(id, "in");
    return true;
  }
  const other = cx.pages().some((p) => readSession(p.url()) === "in");
  if (other) {
    saveSession(id, "in");
    return true;
  }
  if (verdict === "out") saveSession(id, "out");
  return false;
}

/**
 * Put Google's REAL sign-in screen for this account on the owner's screen.
 *
 * Never types anything. The password, any code, and every agreement are the
 * owner's, by hand, in a window they can see.
 */
export async function showSignin(id) {
  if (running(id) && !open.visible) await close();
  const page = await openFlow(id, { visible: true });
  await page.waitForTimeout(3500); // settle: flow.google.com/ bounces to /about a beat later
  if (readSession(page.url()) !== "in") {
    let href = "";
    for (let i = 0; i < 6 && !href; i += 1) {
      await page.waitForTimeout(1000);
      href = await signInHref(page);
    }
    if (href) await page.goto(href, { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => {});
  }
  await page.bringToFront().catch(() => {});
  return page;
}

/**
 * The signed-in Gmail address, read off Google's own account button.
 *
 * Best effort: Google labels its account button "Google Account: Name
 * (email)". When it cannot be read the account keeps its "Account 2" label,
 * which is still enough to tell them apart in the popup.
 */
export async function readEmail(id) {
  if (!running(id)) return "";
  for (const page of open.context.pages()) {
    const found = await page
      .evaluate(() => {
        const re = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
        for (const el of document.querySelectorAll("[aria-label], [title], img[alt]")) {
          const t = el.getAttribute("aria-label") || el.getAttribute("title") || el.getAttribute("alt") || "";
          const m = re.exec(t);
          if (m) return m[0];
        }
        return "";
      })
      .catch(() => "");
    if (found) return found;
  }
  return "";
}

/** A live picture of the open window, for the popup. Never stored. */
export async function shot() {
  const page = open?.context.pages()[0];
  if (!page) return null;
  try {
    const buf = await page.screenshot({ type: "jpeg", quality: 55, scale: "css" });
    return { url: page.url(), image: `data:image/jpeg;base64,${buf.toString("base64")}` };
  } catch {
    return { url: page.url(), image: null };
  }
}

export async function close() {
  if (!open) return;
  const was = open;
  open = null;
  await was.context.close().catch(() => {});
}
