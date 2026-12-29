"use client";

// The scan table: the zip seen from altitude. Contour lines are seeded by the
// zip (decoration); range rings are real miles from the zip's centre; the
// brackets are the owner's saved deals at their real latitude and longitude.
// The cash dial decides which brackets stay solid (in reach) and which go to
// dashed silver (needs more cash) — the reach lock.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Deal } from "@/lib/money-deals/board";
import { categoryById } from "@/lib/money-deals/categories";
import type { ZipPlace } from "@/lib/money-deals/feeds";
import { usd } from "@/lib/money-deals/math";
import {
  contourPaths,
  milesLabel,
  plotPoint,
  scanRadius,
} from "@/lib/money-deals/scan";
import { PropertyScanCount } from "./PropertyScanCount";

export interface ScanTarget {
  deal: Deal & { lat: number; lng: number };
  pct: number;
  inReach: boolean;
}

export function PropertyScanMap({
  place,
  targets,
  waiting,
  onOpen,
  onAnalyze,
}: {
  place: ZipPlace;
  targets: ScanTarget[];
  /** Saved deals in this zip that have no map point yet. */
  waiting: number;
  onOpen: (id: string) => void;
  onAnalyze: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [aspect, setAspect] = useState(1000 / 700);
  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width > 0 && height > 0) setAspect(width / height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const contours = useMemo(() => contourPaths(place.zip), [place.zip]);
  const center = { lat: place.lat, lng: place.lng };
  const radius = scanRadius(
    center,
    targets.map((t) => t.deal),
  );
  const rings = [radius / 3, (radius * 2) / 3, radius].map(
    (m) => Math.round(m * 100) / 100,
  );

  return (
    <div
      className="psc-stage"
      ref={stage}
      key={place.zip}
      data-standout="reach-lock"
    >
      <svg
        className="psc-topo"
        viewBox="0 0 1000 700"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {contours.map((c, i) => (
          <path key={i} className={c.index ? "c idx" : "c"} d={c.d} />
        ))}
      </svg>
      {rings.map((m, i) => (
        <div
          key={i}
          className="psc-ring"
          style={{ width: `${(m / radius) * 94}%` }}
          aria-hidden="true"
        >
          <span>{milesLabel(m)}</span>
        </div>
      ))}
      <div className="psc-cross v" aria-hidden="true" />
      <div className="psc-cross h" aria-hidden="true" />
      <div className="psc-sweep" aria-hidden="true" />
      <span className="psc-ticks" style={{ left: 10, top: 10 }}>
        {Math.abs(place.lat).toFixed(4)} {place.lat >= 0 ? "N" : "S"} ·{" "}
        {Math.abs(place.lng).toFixed(4)} {place.lng >= 0 ? "E" : "W"}
      </span>
      <span className="psc-ticks" style={{ left: 10, top: 28 }}>
        ZIP {place.zip} CENTRE
      </span>
      <div className="psc-north" aria-hidden="true">
        <svg width="14" height="18" viewBox="0 0 14 18">
          <path
            d="M7 0 L13 17 L7 13 L1 17 Z"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1"
          />
          <path d="M7 0 L7 13 L1 17 Z" fill="var(--ink)" />
        </svg>
        <span>N</span>
      </div>

      {targets.map((t, i) => {
        const p = plotPoint(center, t.deal, radius, aspect);
        const cat = categoryById(t.deal.category);
        const label = t.deal.address ?? t.deal.title;
        return (
          <button
            key={t.deal.id}
            type="button"
            className={`psc-tgt${p.x > 62 ? " flip" : ""}${t.inReach ? "" : " far"}`}
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              animationDelay: `${(0.9 + i * 0.28).toFixed(2)}s`,
            }}
            aria-label={`${cat?.badge ?? "Deal"}, ${label}, ${t.pct ? `${t.pct}% below market` : "no value yet"}, ${usd(t.deal.price)}${t.inReach ? ", in reach" : ", needs more cash"}. Open the dossier.`}
            onClick={() => onOpen(t.deal.id)}
          >
            <span className="b" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="dot" aria-hidden="true" />
            <span className="tag" aria-hidden="true">
              <span className="pct">
                {t.pct ? (
                  <PropertyScanCount to={t.pct} delay={1100 + i * 280} />
                ) : (
                  "—"
                )}
                <small>{t.pct ? "% below" : "no value yet"}</small>
              </span>
              <span className="kind">{cat?.badge ?? "SAVED"}</span>
              <span className="addr">
                {label} · {t.deal.price ? usd(t.deal.price) : "no price"}
              </span>
            </span>
          </button>
        );
      })}

      {targets.length === 0 && (
        <div className="psc-empty glass">
          <span className="mono">Nothing locked on {place.zip} yet</span>
          <p>
            Read a listing or save a found row — it locks onto the scan table.
          </p>
          {waiting > 0 && (
            <p className="psc-muted">
              {waiting} saved deal{waiting === 1 ? " is" : "s are"} waiting for
              a map point — reading the listing finds the address.
            </p>
          )}
          <button type="button" className="btn primary" onClick={onAnalyze}>
            Read a listing
          </button>
        </div>
      )}
      <div className="psc-legend" aria-hidden="true">
        <span>
          <i className="sw" />
          In reach
        </span>
        <span>
          <i className="sw2" />
          Needs more cash
        </span>
        <span>
          <i className="sw3" />
          {milesLabel(radius)} radius
        </span>
      </div>
      {targets.length > 0 && waiting > 0 && (
        <span className="psc-waiting mono">
          {waiting} more saved · no map point yet
        </span>
      )}
    </div>
  );
}
