"use client";

// 04 — the read-out for the locked lot: what it costs, what it resells for
// (an AI estimate, always labelled with its range, or a sold price typed by
// the owner), the flip numbers once both are known, and the way out to the
// flip sheet, the pipeline and the listing itself.

import { useState } from "react";
import { dealCategoryById } from "@/lib/money-deals/categories";
import { roiText } from "@/lib/money-deals/flipSheet";
import { usd } from "@/lib/money-deals/math";
import { soldChecks } from "@/lib/money-deals/resale";
import { whenText } from "@/lib/money-deals/spreadLots";
import { parseAmount } from "@/lib/money-deals/flipSheet";
import type { Row } from "./DealsScan";
import { Digits } from "./DealFlipDigits";
import type { useResales } from "./DealsScanResale";

const FEED_TAG = { surplus: "Live lot", clearance: "Deal feed", sweep: "Sweep result" } as const;

export function DealsScanRead({
  row,
  res,
  onEstimate,
  onOpen,
  onSave,
  loading,
}: {
  row: Row | null;
  res: ReturnType<typeof useResales>;
  onEstimate: (r: Row) => void;
  onOpen: (r: Row) => void;
  onSave: (r: Row) => void;
  loading: boolean;
}) {
  const [typed, setTyped] = useState("");
  const [typedErr, setTypedErr] = useState<string | null>(null);

  if (!row) {
    return (
      <aside className="dsc-read glass brk" aria-label="Selected lot">
        <div className="phead">
          <h2>
            <i>04</i>Lot read-out
          </h2>
        </div>
        <div className="dsc-rd">
          <p className="dsc-waiting">{loading ? "Waiting for the first lot…" : "Pick a lot in the feed and its numbers show here."}</p>
        </div>
      </aside>
    );
  }

  const cat = dealCategoryById(row.category)?.label ?? row.category;
  const m = row.flip;
  const read = row.read;
  const pending = res.isPending(row.title);
  const err = res.errorOf(row.title);
  const checks = read?.checks?.length ? read.checks : soldChecks(row.title);

  const applyTyped = (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseAmount(typed);
    if (!n || n <= 0) {
      setTypedErr("Type the sold price as a number, like 4500.");
      return;
    }
    setTypedErr(null);
    res.setTyped(row.title, n);
    setTyped("");
  };

  return (
    <aside className="dsc-read glass brk" aria-label="Selected lot" aria-live="polite">
      <div className="phead">
        <h2>
          <i>04</i>Lot read-out
        </h2>
        <span className="mono dsc-amber">Locked</span>
      </div>
      <div className="dsc-rd">
        <div className="kind">
          <span>
            {cat} · {row.sourceName}
          </span>
          <em>{FEED_TAG[row.feed]}</em>
        </div>
        <h3>
          {row.title}
          <small>
            {[row.feed === "surplus" ? `Lot ${row.ref.replace(/^GSA /, "")}` : null, row.where, row.ends ? `${row.endsLabel === "posted" ? "posted" : row.endsLabel === "ends" ? "ends" : "dated"} ${whenText(row)}` : null, row.bidders != null ? `${row.bidders} bidder${row.bidders === 1 ? "" : "s"}` : null]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </h3>

        {m ? (
          <>
            <div className="dsc-big">
              <div>
                <span className="mono">Profit · local cash sale</span>
                <Digits value={usd(m.profit)} />
              </div>
              <div className={`g${m.grade === "A" ? "" : " notA"}`}>
                <span className="mono">Grade</span>
                <b>{m.grade}</b>
              </div>
            </div>
            <ul className="dsc-eqn">
              <li>
                <span>{read?.typed ? "Sold price you found" : "Sells around (AI estimate)"}</span>
                <span className="num">{usd(row.resale ?? 0)}</span>
              </li>
              <li>
                <span>{row.feed === "surplus" ? "High bid" : "Price"}</span>
                <span className="num">− {row.price === 0 ? "$0" : usd(row.price ?? 0)}</span>
              </li>
              <li className="tot">
                <span>Profit, before premium, tax and transport</span>
                <span className="num">{usd(m.profit)}</span>
              </li>
            </ul>
            <div className="dsc-facts">
              <div>
                <span className="mono">ROI</span>
                <b className="num">{roiText(m.roiPct)}</b>
              </div>
              <div>
                <span className="mono">Per day</span>
                <b className="num">{usd(m.profitPerDay)}</b>
              </div>
              <div>
                <span className="mono">Max bid</span>
                <b className="num">{usd(m.maxBid)}</b>
              </div>
            </div>
          </>
        ) : (
          <div className="dsc-big dsc-big-empty">
            <div>
              <span className="mono">{row.feed === "surplus" ? "High bid" : "Price"}</span>
              <b className="num">{row.price == null ? (row.feed === "surplus" ? "No bids yet" : "not stated") : row.price === 0 ? "Free" : usd(row.price)}</b>
            </div>
            <div className="g notA">
              <span className="mono">Grade</span>
              <b>·</b>
            </div>
          </div>
        )}

        <div className="dsc-resale">
          <div className="dsc-resale-h">
            <span className="mono">What it resells for</span>
            {read?.resale && <span className="mono dsc-amber">AI estimate</span>}
          </div>
          {read?.resale ? (
            <p>
              <b className="num">
                {usd(read.resale.low)} – {usd(read.resale.high)}
              </b>{" "}
              typical {usd(read.resale.typical)}. {read.resale.why}
            </p>
          ) : read?.why ? (
            <p>{read.why}</p>
          ) : (
            <p>Not known yet. An estimate is an AI read of the item — check it against sold listings before you bid.</p>
          )}
          {read?.typed && (
            <p>
              Using the sold price you found: <b className="num">{usd(read.typed)}</b>{" "}
              <button type="button" className="dsc-link" onClick={() => res.setTyped(row.title, null)}>
                clear it
              </button>
            </p>
          )}
          {err && (
            <p className="dsc-err" role="alert">
              {err}{" "}
              <button type="button" className="dsc-link" onClick={() => onEstimate(row)}>
                Try again
              </button>
            </p>
          )}
          {!read?.resale && (
            <button type="button" className="btn" onClick={() => onEstimate(row)} disabled={pending} aria-busy={pending || undefined}>
              {pending ? "Estimating…" : read ? "Ask for an estimate again" : "Estimate resale"}
            </button>
          )}
          <form className="dsc-typed" onSubmit={applyTyped}>
            <label className="k" htmlFor="dsc-typed">
              Sold price you found
            </label>
            <div className="dsc-qrow">
              <span className="dsc-dollar" aria-hidden="true">
                $
              </span>
              <input
                id="dsc-typed"
                inputMode="decimal"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="from a sold listing"
                aria-invalid={typedErr ? true : undefined}
                aria-describedby={typedErr ? "dsc-typed-err" : undefined}
              />
              <button type="submit" className="btn">
                Use
              </button>
            </div>
            {typedErr && (
              <p id="dsc-typed-err" className="dsc-err">
                {typedErr}
              </p>
            )}
          </form>
          <ul className="dsc-checks" aria-label="Check sold prices">
            {checks.map((c) => (
              <li key={c.url}>
                <a href={c.url} target="_blank" rel="noopener noreferrer">
                  {c.name} ↗
                </a>
              </li>
            ))}
          </ul>
        </div>

        {row.snippet && <p className="dsc-note">{row.snippet}</p>}
        {row.price == null && (
          <p className="dsc-note">
            {row.feed === "surplus"
              ? "Nobody has bid yet, so there is no price to judge. Open the flip sheet and type the bid you would place — it shows the profit and the most to bid."
              : "The listing did not state a price in what the feed sent — open it to see the asking price."}
          </p>
        )}

        <div className="dsc-acts">
          <button type="button" className="btn primary" onClick={() => onOpen(row)}>
            Open the flip sheet
          </button>
          <div className="two">
            <button type="button" className="btn" onClick={() => onSave(row)}>
              Add to my pipeline
            </button>
            <a className="btn" href={row.url} target="_blank" rel="noopener noreferrer">
              Open on {row.sourceName}
            </a>
          </div>
        </div>
      </div>
    </aside>
  );
}
