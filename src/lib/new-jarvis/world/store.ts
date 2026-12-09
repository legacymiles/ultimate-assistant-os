"use client";

// ---------------------------------------------------------------------------
// The World Controller — one per tab, read by every avatar on the page.
//
// Everything that knows what is going on feeds it:
//   note()         the conversation: what the owner typed or said, what Jarvis
//                  answered or said aloud, which app the page is
//   setActivity()  what Jarvis is really doing, from its real steps
// and it keeps one thing current: the SCENE — the world the agent stands in.
//
// A new topic gets a scene at once from the instant director (fallback.ts,
// no network), then the model's version from /api/new-jarvis/scene when it
// comes. The renderer reads `worldStore.get()` every frame without React
// re-rendering; captions subscribe through `useWorld()`.
//
// Kept on this device only: the last scene (so a reload does not start from
// nothing) — never the conversation itself.
// ---------------------------------------------------------------------------

import { useSyncExternalStore } from "react";
import { clampScene } from "./clamp";
import { fallbackScene, topicKey } from "./fallback";
import type { ActivityState, FeedLine, SceneSpec } from "./types";

export const WORLD_KEY = "jarvis-world:v1";
/** How long to wait for the model before showing the instant director's scene. */
const PATIENCE_MS = 1800;
/** No more than one director call per this many ms. */
const MIN_GAP_MS = 8000;

export interface WorldState {
  feed: FeedLine[];
  activity: ActivityState;
  /** One line on the activity: the step's summary. */
  detail: string;
  /** How built the work is, 0–1. */
  progress: number;
  scene: SceneSpec;
  /** Where the scene came from. */
  source: "instant" | "ai" | "saved";
  /** The app slug the page is on. */
  page: string;
  /** Bumps on every scene change, so the renderer can tell. */
  version: number;
}

function initialScene(): { scene: SceneSpec; source: WorldState["source"] } {
  if (typeof window !== "undefined") {
    try {
      const saved = clampScene(JSON.parse(localStorage.getItem(WORLD_KEY) ?? "null"));
      if (saved) return { scene: saved, source: "saved" };
    } catch {
      /* a broken save is no save */
    }
  }
  return { scene: fallbackScene([], "idle"), source: "instant" };
}

let state: WorldState | null = null;
const listeners = new Set<() => void>();

function get(): WorldState {
  if (!state) {
    const s = initialScene();
    state = { feed: [], activity: "idle", detail: "", progress: 0.35, scene: s.scene, source: s.source, page: "", version: 0 };
  }
  return state;
}

function emit() {
  for (const l of listeners) l();
}

function patch(p: Partial<WorldState>) {
  state = { ...get(), ...p };
  emit();
}

// --- the director -------------------------------------------------------------

let lastKey = "";
let lastAiKey = "";
let lastAiAt = 0;
let aiOff = false;
let pending: ReturnType<typeof setTimeout> | null = null;
let patience: ReturnType<typeof setTimeout> | null = null;
let inflight: AbortController | null = null;
const cache = new Map<string, SceneSpec>();

function setScene(scene: SceneSpec, source: WorldState["source"]) {
  const s = get();
  if (scene.id === s.scene.id) return;
  patch({ scene, source, version: s.version + 1 });
  try {
    localStorage.setItem(WORLD_KEY, JSON.stringify(scene));
  } catch {
    /* storage full or blocked: the scene still shows */
  }
}

function showInstant(key: string) {
  const s = get();
  if (key !== lastKey) return;
  setScene(fallbackScene(s.feed, s.activity, s.scene), "instant");
}

