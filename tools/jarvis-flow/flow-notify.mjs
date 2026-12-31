// ---------------------------------------------------------------------------
// Tell the OWNER that Flow is signed out. Not a file. The owner.
//
// The owner, 2026-12-29: *"i guess im signed out of gflow skill .. i need to set
// it up so when im signed out i can get a notifcation or something .. i guess it
// just started creating images with flux .. we should let me know asap and fix
// it instead of creating with flux"*
//
// Everything needed to NOTICE a lapsed session already existed and worked: the
// keep-warm visit in flow-serve.mjs, `verifySignedIn`, and the standing note in
// flow-store.mjs. Measured on the day the owner complained: the note had been
// sitting in ~/.jarvis-flow/flow-signin.json for EIGHT HOURS, correct and
// unread, while sets quietly came back from Flux 2.
//
// That is the whole bug. A note is a thing a page can read IF a page is open;
// it is not a thing that reaches a person. So this module is the only part of
// jarvis-flow that goes OUTWARD, on three channels that do not need a page:
//
//   1. A Windows toast, on this machine, with a Sign in button that opens the
//      real Google window (flow-serve's /signin/open).
//   2. A row in the owner's In Queue, through the memory connector this machine
//      is already set up with — so it is still there tomorrow, on the phone,
//      with the PC off.
//   3. The caller's own console, via onLine.
//
// Nothing here throws, ever. A draw must not fail because a toast did.
// ---------------------------------------------------------------------------

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { OUT_DIR, ensureOut, signinNeeded } from "./flow-store.mjs";

/** When the owner was last actually TOLD -- as opposed to a note being written. */
const NOTIFIED_PATH = join(OUT_DIR, "flow-notified.json");

/** A still-broken session nags again this often, so it cannot be forgotten. */
const QUIET_MS = Number(process.env.JARVIS_FLOW_NAG_MS || 6 * 60 * 60 * 1000);

/** The loopback door that opens the real sign-in window. */
const SIGNIN_URL = `http://127.0.0.1:${process.env.JARVIS_FLOW_PORT || 3392}/signin/open`;

export const SIGNED_OUT_TITLE = "Nano Banana is signed out";

// ---------------------------------------------------------------------------
// The rule, pure and tested.
// ---------------------------------------------------------------------------

/**
 * Should the owner be told right now?
 *
 * A NEW sign-out always tells, however recently the last one did -- `since` is
 * the note's own first-seen stamp, so a session that lapsed, got fixed and
 * lapsed again is a second event and not a repeat. A sign-out that is still the
 * same one nags on a timer instead, because the thing the owner hates is being
 * told nothing, and the thing everyone hates is being told the same thing six
 * times in a minute.
 *
 * @param {{note: {since?: number}|null, last: {since?: number, at?: number}|null, now?: number, quietMs?: number}} input
 * @returns {boolean}
 */
export function shouldNotify({ note, last, now = Date.now(), quietMs = QUIET_MS } = {}) {
  if (!note) return false;
  if (!last || typeof last.at !== "number") return true;
  if (last.since !== note.since) return true;
  return now - last.at >= quietMs;
}

function lastNotified() {
  try {
    return JSON.parse(readFileSync(NOTIFIED_PATH, "utf8"));
  } catch {
    return null;
  }
}

function rememberNotified(note, channels, now = Date.now()) {
  try {
    ensureOut();
    writeFileSync(NOTIFIED_PATH, JSON.stringify({ since: note.since, at: now, channels }, null, 2), "utf8");
  } catch {
    /* a receipt we could not write is not worth failing anything over */
  }
}

// ---------------------------------------------------------------------------
// Channel 1 -- a Windows toast.
// ---------------------------------------------------------------------------

/**
 * Escape for XML. The `why` sentence is ours, but it is built from Google's
 * words sometimes, and an unescaped `&` silently drops the whole toast.
 */
function xmlSafe(s) {
  return String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
}

