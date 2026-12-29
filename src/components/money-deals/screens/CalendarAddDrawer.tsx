"use client";

// "Add a date" — a sale the search missed, typed in by hand. Checked as you
// submit, each message next to its field; what you typed stays if it fails.

import { useEffect, useRef, useState } from "react";
import type { SaleDate } from "@/lib/money-deals/board";
import { checkDateForm, DATE_KINDS, type DateForm, type DateFormErrors } from "@/lib/money-deals/calendar";

export function CalendarAddDrawer({
  open,
  today,
  existing,
  where,
  onClose,
  onSave,
}: {
  open: boolean;
  today: string;
  existing: SaleDate[];
  where: string;
  onClose: () => void;
  onSave: (f: DateForm) => void;
}) {
  const [f, setF] = useState<DateForm>({ date: "", kind: "sheriff-sale", title: "", url: "", note: "" });
  const [err, setErr] = useState<DateFormErrors>({});
  const first = useRef<HTMLInputElement>(null);
  const back = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    back.current = document.activeElement;
    const t = window.setTimeout(() => first.current?.focus(), 60);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", esc);
      (back.current as HTMLElement | null)?.focus?.();
    };
  }, [open, onClose]);

  const set = (k: keyof DateForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setF((x) => ({ ...x, [k]: e.target.value }));
    if (err[k]) setErr((x) => ({ ...x, [k]: undefined }));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = checkDateForm(f, existing, today);
    setErr(found);
    if (Object.keys(found).length) return;
    onSave(f);
    setF({ date: "", kind: f.kind, title: "", url: "", note: "" });
  };

  const msg = (k: keyof DateForm) =>
    err[k] ? (
      <p className="cal-err" id={`cal-${k}-err`} role="alert">
        {err[k]}
      </p>
    ) : null;

  return (
    <>
      <div className={`cal-scrim${open ? " on" : ""}`} onClick={onClose} aria-hidden="true" />
      <aside className={`cal-drawer glass brk${open ? " on" : ""}`} role="dialog" aria-modal="true" aria-labelledby="cal-add-t" aria-hidden={!open} inert={!open} data-component="vaul-drawer">
        <div className="phead">
          <h2 id="cal-add-t">
            <i>+</i>Add a date
          </h2>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="cal-body" onSubmit={submit} noValidate>
          <p className="cal-note">Heard about a sale the search missed? Type it in — it sits on the orbit with a hollow marker{where ? ` and is filed under ${where}` : ""}.</p>
          <div>
            <label className="mono" htmlFor="cal-date">
              Day of the sale
            </label>
            <div className={`cal-inp${err.date ? " bad" : ""}`}>
              <input ref={first} id="cal-date" type="date" min={today} value={f.date} onChange={set("date")} aria-invalid={!!err.date} aria-describedby={err.date ? "cal-date-err" : undefined} />
            </div>
            {msg("date")}
          </div>
          <div>
            <label className="mono" htmlFor="cal-kind">
              Kind of sale
            </label>
            <div className="cal-inp">
              <select id="cal-kind" value={f.kind} onChange={set("kind")}>
                {DATE_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mono" htmlFor="cal-title">
              What it is
            </label>
            <div className={`cal-inp${err.title ? " bad" : ""}`}>
              <input id="cal-title" value={f.title} onChange={set("title")} placeholder="e.g. Sheriff sale — first offering" maxLength={200} aria-invalid={!!err.title} aria-describedby={err.title ? "cal-title-err" : undefined} />
            </div>
            {msg("title")}
          </div>
          <div>
            <label className="mono" htmlFor="cal-url">
              Where you heard it (link, optional)
            </label>
            <div className={`cal-inp${err.url ? " bad" : ""}`}>
              <input id="cal-url" value={f.url} onChange={set("url")} placeholder="https://" inputMode="url" aria-invalid={!!err.url} aria-describedby={err.url ? "cal-url-err" : undefined} />
            </div>
            {msg("url")}
          </div>
          <div>
            <label className="mono" htmlFor="cal-note">
              Note (optional)
            </label>
            <div className="cal-inp tall">
              <textarea id="cal-note" value={f.note} onChange={set("note")} rows={3} maxLength={400} placeholder="Deposit, start time, what is on the list…" />
            </div>
          </div>
          <div className="cal-foot">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary">
              Put it on the calendar
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}
