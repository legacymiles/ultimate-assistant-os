"use client";

// One strategy's playbook: what it is, can your cash start it, the numbers,
// the steps in order, what kills the deal, and the two ways in — scan your zip,
// or open every source of this kind already searched for your place.

import { useMemo, useState } from "react";
import { fitsBudget, rankCategories, RANKINGS, type PropertyCategory, type Ranking } from "@/lib/money-deals/categories";
import { openUrl } from "@/lib/money-deals/sources";
import { fitLine, kUsd, PAYOFF_LABEL, usd0 } from "@/lib/money-deals/strategiesScale";
import { useScout } from "../scout";

export function StrategiesPlaybook({ c, cash, by }: { c: PropertyCategory; cash: number; by: Ranking }) {
  const s = useScout();
  const [showSources, setShowSources] = useState(false);
  const rank = rankCategories(by).findIndex((x) => x.id === c.id) + 1;
  const f = fitsBudget(c, cash);
  const mine = useMemo(() => s.sources.filter((x) => x.app === "property" && x.category === c.id && !x.paused), [s.sources, c.id]);
  const terms = s.place ? { zip: s.place.zip, city: s.place.city, state: s.place.state, stateName: s.place.stateName, county: s.place.county } : {};
  const zipLabel = s.zip ?? "a zip";

  return (
    <div className="st-pb" key={c.id}>
      <div className="st-pbk">
        <span className="st-badge">{c.badge}</span>
        <span className="mono">
          {rank} / {rankCategories(by).length} · {RANKINGS.find((r) => r.id === by)?.label}
        </span>
      </div>
      <h3>{c.label}</h3>
      <p className="st-what">{c.what}</p>
      <div className={`st-fitline${f === "not-yet" ? " no" : ""}`}>{fitLine(c, cash)}</div>
      <div className="st-stats">
        <div>
          <span className="mono">Entry</span>
          <b className="num">
            {usd0(c.entry[0])} – {kUsd(c.entry[1])}
          </b>
        </div>
        <div>
          <span className="mono">Discount</span>
          <b className="num">{c.discount[1] ? `${c.discount[0]}–${c.discount[1]}%` : "none"}</b>
        </div>
        <div>
          <span className="mono">Money in</span>
          <b className="num">
            {c.monthsToMoney[0]}–{c.monthsToMoney[1]} mo
          </b>
        </div>
        <div>
          <span className="mono">Capital</span>
          <b>{c.capital} of 5</b>
        </div>
        <div>
          <span className="mono">Risk</span>
          <b>{c.risk} of 5</b>
        </div>
        <div>
          <span className="mono">Skill</span>
          <b>{c.skill} of 5</b>
        </div>
        <div>
          <span className="mono">Pays by</span>
          <b>{PAYOFF_LABEL[c.payoff]}</b>
        </div>
        <div>
          <span className="mono">Bank loan</span>
          <b className={c.financeable ? "cy" : ""}>{c.financeable ? "Usually yes" : "Usually not"}</b>
        </div>
        <div>
          <span className="mono">Sources</span>
          <b>{mine.length}</b>
        </div>
      </div>

      <div className="st-acts">
        <button type="button" className="btn primary" onClick={() => s.go("property")}>
          Scan {zipLabel} for this
        </button>
        <button type="button" className="btn" aria-expanded={showSources} onClick={() => setShowSources((v) => !v)}>
          {showSources ? "Hide its sources" : `Open its sources (${mine.length})`}
        </button>
      </div>

      {showSources && (
        <div className="st-sec st-srcs">
          <span className="mono">
            Where {c.label.toLowerCase()} deals are listed{s.place ? ` · filled for ${s.place.zip}` : ""}
          </span>
          {mine.length === 0 ? (
            <div className="st-empty">
              <p>No source of this kind is on your list yet.</p>
              <button type="button" className="btn" onClick={() => s.go("sources")}>
                Add one on Sources
              </button>
            </div>
          ) : (
            <ul>
              {mine.map((src) => {
                const o = openUrl(src, terms);
                return (
                  <li key={src.id}>
                    <a href={o.href} target="_blank" rel="noopener noreferrer">
                      <b>{src.name} ↗</b>
                      <span>{src.why}</span>
                    </a>
                    <em className="mono">{o.searched ? "Searched for you" : src.reach ?? src.scope}</em>
                  </li>
                );
              })}
            </ul>
          )}
          {!s.place && mine.some((x) => x.searchUrl) && (
            <p className="st-note">
              Scan a zip first and these open already searched for your county.{" "}
              <button type="button" className="st-link" onClick={() => s.go("property")}>
                Type a zip
              </button>
            </p>
          )}
        </div>
      )}

      <div className="st-sec">
        <span className="mono">Steps, in order</span>
        <ol>
          {c.steps.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </div>
      <div className="st-sec">
        <span className="mono st-amber">What kills the deal</span>
        <ul className="st-risks">
          {c.risks.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
