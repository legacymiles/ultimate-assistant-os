// ---------------------------------------------------------------------------
// What the app remembers: the parent's settings and their saved shows.
//
// One blob behind the hub's sync helper, which means localStorage is the read
// path and Supabase is an optional second home for the same bytes. The phone
// that a baby actually watches on is rarely the machine the show was found on,
// so this is one of the apps where the sync earns its place.
// ---------------------------------------------------------------------------

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { GAMES } from "./games";
import { DEFAULT_SETTINGS, type GameId, type Settings, type Show, type Target } from "./types";

export const KEY = "baby-no-scroll:v1";

/** Settings as stored, with anything missing or corrupt filled from defaults. */
export function loadSettings(): Settings {
  const raw = loadLocal<Partial<Settings>>(KEY, {});
  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    game: knownGame(raw.game),
    mode: raw.mode === "youtube" || raw.mode === "games" || raw.mode === "arcade" ? raw.mode : DEFAULT_SETTINGS.mode,
    age: raw.age === "baby" || raw.age === "toddler" || raw.age === "kid" ? raw.age : null,
    difficulty: raw.difficulty === "easier" || raw.difficulty === "harder" ? raw.difficulty : "auto",
    volume: typeof raw.volume === "number" && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : DEFAULT_SETTINGS.volume,
    // A password lock with no password is not a lock, it is an unfinished
    // setup — and the arcade used to switch devices into that state without
    // asking, which took the swipe lock away (owner, Dec 2026: "the lock is no
    // longer there and now it's asking for a password"). So "password" only
    // survives a reload once a password actually exists; otherwise the swipe
    // comes back.
    unlock: raw.unlock === "password" && typeof raw.passHash === "string" && raw.passHash ? "password" : "drag",
    passHash: typeof raw.passHash === "string" ? raw.passHash : "",
    passSalt: typeof raw.passSalt === "string" ? raw.passSalt : "",
    passLength: typeof raw.passLength === "number" ? raw.passLength : 0,
    // The hold at the end used to be on by default, and that default is saved
    // in every blob written before the unlock became an angle. A parent who
    // has not touched the switch since gets the easier lock they asked for.
    holdToConfirm: raw.holdChosen === true && raw.holdToConfirm === true,
    holdChosen: true,
    // A bad shows array would take the setup screen down, and a parent would
    // have no way to clear it.
    shows: Array.isArray(raw.shows) ? raw.shows.filter(isShow) : [],
  };
}

export function saveSettings(s: Settings): void {
  saveSynced(KEY, s);
}

/**
 * A saved game that still exists. The old "Baby piano" grew into the Musical
 * Playroom, so a parent who left it on comes back to the room that holds it.
 */
function knownGame(g: unknown): GameId {
  if (g === "piano") return "music";
  return GAMES.some((x) => x.id === g) ? (g as GameId) : DEFAULT_SETTINGS.game;
}

function isShow(v: unknown): v is Show {
  if (!v || typeof v !== "object") return false;
  const s = v as Partial<Show>;
  return typeof s.id === "string" && typeof s.name === "string" && !!s.target;
}

/** Newest use first — the thing that went on last night goes on again tonight. */
export function sortedShows(shows: Show[]): Show[] {
  return [...shows].sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0));
}

function keyOf(t: Target): string {
  return t.kind === "playlist" ? `p:${t.id}` : `v:${t.id}:${t.list ?? ""}`;
}

/**
 * Save a show, or bring an existing one back to the top. Saving the same link
 * twice under two names is the sort of mess that makes a list unusable, so the
 * target is the identity and the name is just what it is called today.
 */
export function upsertShow(shows: Show[], name: string, target: Target): Show[] {
  const k = keyOf(target);
  const now = Date.now();
  const existing = shows.find((s) => keyOf(s.target) === k);
  if (existing) {
    return shows.map((s) =>
      s === existing ? { ...s, name: name.trim() || s.name, usedAt: now } : s,
    );
  }
  const id = `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return [...shows, { id, name: name.trim() || "Untitled", target, usedAt: now }];
}

export function touchShow(shows: Show[], id: string): Show[] {
  return shows.map((s) => (s.id === id ? { ...s, usedAt: Date.now() } : s));
}

export function removeShow(shows: Show[], id: string): Show[] {
  return shows.filter((s) => s.id !== id);
}

// ---------------------------------------------------------------------------
// The lock itself, for the life of the tab.
//
// Only the padlock unlocks the screen. A reload is not the padlock — but a
// reload used to drop straight back onto the console, with every saved link a
// tap away. So the locked screen and what was on it are kept in
// sessionStorage (this tab only, gone when it closes) and put back on load.
// ---------------------------------------------------------------------------

const LOCK_KEY = "baby-no-scroll:locked";

export interface LockSession {
  /** The video or playlist that was on, or null for a game. */
  target: Target | null;
}

export function rememberLock(session: LockSession): void {
  try {
    sessionStorage.setItem(LOCK_KEY, JSON.stringify(session));
  } catch {
    // Private mode or storage off: the lock still holds, it just will not
    // survive a reload.
  }
}

export function forgetLock(): void {
  try {
    sessionStorage.removeItem(LOCK_KEY);
  } catch {}
}

export function recallLock(): LockSession | null {
  try {
    const raw = sessionStorage.getItem(LOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockSession>;
    const t = parsed?.target;
    if (t === null || t === undefined) return { target: null };
    const ok = typeof t === "object"
      && ((t as Target).kind === "video" || (t as Target).kind === "playlist")
      && typeof (t as Target).id === "string";
    if (ok) return { target: t as Target };
    return null;
  } catch {
    return null;
  }
}
