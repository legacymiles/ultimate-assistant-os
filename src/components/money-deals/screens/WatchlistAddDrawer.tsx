"use client";

// "Watch a search" — which app, which zip, which kind, what words. Checked on
// submit with each message next to its field; what was typed survives a failure.

import { useEffect, useRef, useState } from "react";
import type { SavedSearch } from "@/lib/money-deals/board";
import { DEAL_CATEGORIES, PROPERTY_CATEGORIES } from "@/lib/money-deals/categories";
import { categoryLabel, checkWatchForm, defaultLabel, type WatchForm, type WatchFormErrors } from "@/lib/money-deals/watch";

export function WatchlistAddDrawer({
  open,
  zip,
  existing,
  onClose,
  onSave,
}: {
  open: boolean;
  zip: string | null;
  existing: SavedSearch[];
  onClose: () => void;
  onSave: (f: WatchForm) => void;
}) {
  const [f, setF] = useState<WatchForm>({ app: "property", zip: zip ?? "", q: "", category: "", label: "" });
  const [err, setErr] = useState<WatchFormErrors>({});
  const [menu, setMenu] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const dd = useRef<HTMLDivElement>(null);
  const menuOpen = useRef(false);
  menuOpen.current = menu;

  // The current zip is the default, until the owner types another.
  useEffect(() => {
    if (open && zip && !f.zip) setF((x) => ({ ...x, zip }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, zip]);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => first.current?.focus(), 60);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (menuOpen.current) setMenu(false);
      else onClose();
    };
    window.addEventListener("keydown", esc);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", esc);
      back?.focus?.();
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => !dd.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [menu]);

  const cats = f.app === "property" ? PROPERTY_CATEGORIES : DEAL_CATEGORIES;
  const placeholderLabel = defaultLabel(f.app, f.category, f.zip.trim() || null, f.q);

  const set = (k: keyof WatchForm) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    if (err[k]) setErr((x) => ({ ...x, [k]: undefined }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = checkWatchForm(f, existing);
    setErr(found);
    if (Object.keys(found).length) return;
    onSave(f);
    setF((x) => ({ ...x, q: "", label: "" }));
  };

  const msg = (k: keyof WatchForm) =>
    err[k] ? (
      <p className="wl-err" id={`wl-${k}-err`} role="alert">
        {err[k]}
      </p>
    ) : null;

  return (
    <>
      <div className={`wl-scrim${open ? " on" : ""}`} onClick={onClose} aria-hidden="true" />
      <aside className={`wl-drawer glass brk${open ? " on" : ""}`} role="dialog" aria-modal="true" aria-labelledby="wl-add-t" aria-hidden={!open} inert={!open} data-component="vaul-drawer">
        <div className="phead">
          <h2 id="wl-add-t">
            <i>+</i>Watch a search
          </h2>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="wl-body" onSubmit={submit} noValidate>
          <div>
            <span className="mono">Which app</span>
            <div className="wl-tg" role="group" aria-label="Which app" data-component="toggle-group">
              {(["property", "deals"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-pressed={f.app === a}
                  onClick={() => {
                    setF((x) => ({ ...x, app: a, category: "" }));
                    setErr({});
                  }}
                >
                  {a === "property" ? "Property" : "Deals"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mono" htmlFor="wl-zip">
              Zip{f.app === "deals" ? " (optional)" : ""}
            </label>
            <div className={`wl-inp${err.zip ? " bad" : ""}`}>
              <input ref={first} id="wl-zip" value={f.zip} onChange={set("zip")} inputMode="numeric" autoComplete="postal-code" maxLength={10} placeholder="44105" aria-invalid={!!err.zip} aria-describedby={err.zip ? "wl-zip-err" : undefined} />
            </div>
            {msg("zip")}
          </div>
          <div>
            <span className="mono" id="wl-cat-l">
              Kind
            </span>
            <div className="wl-dd" ref={dd} data-component="dropdown">
              <button type="button" aria-haspopup="listbox" aria-expanded={menu} aria-labelledby="wl-cat-l wl-cat-v" onClick={() => setMenu((m) => !m)}>
                <span id="wl-cat-v">{categoryLabel(f.app, f.category)}</span>
              </button>
              {menu && (
                <ul className="wl-menu" role="listbox" aria-labelledby="wl-cat-l">
                  {[{ id: "", label: categoryLabel(f.app, "") }, ...cats].map((c) => (
                    <li key={c.id || "any"} role="option" aria-selected={c.id === f.category}>
                      <button
                        type="button"
                        onClick={() => {
                          setF((x) => ({ ...x, category: c.id }));
                          setErr((x) => ({ ...x, q: undefined }));
                          setMenu(false);
                        }}
                      >
                        {c.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div>
            <label className="mono" htmlFor="wl-q">
              Look for{f.app === "property" ? " (optional)" : ""}
            </label>
            <div className={`wl-inp${err.q ? " bad" : ""}`}>
              <input id="wl-q" value={f.q} onChange={set("q")} maxLength={120} placeholder={f.app === "property" ? "e.g. 3 bed, duplex" : "e.g. trailer, skid steer"} aria-invalid={!!err.q} aria-describedby={err.q ? "wl-q-err" : undefined} />
            </div>
            {msg("q")}
          </div>
          <div>
            <label className="mono" htmlFor="wl-label">
              Call it (optional)
            </label>
            <div className={`wl-inp${err.label ? " bad" : ""}`}>
              <input id="wl-label" value={f.label} onChange={set("label")} maxLength={100} placeholder={placeholderLabel} aria-invalid={!!err.label} aria-describedby={err.label ? "wl-label-err" : undefined} />
            </div>
            {msg("label")}
          </div>
          <p className="wl-note">
            The first look saves everything already listed as seen — after that, only what shows up later counts as new. It checks while Deal Scout is open; it does not text or email you.
          </p>
          <div className="wl-foot">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary">
              Start watching
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}
