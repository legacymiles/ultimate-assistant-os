"use client";

// ---------------------------------------------------------------------------
// Keeping the Router's inventory true, by itself.
//
// Three facts, in this order of trust:
//
//   1. A scan taken from THIS machine just now  — the truth.
//   2. The last scan any of the owner's machines posted — true as of then,
//      and stamped as such. This is what a phone sees.
//   3. Nothing, and a sentence saying why.
//
// The polling is the feature. The owner's words were "this needs to be auto
// updating and synced with whats going on … i just deleted qwen 2511 from my
// laptop so it would be auto removed from this router app without me saying
// it". So the page re-reads the disk on a timer while it is open, notices what
// came and went between two reads, and says so. Nothing is cached in a way
// that could outlive the file it describes.
//
// Only while the tab is visible: a background tab polling a loopback port
// forever is a battery cost for an answer nobody is reading.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import { call } from "./bridge";
import { changes, type Scan } from "./inventory";
import type { MediaScan } from "./storage";

/** How often the disk is re-read while the Router is open. */
const EVERY_MS = 20_000;

export interface InventoryState {
  scan: Scan | null;
  /** How much disk the renders, songs and clips take. Null until measured. */
  media: MediaScan | null;
  /** True when `scan` came off this machine's disk in this session. */
  live: boolean;
  /** Which machine the scan describes, when it is remembered rather than live. */
  from: string;
  /** When the scan ran, ISO. "" when there has never been one. */
  at: string;
  loading: boolean;
  /** Plain-English reason there is nothing live. Never a status code. */
  why: string;
  /** Families that appeared or vanished since the last read, newest first. */
  moved: { added: string[]; gone: string[] };
  refresh: () => void;
}

export function useInventory(active: boolean): InventoryState {
  const [scan, setScan] = useState<Scan | null>(null);
  const [media, setMedia] = useState<MediaScan | null>(null);
  const [live, setLive] = useState(false);
  const [from, setFrom] = useState("");
  const [loading, setLoading] = useState(true);
  const [why, setWhy] = useState("");
  const [moved, setMoved] = useState<{ added: string[]; gone: string[] }>({ added: [], gone: [] });
  // The previous LIVE scan, for the diff. A remembered scan is not compared
  // against: "it is gone" must mean the disk changed, not that the phone and
  // the laptop disagree.
  const previous = useRef<Scan | null>(null);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((n) => n + 1), []);

  // The remembered copy, first and always: it is what a phone shows, and on the
  // PC it is what fills the page in the moment before the disk is read.
  useEffect(() => {
    if (!active) return;
    let alive = true;
    fetch("/api/new-jarvis/inventory", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ scan: Scan | null; media: MediaScan | null }>) : null))
      .then((d) => {
        if (!alive) return;
        if (d?.media) setMedia((current) => current ?? d.media);
        if (!d?.scan) return;
        setScan((current) => current ?? d.scan);
        setFrom((f) => f || d.scan!.machine);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [active, tick]);

  // The disk itself. Fails on every device that is not the owner's PC, which is
  // the normal case and never an error on screen.
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const controller = new AbortController();

    const read = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const fresh = await call<Scan>("models/inventory", {}, { signal: controller.signal });
        if (!alive || !fresh?.scannedAt) return;
        const diff = previous.current ? changes(previous.current, fresh) : { added: [], gone: [] };
        previous.current = fresh;
        setScan(fresh);
        setLive(true);
        setFrom(fresh.machine);
        setWhy("");
        setLoading(false);
        if (diff.added.length || diff.gone.length) setMoved(diff);

        // And the other half of the disk: how much the renders, songs and clips
        // take. It is counted rather than listed, which costs seconds against
        // the scan's milliseconds, so it is asked for on its own and never held
        // in front of the models — the list is on screen either way. The bridge
        // caches it for a minute, so asking on every pass costs one round trip.
        let madeOf: MediaScan | null = null;
        try {
          const made = await call<MediaScan>("models/media", {}, { signal: controller.signal });
          if (alive && Array.isArray(made?.places)) {
            madeOf = made;
            setMedia(made);
          }
        } catch {
          // An older bridge has no such route. The chart then shows the models
          // alone, which is honest, rather than an error about a folder count.
        }

        // Remember it for every other device. A failure here changes nothing
        // the owner can see, so it is not reported: the live answer is already
        // on screen.
        void fetch("/api/new-jarvis/inventory", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(madeOf ? { scan: fresh, media: madeOf } : { scan: fresh }),
        }).catch(() => undefined);
      } catch {
        if (!alive) return;
        setLive(false);
        setLoading(false);
        setWhy(
          "This device can't read that PC's disk. Open Jarvis on the PC (and press Connect) to see what's on it right now.",
        );
      }
    };

    void read();
    const timer = window.setInterval(() => void read(), EVERY_MS);
    const onShow = () => {
      if (document.visibilityState === "visible") void read();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      alive = false;
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [active, tick]);

  return { scan, media, live, from, at: scan?.scannedAt ?? "", loading, why, moved, refresh };
}
