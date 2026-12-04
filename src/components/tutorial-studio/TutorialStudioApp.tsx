"use client";

// ---------------------------------------------------------------------------
// Jarvis Tutorials — write a step-by-step tour for any app in the hub, preview
// it on the real screen, approve it, and only then does anyone see it.
//
// Called Tutorial Studio until 2026-12-04, and still `tutorial-studio`
// everywhere a name is stored: the route, the per-account document and every
// tutorial already saved. Only what people read changed.
//
// The order of the buttons is the order of the work, and it is deliberate:
//
//   pick an app  →  read its screen  →  Jarvis writes  →  preview  →  approve
//
// "Read its screen" is not a loading step the owner is made to sit through for
// no reason: it is what makes every target real. Drafting without it produces
// a tutorial of notes, and the screen says so instead of pretending.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { TourStage } from "./TourStage";
import { TutorialEditor } from "./TutorialEditor";
import { usePageReader } from "./usePageReader";
import { deviceOf } from "@/lib/tutorial-studio/client";
import type { PageHook } from "@/lib/tutorial-studio/draft";
import type { TutorialStep } from "@/lib/tutorial-studio/types";
import type { StudioTutorial, StudioView } from "./types";
import "./tutorial-studio.css";

const EMPTY: StudioView = { tutorials: [], apps: [], ai: false, now: "" };

