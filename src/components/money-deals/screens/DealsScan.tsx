"use client";

// ---------------------------------------------------------------------------
// Deals — the flip finder (approved mockup: design/pages/screens/deals-scan.html).
// The owner's ask: "free things, deal finder, discounts … like a tractor
// trailer for 5k that sells for 20k". Three live feeds — federal surplus lots
// (GSA), clearance (Slickdeals + DealNews) and a sweep of the deals sources —
// land in one ledger. A lot reaches the spread field only once its resale is
// known (an AI estimate, labelled, or a sold price the owner typed), plotted by
// all-in cost against how many times over it resells.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEAL_CATEGORIES, dealCategoryById, type DealCategoryId } from "@/lib/money-deals/categories";
import { saveSearch } from "@/lib/money-deals/board";
import type { SurplusLot } from "@/lib/money-deals/feeds";
import type { ResaleRead } from "@/lib/money-deals/flipResale";
import { resaleKey } from "@/lib/money-deals/flipResale";
import type { ItemFlipResult } from "@/lib/money-deals/math";
import { usd } from "@/lib/money-deals/math";
import { LOT_SORTS, sortLots, type LotSort } from "@/lib/money-deals/spread";
import { fromClearance, fromSurplus, fromSweep, lotFlip, mergeLots, resaleOf, sweepTerms, type ClearanceItem, type ScanLot } from "@/lib/money-deals/spreadLots";
import type { SweepRow } from "@/lib/money-deals/sweep";
import { reportCaught } from "@/lib/site-errors/client";
import { feed, useScout, type Draft } from "../scout";
import { DealsScanFeed } from "./DealsScanFeed";
import { DealsScanField } from "./DealsScanField";
import { DealsScanMenu } from "./DealsScanMenu";
import { DealsScanRead } from "./DealsScanRead";
import { useResales } from "./DealsScanResale";
import { DealsScanSources } from "./DealsScanSources";
import "./DealsScan.css";

export type Band = "all" | DealCategoryId;
type Load = "idle" | "loading" | "ready" | "error";

export interface FeedBox {
  state: Load;
  lots: ScanLot[];
  error: string | null;
  note: string | null;
}

const IDLE: FeedBox = { state: "idle", lots: [], error: null, note: null };

export interface Row extends ScanLot {
  read: ResaleRead | undefined;
  resale: number | null;
  flip: ItemFlipResult | null;
  profit: number | null;
  profitPerDay: number | null;
}

const msg = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/** A lot → a not-yet-saved deal for the flip sheet or the pipeline. */
export function draftOf(row: ScanLot & { read?: ResaleRead; resale?: number | null }): Draft {
  const read = row.read;
  const resale = row.resale ?? null;
  return {
    kind: "thing",
    title: row.title,
    category: row.category,
    url: row.url,
    address: null,
    zip: row.zip,
    price: row.price ?? 0,
    value: resale,
    valueSource: resale ? (read?.typed ? "Sold price you typed" : "AI estimate") : null,
    rent: null,
    beds: null,
    baths: null,
    sqft: null,
    sourceName: row.sourceName,
    image: row.image,
    origin: row.feed === "surplus" ? "GSA Auctions lot (live feed)" : row.feed === "clearance" ? `${row.sourceName} deal feed` : `Found on ${row.sourceName} by the sweep`,
    extra: {
      ref: row.ref,
      where: row.where,
      ends: row.ends,
      endsLabel: row.endsLabel,
      bidders: row.bidders,
      agency: row.agency,
      priceUnknown: row.price == null ? 1 : null,
      resaleLow: read?.resale?.low ?? null,
      resaleHigh: read?.resale?.high ?? null,
      resaleWhy: read?.resale?.why ?? null,
    },
  };
}

