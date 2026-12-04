"use client";

// ---------------------------------------------------------------------------
// Keeping an open page's idea of WHO in step with Profiles.
//
// Profiles is the one people store, and every other surface holds a copy made
// at sync time: the Photos person's name, the face templates, the identity
// cards Jarvis is handed in chat. A page used to settle Profiles against the
// account once, at load, and never again — so renaming a child on a phone left
// a laptop tab open since breakfast showing the old name everywhere, with no
// way to tell from the screen that it was stale.
//
// Three things can tell us the blob moved, and this mounts all three:
//
//   another tab on this device  a `storage` event — instant, no request
//   coming back to the page     visibility and focus, throttled in sync.ts
//   a page left open            a slow tick while the tab is actually visible
//
// A hidden tab is deliberately left alone: polling a tab nobody is looking at
// spends the owner's Supabase quota to update pixels they cannot see.
// ---------------------------------------------------------------------------

import { useEffect } from "react";
import { PROFILES_KEY, PROFILE_REFRESH_MS, refreshProfiles } from "./sync";

export function useProfilesLive(): void {
  useEffect(() => {
    const visible = () => document.visibilityState === "visible";
    const pull = () => {
      if (visible()) void refreshProfiles();
    };

    // Same device, another tab: localStorage already holds the new blob, so
    // asking the server for it again would be a request to learn nothing.
    const onStorage = (e: StorageEvent) => {
      if (!e.key || !e.key.includes(PROFILES_KEY)) return;
      if (e.key.endsWith("__synced_at")) return;
      void refreshProfiles({ pull: false });
    };

    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", pull);
    window.addEventListener("focus", pull);
    const timer = window.setInterval(pull, PROFILE_REFRESH_MS);
    pull();

    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", pull);
      window.removeEventListener("focus", pull);
      window.clearInterval(timer);
    };
  }, []);
}
