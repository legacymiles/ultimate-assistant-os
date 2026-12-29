"use client";

// The "Kind of source" dropdown: every kind, grouped Property / Deals, each
// with its true count. Picking a kind also picks its app (Auction sites exist
// on both sides). Arrow keys move, Enter picks, Escape closes.

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { kindLabel } from "@/lib/money-deals/sourcelist";
import type { SourceApp } from "@/lib/money-deals/sources";

export interface KindOption {
  app: SourceApp | "all";
  kind: string;
  count: number;
}

export function SourcesKindMenu({
  app,
  kind,
  onChange,
  groups,
  total,
}: {
  app: "all" | SourceApp;
  kind: string;
  onChange: (kind: string, app: "all" | SourceApp) => void;
  groups: { app: SourceApp; kinds: { kind: string; count: number }[] }[];
  total: number;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const options = useMemo<KindOption[]>(
    () => [
      { app: "all", kind: "all", count: total },
      ...groups.flatMap((g) =>
        g.kinds.map((k) => ({ app: g.app, kind: k.kind, count: k.count })),
      ),
    ],
    [groups, total],
  );
  const isOn = (o: KindOption) =>
    o.kind === "all"
      ? kind === "all"
      : o.kind === kind && (app === "all" || app === o.app);
  const selectedIdx = Math.max(0, options.findIndex(isOn));
  const shownCount =
    kind === "all"
      ? total
      : options
          .filter(
            (o) =>
              o.kind === kind &&
              o.app !== "all" &&
              (app === "all" || o.app === app),
          )
          .reduce((n, o) => n + o.count, 0);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open || hi < 0) return;
    list.current
      ?.querySelector(`[data-i="${hi}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [hi, open]);

  const pick = (o: KindOption) => {
    onChange(o.kind, o.kind === "all" ? app : o.app);
    setOpen(false);
    btn.current?.focus();
  };
  const optId = (o: KindOption) => `sr-kind-${o.app}-${o.kind}`;

  const item = (o: KindOption, idx: number) => (
    <li
      key={optId(o)}
      role="option"
      data-i={idx}
      id={optId(o)}
      className={`k${hi === idx ? " kb" : ""}`}
      aria-selected={isOn(o)}
      onClick={() => pick(o)}
      onPointerEnter={() => setHi(idx)}
    >
      <span>{o.kind === "all" ? "Every kind" : kindLabel(o.kind)}</span>
      <span className="num">{o.count}</span>
    </li>
  );

  let idx = 1;
  return (
    <div className="sr-dd" ref={wrap} data-component="dropdown">
      <button
        ref={btn}
        type="button"
        id="sr-kind-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby="sr-kind-lbl sr-kind-btn"
        aria-activedescendant={
          open && hi >= 0 && options[hi] ? optId(options[hi]) : undefined
        }
        onClick={() => {
          setOpen((x) => !x);
          setHi(selectedIdx);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) setOpen(true);
            setHi((h) =>
              Math.max(
                0,
                Math.min(
                  options.length - 1,
                  (h < 0 ? selectedIdx : h) + (e.key === "ArrowDown" ? 1 : -1),
                ),
              ),
            );
          } else if (e.key === "Enter" && open && hi >= 0) {
            e.preventDefault();
            pick(options[hi]);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            setOpen(false);
          }
        }}
      >
        <span>
          {kind === "all" ? "Every kind" : kindLabel(kind)} ·{" "}
          <span className="num">{shownCount}</span>
        </span>
      </button>
      {open && (
        <ul
          className="sr-menu"
          role="listbox"
          aria-label="Kind of source"
          ref={list}
        >
          {item(options[0], 0)}
          {groups.map((g) => (
            <Fragment key={g.app}>
              <li role="presentation" className="h">
                {g.app === "property" ? "Property" : "Deals"}
              </li>
              {g.kinds.map((k) =>
                item({ app: g.app, kind: k.kind, count: k.count }, idx++),
              )}
            </Fragment>
          ))}
        </ul>
      )}
    </div>
  );
}