export function DealsScan() {
  const s = useScout();
  const res = useResales("deals-scan");
  const [band, setBand] = useState<Band>("all");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [nonce, setNonce] = useState(0);
  const [sort, setSort] = useState<LotSort>("ppd");
  const [near, setNear] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [surplus, setSurplus] = useState<FeedBox>(IDLE);
  const [clearance, setClearance] = useState<FeedBox>(IDLE);
  const [sweep, setSweep] = useState<FeedBox & { terms: string | null }>({ ...IDLE, terms: null });
  const [batch, setBatch] = useState(false);
  const [zipDraft, setZipDraft] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const seq = useRef({ surplus: 0, clearance: 0, sweep: 0 });

  const st = s.place?.state ?? null;
  const city = s.place?.city ?? null;

  // --- the three feeds -------------------------------------------------------
  const loadSurplus = useCallback(
    async (words: string) => {
      const my = ++seq.current.surplus;
      setSurplus((b) => ({ ...b, state: "loading", error: null }));
      try {
        const mine = st
          ? feed<{ lots: SurplusLot[] }>({ kind: "surplus", q: words, state: st }).catch((err: unknown) => {
              // The nationwide list still shows; this lot list was a nice-to-have.
              reportCaught(err, "deal-scout/deals-scan/surplus-state");
              return null;
            })
          : Promise.resolve(null);
        const [all, own] = await Promise.all([feed<{ lots: SurplusLot[]; total: number }>({ kind: "surplus", q: words }), mine]);
        if (my !== seq.current.surplus) return;
        const lots = mergeLots((own?.lots ?? []).map(fromSurplus), all.lots.map(fromSurplus));
        setSurplus({ state: "ready", lots, error: null, note: `${all.total.toLocaleString("en-US")} active federal lots` });
      } catch (err) {
        if (my !== seq.current.surplus) return;
        reportCaught(err, "deal-scout/deals-scan/surplus");
        setSurplus({ state: "error", lots: [], error: msg(err, "The federal surplus feed did not answer."), note: null });
      }
    },
    [st],
  );

  const loadClearance = useCallback(async (words: string) => {
    const my = ++seq.current.clearance;
    setClearance((b) => ({ ...b, state: "loading", error: null }));
    try {
      const out = await feed<{ items: ClearanceItem[]; down: string[] }>({ kind: "clearance", q: words });
      if (my !== seq.current.clearance) return;
      setClearance({ state: "ready", lots: out.items.map(fromClearance), error: null, note: out.down.length ? `${out.down.join(" and ")} did not answer` : null });
    } catch (err) {
      if (my !== seq.current.clearance) return;
      reportCaught(err, "deal-scout/deals-scan/clearance");
      setClearance({ state: "error", lots: [], error: msg(err, "The clearance feeds did not answer."), note: null });
    }
  }, []);

  const loadSweep = useCallback(
    async (words: string, kind: Band) => {
      const my = ++seq.current.sweep;
      const terms = sweepTerms(words, kind, city);
      if (!terms) {
        setSweep({ ...IDLE, terms: null });
        return;
      }
      setSweep((b) => ({ ...b, state: "loading", error: null, terms }));
      try {
        const out = await feed<{ rows: SweepRow[]; searched: number; partial: boolean }>({ kind: "sweep", app: "deals", q: terms, category: kind === "all" ? "" : kind });
        if (my !== seq.current.sweep) return;
        setSweep({
          state: "ready",
          lots: out.rows.map((r) => fromSweep(r, kind, s.sources)),
          error: null,
          note: `${out.rows.length} from ${out.searched} sites${out.partial ? " · some searches did not answer" : ""}`,
          terms,
        });
      } catch (err) {
        if (my !== seq.current.sweep) return;
        reportCaught(err, "deal-scout/deals-scan/sweep");
        setSweep({ state: "error", lots: [], error: msg(err, "The sweep did not answer."), note: null, terms });
      }
    },
    [city, s.sources],
  );

  useEffect(() => void loadSurplus(q), [loadSurplus, q, nonce]);
  useEffect(() => void loadClearance(q), [loadClearance, q, nonce]);
  useEffect(() => void loadSweep(q, band), [loadSweep, q, band, nonce]);

  // --- rows ------------------------------------------------------------------
  const surplusShown = useMemo(() => (near && st ? surplus.lots.filter((l) => l.state === st) : surplus.lots), [near, st, surplus.lots]);
  const all = useMemo(() => mergeLots(surplusShown, sweep.lots, clearance.lots), [surplusShown, sweep.lots, clearance.lots]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of all) c[l.category] = (c[l.category] ?? 0) + 1;
    return c;
  }, [all]);
  const rows: Row[] = useMemo(() => {
    const visible = band === "all" ? all : all.filter((l) => l.category === band);
    return sortLots(
      visible.map((l) => {
        const read = res.reads[resaleKey(l.title)];
        const resale = resaleOf(read);
        const flip = lotFlip(l, resale);
        return { ...l, read, resale, flip, profit: flip?.profit ?? null, profitPerDay: flip?.profitPerDay ?? null };
      }),
      sort,
    );
  }, [all, band, res.reads, sort]);
  const selected = rows.find((r) => r.key === sel) ?? rows[0] ?? null;

  const details = (r: ScanLot) => [r.sourceName, r.agency, r.where, r.snippet].filter(Boolean).join(" · ").slice(0, 600);
  const estimate = useCallback((r: ScanLot) => res.estimate(r.title, details(r)), [res]);

  /** Estimate the first few lots that have a price and no read yet, one at a time. */
  const toEstimate = rows.filter((r) => r.price != null && !r.read).slice(0, 5);
  const estimateTop = async () => {
    if (!toEstimate.length) return;
    setBatch(true);
    let got = 0;
    for (const r of toEstimate) {
      const read = await estimate(r);
      if (read?.resale) got++;
    }
    setBatch(false);
    s.say(got ? `${got} of ${toEstimate.length} lots priced — they are on the field now.` : "No estimate came back. Each lot keeps its sold-listing links to check by hand.", { tone: got ? "ok" : "warn" });
  };

  // --- actions ---------------------------------------------------------------
  const bandDef = band === "all" ? null : dealCategoryById(band);
  const watch = () => {
    const spec = { app: "deals" as const, label: `${bandDef?.label ?? "Every kind"}${q ? ` · “${q}”` : ""}${s.zip ? ` near ${s.zip}` : ""}`, zip: s.zip, q, category: band === "all" ? "" : band };
    if (saveSearch(s.board, spec).existed) {
      s.say("You are already watching this search.", { action: { label: "Open Watching", run: () => s.go("watchlist") } });
      return;
    }
    const undo = s.change((b) => saveSearch(b, spec).board);
    s.say(`Watching ${spec.label} — new lots are counted on Watching.`, { action: { label: "Undo", run: undo } });
  };

  const scan = (e?: React.FormEvent) => {
    e?.preventDefault();
    const words = typed.trim();
    if (words === q) setNonce((n) => n + 1);
    else setQ(words);
  };

  const pickBand = (b: Band) => {
    setBand(b);
    setSel(null);
  };

  const loading = surplus.state === "loading" || clearance.state === "loading" || sweep.state === "loading";

  return (
    <div className="dsc">
      <div className="dsc-main">
        {/* 01 — kind of deal */}
        <section className="dsc-band glass brk" aria-label="Kind of deal">
          <div className="phead">
            <h2>
              <i>01</i>Kind of deal
            </h2>
            <span className="mono">{DEAL_CATEGORIES.length} kinds</span>
          </div>
          <form className="dsc-search" onSubmit={scan} role="search">
            <label className="k" htmlFor="dsc-q">
              What are you looking for
            </label>
            <div className="dsc-qrow">
              <div className="field">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <circle cx="7" cy="7" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  <path d="M11 11l4 4" stroke="currentColor" strokeWidth="1.2" />
                </svg>
                <input id="dsc-q" ref={searchRef} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="tractor trailer, generator…" autoComplete="off" enterKeyHint="search" />
              </div>
              <button type="submit" className="go" aria-busy={loading || undefined}>
                {loading ? "Scanning" : "Scan"}
              </button>
            </div>
          </form>
          <ul className="dsc-bands" role="group" aria-label="Show lots of this kind" data-component="toggle-group">
            <li>
              <button type="button" aria-pressed={band === "all"} onClick={() => pickBand("all")}>
                <span className="nm">All kinds</span>
                <span className="ct">{all.length}</span>
                <span className="sub">{s.zip ? `Every lot for ${s.zip}, ranked` : "Every lot, ranked"}</span>
              </button>
            </li>
            {DEAL_CATEGORIES.map((c) => (
              <li key={c.id}>
                <button type="button" aria-pressed={band === c.id} onClick={() => pickBand(c.id)}>
                  <span className="nm">{c.label}</span>
                  <span className="ct">{counts[c.id] ?? 0}</span>
                  <span className="sub">
                    <span>
                      {usd(c.entry[0])} – {usd(c.entry[1])}
                    </span>
                    <span>
                      {c.upside[0]}–{c.upside[1]}×
                    </span>
                    <span className="dsc-pips" aria-label={`risk ${c.risk} of 5`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <i key={n} className={n <= c.risk ? "on" : undefined} />
                      ))}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="dsc-what" aria-live="polite">
            {bandDef?.what ??
              "Every kind at once — free stuff, government surplus, equipment, vehicles, liquidation, estate, storage, marketplace and clearance — ranked by the money each lot leaves you once its resale is known."}
          </p>
          <div className="dsc-ctl">
            <DealsScanMenu
              up
              label={
                <>
                  <span className="mono">Rank by </span>
                  {LOT_SORTS.find((x) => x.id === sort)?.label}
                </>
              }
              items={LOT_SORTS.map((x) => ({ kind: "radio" as const, id: x.id, label: x.label, hint: x.hint, checked: x.id === sort, onSelect: () => setSort(x.id) }))}
            />
            {st ? (
              <div className="dsc-near" role="group" aria-label="Which surplus lots" data-component="toggle-group">
                <button type="button" aria-pressed={!near} onClick={() => setNear(false)}>
                  Everywhere
                </button>
                <button type="button" aria-pressed={near} onClick={() => setNear(true)}>
                  In {st} · {surplus.lots.filter((l) => l.state === st).length}
                </button>
              </div>
            ) : (
              <form
                className="dsc-zip"
                onSubmit={(e) => {
                  e.preventDefault();
                  void s.setZip(zipDraft);
                }}
              >
                <label className="k" htmlFor="dsc-zip">
                  Your zip — fills every source link
                </label>
                <div className="dsc-qrow">
                  <input id="dsc-zip" inputMode="numeric" maxLength={10} value={zipDraft} onChange={(e) => setZipDraft(e.target.value)} placeholder="44105" />
                  <button type="submit" className="btn">
                    {s.placeState === "loading" ? "Finding…" : "Set"}
                  </button>
                </div>
                {s.placeError && <p className="dsc-err">{s.placeError}</p>}
              </form>
            )}
            <button type="button" className="btn" onClick={watch}>
              Watch this search
            </button>
          </div>
        </section>

        <DealsScanField
          rows={rows}
          sel={selected?.key ?? null}
          onSelect={setSel}
          nonce={nonce}
          loading={loading}
          canEstimate={toEstimate.length}
          batch={batch}
          onEstimateTop={() => void estimateTop()}
          onRescan={() => scan()}
        />

        <DealsScanFeed
          rows={rows}
          sel={selected?.key ?? null}
          onSelect={setSel}
          onOpen={(r) => s.openDraft(draftOf(r))}
          title={bandDef?.label ?? "All kinds"}
          feeds={{ surplus, clearance, sweep }}
          onRetry={{ surplus: () => void loadSurplus(q), clearance: () => void loadClearance(q), sweep: () => void loadSweep(q, band) }}
          sweepTerms={sweep.terms}
          onSearch={() => searchRef.current?.focus()}
          onWatch={watch}
          near={near && !!st}
          onEverywhere={() => setNear(false)}
        />

        <DealsScanRead
          key={selected?.key ?? "none"}
          row={selected}
          res={res}
          onEstimate={(r) => void estimate(r)}
          onOpen={(r) => s.openDraft(draftOf(r))}
          onSave={(r) => s.saveDeal(draftOf(r))}
          loading={loading}
        />
      </div>

      <DealsScanSources band={band} q={q} />
    </div>
  );
}
