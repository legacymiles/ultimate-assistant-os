// ---------------------------------------------------------------------------
// Keeping Claude signed in on this PC, for a year at a time.
//
// The owner, 2026-12-24: *"they should both stay signed in."*
//
// WHY IT KEEPS BREAKING. Headless Claude -- the Agent SDK behind `/brain/claude`
// and every harness thread on the subscription route -- authenticates from
// `~/.claude/.credentials.json`. The Claude DESKTOP APP does not. It refreshes
// auth inside its own host process (it sets CLAUDE_CODE_SDK_HAS_HOST_AUTH_REFRESH=1
// for its children) and never writes that file. So while the owner uses the app,
// interactive sessions work perfectly and every headless run on this machine has
// NOTHING to authenticate with.
//
// Measured on this machine, 2026-12-24: `claudeAiOauth` held
// `expiresAt: 0`, `subscriptionType: "max"`, and **no accessToken and no
// refreshToken at all**. Not an expired login -- a husk. No amount of waiting
// or retrying fixes it, which is why "Claude isn't signed in, sign in with
// /login" was advice that did not work: `/login` in a terminal the Claude app
// opened inherits the app's own variables, and the app refreshes in memory.
//
// THE FIX IS A DIFFERENT KIND OF CREDENTIAL. `claude setup-token` mints a
// long-lived token (about a year) that is read from `CLAUDE_CODE_OAUTH_TOKEN`.
// It does not expire with a session, it does not depend on the desktop app, and
// nothing has to be refreshed. One sign-in, then it stays signed in -- which is
// what was actually asked for.
//
// WHERE IT IS KEPT, AND WHY NOT IN .env.local. `keys.mjs` deliberately refuses
// to load any `CLAUDE_CODE_*` name out of a key file, because an INHERITED
// `ANTHROPIC_AUTH_TOKEN` silently overrides the owner's subscription and fails
// every thread once it lapses. That rule is right and stays. This is a
// different thing: a credential the owner deliberately minted for headless use,
// so it lives in the helper's own `out/` beside the pairing token, 0600, and is
// injected explicitly by the one code path that should have it.
//
// Nothing here ever prints or returns the token itself. Callers get a shape and
// a sentence.
// ---------------------------------------------------------------------------

import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = process.env.JARVIS_BRIDGE_OUT || join(HERE, "out");

export const TOKEN_FILE = join(OUT, "claude-token.txt");
/** Where the sign-in window's transcript lands, so the token can be read out of it. */
export const SETUP_LOG = join(OUT, "claude-setup-token.log");

/** What a long-lived Claude token looks like. */
export const TOKEN_SHAPE = /sk-ant-oat\d*-[A-Za-z0-9_-]{16,}/;

/**
 * Pull a token out of whatever `claude setup-token` printed. PURE.
 *
 * The transcript carries the whole conversation -- a URL, instructions, maybe a
 * prompt -- and exactly one thing shaped like a token. Taking the LAST match is
 * deliberate: a retry inside the same window prints a second, newer one.
 */
export function tokenFrom(text) {
  const all = String(text ?? "").match(new RegExp(TOKEN_SHAPE, "g"));
  return all?.length ? all[all.length - 1] : "";
}

/** Is this a long-lived Claude token? PURE — used before anything is written. */
export function looksLikeToken(value) {
  const v = String(value ?? "").trim();
  return v.length >= 24 && new RegExp(`^${TOKEN_SHAPE.source}$`).test(v);
}

// ---------------------------------------------------------------------------
// The token on disk
// ---------------------------------------------------------------------------

export function savedToken() {
  try {
    const v = readFileSync(TOKEN_FILE, "utf8").trim();
    return looksLikeToken(v) ? v : "";
  } catch {
    return "";
  }
}

