"use client";

// ---------------------------------------------------------------------------
// bighomieai.com, for somebody who has never been here.
//
// Until 2026-12-30 the domain answered a stranger with a sign-in box: fifty
// finished apps behind a door with no sign on it. This is the sign.
//
// The shape is the board the owner picked on 2026-12-30 — direction 1, "As
// asked", recoloured marigold and crimson at their word, with the trail reveal
// as its signature. The claim and the count at the top, every app hanging in
// the haze behind the input, and typing lights the one that would answer
// before anything is pressed.
//
// WHAT IS TRUE HERE, which is where this parts company with the mockup. The
// mockup's copy said everything above runs before you sign in. It does not:
// most of these apps are the owner's own and are owner-only, and promising
// otherwise would land a stranger on a sign-in wall one press after being told
// they did not need one. So the page says exactly what is true, and the three
// numbers in it are counted from the access rules rather than typed:
//
//   framable   runs right here on the near plane, no account  (3 today)
//   openNow    opens with no account, in its own page         (6 today)
//   the rest   named, described, and honest about the wall
//
// All three come from lib/front-page/apps.ts, which asks `routeAccess` and the
// catalog's own `previewFor`. Open an app to the public in hubAccess.ts and
// this page starts inviting people into it the same day, with no edit here.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import CommandPalette from "./CommandPalette";
import DepthField, { placeApps } from "./DepthField";
import type { FrontPageApp, FrontPageCategory } from "@/lib/front-page/apps";
import { START_LINES, matchApp } from "@/lib/front-page/match";
import "./front-page.css";

interface Props {
  apps: FrontPageApp[];
  chapters: FrontPageCategory[];
}