async function askDirector(key: string) {
  const s = get();
  inflight?.abort();
  const ctrl = new AbortController();
  inflight = ctrl;
  lastAiKey = key;
  lastAiAt = Date.now();
  try {
    const res = await fetch("/api/new-jarvis/scene", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feed: s.feed.slice(-10), activity: s.activity, previous: s.scene, page: s.page }),
      signal: ctrl.signal,
    });
    const json = (await res.json()) as { scene?: unknown; source?: string };
    const scene = clampScene(json.scene);
    if (json.source !== "ai") aiOff = true; // no brain here: stop waiting for one
    if (!scene || key !== lastKey) return;
    if (patience) clearTimeout(patience);
    patience = null;
    cache.set(key, scene);
    setScene(scene, json.source === "ai" ? "ai" : "instant");
  } catch {
    // Offline, aborted, a 500: the instant scene stands.
    if (key === lastKey) showInstant(key);
  } finally {
    if (inflight === ctrl) inflight = null;
  }
}

/** Something new was said: re-direct if the topic moved. */
function direct() {
  const s = get();
  const key = topicKey(s.feed) || `page:${s.page}`;
  if (key === lastKey) return;
  lastKey = key;
  const hit = cache.get(key);
  if (hit) {
    setScene(hit, "ai");
    return;
  }
  if (patience) clearTimeout(patience);
  if (pending) clearTimeout(pending);
  if (aiOff) {
    showInstant(key);
    return;
  }
  // Give the model a moment; if it is slow, the instant director goes first
  // and the model's world evolves out of it when it lands.
  patience = setTimeout(() => showInstant(key), PATIENCE_MS);
  const wait = Math.max(250, MIN_GAP_MS - (Date.now() - lastAiAt));
  pending = setTimeout(() => {
    pending = null;
    if (key === lastKey && key !== lastAiKey) void askDirector(key);
  }, wait);
}

// --- the public API -------------------------------------------------------------

export const worldStore = {
  get,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  /** A line of the conversation. Repeats and empties are ignored. */
  note(role: FeedLine["role"], text: string): void {
    const t = text.replace(/\s+/g, " ").trim();
    if (t.length < 2) return;
    const s = get();
    const last = s.feed[s.feed.length - 1];
    if (last && last.role === role && last.text === t.slice(0, 600)) return;
    // Jarvis's spoken sentences arrive one at a time: fold them into one line.
    if (last && role === "assistant" && last.role === "assistant" && Date.now() - last.at < 20_000) {
      if (last.text.endsWith(t.slice(0, 600))) return; // a second avatar on the page heard the same sentence
      const feed = [...s.feed.slice(0, -1), { ...last, text: `${last.text} ${t}`.slice(-600), at: Date.now() }];
      patch({ feed });
      return;
    }
    const feed = [...s.feed, { role, text: t.slice(0, 600), at: Date.now() }].slice(-16);
    patch({ feed, ...(role === "user" ? { progress: 0.15 } : {}) });
    if (role === "user" || role === "page") direct();
  },
  /** What Jarvis is really doing. */
  setActivity(activity: ActivityState, detail = "", progress?: number): void {
    const s = get();
    if (s.activity === activity && s.detail === detail && (progress === undefined || progress === s.progress)) return;
    patch({ activity, detail, ...(progress !== undefined ? { progress } : {}) });
  },
  /** The app the page is on (its catalog slug), with its title and overview for the director. */
  setPage(slug: string, about = ""): void {
    const s = get();
    if (s.page === slug) return;
    patch({ page: slug });
    if (about) this.note("page", about);
  },
  /** Show a scene directly (tests, demos, the "surprise me" button). */
  show(scene: SceneSpec): void {
    setScene(scene, "instant");
  },
};

// Development only: drive the world from the console (`__jarvisWorld.note("user", "…")`)
// without sending a real message to Jarvis.
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __jarvisWorld?: typeof worldStore }).__jarvisWorld = worldStore;
}

const server = (): WorldState => ({
  feed: [],
  activity: "idle",
  detail: "",
  progress: 0.35,
  scene: fallbackScene([], "idle"),
  source: "instant",
  page: "",
  version: 0,
});
let serverSnap: WorldState | null = null;

/** The world's state, for captions (re-renders on change, not every frame). */
export function useWorld(): WorldState {
  return useSyncExternalStore(worldStore.subscribe, get, () => (serverSnap ??= server()));
}
