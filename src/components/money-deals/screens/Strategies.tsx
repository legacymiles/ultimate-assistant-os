"use client";

// ---------------------------------------------------------------------------
// Deal Scout › Strategies — the owner's ask: "shows which type of these
// categories is cheaper, safer and which requires more capital."
//
// All 11 property strategies on one log-dollar range chart, ranked by the
// switch (cheapest / safest / most capital / fastest / easiest). The cyan
// plumb line is the cash you have: drag it, or turn the dial, and every range
// is cut where your money stops — what fits lights up. Pick a row and its
// playbook opens (docked right on a laptop, a drawer from below on a phone).
// Every figure is PROPERTY_CATEGORIES; the order and the fit are
// rankCategories / fitsBudget / bestForBudget — nothing is typed here.
// ---------------------------------------------------------------------------

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { bestForBudget, fitsBudget, PROPERTY_CATEGORIES, rankCategories, RANKINGS, type PropertyCategoryId, type Ranking } from "@/lib/money-deals/categories";
import { axisPct, axisValue, kUsd, niceCash, usd0 } from "@/lib/money-deals/strategiesScale";
import { useScout } from "../scout";
import { StrategiesDial } from "./StrategiesDial";
import { StrategiesPlaybook } from "./StrategiesPlaybook";
import { useSizeClass } from "./StrategiesSize";
import "./Strategies.css";

const COL_OF: Record<Ranking, "risk" | "cap" | "mo" | "skill" | null> = {
  cheapest: null,
  safest: "risk",
  "most-capital": "cap",
  fastest: "mo",
  easiest: "skill",
};

const SHORT: Record<Ranking, string> = {
  cheapest: "Cheapest",
  safest: "Safest",
  "most-capital": "Most capital",
  fastest: "Fastest",
  easiest: "Easiest",
};

const FIT_WORD = { fits: "FITS", stretch: "STRETCH", "not-yet": "NOT YET" } as const;
const TICKS = [1, 10, 100, 1_000, 10_000, 100_000];

