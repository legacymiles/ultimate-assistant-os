import { useEffect, useState } from "react";
import { arrivals } from "./arrivals";

/** Device-local on purpose: "new" means new to the screen in front of you. */
// v2: AI Rankings and the other stores joined the library at once, and a
// hundred rows lighting up together would say nothing. Bump again whenever new
// sources are added.
const KEY = "websites:known:v2";

export function useArrivals(
  ready: boolean,
  sites: readonly { key: string }[],
  overrides: Record<string, unknown>,
): Set<string> {
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    // Before the server sources land the list is partial; a baseline taken now
    // would call half the library new a second later.
    if (!ready) return;
    let known: string[] | null = null;
    try {
      const raw = window.localStorage.getItem(KEY);
      known = raw ? (JSON.parse(raw) as string[]) : null;
    } catch {
      known = null;
    }
    const next = arrivals(
      known,
      sites.map((s) => s.key),
      overrides,
    );
    try {
      if (next.known) window.localStorage.setItem(KEY, JSON.stringify(next.known));
    } catch {
      // Storage full or blocked: rows are simply never marked new.
    }
    setFresh(next.fresh);
  }, [ready, sites, overrides]);

  return fresh;
}