export default function FrontPage({ apps, chapters }: Props) {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState<FrontPageApp | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const placed = useMemo(() => placeApps(apps), [apps]);
  const lit = useMemo(() => matchApp(typed, apps), [typed, apps]);
  const runsHere = useMemo(() => apps.filter((a) => a.framable), [apps]);
  const opensFree = useMemo(() => apps.filter((a) => a.openNow), [apps]);

  /** Where a visitor goes when they ask for an app that needs an account. */
  const signInTo = useCallback(
    (app: FrontPageApp) => `/login?next=${encodeURIComponent(app.href)}`,
    [],
  );

  const pick = useCallback(
    (app: FrontPageApp) => {
      setPaletteOpen(false);
      if (app.framable) {
        setOpen(app);
        return;
      }
      window.location.href = app.openNow ? app.href : signInTo(app);
    },
    [signInTo],
  );

  // `/` opens the list of every app, from anywhere that is not already a box
  // you are typing in.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.isContentEditable)
      )
        return;
      e.preventDefault();
      setPaletteOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    if (lit) pick(lit);
    else setPaletteOpen(true);
  };

  const reach = lit ? (
    <>
      <b>{lit.title}</b>{" "}
      {lit.framable
        ? "is reaching for this. Press Ask and it opens right here."
        : lit.openNow
          ? "is reaching for this. Press Ask and it opens — no account needed."
          : "is reaching for this. Press Ask and it opens, after you sign in."}
    </>
  ) : (
    <>Start typing — the app that answers lights up behind.</>
  );

  return (
    <div className="fp">
      <div className="sky" aria-hidden="true">
        <b />
        <b />
        <b />
        <i />
        <i />
      </div>

      <header className="bar">
        <div className="wrap">
          <a className="brand" href="#top">
            <span className="dot" />
            Big Homie AI
          </a>
          <div className="spacer" />
          <button
            type="button"
            className="slashhint"
            onClick={() => setPaletteOpen(true)}
          >
            <kbd>/</kbd> all {apps.length} apps
          </button>
          <Link className="signin" href="/login">
            Sign in
          </Link>
        </div>
      </header>

      <main id="top">
        <section className="hero" data-standout="hero-depth-field">
          <div className="wrap">
            <div className="claim">
              <h1>
                One chat. <em>{apps.length} apps</em> I built myself.
              </h1>
              <div className="count">
                <span className="n mono">{apps.length}</span>
                <span className="lbl">
                  real apps and studios — videos, websites, music, trading,
                  games, a cookbook. Say what you want made and the one that
                  answers comes forward.
                </span>
              </div>
            </div>

            <DepthField
              placed={placed}
              litSlug={lit?.slug ?? null}
              onPick={pick}
              open={Boolean(open)}
            >
              {open && (
                <div className="stage" data-on>
                  <div
                    className="card"
                    role="region"
                    aria-label={`${open.title}, running here`}
                  >
                    <header>
                      <span className="tag mono">reached for</span>
                      <span className="nm">{open.title}</span>
                      <span className="spacer" />
                      <button
                        type="button"
                        className="xbtn"
                        aria-label={`Close ${open.title}`}
                        onClick={() => setOpen(null)}
                      >
                        ✕
                      </button>
                    </header>
                    <div className="screen">
                      <iframe
                        src={open.href}
                        title={`${open.title}, running`}
                        loading="lazy"
                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                      />
                    </div>
                    <footer>
                      <span>
                        Running here, with no account. Nothing is saved yet.
                      </span>
                      <Link href={signInTo(open)}>
                        Sign in to keep what you make →
                      </Link>
                    </footer>
                  </div>
                </div>
              )}
            </DepthField>

            <div className="near">
              <form className="box" onSubmit={ask}>
                <label className="sr" htmlFor="fp-ask">
                  Say what you want made
                </label>
                <input
                  id="fp-ask"
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="Make me a music video for this song"
                  autoComplete="off"
                />
                <button className="go" type="submit">
                  Ask
                </button>
              </form>
              <p className="reach mono" aria-live="polite">
                {reach}
              </p>
              <div className="starts">
                {START_LINES.map((l) => (
                  <button
                    type="button"
                    key={l.slug}
                    className="start"
                    {...(typed === l.text ? { "data-on": "" } : {})}
                    onClick={() => {
                      setTyped(l.text);
                      inputRef.current?.focus();
                    }}
                  >
                    {l.text}
                  </button>
                ))}
              </div>
              <p className="note">
                Free. No card. No trial.{" "}
                <button
                  type="button"
                  className="aslink"
                  onClick={() => setPaletteOpen(true)}
                >
                  Press <kbd>/</kbd> for all {apps.length}
                </button>
                .
              </p>
            </div>
          </div>
        </section>

        <section className="band">
          <div className="wrap">
            {/* `trust` is a grid INSIDE the wrap, never the wrap itself: its own
                `padding: … 0` would wipe the wrap's side padding and run the
                whole strip into both edges of the screen. */}
            <div className="trust">
              <h2>No card. No trial. It runs on my own machine.</h2>
              <div className="t">
                <span className="k">What it costs</span>
                <p>Free. No card, no trial, and no paid tier to find later.</p>
              </div>
              <div className="t">
                <span className="k">Before you sign in</span>
                <p>
                  {runsHere.length} of them run right here on this page, and{" "}
                  {opensFree.length} open with no account at all. The rest are
                  mine, so those ask you to sign in first — the page tells you
                  which is which before you press anything.
                </p>
              </div>
              <div className="t">
                <span className="k">Why it&rsquo;s free</span>
                <p>It runs on my own machine, which is why it costs nothing.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="band cats">
          <div className="wrap">
            <h2>
              {chapters.length} kinds of thing, {apps.length} of them finished.
            </h2>
            {chapters.map((c) => (
              <div className="cat-row" key={c.name}>
                <h3>
                  {c.name} <span className="mono">{c.apps.length}</span>
                </h3>
                <div className="chips">
                  {c.apps.map((a) => (
                    <button
                      type="button"
                      className="chip"
                      key={a.slug}
                      onClick={() => pick(a)}
                    >
                      {a.title}
                      {a.openNow && <span className="openbadge">open now</span>}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="site">
        <div className="wrap">
          <div className="fgrid">
            {chapters.map((c) => (
              <div className="fcol" key={c.name}>
                <h4>
                  {c.name} · {c.apps.length}
                </h4>
                <ul>
                  {c.apps.map((a) => (
                    <li key={a.slug}>
                      <a href={a.openNow ? a.href : signInTo(a)}>{a.title}</a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="fbase">
            <span className="free">
              {apps.length} apps · free · no card · <strong>no trial</strong>
            </span>
            <span>Built by one person on one machine.</span>
            <nav>
              <a href="/legal/privacy">Privacy</a>
              <a href="/legal/terms">Terms</a>
            </nav>
          </div>
        </div>
      </footer>

      {paletteOpen && (
        <CommandPalette
          apps={apps}
          onClose={() => setPaletteOpen(false)}
          onPick={pick}
        />
      )}
    </div>
  );
}
