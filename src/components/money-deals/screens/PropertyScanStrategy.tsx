"use client";

// The strategy dropdown: all strategies, or one of the eleven kinds of
// distressed property. The right-hand word says whether the cash on the dial
// can start that strategy. Keyboard: ↓/↑ to move, Enter to pick, Esc to close.

import { useEffect, useId, useRef, useState } from "react";
import { PROPERTY_CATEGORIES, fitsBudget } from "@/lib/money-deals/categories";
import { usd } from "@/lib/money-deals/math";

type Opt = { id: string; label: string; hint: string };

export function PropertyScanStrategy({
  value,
  cash,
  onChange,
}: {
  value: string;
  cash: number;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [act, setAct] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const opts: Opt[] = [
    {
      id: "all",
      label: "All strategies",
      hint: `${PROPERTY_CATEGORIES.length} kinds`,
    },
    ...PROPERTY_CATEGORIES.map((c) => {
      const fit = fitsBudget(c, cash);
      return {
        id: c.id,
        label: c.label,
        hint:
          fit === "fits"
            ? "fits your cash"
            : fit === "stretch"
              ? "a stretch"
              : `from ${usd(c.entry[0])}`,
      };
    }),
  ];
  const current = opts.find((o) => o.id === value) ?? opts[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const show = (v: boolean) => {
    setOpen(v);
    if (v)
      setAct(
        Math.max(
          0,
          opts.findIndex((o) => o.id === value),
        ),
      );
  };
  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    btn.current?.focus();
  };

  return (
    <div className="psc-dd" ref={wrap} data-component="dropdown">
      <button
        ref={btn}
        type="button"
        className="psc-dd-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${act}` : undefined}
        onClick={() => show(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) show(true);
            else setAct((a) => Math.min(opts.length - 1, a + 1));
          } else if (e.key === "ArrowUp" && open) {
            e.preventDefault();
            setAct((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            choose(opts[act].id);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      >
        <span>{current.label}</span>
        <i className="psc-chev" aria-hidden="true" />
      </button>
      <ul
        className={`psc-dd-list${open ? " open" : ""}`}
        id={listId}
        role="listbox"
        aria-label="Strategy"
      >
        {opts.map((o, i) => (
          <li
            key={o.id}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={o.id === value}
            className={i === act ? "act" : undefined}
            onMouseEnter={() => setAct(i)}
            onClick={() => choose(o.id)}
          >
            <span>{o.label}</span>
            <span>{o.hint}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
