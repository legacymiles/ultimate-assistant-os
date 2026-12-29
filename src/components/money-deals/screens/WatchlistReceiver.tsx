"use client";

// The tuned channel: what the watch is, what its last check brought back
// (new rows lit), and what to do with them.

import type { SavedSearch } from "@/lib/money-deals/board";
import { usd } from "@/lib/money-deals/math";
import type { SweepRow } from "@/lib/money-deals/sweep";
import { agoText, categoryLabel, rowKey, sweepTerms } from "@/lib/money-deals/watch";
import { useScout } from "../scout";
import type { WatchCacheEntry } from "./WatchlistCache";

export function WatchlistReceiver({
  w,
  entry,
  now,
  checking,
  error,
  onCheck,
  onSeen,
  onDelete,
}: {
  w: SavedSearch;
  entry: WatchCacheEntry | undefined;
  now: number;
  checking: boolean;
  error: string | null;
  onCheck: () => void;
  onSeen: () => void;
  onDelete: () => void;
}) {
  const s = useScout();
  const fresh = new Set(entry?.fresh ?? []);
  const rows = [...(entry?.rows ?? [])].sort((a, b) => Number(fresh.has(rowKey(b))) - Number(fresh.has(rowKey(a))));

  const save = (r: SweepRow) => {
    if (r.price == null) return;
    s.saveDeal({
      kind: w.app === "property" ? "property" : "thing",
      title: r.title,
      category: w.category || (w.app === "property" ? "motivated-seller" : "marketplace"),
      url: r.url,
      address: null,
      zip: w.zip,
      price: r.price,
      value: null,
      valueSource: null,
      rent: null,
      beds: null,
      baths: null,
      sqft: null,
      sourceName: r.sourceName,
      image: null,
      note: `Found by the watch "${w.label}".`,
    });
  };

  const openSearch = async () => {
    if (w.zip && w.zip !== s.zip) await s.setZip(w.zip);
    s.go(w.app);
  };

  return (
    <div className="wl-rbody">
      <div className="wl-rtop">
        <span className={`mono${w.newCount ? " wl-hot" : ""}`}>{w.newCount ? `${w.newCount} NEW SINCE YOUR LAST LOOK` : "NOTHING NEW"}</span>
        <span className="mono">Checked {agoText(w.checkedAt, now)}</span>
      </div>
      <h3>
        {w.label}
        <small>
          {w.app === "property" ? "Property" : "Deals"} · {categoryLabel(w.app, w.category)}
        </small>
      </h3>
      <div className="wl-facts">
        <div>
          <span className="mono">Zip</span>
          <b className="num">{w.zip ?? "Any"}</b>
        </div>
        <div>
          <span className="mono">Look for</span>
          <b title={w.q || "Anything"}>{w.q || "Anything"}</b>
        </div>
        <div>
          <span className="mono">Seen</span>
          <b className="num">{w.seen.length}</b>
        </div>
      </div>
      <p className="wl-note">
        Searches <q>{sweepTerms(w)}</q> across the {w.app === "property" ? "property" : "deal"} sources
        {entry ? ` (${entry.searched} sites${entry.partial ? ", some did not answer" : ""})` : ""}.
      </p>

      {error && (
        <div className="wl-errbox" role="alert">
          <p>{error}</p>
          <button type="button" className="btn" onClick={onCheck} disabled={checking}>
            Try again
          </button>
        </div>
      )}

      {!entry ? (
        <div className="wl-empty small">
          <p>{w.checkedAt ? "This device has not checked it yet — the listings show after a check." : "Not checked yet."}</p>
          <button type="button" className="btn primary" onClick={onCheck} disabled={checking}>
            {checking ? "Checking…" : "Check now"}
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="wl-empty small">
          <p>The last check found no listings for these words. Try fewer or plainer words, or open the search.</p>
        </div>
      ) : (
        <ul className="wl-found">
          {rows.map((r) => {
            const isNew = fresh.has(rowKey(r));
            return (
              <li key={r.url} className={isNew ? undefined : "seen"}>
                <b>{r.title}</b>
                <span className="p num">{r.price != null ? usd(r.price) : "—"}</span>
                <span>
                  {r.sourceName}
                  {r.dates[0] ? ` · ${r.dates[0]}` : ""}
                </span>
                <span className="nb">{isNew ? "NEW" : "SEEN"}</span>
                <span className="wl-links">
                  <a href={r.url} target="_blank" rel="noopener noreferrer">
                    Open the listing ↗
                  </a>
                  {r.price != null && (
                    <button type="button" onClick={() => save(r)}>
                      Save to pipeline
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="wl-acts">
        <button type="button" className="btn primary" onClick={onCheck} disabled={checking} aria-busy={checking}>
          {checking ? "Checking…" : "Check now"}
        </button>
        <button type="button" className="btn" onClick={onSeen} disabled={!w.newCount && !fresh.size}>
          Mark all seen
        </button>
        <button type="button" className="btn" onClick={openSearch}>
          Open the search
        </button>
        <button type="button" className="btn" onClick={onDelete}>
          Stop watching
        </button>
      </div>
    </div>
  );
}
