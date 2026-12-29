"use client";

// A small dropdown menu in the Tower look, shared by the flip finder (Rank by),
// the flip sheet (sold comps) and the analyzer (copy from a site). Keyboard:
// Enter/Space opens, arrows move, Escape closes and returns focus.

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import "./DealsScanMenu.css";

export type MenuItem =
  | { kind: "radio"; id: string; label: string; hint?: string; checked: boolean; onSelect: () => void }
  | { kind: "link"; id: string; label: string; hint?: string; href: string }
  | { kind: "action"; id: string; label: string; hint?: string; onSelect: () => void };

export function DealsScanMenu({
  label,
  items,
  align = "left",
  up = false,
  className,
}: {
  label: ReactNode;
  items: MenuItem[];
  align?: "left" | "right";
  /** Open above the button (when it sits at the bottom of a panel). */
  up?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    const first = list.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? list.current?.querySelector<HTMLElement>("[role^=menuitem]");
    first?.focus();
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    const els = Array.from(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? []);
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      els[(i + 1) % els.length]?.focus();
      e.preventDefault();
    } else if (e.key === "ArrowUp") {
      els[(i - 1 + els.length) % els.length]?.focus();
      e.preventDefault();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className={`dsm ${className ?? ""}`} ref={wrap} data-component="dropdown">
      <button
        ref={btn}
        type="button"
        className="dsm-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="dsm-lab">{label}</span>
        <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true">
          <path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      </button>
      <div ref={list} id={id} role="menu" className="dsm-list" data-open={open || undefined} data-align={align} data-up={up || undefined} onKeyDown={onKey} hidden={!open}>
        {items.map((it) =>
          it.kind === "link" ? (
            <a key={it.id} role="menuitem" href={it.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
              <span>{it.label}</span>
              {it.hint && <span className="dsm-hint">{it.hint}</span>}
            </a>
          ) : (
            <button
              key={it.id}
              type="button"
              role={it.kind === "radio" ? "menuitemradio" : "menuitem"}
              aria-checked={it.kind === "radio" ? it.checked : undefined}
              onClick={() => {
                it.onSelect();
                close();
              }}
            >
              <span>{it.label}</span>
              {it.hint && <span className="dsm-hint">{it.hint}</span>}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
