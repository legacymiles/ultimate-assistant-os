"use client";

// The value altimeter (the screen's standout): asking price, the 70% max
// offer, the all-in after rehab and the after-repair value stand on one dollar
// scale, so "does it pass?" is a height you can see. Every calculator input
// moves the markers.

import {
  altScale,
  tickLabel,
  type CalcInputs,
} from "@/lib/money-deals/dossier";
import { maxOffer70, usd } from "@/lib/money-deals/math";

const at = (n: number, top: number) =>
  `calc(10px + (100% - 20px) * ${Math.min(1, Math.max(0, top > 0 ? n / top : 0)).toFixed(4)})`;

export function DealDossierAltimeter({ v }: { v: CalcInputs }) {
  const allIn = v.price + v.repairs;
  const mx = maxOffer70(v.arv, v.repairs, v.rule);
  const { top, ticks } = altScale([v.arv, allIn, mx, v.price]);
  const lo = Math.min(allIn, v.arv);
  const hi = Math.max(allIn, v.arv);
  const gap = v.arv - allIn;
  const head = mx - v.price;
  const noArv = v.arv <= 0;

  return (
    <section
      className="dos-alt glass brk"
      aria-label="Value altimeter"
      data-standout="value-altimeter"
    >
      <div className="phead">
        <h2>
          <i>02</i>Value
        </h2>
        <span className="mono">$ scale</span>
      </div>
      <div className="dos-col">
        <div className="dos-scale" />
        {ticks.map((k) => (
          <div key={k} className="dos-tick" style={{ bottom: at(k, top) }}>
            <span>{tickLabel(k)}</span>
          </div>
        ))}
        {!noArv && (
          <>
            <div
              className="dos-band rep"
              style={{
                bottom: at(v.price, top),
                height: `calc((100% - 20px) * ${Math.max(0, (allIn - v.price) / top).toFixed(4)})`,
              }}
            />
            <div
              className={`dos-band eq${allIn > v.arv ? " neg" : ""}`}
              style={{
                bottom: at(lo, top),
                height: `calc((100% - 20px) * ${Math.max(0, (hi - lo) / top).toFixed(4)})`,
              }}
            />
            <div className="dos-mk r" style={{ bottom: at(v.arv, top) }}>
              <span className="lb">
                <span className="mono">After-repair value</span>
                <b className="num">{usd(v.arv)}</b>
              </span>
            </div>
            <div className="dos-mk r max" style={{ bottom: at(mx, top) }}>
              <span className="lb">
                <span className="mono">{v.rule}% max offer</span>
                <b className="num">{usd(mx)}</b>
              </span>
            </div>
          </>
        )}
        {v.repairs > 0 && (allIn - v.price) / top > 0.07 && (
          <div className="dos-mk l" style={{ bottom: at(allIn, top) }}>
            <span className="lb">
              <span className="mono">All-in after rehab</span>
              <b className="num">{usd(allIn)}</b>
            </span>
          </div>
        )}
        <div className="dos-mk l ask" style={{ bottom: at(v.price, top) }}>
          <span className="lb">
            <span className="mono">Asking</span>
            <b className="num">{v.price ? usd(v.price) : "—"}</b>
          </span>
        </div>
        {!noArv && (
          <div
            className={`dos-gap${gap < 0 ? " neg" : ""}`}
            style={{ bottom: `calc(${at((lo + hi) / 2, top)} - 20px)` }}
          >
            <b className="num">{gap >= 0 ? usd(gap) : `−${usd(-gap)}`}</b>
            {gap >= 0
              ? "equity once the rehab is done"
              : "under water after the rehab"}
          </div>
        )}
      </div>
      <div
        className={`dos-foot${head < 0 || noArv ? " fail" : ""}`}
        aria-live="polite"
      >
        {noArv ? (
          <>
            <b>No after-repair value yet.</b> Type it in the offer math (from 3+
            recent sold comps) and the scale fills in.
          </>
        ) : head >= 0 ? (
          <>
            <b>
              Passes the {v.rule}% rule by {usd(head)}.
            </b>{" "}
            Asking sits under the most you should pay.
          </>
        ) : (
          <>
            <b>
              Over the {v.rule}% max by {usd(-head)}.
            </b>{" "}
            Offer {usd(mx)} or less, or price the rehab again.
          </>
        )}
      </div>
    </section>
  );
}
