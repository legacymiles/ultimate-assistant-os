// ---------------------------------------------------------------------------
// The account roster, on disk. One home per machine.
//
//   ~/.gflow-video/accounts.json          every Google account, its meter
//   ~/.gflow-video/profiles/<id>/         that account's own Chrome profile
//   ~/.gflow-video/clips/                 finished clips the endpoint serves
//   ~/.gflow-video/need-account.json      the standing "add an account" note
//
// Deliberately NOT ~/.jarvis-flow. gflow image keeps one Chrome profile there,
// and Chrome refuses to open a profile another Chrome already holds — the
// "stale Chrome" trap gflow image's skill spends a paragraph on. Two helpers
// sharing one profile would make every video job fight every picture job. So
// each video account has its own profile, even when it is the SAME Gmail as
// gflow image: a Google account can be signed in to as many profiles as you
// like, and its video credits are not touched by its pictures either way.
//
// Writes are read-modify-write through `updateAccounts`, with an atomic
// rename, because the CLI and the endpoint can both be running and both touch
// the roster.
// ---------------------------------------------------------------------------

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { pruneSpends } from "./video-quota.mjs";

export const HOME = process.env.GFLOW_VIDEO_HOME || join(homedir(), ".gflow-video");
export const ROSTER_PATH = join(HOME, "accounts.json");
export const PROFILES_DIR = join(HOME, "profiles");
export const CLIPS_DIR = join(HOME, "clips");
const NEED_PATH = join(HOME, "need-account.json");

export function ensureHome() {
  mkdirSync(HOME, { recursive: true });
  mkdirSync(PROFILES_DIR, { recursive: true });
  mkdirSync(CLIPS_DIR, { recursive: true });
  return HOME;
}

function writeJson(path, value) {
  ensureHome();
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  renameSync(tmp, path);
  return value;
}

function readJson(path, fallback) {
  try {
    if (!existsSync(path)) return fallback;
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    // A half-written roster reads as empty rather than throwing: the worst
    // case is one clip tried on an account Flow then refuses, which Flow
    // itself reports and which marks the account spent.
    return fallback;
  }
}

/** The roster: `{ accounts: [...] }`, oldest first. */
export function loadRoster() {
  const raw = readJson(ROSTER_PATH, { accounts: [] });
  return raw && Array.isArray(raw.accounts) ? raw : { accounts: [] };
}

export function loadAccounts() {
  return loadRoster().accounts;
}

/** Read the roster fresh, change it, write it back. Returns the new roster. */
export function updateRoster(fn) {
  const next = fn(loadRoster()) ?? loadRoster();
  const now = Date.now();
  next.accounts = (next.accounts ?? []).map((a) => pruneSpends(a, now));
  return writeJson(ROSTER_PATH, next);
}

/** Change one account. Returns it, or null when it is gone. */
export function updateAccount(id, fn) {
  let out = null;
  updateRoster((r) => ({
    ...r,
    accounts: r.accounts.map((a) => {
      if (a.id !== id) return a;
      out = fn(a) ?? a;
      return out;
    }),
  }));
  return out;
}

export function accountById(id) {
  return loadAccounts().find((a) => a.id === id) ?? null;
}

export function profileDir(id) {
  return join(PROFILES_DIR, String(id).replace(/[^a-z0-9-]/gi, ""));
}

/** A short, filesystem-safe id. */
export function newAccountId(now = Date.now()) {
  return `acct-${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Add an account slot. It has no sign-in yet; `signin` gives it one. */
export function addAccount({ label = "" } = {}) {
  const id = newAccountId();
  let made = null;
  updateRoster((r) => {
    made = {
      id,
      label: label || `Account ${r.accounts.length + 1}`,
      email: "",
      addedAt: Date.now(),
      spends: [],
      observed: null,
      exhaustedUntil: null,
      session: { state: "unknown", at: 0 },
      projectUrl: null,
    };
    return { ...r, accounts: [...r.accounts, made] };
  });
  mkdirSync(profileDir(id), { recursive: true });
  return made;
}

/**
 * Take an account off the roster. Its Chrome profile is LEFT on disk on
 * purpose: deleting a signed-in profile is not undoable, and the owner may
 * want it back. `video.mjs accounts` says where it is.
 */
export function removeAccount(id) {
  let gone = false;
  updateRoster((r) => {
    const keep = r.accounts.filter((a) => a.id !== id);
    gone = keep.length !== r.accounts.length;
    return { ...r, accounts: keep };
  });
  return gone;
}

/** Record a sign-in verdict a REAL check reached. */
export function saveSession(id, state, now = Date.now()) {
  if (state !== "in" && state !== "out") return null;
  return updateAccount(id, (a) => ({ ...a, session: { state, at: now } }));
}

// ---------------------------------------------------------------------------
// The standing "every account is out of video credits" note.
//
// Same shape as gflow image's sign-in note, for the same reason: the CLI, the
// endpoint and the popup page are separate processes and a file is the only
// thing they all see. Cleared the moment an account with credits exists again.
// ---------------------------------------------------------------------------

export function needAccount(why, now = Date.now()) {
  const had = accountNeeded();
  return writeJson(NEED_PATH, { needed: true, why, since: had?.since ?? now, at: now });
}

export function accountNeeded() {
  const n = readJson(NEED_PATH, null);
  return n?.needed ? n : null;
}

export function clearNeedAccount() {
  try {
    writeJson(NEED_PATH, { needed: false, at: Date.now() });
  } catch {
    /* nothing to clear */
  }
}
