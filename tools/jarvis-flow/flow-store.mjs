// ---------------------------------------------------------------------------
// Where the quota ledger and the plan setting live on disk.
//
// Split out from flow-profile.mjs so the ledger can be read and written without
// launching a browser — `flow quota` should answer instantly and offline, and a
// test should be able to seed a spent pool without Playwright anywhere near it.
//
// One small JSON file next to the Chrome profile. No database, no migration.
// ---------------------------------------------------------------------------

import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * ONE home per MACHINE, not one per checkout.
 *
 * This used to be `out/` beside the script, which quietly meant every clone
 * and every git worktree kept its own quota ledger AND its own Chrome profile
 * -- while all of them signed in to the SAME Google account. So "one Nano
 * Banana 3 a day" was counted per folder: two checkouts could each take their
 * own daily lead and the real spend against Google's 20 was double what either
 * ledger believed. It also meant a new worktree had to sign in to Flow again
 * and re-accept the upload terms, for no reason anybody could see.
 *
 * A path under the home directory is the same path from every checkout, so the
 * ledger is now the account's, which is the thing being rationed.
 */
export function sharedHome() {
  return join(homedir(), ".jarvis-flow");
}

export const OUT_DIR = process.env.JARVIS_FLOW_OUT || sharedHome();

/** Where a checkout used to keep its own copy. Adopted once, then ignored. */
export const LOCAL_OUT = join(HERE, "out");

export const PROFILE_DIR = join(OUT_DIR, "chrome-profile");
export const LEDGER_PATH = join(OUT_DIR, "flow-quota.json");

/** The state worth carrying across; a log is not state. */
const CARRY = ["flow-quota.json", "chrome-profile", "flow-plan.json", "flow-notes.json"];

/**
 * Move a checkout's old `out/` into the shared home, once.
 *
 * Only ever fills a GAP: anything already in the shared home wins, so the
 * first checkout to run after this change donates its signed-in profile and
 * its real ledger, and every checkout after that adds nothing. Never throws --
 * a profile Chrome still holds open cannot be moved, and failing to tidy up is
 * not a reason to refuse to draw.
 */
export function adoptInto(target = OUT_DIR, local = LOCAL_OUT) {
  const moved = [];
  if (target === local || !existsSync(local)) return moved;
  for (const name of CARRY) {
    const from = join(local, name);
    const to = join(target, name);
    if (!existsSync(from) || existsSync(to)) continue;
    try {
      renameSync(from, to);
      moved.push(name);
    } catch {
      // Different drive, or Chrome is holding the profile open. Copy instead,
      // and leave the original alone rather than risk half a profile.
      try {
        cpSync(from, to, { recursive: true });
        rmSync(from, { recursive: true, force: true });
        moved.push(name);
      } catch {
        /* Keep going: one awkward file must not block the rest. */
      }
    }
  }
  return moved;
}

export function ensureOut() {
  mkdirSync(OUT_DIR, { recursive: true });
  const moved = adoptInto();
  if (moved.length) console.warn(`[flow] moved ${moved.join(", ")} into the shared home ${OUT_DIR}`);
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
    // A machine that has not been migrated yet still has its real spending in
    // the old place. Reading the shared home as EMPTY there would hand out a
    // fresh Nano Banana 3 lead on a pool that is already part spent -- so an
    // un-migrated ledger is read where it lies. Erring towards "already drawn"
    // costs a slightly softer picture; erring the other way costs the quota.
    const path = existsSync(LEDGER_PATH) ? LEDGER_PATH : join(LOCAL_OUT, "flow-quota.json");
    if (!existsSync(path)) return { pools: {} };
    const raw = JSON.parse(readFileSync(path, "utf8"));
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

// ---------------------------------------------------------------------------
// The last verdict a REAL check reached, shared by every process.
//
// flow-profile.mjs keeps this in memory too, and says why: answering /health
// must not open a 400 MB Chrome, so a check that really happened is remembered
// and reported WITH ITS AGE, and the caller decides whether that is fresh
// enough. Correct -- but in memory it is remembered per PROCESS, and that is
// its own quiet lie. Measured 2026-12-29, minutes after shipping the notifier:
// the owner signed in, `flow.mjs status` loaded flow.google.com and said yes,
// the standing note cleared -- and the long-lived endpoint went on reporting
// `state: "out"` from the verdict IT had reached at startup, so Jarvis still
// showed gflow as signed out. One process learning something the others cannot
// see is the same shape of bug as a note nobody reads.
//
// So the verdict goes next to the ledger. Still only ever written by a check
// that really ran, still carrying its own timestamp, so the staleness guard in
// src/lib/signin/connections.ts works exactly as before.
// ---------------------------------------------------------------------------

const SESSION_PATH = join(OUT_DIR, "flow-session.json");

/** Record a verdict a real check reached. Only "in" or "out" are verdicts. */
export function saveSession(state, now = Date.now()) {
  if (state !== "in" && state !== "out") return null;
  const note = { state, at: now };
  try {
    ensureOut();
    writeFileSync(SESSION_PATH, JSON.stringify(note, null, 2), "utf8");
  } catch {
    /* an unwritable verdict just means the next process re-checks */
  }
  return note;
}

/** The last verdict any process reached, or null. */
export function loadSession() {
  try {
    const note = JSON.parse(readFileSync(SESSION_PATH, "utf8"));
    return note?.state === "in" || note?.state === "out" ? note : null;
  } catch {
    return null;
  }
}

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
