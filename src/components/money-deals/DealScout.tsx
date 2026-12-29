"use client";

// ---------------------------------------------------------------------------
// Deal Scout — two deal-finding apps inside Money Agent Studio: Property
// (distressed and discounted homes by zip, Tranchi-style) and Deals (free
// stuff, surplus and equipment to flip), sharing one pipeline, one calendar,
// one watch list and one editable list of every free source searched.
//
// The look is the owner's pick of 2026-12-27, "Tower": white frost glass over
// a pale sky, graphite hairlines, one cyan, amber only for a locked target.
// Every screen is its own file under ./screens and arrives only when opened.
// Design record: docs/superpowers/specs/money-deals/design/pages/.
// ---------------------------------------------------------------------------

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { dealScoutSans, dealScoutWide } from "@/lib/fonts";
import { NAV_SECTIONS, SECTIONS, ScoutProvider, isSection, useScout, type Section } from "./scout";
import "./deal-scout.css";

const loading = () => <div className="ds-loading glass brk" aria-busy="true" aria-label="Loading" style={{ minHeight: "60vh" }} />;

const SCREENS: Record<Section, React.ComponentType> = {
  property: dynamic(() => import("./screens/PropertyScan").then((m) => m.PropertyScan), { ssr: false, loading }),
  dossier: dynamic(() => import("./screens/DealDossier").then((m) => m.DealDossier), { ssr: false, loading }),
  strategies: dynamic(() => import("./screens/Strategies").then((m) => m.Strategies), { ssr: false, loading }),
  deals: dynamic(() => import("./screens/DealsScan").then((m) => m.DealsScan), { ssr: false, loading }),
  flip: dynamic(() => import("./screens/DealFlip").then((m) => m.DealFlip), { ssr: false, loading }),
  analyzer: dynamic(() => import("./screens/Analyzer").then((m) => m.Analyzer), { ssr: false, loading }),
  pipeline: dynamic(() => import("./screens/Pipeline").then((m) => m.Pipeline), { ssr: false, loading }),
  calendar: dynamic(() => import("./screens/Calendar").then((m) => m.Calendar), { ssr: false, loading }),
  watchlist: dynamic(() => import("./screens/Watchlist").then((m) => m.Watchlist), { ssr: false, loading }),
  sources: dynamic(() => import("./screens/Sources").then((m) => m.Sources), { ssr: false, loading }),
};

function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
      <circle cx="13" cy="13" r="11.5" fill="none" stroke="currentColor" strokeWidth="1" />
      <circle cx="13" cy="13" r="5" fill="none" stroke="var(--cyan)" strokeWidth="1.2" />
      <path d="M13 0v6M13 20v6M0 13h6M20 13h6" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

function Shell({ app, onApp }: { app: "property" | "deals"; onApp?: (app: "property" | "deals") => void }) {
  const s = useScout();
  const sectionApp = SECTIONS.find((x) => x.id === s.section)?.app ?? null;

  // The studio tab (Property / Deals) picked from outside: open that app.
  const lastApp = useRef(app);
  useEffect(() => {
    if (lastApp.current === app) return;
    lastApp.current = app;
    if (sectionApp !== app) s.go(app);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app]);
  // A screen of the other app opened from inside: light that studio tab.
  useEffect(() => {
    if (sectionApp && sectionApp !== lastApp.current) {
      lastApp.current = sectionApp;
      onApp?.(sectionApp);
    }
  }, [sectionApp, onApp]);
  const Screen = SCREENS[s.section];
  const counts: Partial<Record<Section, number>> = {
    pipeline: s.board.deals.filter((d) => d.stage !== "sold" && d.stage !== "passed").length,
    watchlist: s.board.searches.reduce((n, x) => n + x.newCount, 0),
  };
  // A deal sheet lights the tab of the app it belongs to.
  const lit: Section = s.section === "dossier" ? "property" : s.section === "flip" ? "deals" : s.section;

  return (
    <div className="ds-shell">
      <header className="ds-bar glass brk">
        <div className="ds-mark">
          <Mark />
          <b>DEAL SCOUT</b>
        </div>
        <nav className="ds-nav" aria-label="Deal Scout">
          {NAV_SECTIONS.map((id) => {
            const def = SECTIONS.find((x) => x.id === id)!;
            const n = counts[id] ?? 0;
            return (
              <button key={id} type="button" aria-current={lit === id ? "page" : undefined} onClick={() => s.go(id)}>
                {def.label}
                {n > 0 && <span className="n">{n}</span>}
              </button>
            );
          })}
        </nav>
        <div className="ds-loc">
          {s.place ? (
            <>
              <span>
                <span className="k">Zip </span>
                <span className="v num">{s.place.zip}</span>
              </span>
              <span className="v">
                {s.place.city}
                {s.place.county ? ` · ${s.place.county}` : ""}, {s.place.state}
              </span>
              <span className="live k">Sources linked</span>
            </>
          ) : (
            <span className="k">{s.placeState === "loading" ? "Finding your zip…" : "No zip yet"}</span>
          )}
          {s.section !== "property" && (
            <button type="button" onClick={() => s.go("property")}>
              Change zip
            </button>
          )}
        </div>
      </header>

      <div className="ds-page">
        <Screen />
      </div>

      {s.toast && (
        <div className="ds-toast" role="status" aria-live="polite" data-tone={s.toast.tone} key={s.toast.id}>
          <span>{s.toast.text}</span>
          {s.toast.action && (
            <button
              type="button"
              onClick={() => {
                s.toast?.action?.run();
                s.dismiss();
              }}
            >
              {s.toast.action.label}
            </button>
          )}
          <button type="button" aria-label="Close message" onClick={s.dismiss}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export function DealScout({ app = "property", onApp }: { app?: "property" | "deals"; onApp?: (app: "property" | "deals") => void }) {
  // A link may name the screen (?ds=pipeline); otherwise the app opens on its own scan.
  const [initial] = useState<Section>(() => {
    try {
      const want = new URLSearchParams(window.location.search).get("ds");
      if (isSection(want)) return want;
    } catch {
      /* no address to read — open the app itself */
    }
    return app;
  });
  return (
    <div className={`ds ${dealScoutSans.variable} ${dealScoutWide.variable}`}>
      <ScoutProvider initial={initial}>
        <Shell app={app} onApp={onApp} />
      </ScoutProvider>
    </div>
  );
}
