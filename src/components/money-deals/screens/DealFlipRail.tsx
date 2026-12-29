"use client";

// The cost rail, the flip sheet's standout: the sale price measured out into
// bid, premium (+ tax), transport (+ repairs), the channel's fees and the cyan
// profit left over, on a ruler, with the "sells ~" mark.

import { useEffect, useRef, useState } from "react";
import { costRail, railTicks, type FlipNumbers, type RailSeg } from "@/lib/money-deals/flipSheet";
import { usd, type SellChannel } from "@/lib/money-deals/math";

export function DealFlipRail({ n, channel }: { n: FlipNumbers; channel: SellChannel }) {
  const bar = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const rail = costRail(n, channel);
  const ticks = railTicks(rail.total);
  const known = n.resale > 0;
  const label = (s: RailSeg): string =>
    s.id === "fees" ? `${channel.label} fees` : s.id === "premium" ? `${n.premiumPct}% premium${n.taxPct ? ` + ${n.taxPct}% tax` : ""}` : s.label;

  return (
    <>
      <div className="dfl-railwrap">
        <div className="dfl-bar" ref={bar} role="img" aria-label={rail.segs.map((s) => `${label(s)} ${usd(s.value)}`).join(", ") + (known ? `; sells around ${usd(n.resale)}` : "")}>
          {rail.segs.map((s) => (
            <div key={s.id} className={`dfl-seg ${s.id}${(width * s.pct) / 100 < 68 ? " hide-t" : ""}`} style={{ width: `${s.pct}%` }}>
              <em>{s.label.toUpperCase()}</em>
              <span className="num">{usd(s.value)}</span>
            </div>
          ))}
          {known && (
            <div className="dfl-mark" style={{ left: `${rail.resaleAt}%` }}>
              <span>SELLS ~{usd(n.resale)}</span>
            </div>
          )}
        </div>
        <div className="dfl-ruler" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t.at}>
              <i className={t.major ? "maj" : undefined} style={{ left: `${t.at}%` }} />
              {t.label && <b style={{ left: `${t.at}%` }}>{t.label}</b>}
            </span>
          ))}
        </div>
      </div>
      <ul className="dfl-legend">
        {rail.segs.map((s) => (
          <li key={s.id}>
            <i className={`sw ${s.id}`} />
            {label(s)} <b className="num">{s.id === "profit" ? (known ? usd(rail.profit) : "—") : usd(s.value)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}
