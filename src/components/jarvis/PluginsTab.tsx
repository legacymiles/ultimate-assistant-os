"use client";

// ---------------------------------------------------------------------------
// App plugins — the hub apps allowed into Jarvis, and the front door of the
// whole site: `/` redirects to /apps/jarvis?tab=plugins.
//
// This started as a third view inside Studio, which put it behind a tab bar
// that is really about workflows. It belongs in the rail: a plugin is a door
// out of Jarvis into a whole app, not a way of looking at the workflow wall.
// They are not copies — each one still lives in the hub (src/lib/catalog.ts)
// and opens in its own tab, so a half-written prompt is never lost.
//
// 2026-12-07: rebuilt as the "Front door" mockup the owner picked out of three
// (board this-site-mxdo109u, lane 3). What changed, and why it is not styling:
// the page used to open on a 14px heading and a wall of 11px cards whose pin
// control was a 36px star with the word only in its aria-label. That is 22
// controls a visitor cannot read, and it is the thing the owner means by
// "features are small and hidden and I have to find them". So the page now
// says what it is (a hero), says what it can do (a Feature Rail), and every
// card ends in two pills that carry their own word.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { Icon } from "../icons";
import { Spotlight } from "../aceternity/spotlight";
import { studioPlugins } from "@/lib/studio/plugins";
import { noteLaunch, toggleFavorite, useLauncher } from "@/lib/new-jarvis/launcher";
import "./plugins-tab.css";

/** What the page can do, said out loud. Each line is a control that is on the screen. */
const RAIL = [
  { icon: Icon.Launch, label: "Open an app", line: "Every app runs in its own full screen." },
  { icon: Icon.Star, label: "Pin to Dashboard", line: "Pinned apps sit on your home screen." },
  { icon: Icon.Search, label: "Search them all", line: "Find an app by what it does." },
  { icon: Icon.Menu, label: "Read what it does", line: "Each card says it in one line." },
] as const;

export function PluginsTab({ onDashboard }: { onDashboard?: () => void }) {
  const plugins = studioPlugins();
  // Starred apps ride to the top of the Dashboard's Deck; the pin lives here
  // because this is where the owner looks at the whole list.
  const { favorites } = useLauncher();
  const [find, setFind] = useState("");

  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (!q) return plugins;
    return plugins.filter((p) =>
      [p.title, p.tag, p.why].filter(Boolean).some((s) => String(s).toLowerCase().includes(q)),
    );
  }, [plugins, find]);

  const total = plugins.length;

  return (
    <div className="pl">
      <section className="pl-hero" data-standout="a spotlight cone over the front door">
        <Spotlight className="-top-40 left-0 md:-top-20 md:left-60" fill="#5fe3ff" />
        <div className="pl-hero__row">
          <div>
            <p className="pl-eyebrow">Your front door</p>
            <h1 className="pl-title">App plugins</h1>
            <p className="pl-lede">
              {total} apps, each one a full screen of its own. Pin the ones you use and they sit on your
              Dashboard.
            </p>
            <button type="button" className="pl-primary" data-primary onClick={() => onDashboard?.()}>
              <Icon.Grid width={19} height={19} aria-hidden />
              Open your Dashboard
            </button>
          </div>

          <div className="pl-rail" data-rail="app-plugins">
            <p className="pl-rail__title">What this page can do</p>
            {RAIL.map((r) => (
              <div key={r.label} className="pl-rail__item">
                <span className="pl-rail__ic" aria-hidden>
                  <r.icon width={20} height={20} />
                </span>
                <span>
                  <b>{r.label}</b>
                  <span>{r.line}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="pl-body">
        <div className="pl-gridhead">
          <h2>All apps</h2>
          <span className="pl-count">
            {find.trim() ? `${shown.length} of ${total} match “${find.trim()}”` : `${total} apps from the hub`}
          </span>
          <label className="pl-search">
            <Icon.Search width={18} height={18} aria-hidden />
            <span className="sr-only">Search the apps</span>
            <input
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder={`Search all ${total}`}
            />
          </label>
        </div>

        <ul className="pl-grid">
          {plugins.length === 0 ? (
            <li className="pl-empty">
              <b>No apps here yet</b>
              <p>
                This page lists the hub apps allowed into Jarvis. Adding one is adding a slug to PLUGIN_SLUGS
                in src/lib/studio/plugins.ts.
              </p>
            </li>
          ) : shown.length === 0 ? (
            <li className="pl-empty">
              <b>Nothing matches “{find.trim()}”</b>
              <p>Search looks at an app&rsquo;s name and at the line saying what it does. Clear it to see all {total}.</p>
              <button type="button" className="pl-pill" onClick={() => setFind("")}>
                <Icon.Close width={16} height={16} aria-hidden />
                Show all {total} apps
              </button>
            </li>
          ) : (
            shown.map((p) => {
              const fav = favorites.includes(p.slug);
              return (
                <li key={p.slug} className="pl-card" style={{ ["--h" as string]: p.hue }}>
                  <div className="pl-card__row">
                    <span className="pl-card__thumb">
                      <span className="st-art st-m-orbit" aria-hidden>
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                    </span>
                    <div className="min-w-0">
                      <h3 className="pl-card__name">
                        {p.title}
                        {p.status === "coming-soon" && <span className="pl-soon">Soon</span>}
                      </h3>
                      <p className="pl-card__tag">{p.tag}</p>
                    </div>
                  </div>
                  {p.why && <p className="pl-card__desc">{p.why}</p>}
                  <div className="pl-card__acts">
                    <a
                      href={p.href}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => noteLaunch("app", p.slug, p.title)}
                      className="pl-pill"
                    >
                      Open
                      <Icon.Launch width={16} height={16} aria-hidden />
                    </a>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(p.slug)}
                      aria-pressed={fav}
                      aria-label={fav ? `Unpin ${p.title} from the Dashboard` : `Pin ${p.title} to the Dashboard`}
                      title={fav ? "On your Dashboard" : "Add to your Dashboard"}
                      className="pl-pill"
                      data-pinned={fav || undefined}
                    >
                      <Icon.Star width={16} height={16} fill={fav ? "currentColor" : "none"} aria-hidden />
                      {fav ? "Pinned" : "Pin"}
                    </button>
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </section>
    </div>
  );
}