/**
 * Show a real Windows notification.
 *
 * Driven from a temp .ps1 rather than `-Command`, because the toast XML is full
 * of quotes and every attempt to inline it through two shells mangled one of
 * them. Measured on 2026-12-29: the WinRT types load fine under Windows
 * PowerShell 5.1, but `GetElementsByTagName(...)` then `AppendChild` throws
 * "Collection was modified" -- the documented PS 5.1 WinRT iterator bug. Loading
 * the whole document from a string is the way that works.
 *
 * The AppUserModelID is Windows PowerShell's own. A toast needs an ID with a
 * Start-menu entry or Windows drops it silently; registering one of our own
 * would mean writing a shortcut into the Start menu, which is a bigger
 * intrusion than borrowing the host shell's.
 */
export function toast({ title = SIGNED_OUT_TITLE, body = "", button = "", url = "", tag = "jarvis-flow-signin", group = "jarvis-flow" } = {}) {
  if (process.platform !== "win32") return { sent: false, why: "not Windows" };

  const actions = button && url
    ? `<actions><action content="${xmlSafe(button)}" activationType="protocol" arguments="${xmlSafe(url)}"/></actions>`
    : "";
  const xml =
    `<toast duration="long" scenario="reminder">` +
    `<visual><binding template="ToastGeneric">` +
    `<text>${xmlSafe(title)}</text><text>${xmlSafe(body)}</text>` +
    `</binding></visual>${actions}</toast>`;

  const script = [
    "$ErrorActionPreference = 'Stop'",
    "$AppId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'",
    "$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime]",
    "$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime]",
    "$doc = New-Object Windows.Data.Xml.Dom.XmlDocument",
    `$doc.LoadXml(@'\n${xml}\n'@)`,
    "$t = New-Object Windows.UI.Notifications.ToastNotification $doc",
    // One tag, so a second nag REPLACES the first in the Action Center instead
    // of stacking six identical cards the owner has to dismiss one by one.
    // gflow video passes its own tag, so "out of video credits" never replaces
    // "Nano Banana is signed out" in the Action Center, or the other way round.
    `$t.Tag = '${xmlSafe(tag).replace(/'/g, "")}'`,
    `$t.Group = '${xmlSafe(group).replace(/'/g, "")}'`,
    "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($AppId).Show($t)",
  ].join("\n");

  const file = join(OUT_DIR, `toast-${Date.now()}.ps1`);
  try {
    ensureOut();
    writeFileSync(file, script, "utf8");
    const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], {
      encoding: "utf8",
      timeout: 15_000,
      windowsHide: true,
    });
    if (r.status === 0) return { sent: true, why: "" };
    return { sent: false, why: (r.stderr || r.stdout || `powershell exit ${r.status}`).trim().split("\n")[0] };
  } catch (err) {
    return { sent: false, why: err?.message ?? String(err) };
  } finally {
    try {
      unlinkSync(file);
    } catch {
      /* a leftover temp script is harmless */
    }
  }
}

// ---------------------------------------------------------------------------
// Channel 2 -- a row in the owner's In Queue.
// ---------------------------------------------------------------------------

/**
 * The memory connector's token and hub, as this machine already has them.
 *
 * Same read as scripts/skill-sync.mjs: anybody who set up "Same memory
 * everywhere" has the bearer token in ~/.claude.json, so nothing new has to be
 * configured for this to work and no secret is copied anywhere. Returns null
 * when the machine has no connector -- then the toast is the whole story, which
 * is still better than the silence this replaces.
 */
export function findConnector() {
  const files = [
    join(homedir(), ".claude.json"),
    process.env.CLAUDE_CONFIG_DIR ? join(process.env.CLAUDE_CONFIG_DIR, ".claude.json") : "",
  ].filter(Boolean);
  for (const file of files) {
    let json;
    try {
      json = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    const stack = [json];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      if (typeof node.url === "string" && node.url.includes("/api/jarvis/memory/mcp")) {
        const auth = node.headers?.Authorization ?? node.headers?.authorization;
        let token = typeof auth === "string" ? auth.replace(/^Bearer\s+/i, "").trim() : "";
        if (!token) {
          try {
            token = new URL(node.url).searchParams.get("k") ?? "";
          } catch {
            /* not a URL */
          }
        }
        if (token) {
          try {
            return { token, url: node.url, hub: new URL(node.url).origin };
          } catch {
            return { token, url: node.url, hub: "" };
          }
        }
      }
      for (const v of Object.values(node)) if (v && typeof v === "object") stack.push(v);
    }
  }
  return null;
}

