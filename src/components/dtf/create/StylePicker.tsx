"use client";

// The style picker (cmdk behaviour): a button that names the style in use, and
// a searchable list — type to filter, arrows to move, Enter to pick, Esc to
// close. "No style" hands the look back to the artist.

import { useEffect, useMemo, useRef, useState } from "react";
import { exploreList } from "@/lib/dtf/create/styles";
import type { ShirtStyle } from "@/lib/dtf/create/types";

export function StylePicker({ styles, value, onPick }: { styles: ShirtStyle[]; value: string | undefined; onPick: (id: string | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const current = styles.find((s) => s.id === value);

  const list = useMemo(() => exploreList(styles, { q, sort: "featured" }).slice(0, 40), [styles, q]);
  const options: { id: string | undefined; name: string; hint: string }[] = useMemo(
    () => [{ id: undefined, name: "No style — the artist decides", hint: "" }, ...list.map((s) => ({ id: s.id, name: s.name, hint: s.origin === "starter" ? s.category : "yours" }))],
    [list],
  );

  useEffect(() => {
    if (open) {
      setActive(0);
      input.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);

  const pick = (id: string | undefined) => {
    onPick(id);
    setOpen(false);
    setQ("");
  };

  return (
    <div ref={wrap} style={{ position: "relative" }}>
      <button
        type="button"
        className="chip"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        data-component="cmdk"
        style={{ paddingRight: 16 }}
      >
        <small>Style</small> {current ? current.name : "none"} ▾
      </button>
      {open && (
        <div className="cmdk" style={{ position: "absolute", bottom: "calc(100% + 8px)", left: 0, zIndex: 30 }}>
          <input
            ref={input}
            value={q}
            placeholder="Search styles…"
            aria-label="Search styles"
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setActive((a) => Math.min(options.length - 1, a + 1));
              else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
              else if (e.key === "Enter") pick(options[active]?.id);
              else if (e.key === "Escape") setOpen(false);
              else return;
              e.preventDefault();
            }}
          />
          <h4>{q ? `${list.length} match${list.length === 1 ? "" : "es"}` : "Featured, then the rest"}</h4>
          <div className="list" role="listbox" aria-label="Styles">
            {options.map((o, i) => (
              <button
                key={o.id ?? "none"}
                type="button"
                role="option"
                aria-selected={o.id === value}
                data-active={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o.id)}
              >
                <span>{o.name}</span>
                {o.hint && <small>{o.hint}</small>}
              </button>
            ))}
          </div>
          <a className="mono" href="/apps/dtf-studio/explore" style={{ display: "block", padding: "10px", color: "var(--cyan)", fontSize: 13 }}>
            Browse every style in Explore →
          </a>
        </div>
      )}
    </div>
  );
}