function Pips({ n }: { n: number }) {
  return (
    <span className="st-pips" role="img" aria-label={`${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= n ? "on" : undefined} />
      ))}
    </span>
  );
}

const reduceMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Strategies() {
  const s = useScout();
  const [by, setBy] = useState<Ranking>("cheapest");
  const [cash, setCashLocal] = useState<number>(() => s.cash);
  const [sel, setSel] = useState<PropertyCategoryId>(() => bestForBudget(s.cash).pick.id);
  const [drawer, setDrawer] = useState(false);
  const { ref: sceneRef, size } = useSizeClass<HTMLDivElement>();
  const bookRef = useRef<HTMLElement>(null);

  // The board's cash (synced) → the dial, when it changes elsewhere.
  const committed = useRef(s.cash);
  useEffect(() => {
    if (s.cash !== committed.current) {
      committed.current = s.cash;
      setCashLocal(s.cash);
    }
  }, [s.cash]);
  // The dial → the board, once the hand stops moving (a drag is dozens of values).
  useEffect(() => {
    if (cash === committed.current) return;
    const t = window.setTimeout(() => {
      committed.current = cash;
      s.setCash(cash);
    }, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cash]);

  const order = useMemo(() => rankCategories(by), [by]);
  const counts = useMemo(() => {
    const n = { fits: 0, stretch: 0, "not-yet": 0 };
    for (const c of PROPERTY_CATEGORIES) n[fitsBudget(c, cash)]++;
    return n;
  }, [cash]);
  const best = bestForBudget(cash);
  const chosen = PROPERTY_CATEGORIES.find((c) => c.id === sel) ?? best.pick;
  const col = COL_OF[by];
  const hint = RANKINGS.find((r) => r.id === by)?.hint ?? "";

  // Rows re-rank with a mechanical FLIP: the same nodes slide to their new place.
  const rowEls = useRef(new Map<string, HTMLLIElement>());
  const lastTop = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const reduce = reduceMotion();
    rowEls.current.forEach((el, id) => {
      const top = el.offsetTop;
      const prev = lastTop.current.get(id);
      if (!reduce && prev != null && prev !== top && typeof el.animate === "function") {
        el.animate([{ transform: `translateY(${prev - top}px)` }, { transform: "none" }], { duration: 620, easing: "cubic-bezier(.7,0,.2,1)" });
      }
      lastTop.current.set(id, top);
    });
  }, [by]);

  // The plumb line: drag anywhere on the axis.
  const axisRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const axisAt = (clientX: number) => {
    const el = axisRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return;
    setCashLocal(niceCash(axisValue(((clientX - r.left) / r.width) * 100)));
  };

  // A phone's drawer: Escape closes it, focus goes back to the row.
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!drawer) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);
  const closeDrawer = () => {
    setDrawer(false);
    rowEls.current.get(sel)?.focus();
  };

  const choose = (id: PropertyCategoryId) => {
    setSel(id);
    // On a phone the playbook is a drawer; elsewhere it is always on screen.
    if (bookRef.current && getComputedStyle(bookRef.current).position === "fixed") setDrawer(true);
    else if (size === "narrow") bookRef.current?.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
  };

  return (
    <div className="st-scene" ref={sceneRef} data-size={size}>
      {/* CONTROL BAR */}
      <section className="st-bar glass brk" aria-label="Rank and budget">
        <div className="st-rk">
          <span className="mono">Rank the {PROPERTY_CATEGORIES.length} strategies by</span>
          <div className="st-tg" role="group" aria-label="Rank by" data-component="toggle-group">
            {RANKINGS.map((r) => (
              <button key={r.id} type="button" aria-pressed={r.id === by} title={r.label} onClick={() => setBy(r.id)}>
                {SHORT[r.id].toUpperCase()}
              </button>
            ))}
          </div>
          <span className="st-hint">{hint}</span>
        </div>
        <div className="st-vw">
          <div className="st-verdict" aria-live="polite">
            <div className="v">
              <span className="mono">Fits</span>
              <b className="num">{counts.fits}</b>
            </div>
            <div className="v st-dim">
              <span className="mono">Stretch</span>
              <b className="num">{counts.stretch}</b>
            </div>
            <div className="v st-dim">
              <span className="mono">Not yet</span>
              <b className="num">{counts["not-yet"]}</b>
            </div>
            <div className="st-pick">
              <span className="mono">Best pick for this cash</span>
              <button type="button" className="st-pickname" onClick={() => choose(best.pick.id)}>
                {best.pick.label}
              </button>
              <span className="st-why">{best.fits ? `the safest one ${usd0(cash)} can start` : "nothing starts yet — save for this one"}</span>
            </div>
          </div>
        </div>
        <div>
          <StrategiesDial cash={cash} onCash={setCashLocal} />
        </div>
      </section>

      {/* RANGE CHART */}
      <section className="st-chart glass brk" aria-label="Strategy scoreboard">
        <div className="phead">
          <h2>
            <i>01</i>Scoreboard · cash to get in
          </h2>
          <span className="mono st-hide-s">Drag the cyan line, or turn the dial</span>
        </div>
        <div className="st-head">
          <span>#</span>
          <span>Strategy</span>
          <div
            ref={axisRef}
            className="st-axis"
            data-standout="cash-plumb-line"
            aria-hidden="true"
            onPointerDown={(e) => {
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              axisAt(e.clientX);
              e.preventDefault();
            }}
            onPointerMove={(e) => dragging.current && axisAt(e.clientX)}
            onPointerUp={() => (dragging.current = false)}
            onPointerCancel={() => (dragging.current = false)}
          >
            {TICKS.map((n) => (
              <span key={n}>
                <i style={{ left: `${axisPct(n)}%` }} />
                <em style={{ left: `${axisPct(n)}%` }}>{kUsd(n)}</em>
              </span>
            ))}
            <div className="st-knob" style={{ left: `${axisPct(cash)}%` }}>
              <b className="num">{usd0(cash)}</b>
            </div>
          </div>
          <span className={col === "risk" ? "on" : undefined}>Risk</span>
          <span className={col === "cap" ? "on" : undefined} title="Capital">
            <b className="st-full">Capital</b>
            <b className="st-short">Cap</b>
          </span>
          <span className={col === "mo" ? "on r" : "r"} title="Months to money">
            <b className="st-full">Months</b>
            <b className="st-short">Mo</b>
          </span>
          <span className={col === "skill" ? "on" : undefined}>Skill</span>
        </div>
        <ul className="st-rows" role="listbox" aria-label="Strategies">
          {order.map((c, i) => {
            const f = fitsBudget(c, cash);
            const lo = axisPct(c.entry[0]);
            const hi = axisPct(c.entry[1]);
            return (
              <li
                key={c.id}
                ref={(el) => {
                  if (el) rowEls.current.set(c.id, el);
                  else rowEls.current.delete(c.id);
                }}
                className="st-row"
                role="option"
                tabIndex={0}
                aria-selected={c.id === sel}
                onClick={() => choose(c.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    choose(c.id);
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus();
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus();
                  }
                }}
              >
                <span className="st-no mono">{String(i + 1).padStart(2, "0")}</span>
                <span className="st-nm">
                  <span>{c.label}</span>
                  <b className={`st-fit ${f}`}>{FIT_WORD[f]}</b>
                </span>
                <span className="st-track">
                  <span
                    className={`st-rng ${f}${lo < 4 ? " edge" : ""}`}
                    data-lo={kUsd(c.entry[0])}
                    data-hi={kUsd(c.entry[1])}
                    style={{ left: `${lo}%`, width: `${Math.max(0.6, hi - lo)}%`, animationDelay: `${0.15 + i * 0.05}s` }}
                  />
                  <span className="st-cut" style={{ left: `${axisPct(cash)}%` }} />
                </span>
                <span className={`st-col c-risk${col === "risk" ? " on" : ""}`}>
                  <Pips n={c.risk} />
                </span>
                <span className={`st-col c-cap${col === "cap" ? " on" : ""}`}>
                  <Pips n={c.capital} />
                </span>
                <span className={`st-col st-mo c-mo num${col === "mo" ? " on" : ""}`}>
                  {c.monthsToMoney[0]}–{c.monthsToMoney[1]}
                </span>
                <span className={`st-col c-skill${col === "skill" ? " on" : ""}`}>
                  <Pips n={c.skill} />
                </span>
              </li>
            );
          })}
        </ul>
        <div className="st-foot">
          <div className="st-legend">
            <span>
              <i />
              Fits your cash
            </span>
            <span>
              <i className="s" />A stretch
            </span>
            <span>
              <i className="n" />
              Not yet
            </span>
          </div>
          <p>Rules of thumb, not quotes — every state runs tax and foreclosure sales its own way. Months = from paying to money back.</p>
        </div>
      </section>

      {/* PLAYBOOK */}
      <div className={`st-scrim${drawer ? " open" : ""}`} onClick={closeDrawer} aria-hidden="true" />
      <aside ref={bookRef} className={`st-book glass brk${drawer ? " open" : ""}`} aria-label="Playbook" data-component="vaul-drawer">
        <div className="st-handle" aria-hidden="true" />
        <div className="phead">
          <h2>
            <i>02</i>Playbook
          </h2>
          <button ref={closeBtn} type="button" className="btn st-x" onClick={closeDrawer}>
            Close
          </button>
        </div>
        <StrategiesPlaybook c={chosen} cash={cash} by={by} />
      </aside>
    </div>
  );
}
