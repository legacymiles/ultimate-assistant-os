"use client";

// The Pipeline's drawer: "Bought" asks what was really paid, "Sold" logs what
// it cost all-in and what it sold for, and shows the real profit as it is typed.
// Nothing is moved until Save; a bad number is named next to its field and the
// typed values stay put.

import { useEffect, useRef, useState } from "react";
import type { Deal } from "@/lib/money-deals/board";
import { usd } from "@/lib/money-deals/math";
import { checkSale, parseMoney } from "@/lib/money-deals/pipelineView";

export type DrawerMode = "bought" | "sold";

export function PipelineDrawer({
  deal,
  mode,
  onClose,
  onBought,
  onSold,
}: {
  deal: Deal;
  mode: DrawerMode;
  onClose: () => void;
  onBought: (paid: number) => void;
  onSold: (allIn: number, soldFor: number) => void;
}) {
  const [paid, setPaid] = useState(() =>
    (deal.paid ?? deal.price).toLocaleString("en-US"),
  );
  const [costs, setCosts] = useState("");
  const [sold, setSold] = useState(() =>
    deal.soldFor != null ? deal.soldFor.toLocaleString("en-US") : "",
  );
  const [tried, setTried] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const soldRef = useRef<HTMLInputElement>(null);
  const back = useRef<Element | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    back.current = document.activeElement;
    const t = window.setTimeout(() => {
      const el = mode === "sold" ? soldRef.current : first.current;
      el?.focus();
      el?.select();
    }, 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      if (back.current instanceof HTMLElement) back.current.focus();
    };
  }, [mode]);

  const sale = checkSale(paid, costs, sold);
  const paidNum = parseMoney(paid);
  const bad = (field: "paid" | "costs" | "sold") =>
    tried ? sale.problems.find((p) => p.field === field)?.text : undefined;
  const paidBad =
    mode === "bought"
      ? tried && paidNum == null
        ? "Type what you paid, in dollars — like 6300."
        : undefined
      : bad("paid");

  const save = () => {
    setTried(true);
    if (mode === "bought") {
      if (paidNum == null) return;
      onBought(paidNum);
      return;
    }
    if (sale.problems.length || sale.allIn == null) return;
    onSold(sale.allIn, parseMoney(sold) ?? 0);
  };

  const fieldsId = `pl-d-${deal.id}`;
  return (
    <>
      <div className="pl-scrim" onClick={onClose} aria-hidden="true" />
      <aside
        className="pl-drawer glass brk"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${fieldsId}-t`}
        data-component="drawer"
      >
        <div className="phead">
          <h2>
            <i>{mode === "sold" ? "✓" : "$"}</i>
            {mode === "sold" ? "Log the sale" : "You bought it"}
          </h2>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <form
          className="pl-body"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
              e.preventDefault();
              save();
            }
          }}
          noValidate
        >
          <h3 id={`${fieldsId}-t`}>{deal.title}</h3>
          <p className="pl-hint">
            {mode === "sold"
              ? "Real profit is what it sold for minus everything it cost you. Both numbers stay on the deal."
              : `Asking was ${usd(deal.price)}. Type what you really paid — winning bid, buyer's premium and fees — so "tied up" is true.`}
          </p>
          <div>
            <label htmlFor={`${fieldsId}-paid`}>
              {mode === "sold" ? "What you paid for it" : "What you paid"}
            </label>
            <div className="pl-f" data-bad={!!paidBad}>
              <span>$</span>
              <input
                ref={first}
                id={`${fieldsId}-paid`}
                inputMode="decimal"
                autoComplete="off"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                aria-invalid={!!paidBad}
                aria-describedby={paidBad ? `${fieldsId}-paid-e` : undefined}
              />
            </div>
            {paidBad && (
              <p className="pl-ferr" id={`${fieldsId}-paid-e`}>
                {paidBad}
              </p>
            )}
          </div>
          {mode === "sold" && (
            <>
              <div>
                <label htmlFor={`${fieldsId}-costs`}>
                  Every cost on top — repairs, fees, hauling, listing
                </label>
                <div className="pl-f" data-bad={!!bad("costs")}>
                  <span>$</span>
                  <input
                    id={`${fieldsId}-costs`}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    value={costs}
                    onChange={(e) => setCosts(e.target.value)}
                    aria-invalid={!!bad("costs")}
                  />
                </div>
                {bad("costs") && <p className="pl-ferr">{bad("costs")}</p>}
              </div>
              <div>
                <label htmlFor={`${fieldsId}-sold`}>What it sold for</label>
                <div className="pl-f" data-bad={!!bad("sold")}>
                  <span>$</span>
                  <input
                    ref={soldRef}
                    id={`${fieldsId}-sold`}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={
                      deal.value != null
                        ? `value was ${usd(deal.value).replace("$", "")}`
                        : ""
                    }
                    value={sold}
                    onChange={(e) => setSold(e.target.value)}
                    aria-invalid={!!bad("sold")}
                  />
                </div>
                {bad("sold") && <p className="pl-ferr">{bad("sold")}</p>}
              </div>
              <div className="pl-res" aria-live="polite">
                <span>
                  <span className="mono">Real profit</span>
                  <small>
                    {sale.allIn != null
                      ? `all-in cost ${usd(sale.allIn)}`
                      : "type the numbers"}
                  </small>
                </span>
                <b
                  className={`num${sale.profit != null && sale.profit < 0 ? " neg" : ""}`}
                >
                  {sale.profit != null ? usd(sale.profit) : "—"}
                </b>
              </div>
            </>
          )}
        </form>
        <div className="pl-dacts">
          <button type="button" className="btn" onClick={onClose}>
            {deal.stage === (mode === "sold" ? "sold" : "won")
              ? "Cancel"
              : "Keep it where it is"}
          </button>
          <button type="button" className="btn primary" onClick={save}>
            {mode === "sold"
              ? deal.stage === "sold"
                ? "Save the sale"
                : "Mark sold"
              : deal.stage === "won"
                ? "Save what I paid"
                : "Mark bought"}
          </button>
        </div>
      </aside>
    </>
  );
}
