"use client";

// ---------------------------------------------------------------------------
// Wholesale Vendor Sourcing — the buyer's desk.
//
// The owner, 2026-12-27: "u just make the website i will add vendors my self
// with the jarvis chat harness agent on the website." So the chat dock at the
// bottom is not a help widget: it is the main way in. It runs the SAME eleven
// tools the buttons on this page run (src/lib/vendor-sourcing/agent.ts), which
// is why a sentence and a button can never disagree.
//
// Direction: "Polished", picked from the three coded style boards on
// 2026-12-27. One token file (vendor-sourcing.css) dresses every section, panel,
// form, empty and error state on this page — there is no second palette.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { JarvisChatPane } from "@/components/jarvis-chat/JarvisChatPane";
import { Manifest } from "./Manifest";
import { Loupe } from "./Weave";
import { AddPanel, ComparePanel, CostingPanel, MessagesPanel, SamplesPanel } from "./Panels";
import { useDesk } from "@/lib/vendor-sourcing/useDesk";
import { CATEGORIES, MARKETS, money } from "@/lib/vendor-sourcing/engine";
import "./vendor-sourcing.css";

/** The five marketplaces the owner hunts on, named on the page so it is plain where it looks. */
const HUNTING = ["Alibaba", "1688", "AliExpress", "Made-in-China", "Global Sources"];

type RailItem = { id: string; word: string; line: string; path: string };

