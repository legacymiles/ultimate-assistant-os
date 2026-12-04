"use client";

// ---------------------------------------------------------------------------
// The one mount that makes every app in the hub tutorial-able.
//
// It lives in the root layout, so adding a tutorial to any of the 48 apps is
// writing one in the studio — not editing that app. It costs a page that never
// uses it almost nothing: driver.js is imported only when a tour actually
// starts, and the one fetch waits for the page to go idle and is cached for
// the tab.
//
// It shows NOTHING unless the app on screen has a tutorial the owner approved.
// A help pill on 48 apps that all say "no tutorials yet" would be clutter, and
// the point of the approve gate is that nothing appears until he says so.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { deviceOf } from "@/lib/tutorial-studio/client";
import { parseTutorialRequest, slugOfPath, TUTORIAL_EVENT } from "@/lib/tutorial-studio/launchEvent";
import type { Tutorial, TutorialStep } from "@/lib/tutorial-studio/types";
import type { TourHandle } from "./tour";
import "./tutorial-runner.css";

/** A tutorial plus where this reader had got to. */
type Ready = Tutorial & { resume?: { index: number; resuming: boolean } };

const cacheKey = (slug: string, device: string) => `tutorial-studio:${slug}:${device}`;

export function TutorialRunner() {
  const pathname = usePathname();
  const slug = slugOfPath(pathname ?? "");
  const [tutorials, setTutorials] = useState<Ready[]>([]);
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [nothing, setNothing] = useState("");
  const handle = useRef<TourHandle | null>(null);
  const pending = useRef<string | null>(null);

  // --- what this app has ---------------------------------------------------
  useEffect(() => {
    if (!slug) {
      setTutorials([]);
      return;
    }
    let live = true;
    const device = deviceOf(window.innerWidth);
    const key = cacheKey(slug, device);

    const cached = sessionStorage.getItem(key);
    if (cached) {
      try {
        setTutorials(JSON.parse(cached) as Ready[]);
      } catch {
        sessionStorage.removeItem(key);
      }
    }

    const load = async () => {
      try {
        const res = await fetch(`/api/tutorial-studio?for=${encodeURIComponent(slug)}&device=${device}`, { cache: "no-store" });
        if (!res.ok || !live) return;
        const data = (await res.json()) as { tutorials?: Ready[] };
        const rows = Array.isArray(data.tutorials) ? data.tutorials : [];
        if (!live) return;
        setTutorials(rows);
        // Where the reader got to is NOT cached. It goes stale the moment they
        // read one on another device, and resuming someone at step 9 of a tour
        // they finished is worse than starting them at the beginning.
        sessionStorage.setItem(key, JSON.stringify(rows.map(({ resume: _drop, ...rest }) => rest)));
      } catch {
        // Offline, or signed out. A help pill is not worth a word about it.
      }
    };

    // After the app itself has settled: this is the least important request on
    // the page and must never compete with the app's own first paint.
    const idle = window.setTimeout(load, 1200);
    return () => {
      live = false;
      window.clearTimeout(idle);
    };
  }, [slug, pathname]);

  // --- saving where the reader got to -------------------------------------
  //
  // One request in flight at a time, and the newest state wins. Someone can
  // click Next faster than a round trip, and firing a write per click put
  // several read-change-write requests in the air at once — which raced, and
  // on a file-backed host corrupted the document outright. Progress is a
  // convenience, so it waits its turn and the intermediate steps are dropped.
  const sending = useRef(false);
  const queued = useRef<Record<string, unknown> | null>(null);

  const flush = useCallback(async () => {
    if (sending.current) return;
    const body = queued.current;
    if (!body) return;
    queued.current = null;
    sending.current = true;
    try {
      await fetch("/api/tutorial-studio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      // Losing progress must never interrupt a tour.
    } finally {
      sending.current = false;
      if (queued.current) void flush();
    }
  }, []);

  /** Every step this tour left out, so a coalesced write never drops one. */
  const skips = useRef<Set<string>>(new Set());

  const save = useCallback(
    (id: string, body: Record<string, unknown>) => {
      queued.current = { ...queued.current, action: "progress", id, ...body, skipped: [...skips.current] };
      void flush();
    },
    [flush],
  );

  const start = useCallback(
    async (tutorial: Ready, at?: number) => {
      handle.current?.stop();
      setOpen(false);
      setNothing("");
      const from = at ?? tutorial.resume?.index ?? 0;
      skips.current = new Set();
      const { runTour } = await import("./tour");
      const tour = await runTour(tutorial, from, {
        onStep: (index) => {
          setRunning(tutorial.id);
          save(tutorial.id, { stepIndex: index });
        },
        onSkipped: (step: TutorialStep) => {
          skips.current.add(step.id);
          save(tutorial.id, { stepIndex: from });
        },
        onDone: () => {
          setRunning(null);
          save(tutorial.id, { stepIndex: tutorial.steps.length, done: true });
        },
        onClose: () => setRunning(null),
      });
      handle.current = tour;
      if (!tour) {
        // Every step's target has gone. Say so where the reader is looking,
        // rather than flashing an empty overlay.
        setRunning(null);
        setNothing(`"${tutorial.title}" does not match this screen any more. It needs a look in Jarvis Tutorials.`);
      }
    },
    [save],
  );

  // --- being asked to run one ---------------------------------------------
  const run = useCallback(
    (id: string, at?: number) => {
      const found = tutorials.find((t) => t.id === id);
      if (found) void start(found, at);
      // Asked for before the list arrived: remember it and run it on arrival.
      else pending.current = id;
    },
    [tutorials, start],
  );

  useEffect(() => {
    if (!pending.current) return;
    const found = tutorials.find((t) => t.id === pending.current);
    if (found) {
      pending.current = null;
      void start(found);
    }
  }, [tutorials, start]);

  // `?tutorial=<id>` — how a link from Jarvis or the studio arrives.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("tutorial");
    if (!id) return;
    const previewing = params.get("tutorialPreview") === "1";
    // Taken out of the address at once, so a refresh does not restart the tour
    // and a copied link does not surprise someone later.
    params.delete("tutorial");
    params.delete("tutorialPreview");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);

    if (!previewing) {
      run(id);
      return;
    }

    // The studio's Preview: fetched on its own, by id, so a draft never has to
    // pass through the list the pill is built from.
    let live = true;
    void (async () => {
      try {
        const device = deviceOf(window.innerWidth);
        const url = `/api/tutorial-studio?for=${encodeURIComponent(slug ?? "")}&device=${device}&preview=${encodeURIComponent(id)}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok || !live) return;
        const data = (await res.json()) as { tutorials?: Ready[] };
        const found = data.tutorials?.find((t) => t.id === id);
        if (found) await start(found, 0);
        else if (live) setNothing("That tutorial could not be opened for a preview.");
      } catch {
        if (live) setNothing("That tutorial could not be opened for a preview.");
      }
    })();
    return () => {
      live = false;
    };
  }, [pathname, run, slug, start]);

  useEffect(() => {
    const onStart = (e: Event) => {
      const req = parseTutorialRequest((e as CustomEvent).detail);
      if (req) run(req.id, req.at);
    };
    window.addEventListener(TUTORIAL_EVENT, onStart);
    return () => window.removeEventListener(TUTORIAL_EVENT, onStart);
  }, [run]);

  useEffect(() => () => handle.current?.stop(), []);

  if (!slug || (!tutorials.length && !nothing)) return null;

  return (
    <div className="ts-runner" data-tutorial-ui id="tutorial-studio-runner">
      {nothing ? (
        <div className="ts-runner-say" role="status">
          <p>{nothing}</p>
          <button type="button" onClick={() => setNothing("")}>
            Close
          </button>
        </div>
      ) : null}

      {open && tutorials.length ? (
        <div className="ts-runner-list" role="dialog" aria-label="Tutorials for this app">
          <p className="ts-runner-head">Show me how to…</p>
          <ul>
            {tutorials.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => void start(t)}>
                  <span className="ts-runner-title">{t.title}</span>
                  <span className="ts-runner-meta">
                    {t.steps.length} step{t.steps.length === 1 ? "" : "s"}
                    {t.resume?.resuming ? ` · carry on from ${t.resume.index + 1}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {tutorials.length ? (
        <button
          type="button"
          className="ts-runner-pill"
          aria-expanded={open}
          onClick={() => (running ? handle.current?.stop() : setOpen((v) => !v))}
        >
          {running ? "Stop the tutorial" : "Show me how"}
        </button>
      ) : null}
    </div>
  );
}
