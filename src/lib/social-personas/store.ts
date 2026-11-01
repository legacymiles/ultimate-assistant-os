// The persona board is one blob: localStorage for instant reads, app_state for
// cross-device sync (see src/lib/sync/appState.ts).
//
// The key is deliberately unchanged from v1. A board written by the old flat
// version is migrated in place on read — nothing is dropped, every new field
// gets a real default, and the old `niche` becomes the nickname rather than
// being guessed at, because an invented nickname is worse than an obvious one.

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { aboutMeTemplate, suggestUsername, uid } from "./logic";
import { seedPersona } from "./seed";
import {
  DEFAULT_AUTOPILOT,
  DEFAULT_LEARN,
  type Board,
  type Persona,
} from "./types";

export const KEY = "social-personas:v1";

/** Fill in everything a v1 persona did not have, without touching what it did. */
function migratePersona(raw: Record<string, any>): Persona {
  const now = new Date().toISOString();
  const name = String(raw.name ?? "Untitled");
  const base: Persona = {
    id: String(raw.id ?? uid("p_")),
    // The old board had no nicknames. The niche is the honest answer — it is
    // what the owner already wrote to describe the job — and it is one click
    // to rename. Inferring "Trolling agent" from a niche would be a guess
    // presented as the owner's own label.
    nickname: String(raw.nickname ?? raw.niche ?? "Unfiled").slice(0, 60),
    name,
    username: String(raw.username ?? "") || suggestUsername(name),
    avatar: typeof raw.avatar === "string" ? raw.avatar : null,
    niche: String(raw.niche ?? ""),
    contentTypes: Array.isArray(raw.contentTypes) ? raw.contentTypes.map(String) : [],
    audience: String(raw.audience ?? ""),
    tone: String(raw.tone ?? ""),
    goals: String(raw.goals ?? ""),
    avoid: String(raw.avoid ?? ""),
    hue: Number.isFinite(raw.hue) ? Number(raw.hue) : 210,
    aboutMe: String(raw.aboutMe ?? ""),
    aboutMeVersion: Number(raw.aboutMeVersion) || 1,
    aboutMeHistory: Array.isArray(raw.aboutMeHistory) ? raw.aboutMeHistory : [],
    accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
    posts: Array.isArray(raw.posts) ? raw.posts : [],
    brain: raw.brain ?? null,
    ideaDays: Array.isArray(raw.ideaDays) ? raw.ideaDays : [],
    chat: Array.isArray(raw.chat) ? raw.chat : [],
    lessonLog: Array.isArray(raw.lessonLog) ? raw.lessonLog : [],
    queue: Array.isArray(raw.queue) ? raw.queue : [],
    autopilot: { ...DEFAULT_AUTOPILOT, ...(raw.autopilot ?? {}) },
    learn: { ...DEFAULT_LEARN, ...(raw.learn ?? {}) },
    createdAt: String(raw.createdAt ?? now),
    updatedAt: String(raw.updatedAt ?? now),
  };
  const aboutMe = base.aboutMe.trim() || aboutMeTemplate(base);
  return {
    ...base,
    aboutMe,
    aboutMeHistory: base.aboutMeHistory.length
      ? base.aboutMeHistory
      : [{ version: base.aboutMeVersion, at: base.createdAt, markdown: aboutMe }],
  };
}

function orderOf(personas: Persona[], saved: unknown): string[] {
  const present = [...new Set(personas.map((p) => p.nickname))];
  const kept = (Array.isArray(saved) ? saved.map(String) : []).filter((n) => present.includes(n));
  return [...kept, ...present.filter((n) => !kept.includes(n))];
}

export function loadBoard(): Board {
  const raw = loadLocal<Record<string, any> | null>(KEY, null);
  const personas: Persona[] = Array.isArray(raw?.personas) ? raw!.personas.map(migratePersona) : [];

  // The board ships with one working agent. An empty first screen is the main
  // reason a finished app reads as a demo, and a learning loop with nothing to
  // learn from cannot show the one thing it is for.
  if (!personas.some((p) => p.id === "p_barry" || p.nickname.toLowerCase() === "trolling agent")) {
    personas.unshift(seedPersona());
  }
  return { version: 2, personas, nicknameOrder: orderOf(personas, raw?.nicknameOrder) };
}

export function saveBoard(b: Board): void {
  saveSynced(KEY, { ...b, version: 2, nicknameOrder: orderOf(b.personas, b.nicknameOrder) });
}

export function upsertPersona(b: Board, p: Persona): Board {
  const next = { ...p, updatedAt: new Date().toISOString() };
  const i = b.personas.findIndex((x) => x.id === p.id);
  const personas = i >= 0 ? b.personas.map((x) => (x.id === p.id ? next : x)) : [next, ...b.personas];
  return { ...b, personas, nicknameOrder: orderOf(personas, b.nicknameOrder) };
}

export function removePersona(b: Board, id: string): Board {
  const personas = b.personas.filter((x) => x.id !== id);
  return { ...b, personas, nicknameOrder: orderOf(personas, b.nicknameOrder) };
}

export interface NicknameGroup {
  nickname: string;
  personas: Persona[];
  /** Totals across the group, for the shelf row. */
  posts: number;
  followers: number;
  ideasToday: number;
  provenRules: number;
}

/**
 * The shelf: one row per nickname, with the personas filed under it.
 *
 * Nicknames are derived from the personas rather than stored as their own
 * records — one source of truth, so renaming a persona's nickname can never
 * leave an orphan row behind.
 */
export function nicknameGroups(b: Board, today: string): NicknameGroup[] {
  const by = new Map<string, Persona[]>();
  for (const p of b.personas) {
    const key = p.nickname.trim() || "Unfiled";
    const list = by.get(key);
    if (list) list.push(p);
    else by.set(key, [p]);
  }
  const order = b.nicknameOrder.length ? b.nicknameOrder : [...by.keys()];
  const seen = new Set<string>();
  const out: NicknameGroup[] = [];
  for (const nickname of [...order, ...by.keys()]) {
    if (seen.has(nickname) || !by.has(nickname)) continue;
    seen.add(nickname);
    const personas = by.get(nickname)!;
    out.push({
      nickname,
      personas,
      posts: personas.reduce((s, p) => s + p.posts.length, 0),
      followers: personas.reduce((s, p) => s + p.accounts.reduce((a, x) => a + (x.followers ?? 0), 0), 0),
      ideasToday: personas.reduce(
        (s, p) => s + (p.ideaDays.find((d) => d.date === today)?.ideas.filter((i) => i.status === "new").length ?? 0),
        0,
      ),
      provenRules: personas.reduce(
        (s, p) => s + (p.lessonLog[0]?.lessons.filter((l) => l.tier === "proven").length ?? 0),
        0,
      ),
    });
  }
  return out;
}

/** Record a character-document edit as a new version, keeping the old one. */
export function saveAboutMe(p: Persona, markdown: string): Persona {
  const text = markdown.trimEnd();
  if (text === p.aboutMe.trimEnd()) return p;
  const version = p.aboutMeVersion + 1;
  return {
    ...p,
    aboutMe: text,
    aboutMeVersion: version,
    // Newest first, and capped — the history is for "what did it sound like
    // when that post worked", not an archive.
    aboutMeHistory: [{ version, at: new Date().toISOString(), markdown: text }, ...p.aboutMeHistory].slice(0, 30),
  };
}
