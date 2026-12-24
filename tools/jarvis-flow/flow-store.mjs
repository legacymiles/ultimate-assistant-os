// ---------------------------------------------------------------------------
// Where the quota ledger and the plan setting live on disk.
//
// Split out from flow-profile.mjs so the ledger can be read and written without
// launching a browser — `flow quota` should answer instantly and offline, and a
// test should be able to seed a spent pool without Playwright anywhere near it.
//
// One small JSON file next to the Chrome profile. No database, no migration.
// ---------------------------------------------------------------------------

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

export const OUT_DIR = process.env.JARVIS_FLOW_OUT || join(HERE, "out");
export const PROFILE_DIR = join(OUT_DIR, "chrome-profile");
export const LEDGER_PATH = join(OUT_DIR, "flow-quota.json");

export function ensureOut() {
  mkdirSync(OUT_DIR, { recursive: true });
  return OUT_DIR;
}

/**
 * The ledger, or an empty one.
 *
 * A corrupt or half-written file reads as empty rather than throwing. Being
 * wrong about the ledger costs at most one wasted Flow call, which Flow itself
 * will refuse; refusing to start at all costs the owner the whole feature.
 */
export function loadLedger() {
  try {
    if (!existsSync(LEDGER_PATH)) return { pools: {} };
    const raw = JSON.parse(readFileSync(LEDGER_PATH, "utf8"));
    return raw && typeof raw === "object" && raw.pools ? raw : { pools: {} };
  } catch {
    return { pools: {} };
  }
}

export function saveLedger(ledger) {
  ensureOut();
  writeFileSync(LEDGER_PATH, `${JSON.stringify(ledger, null, 2)}\n`, "utf8");
  return ledger;
}

/**
 * Which Google AI plan the throwaway account is on.
 *
 * Defaults to `none`, the free tier, because that is the safe way to be wrong:
 * under-claiming means the drawer steps down earlier than it had to, while
 * over-claiming means it tries calls the account does not have and the owner
 * meets the failure mid-build. Set JARVIS_FLOW_PLAN=pro once the account is
 * actually subscribed.
 */
export function plan() {
  const p = String(process.env.JARVIS_FLOW_PLAN || "none").toLowerCase();
  return ["none", "pro", "ultra"].includes(p) ? p : "none";
}

/**
 * Has the owner accepted Flow's upload agreement on this profile?
 *
 * Flow gates the FIRST upload behind a "Rights to use this image" dialog. Only
 * the owner can accept it, so this is recorded rather than compiled in: a
 * source constant would mean editing code to turn on something the owner
 * agreed to in a browser, and the agreement belongs to the profile on disk,
 * which is exactly where the ledger already lives.
 */
export function uploadsAllowed(ledger = loadLedger()) {
  return ledger?.uploadsAllowed === true;
}

export function rememberUploadsAllowed() {
  return saveLedger({ ...loadLedger(), uploadsAllowed: true });
}

// ---------------------------------------------------------------------------
// The standing "Google wants you to sign in again" note.
//
// A CLI run, the HTTP endpoint and the keep-warm check each discover an expired
// session in their own process, and the hub popup has to be able to ask about
// it from a fourth. A file is the only thing all four see.
//
// It is a NOTE, not an error: the set it was found during still finished on the
// local drawer. Nothing blocks on it, and it clears itself the moment a real
// check says the session is back.
// ---------------------------------------------------------------------------

const SIGNIN_PATH = join(OUT_DIR, "flow-signin.json");

/** Record that Flow needs signing in again. Keeps the FIRST time it was seen. */
export function needSignin(why = "Google signed this profile out.", now = Date.now()) {
  const had = signinNeeded();
  const note = { needed: true, why, since: had?.since ?? now, at: now };
  try {
    ensureOut();
    writeFileSync(SIGNIN_PATH, JSON.stringify(note, null, 2), "utf8");
  } catch {
    /* a note we could not write is not worth failing a draw over */
  }
  return note;
}

/** The standing note, or null when nothing is pending. */
export function signinNeeded() {
  try {
    const note = JSON.parse(readFileSync(SIGNIN_PATH, "utf8"));
    return note?.needed ? note : null;
  } catch {
    return null;
  }
}

/** Signed in again — forget it. */
export function clearSignin() {
  try {
    writeFileSync(SIGNIN_PATH, JSON.stringify({ needed: false, at: Date.now() }, null, 2), "utf8");
  } catch {
    /* nothing to do */
  }
}
