"use client";

// 03 — the lot feed: one ledger over the three live feeds, with each feed's
// own state (loading, how many, or what broke + Try again) in the header.

import { useState } from "react";
import { usd } from "@/lib/money-deals/math";
import { whenText } from "@/lib/money-deals/spreadLots";
import type { FeedBox, Row } from "./DealsScan";

type FeedId = "surplus" | "clearance" | "sweep";
const FEED_NAME: Record<FeedId, string> = { surplus: "GSA surplus", clearance: "Clearance", sweep: "Sweep" };

function FeedChip({ id, box, onRetry }: { id: FeedId; box: FeedBox; onRetry: () => void }) {
  if (box.state === "idle") return null;
  if (box.state === "loading")
    return (
      <span className="dsc-chip live" aria-live="polite">
        {FEED_NAME[id]} · reading…
      </span>
    );
  if (box.state === "error")
    return (
      <span className="dsc-chip err" role="alert">
        {FEED_NAME[id]}: {box.error}
        <button type="button" className="dsc-link" onClick={onRetry}>
          Try again
        </button>
      </span>
    );
  return (
    <span className="dsc-chip" title={box.note ?? undefined}>
      {FEED_NAME[id]} · {box.lots.length}
      {box.note ? ` · ${box.note}` : ""}
    </span>
  );
}

export function DealsScanFeed({
  rows,
  sel,
  onSelect,
  onOpen,
  title,
  feeds,
  onRetry,
  sweepTerms,
  onSearch,
  onWatch,
  near,
  onEverywhere,
}: {
  rows: Row[];
  sel: string | null;
  onSelect: (key: string) => void;
  onOpen: (r: Row) => void;
  title: string;
  feeds: Record<FeedId, FeedBox>;
  onRetry: Record<FeedId, () => void>;
  sweepTerms: string | null;
  onSearch: () => void;
  onWatch: () => void;
  near: boolean;
  onEverywhere: () => void;
}) {
  const loading = Object.values(feeds).some((f) => f.state === "loading");
  const [limit, setLimit] = useState(25);
  const shown = rows.slice(0, limit);
  const now = new Date();
  return (
    <section className="dsc-feed glass brk" aria-label="Live lot feed">
      <div className="phead">
        <h2>
          <i>03</i>Lot feed · {title}
        </h2>
        <span className="mono">{rows.length} lots</span>
      </div>
      <div className="dsc-chips">
        {(Object.keys(feeds) as FeedId[]).map((id) => (
          <FeedChip key={id} id={id} box={feeds[id]} onRetry={onRetry[id]} />
        ))}
        {sweepTerms && feeds.sweep.state !== "idle" && <span className="dsc-chip">swept for “{sweepTerms}”</span>}
      </div>
      <div className="dsc-colh" aria-hidden="true">
        <span>Lot</span>
        <span>Item</span>
        <span>Where</span>
        <span>Ends</span>
        <span className="r">Bid / price</span>
        <span className="r">Resells ~</span>
        <span className="r">Profit</span>
        <span className="r">Grade</span>
        <span />
      </div>
      {rows.length === 0 ? (
        <div className="dsc-empty">
          {loading ? (
            <p className="live">Reading the live feeds — federal surplus can take half a minute the first time.</p>
          ) : (
            <>
              <p>
                Nothing of this kind came back{near ? " in your state" : ""}. Type what you are after and press Scan — the sweep searches every source of this kind — or open the sources
                below.
              </p>
              <div className="dsc-empty-acts">
                {near && (
                  <button type="button" className="btn" onClick={onEverywhere}>
                    Show lots everywhere
                  </button>
                )}
                <button type="button" className="btn primary" onClick={onSearch}>
                  Type what you want
                </button>
                <button type="button" className="btn" onClick={onWatch}>
                  Watch this kind
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <ol className="dsc-lots">
          {shown.map((r, n) => (
            <li key={r.key} className="dsc-row" style={{ animationDelay: `${Math.min(n, 14) * 40}ms` }}>
              <button type="button" className="dsc-lot" aria-pressed={sel === r.key} onClick={() => onSelect(r.key)}>
                <span className="id">{r.ref}</span>
                <span className="t">{r.title}</span>
                <span className="w">{r.where}</span>
                <span className="e">{whenText(r, now)}</span>
                <span className="r b2 num">{r.price == null ? (r.feed === "surplus" ? "No bids" : "—") : r.price === 0 ? "Free" : usd(r.price)}</span>
                <span className="r rs num">{r.resale ? `${usd(r.resale)}${r.read?.typed ? "" : " est."}` : "—"}</span>
                <span className="r p num">{r.flip ? `${r.flip.profit >= 0 ? "+" : ""}${usd(r.flip.profit)}` : "—"}</span>
                <span className={`gr ${r.flip?.grade ?? "none"}`}>{r.flip?.grade ?? "·"}</span>
              </button>
              <button type="button" className="dsc-open" aria-label={`Open the flip sheet for ${r.title}`} title="Open the flip sheet" onClick={() => onOpen(r)}>
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.4" />
                </svg>
              </button>
            </li>
          ))}
          {rows.length > limit && (
            <li className="dsc-more">
              <button type="button" className="btn" onClick={() => setLimit((x) => x + 25)}>
                Show {Math.min(25, rows.length - limit)} more · {rows.length - limit} left
              </button>
            </li>
          )}
        </ol>
      )}
    </section>
  );
}
