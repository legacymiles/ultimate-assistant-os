"use client";

// ---------------------------------------------------------------------------
// The 3D Assets page's one connection to its library. Loads it, refreshes it
// every 20 s (builds land from the PC while the page is open), and does every
// change through /api/3d-assets so the server is the only writer.
//
// Every failure is reported (reportCaught) AND handed back as plain words for
// the page to show with a way out — never a silent nothing.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import type { Asset } from "./engine";

export type ViewAsset = Asset & { urls: Record<string, string> };

type State =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "error"; message: string }
  | { kind: "ready"; assets: ViewAsset[] };

const API = "/api/3d-assets";

async function call(body: unknown): Promise<{ assets?: ViewAsset[]; slug?: string; queued?: number }> {
  const res = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { error?: string; assets?: ViewAsset[]; slug?: string; queued?: number };
  if (!res.ok) throw new Error(j.error || `That didn't work (${res.status}). Try again.`);
  return j;
}

/** A photo shrunk to at most 1600 px on its long side, as a JPEG data URL — small enough to ride to the PC. */
export async function shrinkPhoto(file: File, max = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't read that picture.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function useAssets() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState<string>("");
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "bad" } | null>(null);
  const alive = useRef(true);

  const load = useCallback(async (quiet = false) => {
    try {
      const res = await fetch(API, { cache: "no-store" });
      if (res.status === 401) return setState({ kind: "signed-out" });
      const j = (await res.json().catch(() => ({}))) as { assets?: ViewAsset[]; error?: string };
      if (!res.ok) throw new Error(j.error || `The library didn't load (${res.status}).`);
      if (alive.current) setState({ kind: "ready", assets: j.assets ?? [] });
    } catch (e) {
      reportCaught(e, "3d-assets/load");
      // A quiet refresh keeps what is on screen; only the first load shows the error.
      if (!quiet && alive.current) setState({ kind: "error", message: e instanceof Error ? e.message : "The library didn't load." });
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    const t = setInterval(() => void load(true), 20_000);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [load]);

  const act = useCallback(async (label: string, body: Record<string, unknown>, done: string) => {
    setBusy(label);
    setNotice(null);
    try {
      const j = await call(body);
      if (j.assets) setState({ kind: "ready", assets: j.assets });
      setNotice({ text: done, tone: "ok" });
      return j;
    } catch (e) {
      reportCaught(e, `3d-assets/${String(body.op)}`);
      setNotice({ text: e instanceof Error ? e.message : "That didn't work. Try again.", tone: "bad" });
      return null;
    } finally {
      setBusy("");
    }
  }, []);

  const accept = (a: Asset) => act(`accept:${a.slug}`, { op: "accept", slug: a.slug }, `${a.title} is on its way to your PC to be built.`);
  const pass = (a: Asset) => act(`pass:${a.slug}`, { op: "pass", slug: a.slug }, `Passed on ${a.title}. It's in Passed if you change your mind.`);
  const unpass = (a: Asset) => act(`unpass:${a.slug}`, { op: "unpass", slug: a.slug }, `${a.title} is back with the concepts.`);
  const usedIn = (a: Asset, where: string) => act(`used:${a.slug}`, { op: "used", slug: a.slug, where }, `Noted: ${a.title} is used in ${where}.`);
  const batch = (theme = "") =>
    act("batch", { op: "batch", theme }, "Three new concepts are queued for your PC. They land here when they're drawn.");

  const upload = useCallback(
    async (file: File, title: string, opts: { noQueue?: boolean } = {}) => {
      if (!file.type.startsWith("image/")) {
        setNotice({ text: "That isn't a picture. Drop a PNG, JPG or WebP photo.", tone: "bad" });
        return null;
      }
      let image = "";
      try {
        image = await shrinkPhoto(file);
      } catch (e) {
        reportCaught(e, "3d-assets/shrink");
        setNotice({ text: "That picture couldn't be read. Try a JPG or PNG.", tone: "bad" });
        return null;
      }
      return act("upload", { op: "upload", title: title || file.name.replace(/\.[^.]+$/, ""), image, noQueue: Boolean(opts.noQueue) }, "Your photo is on the table and its build is on its way to your PC.");
    },
    [act],
  );

  return { state, busy, notice, setNotice, reload: load, accept, pass, unpass, usedIn, batch, upload };
}