export function TutorialStudioApp() {
  const [view, setView] = useState<StudioView>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [say, setSay] = useState("");
  const [slug, setSlug] = useState("");
  const [ask, setAsk] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [reading, setReading] = useState(false);
  /** Buttons read off a live page, kept per app for this visit. */
  const [hooks, setHooks] = useState<Record<string, PageHook[]>>({});
  const { readHooks, probe } = usePageReader();

  const take = useCallback((data: StudioView) => {
    setView((old) => ({ ...data, apps: data.apps?.length ? data.apps : old.apps }));
    const messages = [data.error, data.why, data.health].filter(Boolean) as string[];
    setSay(messages.join(" "));
    if (data.drafted) setSelected(data.drafted);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/tutorial-studio", { cache: "no-store" });
      const data = (await res.json()) as StudioView;
      if (!res.ok) {
        setSay(data.error ?? "Your tutorials could not be read.");
        return;
      }
      take(data);
    } catch {
      setSay("Your tutorials could not be read. Check you are online and try again.");
    } finally {
      setLoading(false);
    }
  }, [take]);

  useEffect(() => {
    void load();
  }, [load]);

  const post = useCallback(
    async (body: Record<string, unknown>) => {
      setBusy(true);
      setSay("");
      try {
        const res = await fetch("/api/tutorial-studio", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json()) as StudioView;
        if (!res.ok) {
          setSay(data.error ?? "That change could not be saved.");
          return;
        }
        take(data);
      } catch {
        setSay("That change could not be saved. Check you are online and try again.");
      } finally {
        setBusy(false);
      }
    },
    [take],
  );

  const apps = view.apps;
  const app = useMemo(() => apps.find((a) => a.slug === slug), [apps, slug]);
  const tutorial: StudioTutorial | undefined = useMemo(
    () => view.tutorials.find((t) => t.id === selected),
    [view.tutorials, selected],
  );
  const openApp = useMemo(() => apps.find((a) => a.slug === tutorial?.slug), [apps, tutorial]);

  const shown = useMemo(() => {
    const words = filter.trim().toLowerCase();
    return view.tutorials.filter((t) => {
      if (!words) return true;
      const app = apps.find((a) => a.slug === t.slug)?.title ?? t.slug;
      return `${t.title} ${t.summary} ${app}`.toLowerCase().includes(words);
    });
  }, [view.tutorials, filter, apps]);

  // --- reading a real screen ----------------------------------------------
  const readApp = useCallback(
    async (target: string) => {
      const route = apps.find((a) => a.slug === target)?.route;
      if (!route) return [] as PageHook[];
      setReading(true);
      setSay("");
      try {
        const result = await readHooks(route);
        setHooks((all) => ({ ...all, [target]: result.hooks }));
        if (result.error) setSay(result.error);
        else if (!result.hooks.length) {
          setSay("That screen opened, but nothing on it could be pointed at. Add a data-tutorial hook to the app, or write the steps as notes.");
        } else {
          setSay(`Read ${route}: ${result.hooks.length} things a step can point at.`);
        }
        return result.hooks;
      } finally {
        setReading(false);
      }
    },
    [apps, readHooks],
  );

  // --- the four things this screen does ------------------------------------
  const draft = useCallback(async () => {
    if (!slug) return;
    // Read the screen first, unless it was already read this visit: the model
    // may only choose from what is really there, so the list is the whole job.
    const found = hooks[slug] ?? (await readApp(slug));
    await post({ action: "draft", slug, ask, hooks: found });
    setAsk("");
  }, [slug, ask, hooks, readApp, post]);

  const byHand = useCallback(async () => {
    if (!slug) return;
    await post({ action: "create", slug, title: ask.trim() || `How to use ${app?.title ?? slug}` });
    setAsk("");
  }, [slug, ask, app, post]);

  const preview = useCallback(() => {
    if (!tutorial || !openApp) return;
    const join = openApp.route.includes("?") ? "&" : "?";
    // A draft reaches a real page only here, and only by id.
    window.open(`${openApp.route}${join}tutorial=${encodeURIComponent(tutorial.id)}&tutorialPreview=1`, "_blank", "noopener");
  }, [tutorial, openApp]);

  const checkHealth = useCallback(async () => {
    if (!tutorial || !openApp) return;
    const targets = [...new Set(tutorial.steps.flatMap((s) => s.targets))];
    if (!targets.length) {
      setSay("Every step in this one is a note about the screen, so there is nothing to check.");
      return;
    }
    setReading(true);
    try {
      const width = tutorial.steps.some((s) => s.device === "phone") ? 390 : 1200;
      const result = await probe(openApp.route, targets, width);
      setHooks((all) => ({ ...all, [openApp.slug]: result.hooks }));
      if (result.error) {
        setSay(result.error);
        return;
      }
      await post({ action: "health", id: tutorial.id, path: openApp.route, present: result.present ?? [] });
    } finally {
      setReading(false);
    }
  }, [tutorial, openApp, probe, post]);

  const saveTutorial = useCallback(
    async (patch: { title: string; summary: string; steps: TutorialStep[] }) => {
      if (!tutorial) return;
      await post({ action: "update", id: tutorial.id, ...patch });
    },
    [tutorial, post],
  );

  // Measured AFTER mounting, never during render. Reading window.innerWidth
  // while rendering makes the server say "laptop" and a phone say "phone",
  // and React throws a hydration mismatch over the attribute below — which
  // the design check catches as a console error on the page.
  const [device, setDevice] = useState<"phone" | "laptop">("laptop");
  useEffect(() => {
    const measure = () => setDevice(deviceOf(window.innerWidth));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  return (
    <div className="ts" data-device={device}>
      <header className="ts-head">
        <div className="ts-head-words">
          <p className="ts-kicker">Jarvis · App plugin</p>
          <h1>Show someone the real button.</h1>
          <p className="ts-lede">
            An interactive walk-through for any app in the hub. Jarvis writes the first draft from what is actually on the screen; you preview it,
            fix the words, and approve it. Nothing reaches anyone until you do.
          </p>
        </div>
        <TourStage working={busy || reading} />
      </header>

      <section className="ts-make" aria-label="Make a tutorial">
        <div className="ts-make-row">
          <label className="ts-field">
            <span>Which app</span>
            <select value={slug} onChange={(e) => setSlug(e.target.value)}>
              <option value="">Pick one of your {apps.length || ""} apps…</option>
              {apps.map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.title}
                  {a.tutorials ? ` · ${a.tutorials} live` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="ts-field ts-field-wide">
            <span>What should it cover</span>
            <input
              value={ask}
              onChange={(e) => setAsk(e.target.value)}
              placeholder="Setting up the Notes Shortcut on an iPhone"
              onKeyDown={(e) => {
                if (e.key === "Enter" && slug && !busy) void draft();
              }}
            />
          </label>
          <div className="ts-make-buttons">
            <button type="button" className="ts-primary" onClick={() => void draft()} disabled={!slug || busy || reading}>
              {reading ? "Reading the screen…" : busy ? "Writing…" : view.ai ? "Jarvis, write it" : "Draft it from the record"}
            </button>
            <button type="button" onClick={() => void byHand()} disabled={!slug || busy}>
              Start it empty
            </button>
            {app?.starter ? (
              <button type="button" onClick={() => void post({ action: "starter", slug })} disabled={busy}>
                Use the one that ships with it
              </button>
            ) : null}
          </div>
        </div>
        <p className="ts-make-say">
          {view.ai
            ? "Jarvis is handed the buttons that are really on that app's screen, and may only point at those."
            : "No AI key is set, so the first draft comes from the app's own record and the buttons on its screen. Everything else works the same."}
        </p>
      </section>

      {say ? (
        <p className="ts-say" role="status">
          {say}
        </p>
      ) : null}

      <div className="ts-body">
        <aside className="ts-list" aria-label="Your tutorials">
          <div className="ts-list-head">
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search tutorials" aria-label="Search tutorials" />
            <span className="ts-count">
              {view.tutorials.length} total · {view.tutorials.filter((t) => t.status === "approved").length} live
            </span>
          </div>
          {loading ? (
            <p className="ts-empty">Reading your tutorials…</p>
          ) : !view.tutorials.length ? (
            <p className="ts-empty">Nothing yet. Pick an app above and let Jarvis write the first one.</p>
          ) : (
            <ul>
              {shown.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => setSelected(t.id)} data-on={t.id === selected ? "" : undefined}>
                    <span className="ts-row-title">{t.title}</span>
                    <span className="ts-row-meta">
                      {apps.find((a) => a.slug === t.slug)?.title ?? t.slug} · {t.steps.length} step{t.steps.length === 1 ? "" : "s"}
                    </span>
                    <span className="ts-row-state" data-state={t.status}>
                      {t.status === "approved" ? "live" : "draft"}
                      {t.health?.dead ? ` · ${t.health.dead} dead` : ""}
                      {t.progress?.done ? " · done" : t.progress ? ` · at ${t.progress.stepIndex + 1}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {tutorial ? (
          <TutorialEditor
            tutorial={tutorial}
            app={openApp}
            hooks={hooks[tutorial.slug] ?? []}
            read={Boolean(hooks[tutorial.slug])}
            reading={reading}
            busy={busy}
            onReadPage={() => void readApp(tutorial.slug)}
            onSave={saveTutorial}
            onAct={async (body) => {
              await post(body);
              if (body.action === "remove") setSelected(null);
            }}
            onPreview={preview}
            onCheckHealth={() => void checkHealth()}
          />
        ) : (
          <section className="ts-editor ts-editor-empty">
            <h2>Pick a tutorial, or make one</h2>
            <ol className="ts-how">
              <li>
                <strong>Pick the app.</strong> Any of the {apps.length} live apps in the hub — one engine serves all of them.
              </li>
              <li>
                <strong>Its screen is read.</strong> Every button a step may point at comes from the live page, so a step cannot point at
                something that is not there.
              </li>
              <li>
                <strong>Preview it on the app.</strong> The tour runs on the real screen, in a new tab, while it is still a draft.
              </li>
              <li>
                <strong>Approve it.</strong> Only then does the &ldquo;Show me how&rdquo; pill appear on that app, and only then will Jarvis launch
                it when someone asks how something works.
              </li>
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
