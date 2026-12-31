// ---------------------------------------------------------------------------
// "Every account is out of video credits — add another one." Told to the
// OWNER, on screen, the moment it happens.
//
// The owner, 2026-12-30: *"since this will be hitting the limit more on videos
// on this skill we need to make sure that it has the popup to help users login
// to another account to use for gflow and continue doing videos in another
// account."*
//
// gflow image learned that a note in a file is not a person being told (eight
// hours of silent Flux pictures, 2026-12-29). So this goes outward on every
// channel at once, reusing gflow image's channels rather than writing new ones:
//
//   1. THE POPUP — a small app window on this PC's screen (the endpoint's
//      /popup page) listing every account with its credits, and one big
//      button: "Add another Google account". That opens Google's real sign-in
//      in a FRESH profile; once signed in, the waiting job carries on by itself.
//   2. A Windows notification with an "Add an account" button (same page).
//   3. A row in In Queue (folder skill:gflow-video), so it is on the phone too.
//
// Nothing here throws. A clip must not fail because a toast did.
// ---------------------------------------------------------------------------

import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { fileRequest, shouldNotify, toast } from "../jarvis-flow/flow-notify.mjs";
import { HOME, accountNeeded, ensureHome } from "./video-store.mjs";

export const PORT = Number(process.env.GFLOW_VIDEO_PORT || 3394);
export const BASE = `http://127.0.0.1:${PORT}`;
export const POPUP_URL = `${BASE}/popup`;
export const TITLE = "gflow video: out of video credits";

const NOTIFIED_PATH = join(HOME, "notified.json");
const QUIET_MS = Number(process.env.GFLOW_VIDEO_NAG_MS || 3 * 60 * 60 * 1000);

function lastNotified() {
  try {
    return JSON.parse(readFileSync(NOTIFIED_PATH, "utf8"));
  } catch {
    return null;
  }
}

/** Real Chrome's path on this machine, or "". */
export function chromePath() {
  const candidates = [
    process.env.GFLOW_VIDEO_CHROME,
    join(process.env.PROGRAMFILES || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
    join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || "";
}

/**
 * Put the popup on the owner's screen as a small app window.
 *
 * `--app=` gives a window with no tabs or address bar — a popup, not a page in
 * a browser tab they have to find. Its own throwaway profile so it never lands
 * inside the owner's main Chrome or a Flow account's profile. Falls back to the
 * default browser when Chrome is not where we look.
 */
export function openPopup(url = POPUP_URL) {
  try {
    const chrome = chromePath();
    if (chrome) {
      ensureHome();
      const child = spawn(
        chrome,
        [`--app=${url}`, "--window-size=560,760", "--window-position=120,80", `--user-data-dir=${join(HOME, "popup-profile")}`, "--no-first-run", "--no-default-browser-check"],
        { detached: true, stdio: "ignore", windowsHide: false },
      );
      child.unref();
      return { opened: true, how: "app window" };
    }
    if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
      return { opened: true, how: "default browser" };
    }
    return { opened: false, how: "no browser found" };
  } catch (err) {
    return { opened: false, how: err?.message ?? String(err) };
  }
}

/**
 * Out of credits everywhere — tell the owner and offer the way out.
 *
 * The popup opens EVERY time a job is waiting on it (that is the point: the
 * owner asked for it), while the toast and the In Queue row are de-duplicated
 * the same way gflow image's are, so a long day does not stack twenty cards.
 */
export async function notifyNeedAccount({ why = "", source = "a video job", onLine = () => {}, popup = true, now = Date.now() } = {}) {
  const note = accountNeeded();
  const sentence = why || note?.why || "Every gflow video account is out of today's credits.";

  const p = popup ? openPopup() : { opened: false, how: "not asked" };

  let t = { sent: false, why: "already told" };
  let q = { filed: false, why: "already told" };
  if (note && shouldNotify({ note, last: lastNotified(), now, quietMs: QUIET_MS })) {
    t = toast({
      title: TITLE,
      body: `${sentence} Add another Google account and the videos carry on.`,
      button: "Add an account",
      url: POPUP_URL,
      tag: "gflow-video-credits",
      group: "gflow-video",
    });
    q = await fileRequest(
      [
        "gflow video is out of video credits on every account.",
        "",
        `Found by: ${source}.`,
        `What it said: ${sentence}`,
        "",
        `To carry on today, add another Google account: open ${POPUP_URL} on this PC and press "Add another Google account",`,
        "or run:   node tools/gflow-video/video.mjs add-account",
        "",
        "Pictures are not affected — gflow image counts a separate daily limit.",
      ].join("\n"),
      "skill:gflow-video",
    );
    try {
      ensureHome();
      writeFileSync(NOTIFIED_PATH, JSON.stringify({ since: note.since, at: now, channels: { toast: t.sent, queue: q.filed } }, null, 2));
    } catch {
      /* not worth failing over */
    }
  }

  const told = [p.opened ? `the popup (${p.how})` : null, t.sent ? "a Windows notification" : null, q.filed ? "a row in In Queue" : null].filter(Boolean);
  onLine(`note: ${told.length ? `the owner was shown ${told.join(", ")}` : `could not reach the owner (popup: ${p.how}; toast: ${t.why}; queue: ${q.why})`}`);
  return { told: told.length > 0, popup: p, toast: t, queue: q };
}

/** A signed-out video account — the same popup offers "Sign in again" on its row. */
export async function notifyAccountSignedOut({ name = "a video account", onLine = () => {} } = {}) {
  const t = toast({
    title: `gflow video: ${name} is signed out`,
    body: "Its credits are skipped until it is signed in again. Other accounts carry on.",
    button: "Open accounts",
    url: POPUP_URL,
    tag: "gflow-video-signin",
    group: "gflow-video",
  });
  onLine(`note: ${name} is signed out, so it was skipped${t.sent ? " — the owner got a notification" : ""}`);
  return t;
}
