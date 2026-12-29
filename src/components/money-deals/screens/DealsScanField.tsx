"use client";

// 02 — the spread field, the flip finder's standout. Every lot whose resale is
// known is a coordinate: across = what it costs all-in, up = how many times
// over it resells. A scan line crosses the field and each lot resolves as it
// passes. Lots without a resale are never plotted.

import { useEffect, useMemo, useRef, useState } from "react";
import { usd } from "@/lib/money-deals/math";
import { GRADE_BANDS, X_TICKS, Y_GRID, Y_TICKS, compactUsd, isoProfitPath, spreadMultiple, spreadX, spreadY } from "@/lib/money-deals/spread";
import type { Row } from "./DealsScan";
import { reducedMotion } from "./DealFlipDigits";

const ISO = [
  { profit: 500, label: "+$500 profit", at: 120 },
  { profit: 2_000, label: "+$2k profit", at: 450 },
  { profit: 10_000, label: "+$10k profit", at: 20_000 },
];

export function DealsScanField({
  rows,
  sel,
  onSelect,
  nonce,
  loading,
  canEstimate,
  batch,
  onEstimateTop,
  onRescan,
}: {
  rows: Row[];
  sel: string | null;
  onSelect: (key: string) => void;
  nonce: number;
  loading: boolean;
  canEstimate: number;
  batch: boolean;
  onEstimateTop: () => void;
  onRescan: () => void;
}) {
  const pts = useMemo(
    () =>
      rows
        .filter((r) => r.flip && r.resale)
        .map((r) => {
          const cost = r.flip!.cost;
          return { r, x: spreadX(cost), y: spreadY(spreadMultiple(cost, r.resale!)), grade: r.flip!.grade, profit: r.flip!.profit, cost };
        }),
    [rows],
  );
  const gradeA = pts.filter((p) => p.grade === "A").length;

  // The scan line: on a rescan, and the first time lots arrive on the field.
  const [progress, setProgress] = useState(100);
  const had = useRef(false);
  const lastNonce = useRef(nonce);
  useEffect(() => {
    const fresh = pts.length > 0 && !had.current;
    const rescan = nonce !== lastNonce.current && pts.length > 0;
    had.current = pts.length > 0;
    lastNonce.current = nonce;
    if (!(fresh || rescan) || reducedMotion()) return;
    let raf = 0;
    const t0 = performance.now();
    setProgress(0);
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 1500);
      setProgress((1 - Math.pow(1 - p, 2)) * 100);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      setProgress(100);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pts.length, nonce]);

  const y2 = spreadY(2);
  const y15 = spreadY(1.5);
  const y125 = spreadY(1.25);

  return (
    <section className="dsc-field glass brk" aria-label="Spread field">
      <div className="phead">
        <h2>
          <i>02</i>Spread field
        </h2>
        <div className="dsc-readouts">
          <span className="mono">
            {pts.length} lot{pts.length === 1 ? "" : "s"} priced
          </span>
          <span className="mono dsc-cyan">{gradeA} grade A</span>
          <button type="button" className="btn dsc-small" onClick={onRescan}>
            {loading ? "Scanning…" : "Scan again"}
          </button>
        </div>
      </div>
      <div className="dsc-stage" data-standout="spread-field" aria-describedby="dsc-field-help">
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          {X_TICKS.map((t) => (
            <line key={t.value} className="gl" x1={t.at * 10} y1={0} x2={t.at * 10} y2={1000} />
          ))}
          {Y_GRID.map((y) => (
            <line key={y} className="gl" x1={0} y1={y * 10} x2={1000} y2={y * 10} />
          ))}
          {ISO.map((i) => (
            <path key={i.profit} className="iso" d={isoProfitPath(i.profit)} />
          ))}
        </svg>
        {X_TICKS.map((t) => (
          <span key={t.value} className="axl x" style={{ left: `${t.at}%` }} aria-hidden="true">
            {t.label}
          </span>
        ))}
        {Y_TICKS.map((t) => (
          <span key={t.value} className="axl y" style={{ top: `${t.at}%` }} aria-hidden="true">
            {t.label}
          </span>
        ))}
        <div className="gband gA" style={{ top: 0, height: `${y2}%` }} aria-hidden="true">
          <span>{GRADE_BANDS[0].label}</span>
        </div>
        <div className="gband gB" style={{ top: `${y2}%`, height: `${y15 - y2}%` }} aria-hidden="true">
          <span>{GRADE_BANDS[1].label}</span>
        </div>
        <div className="gband gC" style={{ top: `${y15}%`, height: `${y125 - y15}%` }} aria-hidden="true">
          <span>{GRADE_BANDS[2].label}</span>
        </div>
        {ISO.map((i) => (
          <span key={i.profit} className="isol" style={{ left: `${spreadX(i.at)}%`, top: `${spreadY(1 + i.profit / i.at)}%` }} aria-hidden="true">
            {i.label}
          </span>
        ))}
        {progress < 100 && <div className="scan" style={{ left: `${progress}%` }} aria-hidden="true" />}

        {pts.map((p) => (
          <button
            key={p.r.key}
            type="button"
            className={`pt${p.grade === "A" ? " a" : ""}${p.x > 78 ? " flipl" : ""}${p.x <= progress + 0.5 ? " on" : ""}`}
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            aria-pressed={sel === p.r.key}
            aria-label={`${p.r.title}: costs ${usd(p.cost)}, resells about ${usd(p.r.resale ?? 0)}, grade ${p.grade}`}
            onClick={() => onSelect(p.r.key)}
          >
            <span className="b" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="d" aria-hidden="true" />
            <span className="pl" aria-hidden="true">
              {p.profit >= 0 ? "+" : ""}
              {compactUsd(p.profit)}
            </span>
          </button>
        ))}

        {pts.length === 0 && (
          <div className="dsc-field-empty">
            <p>
              <b>No lot has a resale yet.</b>
              {rows.length
                ? " A lot lands here once its resale is known — an AI estimate (labelled) or a sold price you type."
                : loading
                  ? " The feeds are still coming in."
                  : " Nothing came back to price — type what you want and Scan."}
            </p>
            {canEstimate > 0 && (
              <button type="button" className="btn primary" onClick={onEstimateTop} disabled={batch} aria-busy={batch || undefined}>
                {batch ? "Estimating…" : `Estimate the top ${canEstimate}`}
              </button>
            )}
          </div>
        )}
      </div>
      <p id="dsc-field-help" className="mono dsc-help">
        Across: all-in cost · Up: times it resells for · dashed: same profit
        {pts.length > 0 && canEstimate > 0 && (
          <button type="button" className="dsc-link" onClick={onEstimateTop} disabled={batch}>
            {batch ? "estimating…" : `estimate ${canEstimate} more`}
          </button>
        )}
      </p>
    </section>
  );
}
