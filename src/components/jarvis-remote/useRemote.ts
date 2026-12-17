"use client";

// The remote's state in the browser: load it, keep it fresh, press buttons.

import { useCallback, useEffect, useRef, useState } from "react";
import { applyCommand } from "@/lib/jarvis-remote/engine";
import type { View } from "@/lib/jarvis-remote/server/service";
import type { Command } from "@/lib/jarvis-remote/types";

export interface Toast {
  text: string;
  bad?: boolean;
  at: number;
}

export type Load = { state: "loading" } | { state: "signed-out" } | { state: "no-home"; message: string } | { state: "error"; message: string } | { state: "ready" };

type Result = Record<string, unknown> & { done?: string[]; failed?: string[]; said?: string };

export function useRemote() {
  const [view, setView] = useState<View | null>(null);
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const inFlight = useRef(0);
  const version = useRef(0);

  const tell = useCallback((text: string, bad = false) => setToast({ text, bad, at: Date.now() }), []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.bad ? 7000 : 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refresh = useCallback(async () => {
    const mine = version.current;
    try {
      const res = await fetch("/api/jarvis-remote", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) return setLoad({ state: "signed-out" });
      if (res.status === 403) return setLoad({ state: "no-home", message: body.error });
      if (!res.ok) throw new Error(body.error);
      // A button pressed since we asked has newer news than this answer.
      if (mine !== version.current || inFlight.current) return;
      setView(body as View);
      setLoad({ state: "ready" });
    } catch (e) {
      setLoad((l) => (l.state === "ready" ? l : { state: "error", message: e instanceof Error && e.message ? e.message : "Couldn't reach Jarvis. Check your connection." }));
    }
  }, []);

  const waiting = view?.home.jobs.some((j) => j.status === "waiting" || j.status === "taken") ?? false;

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const every = waiting ? 1500 : 6000;
    const t = window.setInterval(() => document.visibilityState === "visible" && void refresh(), every);
    const back = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", back);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [refresh, waiting]);

  // A laptop job that failed says so once.
  const told = useRef(new Set<string>());
  useEffect(() => {
    for (const j of view?.home.jobs ?? []) {
      if (j.status !== "failed" || told.current.has(j.id)) continue;
      told.current.add(j.id);
      if (Date.now() - Date.parse(j.createdAt) < 120_000) tell(j.error ?? "That didn't happen.", true);
    }
  }, [view, tell]);

  const act = useCallback(
    async (body: Record<string, unknown>, opts: { key?: string; quiet?: boolean } = {}): Promise<Result | null> => {
      inFlight.current += 1;
      version.current += 1;
      if (opts.key) setBusy(opts.key);
      try {
        const res = await fetch("/api/jarvis-remote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.error || "That didn't go through. Try again.");
        setView(out.view as View);
        setLoad({ state: "ready" });
        const result = (out.result ?? {}) as Result;
        if (result.failed?.length) tell(result.failed[0], true);
        else if (!opts.quiet && (result.said || result.done?.length)) tell(result.said ?? result.done!.slice(0, 3).join(", "));
        return result;
      } catch (e) {
        tell(e instanceof Error ? e.message : "That didn't go through.", true);
        void refresh();
        return null;
      } finally {
        inFlight.current -= 1;
        if (opts.key) setBusy(null);
      }
    },
    [refresh, tell],
  );

  /** Show the change at once, then send it. */
  const command = useCallback(
    (deviceId: string, cmd: Command) => {
      setView((v) =>
        v ? { ...v, home: { ...v.home, devices: v.home.devices.map((d) => (d.id === deviceId ? { ...d, state: applyCommand(d.state, cmd) } : d)) } } : v,
      );
      return act({ action: "command", id: deviceId, cmd }, { quiet: true });
    },
    [act],
  );

  return { view, load, toast, busy, tell, refresh, act, command };
}

export type Remote = ReturnType<typeof useRemote>;

/** Shrink any picture to a small square-ish JPEG the home can keep. */
export async function smallPhoto(file: Blob, edge = 640): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const q of [0.82, 0.65, 0.45]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (url.length < 240_000) return url;
  }
  return canvas.toDataURL("image/jpeg", 0.3);
}
