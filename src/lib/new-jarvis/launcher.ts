"use client";

// ---------------------------------------------------------------------------
// The launcher — favorite apps and the ones used last.
//
// Favorites are starred on the Apps page (Jarvis › Toolbox › Apps); the Deck
// shows them as its first row. "Last used" is recorded whenever an app plugin
// or a Jarvis tab is opened, so the Deck can offer one-tap return.
//
// Synced: a favorite starred on the phone should be on the laptop's Deck too.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { PROJECTS } from "@/lib/catalog";
import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { useRemotePull } from "@/lib/sync/useSync";

export const LAUNCHER_KEY = "jarvis-launcher:v1";
const CHANGED = "jarvis-launcher-changed";
const MAX_RECENT = 8;

export type LaunchKind = "app" | "tab";

export interface RecentEntry {
  kind: LaunchKind;
  /** A catalog slug for an app, a tab id for a tab. */
  id: string;
  label: string;
  at: string;
}

export interface LauncherData {
  favorites: string[];
  recent: RecentEntry[];
  /**
   * Starred-by-default apps already handed to this person. Once a default is
   * in here it is never added back, so unstarring it sticks.
   */
  seeded?: string[];
}

/**
 * Apps every account starts with starred, so they sit on the Dashboard from
 * the first visit — new users and existing ones alike. Keep this short: a
 * default favorite is a promise that the app is worth a spot for everyone.
 */
export const DEFAULT_FAVORITES: readonly string[] = ["cook-connect"];

const EMPTY: LauncherData = { favorites: [], recent: [], seeded: [] };

/** Pure: add any default favorite this person hasn't been given yet. */
export function withDefaults(d: LauncherData, defaults: readonly string[] = DEFAULT_FAVORITES): LauncherData {
  const seeded = d.seeded ?? [];
  const missing = defaults.filter((s) => !seeded.includes(s));
  if (!missing.length) return d;
  return {
    ...d,
    favorites: [...missing.filter((s) => !d.favorites.includes(s)), ...d.favorites],
    seeded: [...seeded, ...missing],
  };
}

/**
 * Pure: forget apps that no longer exist.
 *
 * The launcher is synced per account and keeps the last eight things opened,
 * so it outlives the apps in it. When six were removed on 2026-12-29 the
 * Deck's "Recent" strip went on offering two of them, and that is worse than
 * a stale label: the strip renders a real link only when the slug is still in
 * the catalog, and falls back to `go(id)` — the Jarvis TAB switcher — when it
 * is not. A removed app's slug is not a tab, so the button did nothing at all
 * when pressed, which is the one failure the owner cannot report and the
 * hardest to notice.
 *
 * So the dead rows are dropped on read rather than patched at the render
 * site: every reader gets the same clean list, and the next removal heals
 * itself with no edit here. Tab entries are left alone — tabs are not catalog
 * slugs and are not ours to judge.
 */
export function dropMissingApps(d: LauncherData, slugs: readonly string[]): LauncherData {
  const live = new Set(slugs);
  const recent = d.recent.filter((r) => r.kind !== "app" || live.has(r.id));
  const favorites = d.favorites.filter((s) => live.has(s));
  if (recent.length === d.recent.length && favorites.length === d.favorites.length) return d;
  return { ...d, recent, favorites };
}

export function getLauncher(): LauncherData {
  const d = loadLocal<LauncherData>(LAUNCHER_KEY, EMPTY);
  return dropMissingApps(
    withDefaults({
      favorites: Array.isArray(d?.favorites) ? d.favorites : [],
      recent: Array.isArray(d?.recent) ? d.recent : [],
      seeded: Array.isArray(d?.seeded) ? d.seeded : [],
    }),
    PROJECTS.map((p) => p.slug),
  );
}

function save(d: LauncherData): LauncherData {
  saveSynced(LAUNCHER_KEY, d);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
  return d;
}

export function toggleFavorite(slug: string): LauncherData {
  const d = getLauncher();
  d.favorites = d.favorites.includes(slug) ? d.favorites.filter((s) => s !== slug) : [...d.favorites, slug];
  return save(d);
}

export function noteLaunch(kind: LaunchKind, id: string, label: string): LauncherData {
  const d = getLauncher();
  d.recent = [
    { kind, id, label, at: new Date().toISOString() },
    ...d.recent.filter((r) => !(r.kind === kind && r.id === id)),
  ].slice(0, MAX_RECENT);
  return save(d);
}

/** Live view of the launcher; re-reads on any write and after the remote pull. */
export function useLauncher(): LauncherData {
  const [data, setData] = useState<LauncherData>(EMPTY);
  useEffect(() => {
    const read = () => setData(getLauncher());
    read();
    window.addEventListener(CHANGED, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  useRemotePull(LAUNCHER_KEY, () => setData(getLauncher()));
  return data;
}

/** "4m", "2h", "Yesterday" — short enough for a chip. */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return "now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : `${d}d`;
}
