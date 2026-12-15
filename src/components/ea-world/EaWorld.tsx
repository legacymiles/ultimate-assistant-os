"use client";

// ---------------------------------------------------------------------------
// Expert Advisor World — the shell.
//
// This app is several applications behind one front door, the way Jarvis Audio
// Studio is. The shell owns exactly one thing: which studio is mounted. It
// does not know what a feature is, how a backtest is read, or what a
// contradiction means — each studio owns all of that, which is why adding the
// next one costs an object in src/lib/ea-world/studios.ts and a dynamic import
// here, and nothing else in the app has to change.
//
// The one thing the shell does carry is identity. Each studio has an accent
// hue, and the shell's ambient light, its switcher and its mark shift to it,
// so which application you are in is something you feel before you read it.
// Everything downstream reads --eaw-accent rather than naming a colour, so a
// studio added later is themed by declaring a number.
//
// The store is deliberately NOT lifted up here. Each studio loads the same
// vault through the same module (src/lib/ea-world/store.ts), which keeps the
// shell free of the app's data model entirely — the price is a reload per
// switch, which is a localStorage read and costs nothing.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import "./ea-world.css";

import {
  DEFAULT_STUDIO,
  STUDIOS,
  isStudio,
  studioDef,
  type StudioId,
} from "@/lib/ea-world/studios";

// One studio's worth of JavaScript at a time. Analyze alone carries the whole
// MQL analyzer and the report parser, and someone who came to look up a
// feature should not be made to download a backtest parser to do it.
const MOUNTS: Record<StudioId, React.ComponentType<{ onGo: (s: StudioId) => void }>> = {
  analyze: dynamic(() => import("./AnalyzeStudio").then((m) => m.AnalyzeStudio), {
    ssr: false,
    loading: () => <Skeleton kind="analyze" />,
  }),
  vault: dynamic(() => import("./VaultMount").then((m) => m.VaultMount), {
    ssr: false,
    loading: () => <Skeleton kind="vault" />,
  }),
  bench: dynamic(() => import("./BenchMount").then((m) => m.BenchMount), {
    ssr: false,
    loading: () => <Skeleton kind="bench" />,
  }),
};

const REMEMBERED = "ea-world:studio";

/**
 * @param initialStudio The studio the URL asked for, or null when it asked for
 *   none. Nullable on purpose: "the URL said Analyze" and "the URL said
 *   nothing" lead to different behaviour, and a plain default cannot tell them
 *   apart — collapsing them means a link to Analyze lands wherever you were.
 */
export function EaWorld({ initialStudio }: { initialStudio: StudioId | null }) {
  const [studio, setStudio] = useState<StudioId>(initialStudio ?? DEFAULT_STUDIO);

  useEffect(() => {
    try {
      // Arriving by a link that named a studio counts as being there, so the
      // next bare visit resumes it rather than the studio before it.
      if (initialStudio) {
        window.localStorage.setItem(REMEMBERED, initialStudio);
        return;
      }
      const saved = window.localStorage.getItem(REMEMBERED);
      if (isStudio(saved)) setStudio(saved);
    } catch {
      /* private browsing, or storage refused — the default stands. */
    }
  }, [initialStudio]);

  const go = useCallback((next: StudioId) => {
    setStudio(next);
    try {
      window.localStorage.setItem(REMEMBERED, next);
    } catch {
      /* Remembering is a convenience, never a requirement. */
    }
    // The address should name what is on screen, without a navigation: a
    // studio can hold unsaved work, and re-mounting it to change a query
    // string would throw that away.
    const url = new URL(window.location.href);
    url.searchParams.set("studio", next);
    window.history.replaceState(null, "", url);
  }, []);

  const def = studioDef(studio);
  const Mounted = MOUNTS[studio];

  return (
    <div className="eaw eaw-shell" style={{ ["--eaw-h" as string]: def.hue }}>
      <a href="#eaw-stage" className="eaw-skip">
        Skip to the studio
      </a>

      {/* The ambient light. One element, behind everything, that changes hue
          with the studio — the only thing in the app that animates on a state
          change rather than on a pointer. */}
      <span className="eaw-amb" aria-hidden />

      <header className="eaw-bar">
        {/* This app is in PLUGIN_SLUGS, so it is reached from Jarvis's App
            plugins panel rather than the hub grid — that is where back goes. */}
        <Link href="/apps/new-jarvis#plugins" className="eaw-back">
          <Icon.ArrowLeft width={14} height={14} aria-hidden />
          <span>App plugins</span>
        </Link>

        <div className="eaw-brand">
          <span className="eaw-mark" aria-hidden>
            <Icon.Bot width={15} height={15} />
          </span>
          <span className="eaw-brand-t">
            <span className="eaw-brand-n">
              Expert Advisor <em>World</em>
            </span>
            <span className="eaw-brand-s">{def.hint}</span>
          </span>
        </div>

        <Switcher studio={studio} onGo={go} />

        <Link href="/apps/ea-lab" className="eaw-lab">
          EA Lab
          <Icon.ArrowRight width={12} height={12} aria-hidden />
        </Link>
      </header>

      <main id="eaw-stage" className="eaw-stage" key={studio}>
        <Mounted onGo={go} />
      </main>
    </div>
  );
}

/**
 * The segmented switcher.
 *
 * The lit pane is one element that slides between the buttons rather than a
 * background that blinks on and off, so the move reads as one control changing
 * state instead of two controls swapping. Measured rather than computed: the
 * labels differ in length and each carries a hint at the widest breakpoint.
 */
function Switcher({ studio, onGo }: { studio: StudioId; onGo: (s: StudioId) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const host = row.current;
      const active = host?.querySelector<HTMLElement>(`[data-seg="${studio}"]`);
      if (!host || !active) return;
      setThumb({ left: active.offsetLeft, width: active.offsetWidth });
    };
    place();

    const host = row.current;
    if (!host || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(place);
    ro.observe(host);
    return () => ro.disconnect();
  }, [studio]);

  return (
    <div className="eaw-switch" role="tablist" aria-label="Studio" ref={row}>
      {thumb && <span className="eaw-thumb" style={{ left: thumb.left, width: thumb.width }} aria-hidden />}
      {STUDIOS.map((s) => {
        const Glyph = Icon[s.icon];
        const on = s.id === studio;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            data-seg={s.id}
            aria-selected={on}
            aria-current={on}
            className="eaw-seg"
            style={{ ["--eaw-seg-h" as string]: s.hue }}
            onClick={() => onGo(s.id)}
          >
            <Glyph width={14} height={14} aria-hidden />
            <span className="eaw-seg-l">{s.label}</span>
            <span className="eaw-seg-h">{s.hint}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * What stands in while a studio's bundle arrives.
 *
 * Shaped like the studio it is replacing rather than a spinner, so the page
 * does not jump when the real thing lands.
 */
function Skeleton({ kind }: { kind: StudioId }) {
  const rows = kind === "vault" ? 9 : 4;
  return (
    <div className="eaw-skel" aria-busy="true" aria-label="Loading the studio">
      <div className="eaw-skel-row" style={{ height: 54 }} />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="eaw-skel-row" style={{ animationDelay: `${i * 60}ms` }} />
      ))}
    </div>
  );
}