/** File one In Queue request. Never throws; says what happened. */
export async function fileRequest(text, folder = "skill:jarvis-flow") {
  const cfg = findConnector();
  if (!cfg) return { filed: false, why: "this machine has no memory connector set up" };
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${cfg.token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "queue_add", arguments: { text, folder } },
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return { filed: false, why: `the hub answered ${res.status}` };
    const body = await res.text();
    if (/"isError"\s*:\s*true/.test(body)) return { filed: false, why: "the connector refused it" };
    return { filed: true, why: "" };
  } catch (err) {
    return { filed: false, why: err?.message ?? String(err) };
  }
}

// ---------------------------------------------------------------------------
// The one call every detector makes.
// ---------------------------------------------------------------------------

/**
 * Flow is signed out -- tell the owner, on every channel that works.
 *
 * Safe to call from the draw loop, the keep-warm check, `flow.mjs status` and
 * the endpoint. De-duplicated across all of them, because they share the state
 * file; the toast is replaced rather than stacked; and the whole thing is
 * awaited for at most a few seconds.
 *
 * @param {{why?: string, source?: string, onLine?: (s: string) => void, now?: number}} input
 */
export async function notifySignedOut({ why = "", source = "a draw", onLine = () => {}, now = Date.now() } = {}) {
  const note = signinNeeded();
  if (!note) return { told: false, why: "no standing sign-in note" };
  if (!shouldNotify({ note, last: lastNotified(), now })) {
    return { told: false, why: "the owner was told about this one already" };
  }

  const sentence = why || note.why || "Google has signed the Flow profile out.";
  const hours = Math.max(0, Math.round((now - (note.since ?? now)) / 3_600_000));
  const since = hours >= 1 ? ` It has been signed out for about ${hours} ${hours === 1 ? "hour" : "hours"}.` : "";

  const t = toast({
    body: `${sentence}${since} Pictures are coming from Flux 2 on your own card until you sign in.`,
    button: "Sign in now",
    url: SIGNIN_URL,
  });

  const q = await fileRequest(
    [
      "Sign Nano Banana (gflow) back in — Google signed the Flow profile out.",
      "",
      `Found by: ${source}.`,
      `What it said: ${sentence}`,
      "",
      "To fix it, either press Sign in on the Windows notification, open",
      `${SIGNIN_URL} in this PC's browser, or run:`,
      "    node tools/jarvis-flow/flow.mjs signin",
      "",
      "Until then every picture is drawn by Flux 2 Klein on your own card — free, but not Nano Banana.",
    ].join("\n"),
  );

  const channels = { toast: t.sent, queue: q.filed };
  rememberNotified(note, channels, now);

  onLine(
    `note: the owner has been told Nano Banana is signed out — ${
      [t.sent ? "a Windows notification" : null, q.filed ? "a row in In Queue" : null].filter(Boolean).join(" and ") ||
      `no channel worked (toast: ${t.why}; queue: ${q.why})`
    }`,
  );

  return { told: t.sent || q.filed, channels, toastWhy: t.why, queueWhy: q.why };
}

// ---------------------------------------------------------------------------
// `node flow-notify.mjs test` -- prove the channels work without being signed out.
// ---------------------------------------------------------------------------

// `pathToFileURL`, not a hand-built `file://${argv[1]}`. On Windows that gives
// file://C:/... where import.meta.url is file:///C:/... -- two slashes against
// three, so the comparison is always false and the documented `test` command
// does nothing at all. Caught by running it.
if (process.argv[2] === "test" && import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const t = toast({
    title: SIGNED_OUT_TITLE,
    body: "This is a test. If you can see this, the signed-out notification will reach you.",
    button: "Sign in now",
    url: SIGNIN_URL,
  });
  console.log(`toast: ${t.sent ? "sent" : `FAILED — ${t.why}`}`);
  const q = await fileRequest("Test row from jarvis-flow's notifier — safe to complete.", "skill:jarvis-flow");
  console.log(`In Queue: ${q.filed ? "filed" : `FAILED — ${q.why}`}`);
  // exitCode, never process.exit(). Measured 2026-12-29: exiting hard right
  // after the fetch crashed node with libuv's
  // "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)" and a 127, which
  // reads to any caller as "the notifier is broken" when both channels had in
  // fact just arrived.
  process.exitCode = t.sent || q.filed ? 0 : 1;
}
