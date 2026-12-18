"use client";

// ---------------------------------------------------------------------------
// The one piece of state every Discovery screen shares: who you are, where you
// are, and the feed for that place.
//
// Location is the part worth reading twice. The brief: "Location permission
// must be explicit. Provide manual location selection when permission is
// unavailable." So nothing here calls getCurrentPosition on mount. The app
// opens on your saved home town, or on no location at all with a visible ask —
// and typing a town works just as well as granting the permission, forever,
// not as a degraded mode.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { get, post, type FeedResponse, type SaveResult } from "./client";
import type { LocationScopeId, TimeScopeId } from "./scope";
import type { Coords, TargetKind } from "./types";
import { firstUsablePlace } from "./scope";

export type LocationState =
  /** Never asked. The app works; it just doesn't know how far anything is. */
  | "unset"
  /** Asking the browser right now. */
  | "asking"
  /** The browser gave us a position. */
  | "granted"
  /** Refused, unavailable, or timed out. The manual box is the answer. */
  | "denied"
  /** A town the person typed or saved. Equal standing with "granted". */
  | "manual";

export interface Where {
  coords: Coords | null;
  label: string;
  state: LocationState;
}

const STORE_KEY = "discovery:where:v1";

function readStored(): Where | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Where;
    if (!parsed || typeof parsed.label !== "string") return null;
    return { coords: parsed.coords ?? null, label: parsed.label, state: parsed.state === "granted" ? "granted" : "manual" };
  } catch {
    return null;
  }
}

export function useDiscovery() {
  const [feed, setFeed] = useState<FeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [where, setWhere] = useState<Where>({ coords: null, label: "", state: "unset" });
  const [scope, setScope] = useState<LocationScopeId>("near");
  const [time, setTime] = useState<TimeScopeId | "">("");
  const [busy, setBusy] = useState("");
  const [flash, setFlash] = useState("");
  const restored = useRef(false);

  // Whatever was chosen last time, before the first fetch — so a returning
  // visitor never sees "we don't know where you are" again.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = readStored();
    if (saved) setWhere(saved);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (where.coords) {
        params.set("lat", String(where.coords.lat));
        params.set("lng", String(where.coords.lng));
      }
      params.set("scope", scope);
      if (time) params.set("time", time);
      setFeed(await get<FeedResponse>(`/api/discovery?${params.toString()}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your feed.");
    } finally {
      setLoading(false);
    }
  }, [scope, time, where.coords]);

  useEffect(() => {
    void load();
  }, [load]);

  // The saved home town stands in for a position until one is chosen, so the
  // distances are right for a returning person who never granted anything.
  useEffect(() => {
    if (where.state !== "unset") return;
    const home = feed?.profile?.home;
    if (home) {
      setWhere({ coords: home, label: feed?.profile?.city || "Your saved home", state: "manual" });
    }
  }, [feed?.profile?.home, feed?.profile?.city, where.state]);

  const remember = useCallback((next: Where) => {
    setWhere(next);
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(next));
    } catch {
      // A browser with storage switched off still works; it just forgets.
    }
  }, []);

  /** Ask the browser. Only ever called from a button the person pressed. */
  const askForLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setWhere((w) => ({ ...w, state: "denied" }));
      return;
    }
    setWhere((w) => ({ ...w, state: "asking" }));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        remember({
          coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
          label: "Where you are now",
          state: "granted",
        });
      },
      () => setWhere((w) => ({ ...w, state: "denied" })),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  }, [remember]);

  /** Type a town instead. Goes through the same geocoder the map search uses. */
  const setManualLocation = useCallback(
    async (query: string): Promise<boolean> => {
      const q = query.trim();
      if (!q) return false;
      setBusy("where");
      try {
        // The map route answers with `results`, newest-match first — the shape
        // geocode() returns. It never had a `center`, so reading one here meant
        // typing a town always failed, however good the answer was.
        const found = await get<{
          results?: { label?: string; coords?: { lat: number; lng: number } }[];
          message?: string;
        }>(`/api/discovery/map?q=${encodeURIComponent(q)}`);
        const first = firstUsablePlace(found.results);
        if (!first?.coords) {
          setError(found.message || `We couldn't find "${q}". Try a town and state, like "Columbus, Ohio".`);
          return false;
        }
        remember({
          coords: { lat: first.coords.lat, lng: first.coords.lng },
          label: first.label || q,
          state: "manual",
        });
        setError("");
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't look that place up.");
        return false;
      } finally {
        setBusy("");
      }
    },
    [remember],
  );

  // ----- actions ---------------------------------------------------------------

  const act = useCallback(
    async <T,>(key: string, body: Record<string, unknown>): Promise<T | null> => {
      setBusy(key);
      setError("");
      try {
        return (await post<T>("/api/discovery", body)) as T;
      } catch (e) {
        setError(e instanceof Error ? e.message : "That didn't work.");
        return null;
      } finally {
        setBusy("");
      }
    },
    [],
  );

  const save = useCallback(
    async (kind: TargetKind, targetId: string, opts: { collectionId?: string; note?: string; travel?: boolean } = {}) => {
      const result = await act<SaveResult>(`save:${targetId}`, { action: "save", kind, targetId, ...opts });
      if (result) {
        // Naming the collection is the point: "Saved" alone leaves you hunting
        // for it later.
        setFlash(result.message || `Saved to ${result.collection.name}`);
        void load();
      }
      return result;
    },
    [act, load],
  );

  const unsave = useCallback(
    async (collectionId: string, kind: TargetKind, targetId: string) => {
      const ok = await act(`unsave:${targetId}`, { action: "unsave", collectionId, kind, targetId });
      if (ok) void load();
      return ok;
    },
    [act, load],
  );

  const like = useCallback(
    async (kind: TargetKind, targetId: string) => {
      const r = await act<{ liked: boolean }>(`like:${targetId}`, { action: "like", kind, targetId });
      if (r) void load();
      return r;
    },
    [act, load],
  );

  const follow = useCallback(
    async (targetKind: "user" | "collection", targetId: string) => {
      const r = await act<{ following: boolean }>(`follow:${targetId}`, { action: "follow", targetKind, targetId });
      if (r) void load();
      return r;
    },
    [act, load],
  );

  const dismiss = useCallback(
    async (kind: string, targetId: string, reason: string, category: string) => {
      const r = await act(`dismiss:${targetId}`, { action: "dismiss", kind, targetId, reason, category });
      if (r) {
        setFlash("Thanks — you'll see less like that.");
        void load();
      }
      return r;
    },
    [act, load],
  );

  const saveProfile = useCallback(
    async (patch: Record<string, unknown>) => {
      const r = await act<{ profile: unknown }>("profile", { action: "profile", ...patch });
      if (r) {
        setFlash("Saved.");
        void load();
      }
      return r;
    },
    [act, load],
  );

  // A flash message clears itself; one that waits for a click is one more thing
  // to click.
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(""), 4000);
    return () => window.clearTimeout(t);
  }, [flash]);

  const savedIds = useMemo(() => {
    // The feed does not ship every saved id (it would be unbounded), so this is
    // only what the collections' counts can tell us. Cards ask the collections
    // view for certainty.
    return new Set<string>();
  }, []);

  return {
    feed,
    loading,
    error,
    setError,
    flash,
    setFlash,
    busy,
    where,
    setWhere: remember,
    askForLocation,
    setManualLocation,
    scope,
    setScope,
    time,
    setTime,
    reload: load,
    save,
    unsave,
    like,
    follow,
    dismiss,
    saveProfile,
    savedIds,
  };
}

export type Discovery = ReturnType<typeof useDiscovery>;
