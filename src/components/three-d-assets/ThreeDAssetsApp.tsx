"use client";

// ---------------------------------------------------------------------------
// 3D Assets — the one place every 3D build lives (owner, 2026-12-26: "these all
// will be saved in 1 place users can see and they can be used in different
// websites games etc."). The look is lane 3 of the style board, which the owner
// picked: a drafting table on a green cutting mat.
//
// Two views on one page, kept in the address so Back works:
//   ?view=table (default)   the mat: lead sheet + ruler, concepts, the chat clipboard, prints, stamps
//   ?view=sheet&asset=slug  the blueprint: five views, parts list, use it in a site
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAssets, type ViewAsset } from "@/lib/three-d-assets/useAssets";
import { islandLine, leadAsset } from "@/lib/three-d-assets/view";
import { Table } from "./Table";
import { Blueprint } from "./Blueprint";
import "./three-d-assets.css";

type View = "table" | "sheet";
export type Menu = { asset: ViewAsset; x: number; y: number } | null;

function readUrl(): { view: View; asset: string | null } {
  if (typeof window === "undefined") return { view: "table", asset: null };
  const p = new URLSearchParams(window.location.search);
  return { view: p.get("view") === "sheet" ? "sheet" : "table", asset: p.get("asset") };
}

export function ThreeDAssetsApp() {
  const lib = useAssets();
  const [{ view, asset: picked }, setNav] = useState<{ view: View; asset: string | null }>({ view: "table", asset: null });
  const [explode, setExplode] = useState(0.5);
  // "Fit" means the whole 1400 px mat fits the window; Out and In scale from it.
  const [zoomPick, setZoomPick] = useState<"out" | "fit" | "in">("fit");
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const measure = () => setFit(Math.min(1, Math.max(0.6, (window.innerWidth - 40) / 1400)));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const zoom = zoomPick === "fit" ? fit : zoomPick === "out" ? fit * 0.8 : Math.max(1.25, fit * 1.25);
  const [finder, setFinder] = useState(false);
  const [menu, setMenu] = useState<Menu>(null);
  const tableRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNav(readUrl());
    const onPop = () => setNav(readUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((next: { view: View; asset?: string | null; hash?: string }) => {
    const p = new URLSearchParams();
    if (next.view === "sheet") p.set("view", "sheet");
    if (next.asset) p.set("asset", next.asset);
    const qs = p.toString();
    window.history.pushState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${next.hash ? `#${next.hash}` : ""}`);
    setNav({ view: next.view, asset: next.asset ?? null });
    setMenu(null);
    if (next.hash) requestAnimationFrame(() => document.getElementById(next.hash!)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    else window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // ⌘K / Ctrl+K opens the finder anywhere on the page; Esc closes what is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setFinder(true);
      }
      if (e.key === "Escape") {
        setFinder(false);
        setMenu(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const assets = lib.state.kind === "ready" ? lib.state.assets : [];
  const lead = useMemo(() => leadAsset(assets, picked), [assets, picked]);
  const waiting = assets.filter((a) => a.stage === "concept" && !a.passedAt).length;
  const island = islandLine(assets, lib.pc);
  const drawing = lib.batchAsked?.state === "queued";

  const rail = (
    <header className="tda-rail" data-rail="table" aria-label="What the build table can do">
      <div className="tda-brand">
        <b>3D ASSETS</b>
        <span>The build table · {assets.length} machine{assets.length === 1 ? "" : "s"}</span>
      </div>
      <button type="button" className="tda-rail-item" aria-current={view === "table" ? "page" : undefined} onClick={() => go({ view: "table" })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="1" /><path d="M3 10h18M9 5v14M15 5v14" /></svg>
        <span className="rl">Table</span><span className="rs">Every machine on one mat</span>
      </button>
      <button type="button" className="tda-rail-item" onClick={() => go({ view: "table", hash: "concepts" })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v11l-5 5H5z" /><path d="M14 20v-5h5" /></svg>
        <span className="rl">Concepts</span><span className="rs">{waiting ? `${waiting} waiting for Build it or Pass` : "Drop a photo or ask for 3"}</span>
      </button>
      <button type="button" className="tda-rail-item" aria-current={view === "sheet" ? "page" : undefined} disabled={!lead} onClick={() => lead && go({ view: "sheet", asset: lead.slug })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h12l4 4v12H4z" /><path d="M8 16l3-6 3 4 2-2" /></svg>
        <span className="rl">Blueprints</span><span className="rs">Views, parts list, CAD, GLB</span>
      </button>
      <button type="button" className="tda-rail-item" disabled={!lead} onClick={() => lead && go({ view: "sheet", asset: lead.slug, hash: "use" })}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M7 13l3 3-3 3" /></svg>
        <span className="rl">Use in a site</span><span className="rs">Drop a machine into a page or game</span>
      </button>
      <button type="button" className="tda-rail-item" data-primary disabled={lib.busy === "batch" || drawing} onClick={() => void lib.batch()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /><circle cx="12" cy="12" r="10" /></svg>
        <span className="rl">{drawing ? "Drawing 3…" : lib.busy === "batch" ? "Asking…" : "New batch of 3"}</span><span className="rs">Draws 3 fresh concepts, free</span>
      </button>
      <button type="button" className="tda-cmdk" data-component="finder" aria-label="Find any asset (Control or Command K)" onClick={() => setFinder(true)}>
        <kbd>⌘K</kbd><span>Find any asset</span>
      </button>
    </header>
  );

  let body: React.ReactNode;
  if (lib.state.kind === "loading") {
    body = <div className="tda-state" role="status"><h1>Laying out the table…</h1><p>Fetching your machines.</p></div>;
  } else if (lib.state.kind === "signed-out") {
    body = (
      <div className="tda-state"><h1>Sign in first</h1><p>Your 3D assets are kept on your account.</p>
        <a className="tda-btn" href={`/login?next=${encodeURIComponent("/apps/3d-assets")}`}>Sign in</a></div>
    );
  } else if (lib.state.kind === "error") {
    body = (
      <div className="tda-state" role="alert"><h1>The table didn&apos;t load</h1><p>{lib.state.message}</p>
        <button type="button" className="tda-btn" onClick={() => void lib.reload()}>Try again</button></div>
    );
  } else if (view === "sheet" && lead) {
    body = <Blueprint asset={lead} assets={assets} lib={lib} go={go} explode={explode} setExplode={setExplode} />;
  } else {
    body = (
      <Table
        ref={tableRef}
        assets={assets}
        lead={lead}
        lib={lib}
        go={go}
        explode={explode}
        setExplode={setExplode}
        zoom={zoom}
        openMenu={setMenu}
      />
    );
  }

  return (
    <div className="tda">
      {rail}
      {lib.notice && (
        <div className="tda-notice" role={lib.notice.tone === "bad" ? "alert" : "status"} data-tone={lib.notice.tone}>
          <span>{lib.notice.text}</span>
          {lib.notice.tone === "bad" && <button type="button" onClick={() => void lib.reload()}>Reload</button>}
          <button type="button" onClick={() => lib.setNotice(null)} aria-label="Dismiss">OK</button>
        </div>
      )}
      {body}

      {view === "table" && lib.state.kind === "ready" && (
        <div className="tda-hud">
          <div className="tda-zoom" role="radiogroup" aria-label="Zoom the table">
            {([["out", "− Out"], ["fit", "Fit"], ["in", "+ In"]] as const).map(([z, label]) => (
              <button key={z} type="button" role="radio" aria-checked={zoomPick === z} onClick={() => setZoomPick(z)}>{label}</button>
            ))}
            <span className="pct">{Math.round(zoom * 100)}%</span>
          </div>
          <MiniMap tableRef={tableRef} />
          <div className="tda-island" data-component="kokonut/status-island" role="status" aria-live="polite" data-idle={island.idle}>
            <span className="dot" aria-hidden="true" />
            <span className="txt"><b>{island.bold}</b> {island.text}</span>
            {island.pct !== null && <span className="bar" aria-hidden="true"><i style={{ width: `${Math.max(6, island.pct)}%` }} /></span>}
            {island.pct !== null && <span className="pct">{island.pct}%</span>}
            {island.slug ? (
              <button type="button" onClick={() => go({ view: "sheet", asset: island.slug })}>Open it</button>
            ) : waiting ? (
              <button type="button" onClick={() => go({ view: "table", hash: "concepts" })}>See them</button>
            ) : (
              <button type="button" onClick={() => document.getElementById("chief")?.scrollIntoView({ behavior: "smooth", block: "center" })}>Ask the chief</button>
            )}
          </div>
        </div>
      )}

      {finder && <Finder assets={assets} onClose={() => setFinder(false)} onPick={(slug) => { setFinder(false); go({ view: "sheet", asset: slug }); }} />}
      {menu && <MarkingMenu menu={menu} close={() => setMenu(null)} go={go} setExplode={setExplode} />}
    </div>
  );
}

/** The corner map: where you are on the 1400 × 1570 mat. */
function MiniMap({ tableRef }: { tableRef: React.RefObject<HTMLDivElement | null> }) {
  const [vp, setVp] = useState({ left: 1, top: 1, w: 177, h: 106 });
  useEffect(() => {
    const update = () => {
      const t = tableRef.current;
      if (!t) return;
      const r = t.getBoundingClientRect();
      const sx = 126 / Math.max(1, r.width), sy = 141 / Math.max(1, r.height);
      setVp({
        left: Math.max(0, -r.left * sx),
        top: Math.max(0, -r.top * sy),
        w: Math.min(126, window.innerWidth * sx),
        h: Math.min(141, window.innerHeight * sy),
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const stage = tableRef.current?.parentElement;
    stage?.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      stage?.removeEventListener("scroll", update);
    };
  }, [tableRef]);
  const jump = (e: React.MouseEvent<HTMLButtonElement>) => {
    const t = tableRef.current;
    if (!t) return;
    const box = e.currentTarget.getBoundingClientRect();
    const fy = (e.clientY - box.top) / box.height;
    const r = t.getBoundingClientRect();
    window.scrollTo({ top: window.scrollY + r.top + fy * r.height - window.innerHeight / 2, behavior: "smooth" });
  };
  return (
    <div className="tda-map">
      <button type="button" className="tda-map-box" onClick={jump} aria-label="Map of the table. Click to jump there.">
        <i style={{ left: 4, top: 3, width: 59, height: 21, background: "rgba(246,238,219,.75)" }} />
        <i style={{ left: 4, top: 27, width: 79, height: 51, background: "#2a63ad" }} />
        <i style={{ left: 3, top: 81, width: 82, height: 13, background: "#cfd5da" }} />
        <i style={{ left: 86, top: 4, width: 38, height: 67, background: "#fbf8f0" }} />
        <i style={{ left: 87, top: 75, width: 37, height: 48, background: "#8a5b2c" }} />
        <i style={{ left: 4, top: 98, width: 83, height: 21, background: "#e8e2d2" }} />
        <i style={{ left: 3, top: 130, width: 120, height: 11, background: "var(--paper)" }} />
        <i className="vp" style={{ left: vp.left, top: vp.top, width: vp.w, height: vp.h }} />
      </button>
      <span className="mono">Map · dashed = you</span>
    </div>
  );
}

/** ⌘K: find any machine by name, family or material. */
function Finder({ assets, onClose, onPick }: { assets: ViewAsset[]; onClose: () => void; onPick: (slug: string) => void }) {
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => input.current?.focus(), []);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    return assets.filter((a) => !s || [a.title, a.family, a.material, a.slug].join(" ").toLowerCase().includes(s)).slice(0, 12);
  }, [assets, q]);
  useEffect(() => setI(0), [q]);
  return (
    <div className="tda-finder-scrim" onClick={onClose}>
      <div className="tda-finder" role="dialog" aria-modal="true" aria-label="Find an asset" onClick={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a machine — crawler, copper, turbine…"
          role="combobox"
          aria-expanded="true"
          aria-controls="tda-finder-list"
          aria-activedescendant={hits[i] ? `tda-hit-${hits[i].slug}` : undefined}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setI((n) => Math.min(hits.length - 1, n + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
            if (e.key === "Enter" && hits[i]) onPick(hits[i].slug);
          }}
        />
        {hits.length ? (
          <ul id="tda-finder-list" role="listbox">
            {hits.map((a, n) => (
              <li key={a.slug}>
                <button type="button" id={`tda-hit-${a.slug}`} role="option" aria-selected={n === i} onMouseEnter={() => setI(n)} onClick={() => onPick(a.slug)}>
                  {a.urls.concept ? <img src={a.urls.concept} alt="" /> : <span className="ph" />}
                  <b>{a.title}</b>
                  <span className="mono">{a.stage === "concept" ? "concept" : a.stage}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="none">{assets.length ? `Nothing called “${q}” yet. Ask the chief on the table to build it.` : "No machines yet. Drop a photo or ask for a batch of 3."}</p>
        )}
      </div>
    </div>
  );
}

/** Hold a print (or right-click, or ⋯) and flick: explode, blueprint, use in a site, watch the film. */
function MarkingMenu({ menu, close, go, setExplode }: { menu: NonNullable<Menu>; close: () => void; go: (n: { view: View; asset?: string | null; hash?: string }) => void; setExplode: (n: number) => void }) {
  const first = useRef<HTMLButtonElement | null>(null);
  useEffect(() => first.current?.focus(), []);
  const a = menu.asset;
  const x = Math.min(Math.max(menu.x, 160), window.innerWidth - 160);
  const y = Math.min(Math.max(menu.y, 160), window.innerHeight - 160);
  return (
    <>
      <div className="tda-mm-scrim" onClick={close} onContextMenu={(e) => { e.preventDefault(); close(); }} />
      <nav className="tda-mm" data-component="kokonut/marking-menu" aria-label={`Actions for ${a.title}`} style={{ left: x, top: y }}>
        <button ref={first} type="button" className="n" onClick={() => { setExplode(1); go({ view: "table", asset: a.slug }); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v6M12 15v6M3 12h6M15 12h6" /><rect x="9" y="9" width="6" height="6" /></svg>Explode
        </button>
        <button type="button" className="e" onClick={() => go({ view: "sheet", asset: a.slug })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h12l4 4v12H4z" /></svg>Blueprint
        </button>
        <button type="button" className="s" disabled={!a.urls.loop} title={a.urls.loop ? undefined : "The film isn't made yet"} onClick={() => go({ view: "sheet", asset: a.slug, hash: "film" })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="8,5 19,12 8,19" /></svg>{a.urls.loop ? "Watch film" : "Film soon"}
        </button>
        <button type="button" className="w" onClick={() => go({ view: "sheet", asset: a.slug, hash: "use" })}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18" /></svg>Use in a site
        </button>
        <span className="tda-mm-core">{a.title.split(" ").slice(0, 2).join(" ")}</span>
      </nav>
    </>
  );
}