const RAIL: RailItem[] = [
  { id: "index", word: "The index", line: "Every supplier and price you have saved", path: "M3 5h18M3 12h18M3 19h18" },
  { id: "compare", word: "Compare", line: "Two to four products, side by side", path: "M4 4h7v16H4zM13 4h7v16h-7z" },
  { id: "cost", word: "Landed cost", line: "What a piece really costs, and your margin", path: "M12 3v18M7 7h7a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h8" },
  { id: "samples", word: "Samples", line: "Requested, paid, shipped, arrived, judged", path: "M4 7l8-4 8 4-8 4zM4 7v10l8 4 8-4V7" },
  { id: "threads", word: "Messages", line: "The negotiation history per supplier", path: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" },
  { id: "add", word: "Add by hand", line: "A supplier or product, with no AI needed", path: "M12 5v14M5 12h14" },
];

function Mark({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function VendorSourcingApp() {
  const desk = useDesk();
  const { view, filters, setFilters, setLane, loading, busy, problem, said, setSaid, setProblem, signedOut, run, ask, reload } = desk;
  const [ask$, setAsk] = useState<{ text: string; at: number } | undefined>(undefined);
  // The clerk is always there, but it is the bottom EDGE of the desk, not half
  // of it: open it is capped and scrolls, and this closes it to a slim bar when
  // the owner wants the whole index. A labelled button, never a stray chevron.
  // Open on a laptop, shut on a phone - and decided on the client only, so the
  // server and the first paint agree.
  //
  // Measured at 375x812: the open dock is 339px, 42% of the screen, and it put
  // the whole board below the fold. The board is the point of this page; the
  // clerk is one tap away under a 44px button that says what it does.
  const [dockOpen, setDockOpen] = useState(true);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(max-width: 760px)").matches) setDockOpen(false);
    setHydrated(true);
  }, []);

  const dockRef = useRef<HTMLDivElement | null>(null);
  const deskRef = useRef<HTMLDivElement | null>(null);

  /** Put words in the composer and bring the dock into view. Never sends for them. */
  const prompt = useCallback((text: string) => {
    setDockOpen(true);
    setAsk({ text, at: Date.now() });
    // One frame, so the body is on screen before the box is focused.
    requestAnimationFrame(() => {
      dockRef.current?.querySelector("textarea")?.focus();
    });
  }, []);

  // The desk owes the fixed dock exactly as much room as the dock really takes.
  // A hand-kept number drifts the moment the pane grows a row - and then the
  // last section sits under the clerk where nobody finds it. So it is measured.
  useEffect(() => {
    const dock = dockRef.current;
    const desk = deskRef.current;
    if (!dock || !desk) return;
    const sync = () => desk.style.setProperty("--vs-dock", `${Math.ceil(dock.getBoundingClientRect().height)}px`);
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(sync);
    ro.observe(dock);
    return () => ro.disconnect();
  }, [dockOpen]);

  const go = (id: string) => document.getElementById(`vs-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const rows = view?.rows ?? [];
  const s = view?.summary;

  return (
    <div className="vs" ref={deskRef}>
      {/* The first thing a keyboard reaches. Without it, tab one landed on a
          button sitting behind the fixed clerk and nothing visibly happened. */}
      <a className="vs-skip" href="#vs-index">
        Skip to the supplier index
      </a>
      <div className="vs-wrap">
        <header className="vs-masthead">
          <span className="vs-eyebrow">Wholesale sourcing desk</span>
          <h1>The cheapest factory, without the cheap garment.</h1>
          <p className="vs-lede">
            Every supplier you find on {HUNTING.slice(0, -1).join(", ")} and {HUNTING.at(-1)}, with the only figure that decides anything —
            what one piece costs landed on your table, and what is left after you sell it. Tell the chat at the bottom what you found; it
            saves it, prices it and ranks it.
          </p>

          {s ? (
            <p className="vs-lede" style={{ color: "var(--vs-ink)", fontFamily: "var(--vs-display)", fontSize: "clamp(1.3rem, 2.2vw, 1.8rem)", lineHeight: 1.3 }}>
              {s.verdict}
            </p>
          ) : null}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
            <button type="button" className="vs-btn vs-btn-primary" data-primary onClick={() => prompt("")}>
              Tell the chat what you found
            </button>
            <button type="button" className="vs-btn vs-btn-lg" onClick={() => go("add")}>
              Or add it by hand
            </button>
          </div>
        </header>

        {/* The page introducing itself. Mark, word, and one line — nothing hidden. */}
        <nav className="vs-rail" data-rail="manifest" aria-label="What this page does">
          {RAIL.map((item) => (
            <button key={item.id} type="button" className="vs-rail-item" onClick={() => go(item.id)}>
              <Mark d={item.path} />
              <span className="vs-rail-word">{item.word}</span>
              <span className="vs-rail-line">{item.line}</span>
            </button>
          ))}
        </nav>

        {signedOut ? (
          <p className="vs-problem" role="alert" style={{ marginTop: 24 }}>
            Sign in to Jarvis to open your vendor database — prices, samples and what you paid are yours alone, so nothing loads until it
            knows who you are.
            <a className="vs-btn" href="/apps/jarvis">Go to Jarvis</a>
          </p>
        ) : null}

        {problem ? (
          <p className="vs-problem" role="alert" style={{ marginTop: 24 }}>
            {problem}
            <button type="button" className="vs-btn" onClick={() => { setProblem(""); void reload(); }}>
              Try again
            </button>
            <button type="button" className="vs-btn" onClick={() => setProblem("")}>
              Dismiss
            </button>
          </p>
        ) : null}

        {said ? (
          <p className="vs-said" style={{ marginTop: 24 }}>
            {said}
            <button type="button" className="vs-btn" onClick={() => setSaid("")}>
              Got it
            </button>
          </p>
        ) : null}

        {/* --- The index --- */}
        <section className="vs-section" id="vs-index">
          <div className="vs-section-head">
            <div>
              <h2>The index</h2>
              <p className="vs-note" style={{ marginTop: 10, maxWidth: "58ch" }}>
                Ranked three ways. The lane changes the order only — every row keeps all eleven figures, so the cheap one and the good one
                are read on the same screen.
              </p>
            </div>
            {s ? (
              <p className="vs-note" style={{ textAlign: "right", margin: 0 }}>
                {s.vendors} suppliers · {s.factories} factory-direct · {s.trusted} you can trust
                <br />
                {s.tested} tested · {s.reorder} you would reorder · {money(s.spentCents)} spent
              </p>
            ) : null}
          </div>

          {/* Search and filters, with where it is looking named out loud. */}
          <div className="vs-grid-2" style={{ marginBottom: 24 }}>
            <div className="vs-field">
              <label className="vs-label" htmlFor="vs-q">Search your suppliers, products and fabrics</label>
              <input
                id="vs-q"
                className="vs-input"
                value={filters.q}
                placeholder="hongtu · french terry · boxy hoodie"
                onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              />
            </div>
            <div className="vs-grid-2">
              <div className="vs-field">
                <label className="vs-label" htmlFor="vs-cat">Kind</label>
                <select id="vs-cat" className="vs-select" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
                  <option value="all">Everything</option>
                  {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div className="vs-field">
                <label className="vs-label" htmlFor="vs-market">Marketplace</label>
                <select id="vs-market" className="vs-select" value={filters.market} onChange={(e) => setFilters({ ...filters, market: e.target.value })}>
                  <option value="all">All five</option>
                  {MARKETS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="vs-empty">
              <h3>Opening your vendor database…</h3>
              <p>Your suppliers, their prices and what you paid are yours alone, so they are fetched for this account only.</p>
              {/* Even here: the page's signature never waits for data. */}
              <div style={{ maxWidth: 360 }}>
                <Loupe demo fabric="80/20 cotton-poly fleece" gsm={400} />
              </div>
            </div>
          ) : rows.length ? (
            <Manifest rows={rows} lane={filters.lane} samples={view?.samples ?? []} busy={busy} onLane={setLane} onRun={run} onAsk={prompt} />
          ) : (
            <div className="vs-empty">
              <h3>{view && (view.vendors.length > 0 || filters.q || filters.category !== "all") ? "Nothing matches that yet" : "Your vendor database starts empty"}</h3>
              <p>
                {view && view.vendors.length > 0
                  ? "No saved product matches those filters. Clear them, or tell the chat what else you have found."
                  : "Tell the chat below about a supplier and it lands here, priced and ranked: “Hangzhou Luoqi Textile on Alibaba, 450gsm cotton fleece hoodie, $7.95 a piece, MOQ 200.” It works out the landed cost, the margin and how far they have earned your trust."}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <button type="button" className="vs-btn vs-btn-lg" onClick={() => prompt("Hangzhou Luoqi Textile on Alibaba, 450gsm cotton fleece hoodie, $7.95 a piece, MOQ 200, factory direct")}>
                  Try that sentence
                </button>
                {view && (filters.q || filters.category !== "all" || filters.market !== "all") ? (
                  <button type="button" className="vs-btn vs-btn-lg" onClick={() => setFilters({ ...filters, q: "", category: "all", market: "all" })}>
                    Clear the filters
                  </button>
                ) : null}
                <button type="button" className="vs-btn vs-btn-lg" onClick={() => go("add")}>
                  Add one by hand
                </button>
              </div>
              {/* The loupe lives here too, so the page's signature does not
                  wait for data - and the first thing a new owner sees is the
                  thing this desk does that a spreadsheet cannot. */}
              <div style={{ maxWidth: 360, marginTop: 8 }}>
                <Loupe demo fabric="80/20 cotton-poly fleece" gsm={400} />
              </div>
            </div>
          )}
        </section>

        {/* --- Side by side --- */}
        <section className="vs-section" id="vs-compare">
          <div className="vs-section-head">
            <h2>Side by side</h2>
            <p className="vs-note" style={{ textAlign: "right", margin: 0 }}>
              {view?.compare?.length ? `${view.compare.length} pinned` : "Up to four at once"}
            </p>
          </div>
          <ComparePanel rows={view?.compare ?? []} busy={busy} onRun={run} />
        </section>

        {/* --- Landed cost --- */}
        <section className="vs-section" id="vs-cost">
          <div className="vs-section-head">
            <h2>Landed cost</h2>
          </div>
          <CostingPanel
            costing={view?.costing ?? { freight: "sea", dutyPct: 16, feesPct: 3, perOrderCents: 12000, qty: 100 }}
            row={s?.bestValue ?? rows[0] ?? null}
            busy={busy}
            onRun={run}
          />
        </section>

        {/* --- Samples --- */}
        <section className="vs-section" id="vs-samples">
          <div className="vs-section-head">
            <h2>Samples</h2>
          </div>
          <SamplesPanel samples={view?.samples ?? []} rows={rows} busy={busy} onRun={run} />
        </section>

        {/* --- Threads --- */}
        <section className="vs-section" id="vs-threads">
          <div className="vs-section-head">
            <h2>Supplier threads</h2>
          </div>
          <MessagesPanel vendors={view?.vendors ?? []} messages={view?.messages ?? []} busy={busy} onRun={run} />
        </section>

        {/* --- By hand --- */}
        <section className="vs-section" id="vs-add" style={{ paddingBottom: 40 }}>
          <div className="vs-section-head">
            <div>
              <h2>Add by hand</h2>
              <p className="vs-note" style={{ marginTop: 10, maxWidth: "58ch" }}>
                The same tools the chat uses, as a form — so a missing AI key is never the reason a supplier cannot be saved.
              </p>
            </div>
          </div>
          <AddPanel vendors={view?.vendors ?? []} busy={busy} onRun={run} />
        </section>
      </div>

      {/* --- The harness, docked --- */}
      <div className="vs-dock" ref={dockRef} data-open={dockOpen} data-hydrated={hydrated ? "1" : undefined}>
        <div className="vs-dock-inner">
          <div className="vs-dock-head">
            <span className="vs-dock-title">
              <span className="vs-pulse" aria-hidden="true" />
              <em>Sourcing clerk</em>
              <span style={{ fontWeight: 400, color: "var(--vs-ink-3)", fontSize: 15 }}>
                — it saves what you say straight into the database
              </span>
            </span>
            <button
              type="button"
              className="vs-dock-toggle"
              aria-expanded={dockOpen}
              onClick={() => setDockOpen((v) => !v)}
            >
              {dockOpen ? "Hide the clerk" : "Open the clerk"}
            </button>
          </div>
          <div className="vs-dock-body">
          <JarvisChatPane
            purpose="sourcing"
            queueFolder="app:vendor-sourcing"
            accent="#2f5bea"
            shell={false}
            brainWhenAlone
            ask={ask$}
            className="vs-chat"
            onJob={async ({ text, files }) => {
              // Every turn runs here, against this account's desk: the model picks
              // from the eleven tools and each one really writes. Pictures ride
              // along so a pasted listing screenshot can be read off.
              const images = await Promise.all(
                files
                  .filter((f) => f.type.startsWith("image/"))
                  .slice(0, 4)
                  .map(
                    (f) =>
                      new Promise<string>((resolve) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
                        reader.onerror = () => resolve("");
                        reader.readAsDataURL(f);
                      }),
                  ),
              );
              return ask(text, images.filter(Boolean));
            }}
          />
          </div>
        </div>
      </div>
    </div>
  );
}
