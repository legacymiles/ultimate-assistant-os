"use client";

// Effects for one shot in Director: techniques, by name, searchable. Not
// styles: a style is the whole film's treatment and lives in its own place.
// Each says whether this shot can carry it, and if not, why not.

import { useMemo, useState } from "react";
import { carries, type ShotLook } from "@/lib/seedance/vfx/look";
import { canRender, FAMILY_NAME, techniqueById, TECHNIQUES, type TechniqueFamily } from "@/lib/seedance/vfx/techniques";
import "./fx.css";

export function EffectPicker({ value, look, onChange }: { value: string[] | undefined; look: ShotLook | null; onChange: (ids: string[] | undefined) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const picked = value ?? [];
  const groups = useMemo(() => {
    const w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = TECHNIQUES.filter((t) => t.effects.length && w.every((x) => `${t.name} ${t.what} ${FAMILY_NAME[t.family]}`.toLowerCase().includes(x)));
    return (Object.keys(FAMILY_NAME) as TechniqueFamily[]).map((f) => ({ f, list: all.filter((t) => t.family === f) })).filter((g) => g.list.length);
  }, [q]);
  const toggle = (id: string) => onChange(picked.includes(id) ? picked.filter((x) => x !== id) : picked.length < 3 ? [...picked, id] : picked);

  return (
    <div className="fxp" data-component="@shadcn/command">
      <div className="fxp-mode" role="radiogroup" aria-label="Effects on this shot">
        <button type="button" role="radio" aria-checked={value === undefined} onClick={() => { onChange(undefined); setOpen(false); }}>The style decides</button>
        <button type="button" role="radio" aria-checked={!!value && !value.length} onClick={() => { onChange([]); setOpen(false); }}>Keep it clean</button>
        <button type="button" role="radio" aria-checked={picked.length > 0 || open} onClick={() => setOpen(true)}>I&apos;ll pick</button>
      </div>
      {picked.map((id) => {
        const t = techniqueById(id);
        if (!t) return null;
        const can = carries(t, look);
        return (
          <div key={id} className="fxp-on">
            <b>{t.name}</b>
            <span>{t.what}</span>
            <em className={can.ok ? "" : "is-no"}>{!look ? "Checked when it's made: this shot hasn't been watched yet" : can.ok ? "Fits this shot" : `Can't go on this shot: ${can.why}`}</em>
            <button type="button" onClick={() => toggle(id)} aria-label={`Take ${t.name} off this shot`}>Take it off</button>
          </div>
        );
      })}
      {(open || picked.length > 0) && (
        <>
          <label className="fxp-q"><span className="mvc-sr">Search effects</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} placeholder="Search effects: smoke, frame, slow…" /></label>
          {open && (
            <div className="fxp-list" role="listbox" aria-label="Effects" aria-multiselectable="true">
              {groups.map((g) => (
                <div key={g.f} role="group" aria-label={FAMILY_NAME[g.f]}>
                  <h4>{FAMILY_NAME[g.f]}</h4>
                  {g.list.map((t) => {
                    const works = canRender(t);
                    const can = works ? carries(t, look) : { ok: false, why: t.limit ?? "this PC can't make it yet" };
                    return (
                      <button key={t.id} type="button" role="option" aria-selected={picked.includes(t.id)} disabled={!picked.includes(t.id) && (!can.ok || picked.length >= 3)} onClick={() => toggle(t.id)}>
                        <b>{t.name}</b>
                        <span>{can.ok ? t.what : `Can't here: ${can.why}`}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
              {!groups.length && <p>No effect matches “{q}”. <button type="button" onClick={() => setQ("")}>Show them all</button></p>}
            </div>
          )}
          <p className="fxp-help">{picked.length >= 3 ? "That's three, the most one shot takes. Take one off to swap it." : "Up to three. One or two, placed well, beat ten."}</p>
        </>
      )}
    </div>
  );
}