/** Keep a token. Returns false rather than storing something that is not one. */
export function saveToken(value) {
  if (!looksLikeToken(value)) return false;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(TOKEN_FILE, `${String(value).trim()}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(TOKEN_FILE, 0o600);
  } catch {
    /* Windows ACLs are what they are; the folder is already the owner's */
  }
  return true;
}

export function forgetToken() {
  try {
    rmSync(TOKEN_FILE, { force: true });
  } catch {
    /* nothing to forget */
  }
}

/**
 * The environment a headless Claude on the SUBSCRIPTION route should run with.
 *
 * Empty when there is no token, so the old behaviour (read `.credentials.json`
 * and hope) is exactly what happens -- this can only ever add a working login,
 * never take one away.
 */
export function loginEnv() {
  const token = savedToken();
  return token ? { CLAUDE_CODE_OAUTH_TOKEN: token } : {};
}

// ---------------------------------------------------------------------------
// Is Claude actually signed in?
// ---------------------------------------------------------------------------

/**
 * What `~/.claude/.credentials.json` says. PURE, given the parsed file.
 *
 * Three states worth telling apart, because they need three different answers:
 *   - "none"    the file has no tokens at all -- the desktop-app husk. The
 *               owner has done nothing wrong and signing in again in the app
 *               will not help.
 *   - "expired" real tokens, past their date, and no refresh token to renew by.
 *   - "ok"      something headless can authenticate with.
 */
export function readCredentials(parsed, now = Date.now()) {
  const o = parsed?.claudeAiOauth ?? parsed ?? null;
  if (!o || typeof o !== "object") return { state: "none", why: "No Claude credentials file on this PC." };
  const hasAccess = typeof o.accessToken === "string" && o.accessToken.length > 10;
  const hasRefresh = typeof o.refreshToken === "string" && o.refreshToken.length > 10;
  if (!hasAccess && !hasRefresh) {
    return {
      state: "none",
      why: "The Claude app keeps its sign-in in memory, so this PC's credentials file is empty. Headless runs have nothing to use.",
    };
  }
  const expiresAt = Number(o.expiresAt) || 0;
  if (hasRefresh) return { state: "ok", why: "", expiresAt };
  if (expiresAt > now) return { state: "ok", why: "", expiresAt };
  return {
    state: "expired",
    why: "This PC's Claude sign-in has run out and has no refresh token, so it cannot renew itself.",
    expiresAt,
  };
}

function credentialsFile() {
  const p = join(homedir(), ".claude", ".credentials.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

/**
 * The last thing a REAL headless attempt discovered, and why.
 *
 * `/health` used to report Claude "available" whenever the Agent SDK PACKAGE was
 * installed -- it never asked whether it could sign in. So the hub offered the
 * owner a brain it could not deliver, and the first anyone knew was a job dying.
 * A real attempt's verdict always wins over the file inspection below.
 */
let attempted = { ok: null, why: "", at: 0 };

export function noteAttempt(ok, why = "") {
  attempted = { ok, why: ok ? "" : String(why || "").slice(0, 400), at: Date.now() };
}

/** Decide the verdict from the three sources. PURE, so it is tested. */
export function decide({ hasToken, creds, attempt }) {
  // A real failure that names a login problem is the strongest evidence there is.
  if (attempt?.ok === false && /oauth|credential|log ?in|logged out|401|authenticat/i.test(attempt.why || "")) {
    return { signedIn: false, state: "out", why: attempt.why, fix: hasToken ? "retoken" : "token" };
  }
  if (attempt?.ok === true) return { signedIn: true, state: "in", why: "", fix: "" };
  if (hasToken) {
    return {
      signedIn: true,
      state: "in",
      why: "",
      fix: "",
      note: "Signed in with a long-lived token, so it does not expire with the app.",
    };
  }
  if (creds.state === "ok") {
    return {
      signedIn: true,
      state: "in",
      why: "",
      fix: "",
      note: "Signed in from this PC's credentials file. That lapses when the Claude app refreshes in memory — a long-lived token would not.",
    };
  }
  return { signedIn: false, state: "out", why: creds.why, fix: "token" };
}

/** The verdict, cheap enough to answer a health poll with. */
export function loginState(now = Date.now()) {
  const hasToken = Boolean(savedToken());
  const creds = readCredentials(credentialsFile(), now);
  const v = decide({ hasToken, creds, attempt: attempted });
  return {
    ...v,
    hasToken,
    credentials: creds.state,
    checkedAt: attempted.at || 0,
  };
}

// ---------------------------------------------------------------------------
// Signing in — the real login screen, opened for the owner
// ---------------------------------------------------------------------------

/**
 * Open the ACTUAL Claude login screen and mint a long-lived token.
 *
 * `claude setup-token` opens claude.ai's own authorize page in the owner's
 * browser and prints the token when they approve it. That is the real screen,
 * from the real tool -- nothing here imitates a login page, and nothing here
 * ever sees a password.
 *
 * It runs in a VISIBLE PowerShell window on purpose: whatever the command asks
 * for, the owner can answer it. `Start-Transcript` records the window while
 * leaving it interactive, which is what lets the token be picked up
 * automatically instead of asked for -- the popup still has a paste box for the
 * run where the transcript catches nothing, because a sign-in that ends in
 * "now go and find the token yourself" is the dead end this is replacing.
 *
 * Claude Code's own variables are stripped from the child. A window that
 * inherited the desktop app's `CLAUDE_CODE_*` would mint a token against the
 * app's in-memory session, which is the thing that does not survive.
 */
export function startSignin() {
  mkdirSync(OUT, { recursive: true });
  try {
    rmSync(SETUP_LOG, { force: true });
  } catch {
    /* first run */
  }

  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(ANTHROPIC_|CLAUDE_CODE_|CLAUDECODE$|CLAUDE_AGENT_SDK_|CLAUDE_PID$|CLAUDE_EFFORT$)/i.test(k)) delete env[k];
  }

  const script = [
    "$ErrorActionPreference = 'Continue'",
    `Start-Transcript -Path '${SETUP_LOG}' -Force | Out-Null`,
    "Write-Host ''",
    "Write-Host '  Signing Claude in on this PC, for about a year.' -ForegroundColor Cyan",
    "Write-Host '  Your browser will open Claude''s own approval page. Approve it there.'",
    "Write-Host '  Jarvis picks the token up by itself — you can close this when it says Signed in.'",
    "Write-Host ''",
    "claude setup-token",
    "Stop-Transcript | Out-Null",
    "Write-Host ''",
    "Write-Host '  Done. You can close this window.' -ForegroundColor Green",
  ].join("; ");

  const child = spawn(
    "powershell.exe",
    ["-NoLogo", "-ExecutionPolicy", "Bypass", "-NoExit", "-Command", script],
    { detached: true, stdio: "ignore", windowsHide: false, env },
  );
  child.unref();
  return { started: true, pid: child.pid ?? null };
}

/**
 * Has the sign-in window produced a token yet?
 *
 * Reads the transcript, saves the first real token it finds, and deletes the
 * log straight away -- a credential must not sit in a file nobody is watching.
 */
export function collectSignin() {
  let text = "";
  try {
    text = readFileSync(SETUP_LOG, "utf8");
  } catch {
    return { found: false, saved: false };
  }
  const token = tokenFrom(text);
  if (!token) return { found: false, saved: false };
  const saved = saveToken(token);
  try {
    rmSync(SETUP_LOG, { force: true });
  } catch {
    /* best effort */
  }
  if (saved) noteAttempt(true);
  return { found: true, saved };
}
