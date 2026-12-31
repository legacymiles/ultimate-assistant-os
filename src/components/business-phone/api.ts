"use client";

// Every page talks to the server through here, so each failure is logged,
// worded for a person and can be tried again.

import { useCallback, useEffect, useRef, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";

export class ApiError extends Error {
  constructor(message: string, public status: number, public code = "") { super(message); }
  /** Set up is not finished: nothing is broken and trying again will not help. */
  get notConnected() { return this.code === "not_connected"; }
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const where = `business-phone/${path.split("?")[0]}`;
  let res: Response;
  try {
    res = await fetch(`/api/business-phone/${path}`, { method, signal, cache: "no-store", ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) });
  } catch (e) {
    if (signal?.aborted) throw e;
    reportCaught(e, where);
    throw new ApiError("We could not reach the server. Check your connection and try again.", 0, "offline");
  }
  let data: (T & { error?: string; code?: string }) | null = null;
  try { data = await res.json(); } catch (e) { if (signal?.aborted) throw e; reportCaught(e, where); }
  if (res.ok && data !== null) return data;
  const err = new ApiError(data?.error || "Something went wrong on our side. Try again.", res.status, data?.code);
  // Refusals a person can fix (a typo, a taken number) are not faults.
  if (res.status >= 500 && !err.notConnected) reportCaught(err, where);
  throw err;
}

export const asError = (e: unknown) => (e instanceof ApiError ? e : new ApiError(e instanceof Error ? e.message : "Something went wrong. Try again.", 500));

export interface Load<T> { data: T | null; error: ApiError | null; loading: boolean; reload: () => Promise<void>; set: (change: (was: T) => T) => void }

/** Loads a path, keeps it fresh while the page is looked at, and never blanks good data because a refresh failed. */
export function useApi<T>(path: string | null, everySecs = 0): Load<T> {
  const [state, put] = useState<{ path: string | null; data: T | null; error: ApiError | null }>({ path: null, data: null, error: null });
  const current = useRef(path), edits = useRef(0);
  useEffect(() => { current.current = path; }, [path]);
  const run = useCallback(async (signal?: AbortSignal) => {
    if (!path) return;
    const at = edits.current;
    try {
      const data = await api<T>(path, "GET", undefined, signal);
      // An edit made while this was loading is newer than what came back.
      if (!signal?.aborted && current.current === path && edits.current === at) put({ path, data, error: null });
    } catch (e) {
      if (signal?.aborted || current.current !== path) return;
      put((was) => ({ path, data: was.path === path ? was.data : null, error: asError(e) }));
    }
  }, [path]);
  useEffect(() => {
    const stop = new AbortController();
    void run(stop.signal);
    const again = () => { if (!document.hidden) void run(stop.signal); };
    const timer = everySecs ? setInterval(again, everySecs * 1000) : undefined;
    if (everySecs) document.addEventListener("visibilitychange", again);
    return () => { stop.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [run, everySecs]);
  const fresh = state.path === path;
  const reload = useCallback(() => run(), [run]);
  const set = useCallback((change: (was: T) => T) => { edits.current++; put((was) => (was.data === null ? was : { ...was, data: change(was.data) })); }, []);
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, loading: Boolean(path) && !(fresh && (state.data || state.error)), reload, set };
}
