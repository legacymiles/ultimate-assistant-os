"use client";

// Found in <zip>: the listing pages the sweep brought back from the free
// sources, newest search first. Each row opens the real page or is read by the
// analyzer ("Read it") into a dossier; the preview under the list saves it.

import { useState } from "react";
import type { SweepRow } from "@/lib/money-deals/sweep";
import { usd } from "@/lib/money-deals/math";
import { shortDate } from "@/lib/money-deals/scan";

export type SweepState =
  | { status: "idle" }
  | { status: "loading"; key: string }
  | {
      status: "ready";
      key: string;
      rows: SweepRow[];
      searched: number;
      partial: boolean;
    }
  | { status: "error"; key: string; error: string };

export type ReadState =
  | { url: string; status: "reading" }
  | { url: string; status: "error"; error: string };

export function PropertyScanFound({
  zip,
  sweep,
  badgeOf,
  selected,
  onSelect,
  reading,
  onRead,
  onSave,
  onRetry,
  onSources,
}: {
  zip: string | null;
  sweep: SweepState;
  badgeOf: (row: SweepRow) => string;
  selected: string | null;
  onSelect: (url: string) => void;
  reading: ReadState | null;
  onRead: (row: SweepRow) => void;
  onSave: (row: SweepRow) => void;
  onRetry: () => void;
  onSources: () => void;
}) {
  const rows = sweep.status === "ready" ? sweep.rows : [];
  const [all, setAll] = useState(false);
  const FIRST = 12;
  const shown = all ? rows : rows.slice(0, FIRST);
  const sel = rows.find((r) => r.url === selected) ?? rows[0] ?? null;
  const busy = reading?.status === "reading";

  return (
    <aside className="psc-right glass brk" aria-label="Deals found">
      <div className="phead">
        <h2>
          <i>03</i>Found in {zip ?? "—"}
        </h2>
        <span className="mono">
          {sweep.status === "ready"
            ? `${rows.length} page${rows.length === 1 ? "" : "s"}`
            : "listing pages"}
        </span>
      </div>

      {sweep.status === "idle" && (
        <div className="psc-note">
          <p>
            Type a zip and press Find deals — every free source is searched for
            listing pages in it.
          </p>
        </div>
      )}

      {sweep.status === "loading" && (
        <div className="psc-note" aria-busy="true">
          <span className="live mono">Searching the free sources</span>
          <ul className="psc-skel" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} />
            ))}
          </ul>
        </div>
      )}

      {sweep.status === "error" && (
        <div className="psc-note psc-err" role="alert">
          <p>{sweep.error}</p>
          <div className="psc-acts">
            <button type="button" className="btn primary" onClick={onRetry}>
              Try again
            </button>
            <button type="button" className="btn" onClick={onSources}>
              Open the sources
            </button>
          </div>
        </div>
      )}

      {sweep.status === "ready" && rows.length === 0 && (
        <div className="psc-note">
          <p>
            No listing pages came back for {zip}. Most county sites only answer
            a person — open them from <b>Every source for {zip}</b> below,
            already filled in.
          </p>
          <div className="psc-acts">
            <button type="button" className="btn primary" onClick={onSources}>
              Every source for {zip}
            </button>
            <button type="button" className="btn" onClick={onRetry}>
              Search again
            </button>
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <ul
            className="psc-list"
            role="listbox"
            aria-label={`Listing pages found in ${zip}`}
          >
            {shown.map((r) => {
              const on = sel?.url === r.url;
              const readingThis = reading?.url === r.url ? reading : null;
              return (
                <li
                  key={r.url}
                  className="psc-lrow"
                  role="option"
                  aria-selected={on}
                  tabIndex={0}
                  onClick={() => onSelect(r.url)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(r.url);
                    }
                  }}
                >
                  <span className="a">{r.title}</span>
                  <span className="p num">
                    {r.price ? usd(r.price) : <small>no price</small>}
                  </span>
                  <span className="m">
                    <span className="psc-badge">{badgeOf(r)}</span>
                    <span className="src">{r.sourceName}</span>
                    {r.dates[0] && (
                      <span className="dt">{shortDate(r.dates[0])}</span>
                    )}
                  </span>
                  <span className="psc-rowacts">
                    <a
                      className="btn"
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Open ↗
                    </a>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      aria-busy={readingThis?.status === "reading"}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRead(r);
                      }}
                    >
                      {readingThis?.status === "reading"
                        ? "Reading…"
                        : "Read it"}
                    </button>
                  </span>
                  {readingThis?.status === "error" && (
                    <span className="psc-rowerr" role="alert">
                      {readingThis.error}{" "}
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        Open the listing ↗
                      </a>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {rows.length > FIRST && (
            <button
              type="button"
              className="psc-link psc-showall"
              onClick={() => setAll((x) => !x)}
              aria-expanded={all}
            >
              {all
                ? `Show the first ${FIRST}`
                : `Show all ${rows.length} pages`}
            </button>
          )}
        </>
      )}

      {sel && (
        <div className="psc-prev" aria-live="polite">
          <div className="k">
            <span className="mono">
              {badgeOf(sel)} · {sel.host}
            </span>
            {sweep.status === "ready" && sweep.partial && (
              <span className="mono psc-muted">
                some sources did not answer
              </span>
            )}
          </div>
          <h3>{sel.title}</h3>
          <div className="psc-figs">
            <div>
              <span className="mono">Price</span>
              <b className="num">{sel.price ? usd(sel.price) : "—"}</b>
            </div>
            <div>
              <span className="mono">Source</span>
              <b>{sel.sourceName}</b>
            </div>
            <div>
              <span className="mono">Dates</span>
              <b>
                {sel.dates.length
                  ? sel.dates
                      .slice(0, 2)
                      .map((d) => shortDate(d))
                      .join(", ")
                  : "—"}
              </b>
            </div>
          </div>
          {sel.snippet && <p className="psc-snip">{sel.snippet}</p>}
          <div className="psc-acts two">
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => onRead(sel)}
            >
              {reading?.url === sel.url && busy
                ? "Reading the listing…"
                : "Read it — run the numbers"}
            </button>
            <button type="button" className="btn" onClick={() => onSave(sel)}>
              Save to pipeline
            </button>
          </div>
          <p className="psc-muted">
            The price and dates are read from the search snippet. Read it pulls
            the address, value and rent from the page itself.
          </p>
        </div>
      )}
    </aside>
  );
}
