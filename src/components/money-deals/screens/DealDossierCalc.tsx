"use client";

// The offer calculator: three tabs (70% rule, BRRRR, rental) over one set of
// numbers. Every figure comes from math.ts / dossier.ts, so this, the analyzer
// and the deal cards can never disagree.

import { useRef, useState, type ReactNode } from "react";
import {
  brrrr,
  clampInput,
  parseTyped,
  rentalOf,
  type CalcInputs,
} from "@/lib/money-deals/dossier";
import { flip, maxOffer70, usd } from "@/lib/money-deals/math";

type Key = keyof CalcInputs;
type Tab = "r70" | "br" | "rn";

const STEP: Record<Key, number> = {
  price: 500,
  arv: 1000,
  repairs: 1000,
  rule: 5,
  months: 1,
  ltv: 5,
  rent: 25,
  down: 5,
  rate: 0.25,
  vac: 1,
  maint: 1,
  mgmt: 1,
  tax: 50,
};
const PCT = new Set<Key>(["rule", "ltv", "down", "vac", "maint", "mgmt"]);

function fmt(k: Key, n: number): string {
  if (PCT.has(k)) return `${n}%`;
  if (k === "rate") return `${n.toFixed(2)}%`;
  if (k === "months") return `${n} mo`;
  return usd(n);
}
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}`;

function Verdict({ v }: { v: "strong" | "ok" | "thin" | "loses" }) {
  const word = {
    strong: "STRONG",
    ok: "OK",
    thin: "THIN",
    loses: "LOSES MONEY",
  }[v];
  return (
    <span className={`dos-vd${v === "thin" || v === "loses" ? " warn" : ""}`}>
      VERDICT · {word}
    </span>
  );
}

function InputRow({
  k,
  label,
  hint,
  value,
  onSet,
}: {
  k: Key;
  label: string;
  hint: string;
  value: number;
  onSet: (k: Key, n: number) => void;
}) {
  const [typing, setTyping] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const id = `dos-in-${k}`;
  const commit = () => {
    if (typing == null) return;
    const n = parseTyped(typing);
    if (n == null) {
      setBad(true);
      return; // keep what they typed so they can fix it
    }
    setBad(false);
    setTyping(null);
    onSet(k, clampInput(k, n));
  };
  return (
    <div className={`dos-inrow${bad ? " bad" : ""}`}>
      <label htmlFor={id}>
        {label}
        <em>{bad ? "type a number, like 1250" : hint}</em>
      </label>
      <button
        type="button"
        aria-label={`Less ${label}`}
        onClick={() => onSet(k, clampInput(k, value - STEP[k]))}
      >
        −
      </button>
      <input
        id={id}
        inputMode="decimal"
        value={typing ?? fmt(k, value)}
        aria-invalid={bad}
        onFocus={(e) => {
          setTyping(String(value));
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => setTyping(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setTyping(null);
            setBad(false);
          }
        }}
      />
      <button
        type="button"
        aria-label={`More ${label}`}
        onClick={() => onSet(k, clampInput(k, value + STEP[k]))}
      >
        +
      </button>
    </div>
  );
}

export function DealDossierCalc({
  v,
  onSet,
  labels,
  children,
}: {
  v: CalcInputs;
  onSet: (k: Key, n: number) => void;
  /** Where each known number came from, said under its label. */
  labels: { price: string; arv: string; rent: string };
  children?: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>("r70");
  const tabsRef = useRef<HTMLDivElement>(null);
  const TABS: { id: Tab; label: string }[] = [
    { id: "r70", label: "70% RULE" },
    { id: "br", label: "BRRRR" },
    { id: "rn", label: "RENTAL" },
  ];

  const fields: Record<Tab, [Key, string, string][]> = {
    r70: [
      ["price", "Asking", labels.price],
      ["arv", "After-repair value", labels.arv],
      ["repairs", "Repairs", "your estimate"],
      ["rule", "Rule", "% of ARV"],
      ["months", "Months to sell", "holding time"],
    ],
    br: [
      ["price", "Buy", labels.price],
      ["repairs", "Rehab", "your estimate"],
      ["arv", "Appraises at", "after rehab"],
      ["ltv", "Refinance", "% of value"],
      ["rate", "Rate", "% a year"],
      ["rent", "Rent", labels.rent],
    ],
    rn: [
      ["rent", "Rent", labels.rent],
      ["down", "Down payment", "%"],
      ["rate", "Rate", "% a year, 30 years"],
      ["vac", "Vacancy", "% of rent kept aside"],
      ["maint", "Repairs reserve", "% of rent"],
      ["mgmt", "Management", "% of rent"],
      [
        "tax",
        "Property tax",
        v.tax ? "$ a year" : "$ a year · 0 = 1.2% of price",
      ],
    ],
  };

  const mx = maxOffer70(v.arv, v.repairs, v.rule);
  const head = mx - v.price;
  const fl = flip({
    price: v.price,
    arv: v.arv,
    repairs: v.repairs,
    months: v.months,
  });
  const br = brrrr(v);
  const rn = rentalOf(v);

  const pick = (i: number) => {
    const t = TABS[(i + TABS.length) % TABS.length];
    setTab(t.id);
    tabsRef.current
      ?.querySelector<HTMLButtonElement>(`#dos-tab-${t.id}`)
      ?.focus();
  };

  return (
    <section className="dos-calc glass brk" aria-label="Offer calculator">
      <div className="phead">
        <h2>
          <i>03</i>Offer math
        </h2>
        <div
          className="dos-tabs"
          role="tablist"
          aria-label="Calculator"
          data-component="tabs"
          ref={tabsRef}
        >
          {TABS.map((t, i) => (
            <button
              key={t.id}
              id={`dos-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls="dos-pane"
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") pick(i + 1);
                if (e.key === "ArrowLeft") pick(i - 1);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="dos-cbody">
        <div className="dos-ins">
          <span className="mono">Your numbers — change any</span>
          {fields[tab].map(([k, label, hint]) => (
            <InputRow
              key={k}
              k={k}
              label={label}
              hint={hint}
              value={v[k]}
              onSet={onSet}
            />
          ))}
          {tab === "rn" && (
            <p className="dos-note">
              All-in basis {usd(v.price + v.repairs)} = price + repairs.
              Insurance at the larger of $600 or 0.5% a year.
            </p>
          )}
        </div>
        <div
          className="dos-outs"
          id="dos-pane"
          role="tabpanel"
          aria-labelledby={`dos-tab-${tab}`}
        >
          {tab === "r70" && (
            <>
              <div className="dos-hero">
                <span className="mono">Most to pay</span>
                <b className="num">{v.arv ? usd(mx) : "—"}</b>
                <p>
                  {v.arv
                    ? `${v.rule}% of ${usd(v.arv)} minus ${usd(v.repairs)} repairs. Asking is ${head >= 0 ? `${usd(head)} under it.` : `${usd(-head)} over it.`}`
                    : "Type the after-repair value to get the most you should pay."}
                </p>
              </div>
              {v.arv > 0 && (
                <>
                  <Verdict v={fl.verdict} />
                  <ul className="dos-ledg">
                    <li>
                      <span>Flip profit after {v.months} months</span>
                      <b className="num">{usd(fl.profit)}</b>
                    </li>
                    <li>
                      <span>Return on cash put in</span>
                      <b className="num">{fl.roiPct.toFixed(1)}%</b>
                    </li>
                    <li>
                      <span>Total cost to buy, fix, hold, sell</span>
                      <b className="num">{usd(fl.totalCost)}</b>
                    </li>
                  </ul>
                </>
              )}
              <p className="dos-note">
                Adds 10% repair contingency, 2% buying and 8% selling costs, as
                the flip calculator does.
              </p>
            </>
          )}
          {tab === "br" && (
            <>
              <div className="dos-hero">
                <span className="mono">Cash left in the deal</span>
                <b className={`num${br.left <= 0 && v.arv ? " cy" : ""}`}>
                  {v.arv ? (br.left <= 0 ? "$0" : usd(br.left)) : "—"}
                </b>
                <p>
                  {!v.arv
                    ? "Type what it appraises at after the rehab."
                    : br.left <= 0
                      ? `The refinance hands back all ${usd(br.cashIn)} you put in, plus ${usd(-br.left)}.`
                      : `You get ${usd(br.loan)} back from the refinance; ${usd(br.left)} stays in.`}
                </p>
              </div>
              {v.arv > 0 && v.rent > 0 && <Verdict v={br.after.verdict} />}
              <ul className="dos-ledg">
                <li>
                  <span>Cash in (buy + 3% closing + rehab)</span>
                  <b className="num">{usd(br.cashIn)}</b>
                </li>
                <li>
                  <span>
                    New loan at {v.ltv}% of {usd(v.arv)}
                  </span>
                  <b className="num">{usd(br.loan)}</b>
                </li>
                <li>
                  <span>Cash flow after the refinance</span>
                  <b className="num">
                    {v.rent
                      ? `${signed(br.after.cashFlowMonth)}/mo`
                      : "type the rent"}
                  </b>
                </li>
                <li>
                  <span>Mortgage on the new loan</span>
                  <b className="num">{usd(br.after.mortgage)}/mo</b>
                </li>
              </ul>
            </>
          )}
          {tab === "rn" && (
            <>
              <div className="dos-hero">
                <span className="mono">Cash flow every month</span>
                <b
                  className={`num${rn.cashFlowMonth >= 0 && v.rent ? " cy" : ""}`}
                >
                  {v.rent ? signed(rn.cashFlowMonth) : "—"}
                </b>
                <p>
                  {v.rent
                    ? `Rent ${usd(v.rent)} minus mortgage, tax, insurance and ${v.vac + v.maint + v.mgmt}% kept aside.`
                    : "Type the rent (or add the free HUD key) to see the cash flow."}
                </p>
              </div>
              {v.rent > 0 && <Verdict v={rn.verdict} />}
              <ul className="dos-ledg">
                <li>
                  <span>Cash on cash</span>
                  <b className="num">{rn.cashOnCashPct.toFixed(1)}%</b>
                </li>
                <li>
                  <span>Cap rate</span>
                  <b className="num">{rn.capRatePct.toFixed(1)}%</b>
                </li>
                <li>
                  <span>Cash you put in</span>
                  <b className="num">{usd(rn.cashInvested)}</b>
                </li>
                <li>
                  <span>Mortgage</span>
                  <b className="num">{usd(rn.mortgage)}/mo</b>
                </li>
                <li>
                  <span>Rent to price (1% rule)</span>
                  <b className="num">{rn.rentToPricePct.toFixed(2)}%</b>
                </li>
              </ul>
            </>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}
