"use client";

// Photos the iPhone Shortcut already sent. The Shortcut and its inbox are the
// ones Jarvis has; this only copies photos out, so Camera Autopilot keeps its own.

import { useCallback, useEffect, useState } from "react";
import { DrainError, drainInbox } from "@/lib/dashboard/drainInbox";
import { currentUid } from "@/lib/sync/identity";
import { fromPhone } from "@/lib/images-videos/sort/phone";
import { reportCaught } from "@/lib/site-errors/client";

interface Entry { id: string; deviceId?: string; name: string; bytes: number }
export interface Iphone {
  state: "looking" | "ready" | "closed" | "unreachable";
  linked: boolean;
  lastPush: string | null;
  waiting: number;
  fetching: { done: number; total: number } | null;
  /** Something the person should know about the last fetch. */
  note: string;
  look: () => Promise<void>;
  fetchAll: () => Promise<File[]>;
}

const HAD = () => `iv-iphone-had:v1:${currentUid() ?? "local"}`;
function had(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(HAD()) ?? "[]");
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set(); // at worst a photo is offered again, and the same bytes get the same id
  }
}

export function useIphone(): Iphone {
  const [state, setState] = useState<Iphone["state"]>("looking");
  const [linked, setLinked] = useState(false);
  const [lastPush, setLastPush] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [fetching, setFetching] = useState<Iphone["fetching"]>(null);
  const [note, setNote] = useState("");

  const look = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard/inbox");
      // Someone invited here has no Jarvis of their own, so there is no inbox to read.
      if (res.redirected || res.status === 401 || res.status === 403) return setState("closed");
      if (!res.ok) throw new Error(`iPhone inbox answered ${res.status}`);
      const d = (await res.json()) as { linked: boolean; lastPush: string | null; entries: Entry[] };
      const seen = had();
      setLinked(d.linked);
      setLastPush(d.lastPush);
      setEntries(d.entries.filter((e) => !seen.has(e.id)));
      setState("ready");
    } catch (e) {
      if (navigator.onLine) reportCaught(e, "images-videos/add/iphone");
      setState("unreachable");
    }
  }, []);
  useEffect(() => { void look(); }, [look]);

  const fetchAll = useCallback(async () => {
    const files: File[] = [], got: string[] = [];
    const refs = new Map(entries.map((e) => [e.id, e.deviceId]));
    setNote("");
    setFetching({ done: 0, total: entries.length });
    try {
      await drainInbox(entries, (some, idOf) => {
        for (const f of some) { const id = idOf(f); files.push(fromPhone(f, id && refs.get(id))); if (id) got.push(id); }
      }, (done, total) => setFetching({ done, total }), { share: true });
    } catch (e) {
      if (!(e instanceof DrainError)) reportCaught(e, "images-videos/add/iphone-fetch");
      setNote(`${files.length ? `${files.length} came in, but some` : "Those"} wouldn't come over from the iPhone. They're still there, so try again.`);
    } finally {
      setFetching(null);
    }
    try {
      localStorage.setItem(HAD(), JSON.stringify([...had(), ...got].slice(-5000)));
    } catch {
      // No room for the list: these are offered again, and adding them twice changes nothing.
    }
    setEntries((now) => now.filter((e) => !got.includes(e.id)));
    return files;
  }, [entries]);

  return { state, linked, lastPush, waiting: entries.length, fetching, note, look, fetchAll };
}
