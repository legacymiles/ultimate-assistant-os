"use client";

// Create Music › Song Creator: pick saved Soundprints for the AI Producer.
//
// Only an id + version leaves this component. The produce route loads that
// version's FULL prompt from the owner's library itself, so what reaches the
// producer is exactly what was saved. Up to four; each removable; clashes
// between them are shown in plain words, and the person's own idea decides.

import { useEffect, useMemo, useRef, useState } from "react";
import { getPrint, listPrints } from "@/lib/soundprint/client";
import { conflictsBetween, type SoundprintForSong } from "@/lib/soundprint/generation";
import type { SoundprintPick } from "@/lib/soundprint/handoff";
import type { SoundprintSummary } from "@/lib/soundprint/types";
import { reportCaught } from "@/lib/site-errors/client";
import "./soundprint.css";

const MAX = 4;

export function SoundprintPicker({ picked, onChange, idea, producerOn, onProducerOn }: { picked: SoundprintPick[]; onChange: (p: SoundprintPick[]) => void; idea: string; producerOn: boolean; onProducerOn: () => void }) {
  const [items, setItems] = useState<SoundprintSummary[] | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [full, setFull] = useState<SoundprintForSong[]>([]);
  const box = useRef<HTMLDivElement>(null);

  const load = () => {
    setErr("");
    listPrints()
      .then((l) => setItems(l.filter((i) => i.status === "saved")))
      .catch((e) => {
        setErr((e as Error).message);
        setItems([]);
      });
  };
  useEffect(load, []);

  // The picked versions in full, only to spot clashes on screen.
  const key = picked.map((p) => `${p.id}@${p.version}`).join(",");
  useEffect(() => {
    let alive = true;
    if (picked.length < 2) return setFull([]);
    Promise.all(
      picked.map(async (p) => {
        const r = await getPrint(p.id);
        const v = r.versions.find((x) => x.version === p.version) ?? r.versions[r.versions.length - 1];
        return v ? { id: r.id, name: v.spec.name, version: v.version, spec: v.spec } : null;
      }),
    )
      .then((l) => alive && setFull(l.filter((x): x is SoundprintForSong => !!x)))
      .catch((e) => reportCaught(e, "soundprint/picker-clash"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const clashes = useMemo(() => (full.length > 1 ? conflictsBetween(full, idea) : []), [full, idea]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (items ?? []).filter((i) => !s || i.name.toLowerCase().includes(s) || i.tags.some((t) => t.toLowerCase().includes(s)));
  }, [items, q]);

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [open]);

  const toggle = (s: SoundprintSummary) => {
    if (picked.some((p) => p.id === s.id)) onChange(picked.filter((p) => p.id !== s.id));
    else if (picked.length < MAX) onChange([...picked, { id: s.id, version: s.version, name: s.name }]);
  };

  return (
    <div className="spk" ref={box}>
      <span className="mc-field-l">
        Soundprints
        <i>optional — the full saved prompt goes to the AI Producer; your idea wins where they disagree</i>
      </span>
      <div className="spk-combo" role="combobox" aria-expanded={open} aria-haspopup="listbox" aria-controls="spk-list" data-component="command">
        <input
          className="mc-input"
          value={q}
          onFocus={() => setOpen(true)}
          onChange={(e) => (setQ(e.target.value), setOpen(true), setActive(0))}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, shown.length - 1));
            else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
            else if (e.key === "Enter" && open && shown[active]) {
              e.preventDefault();
              toggle(shown[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={items === null ? "Loading your Soundprints…" : items.length ? "⌕ Pick a Soundprint…" : "No saved Soundprints yet"}
          aria-label="Pick a Soundprint"
          aria-autocomplete="list"
        />
        {open && items !== null && (
          <ul id="spk-list" role="listbox" className="spk-list" aria-multiselectable>
            {!shown.length && (
              <li className="spk-empty">
                {items.length ? "Nothing matches." : "Make one in Classify › Soundprint — upload a song you love and press Create Soundprint."}
              </li>
            )}
            {shown.map((s, i) => {
              const on = picked.some((p) => p.id === s.id);
              return (
                <li key={s.id} role="option" aria-selected={on} className={`spk-it ${i === active ? "is-active" : ""} ${on ? "is-on" : ""}`} onMouseDown={(e) => (e.preventDefault(), toggle(s))} onMouseEnter={() => setActive(i)}>
                  <span className="spx-cover" style={{ "--a": s.hues[0], "--b": s.hues[1], width: 34, height: 34, borderRadius: 9 } as React.CSSProperties} aria-hidden />
                  <span className="spk-nm">
                    <b>{s.name}</b>
                    <small>
                      v{s.version}
                      {s.tags[0] ? ` · ${s.tags.slice(0, 2).join(" · ")}` : ""}
                      {s.bpm ? ` · ${s.bpm} BPM` : ""}
                    </small>
                  </span>
                  <span className="spk-tick">{on ? "✓ picked" : picked.length >= MAX ? "" : "pick"}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {err && (
        <p className="mc-note is-bad">
          Couldn&apos;t load your Soundprints: {err}{" "}
          <button type="button" className="mc-btn mc-btn-s" onClick={load}>
            Try again
          </button>
        </p>
      )}

      {picked.length > 0 && (
        <div className="spk-chosen">
          {picked.map((p) => (
            <span key={p.id} className="spk-chip">
              <b>{p.name}</b> v{p.version}
              <button type="button" aria-label={`Remove ${p.name}`} onClick={() => onChange(picked.filter((x) => x.id !== p.id))}>
                ✕
              </button>
            </span>
          ))}
        </div>
      )}

      {picked.length > 0 && !producerOn && (
        <p className="mc-note is-bad">
          Soundprints only work through the AI Producer — &ldquo;Exactly as typed&rdquo; sends your words alone.{" "}
          <button type="button" className="mc-btn mc-btn-s" onClick={onProducerOn}>
            Switch the AI Producer on
          </button>
        </p>
      )}

      {clashes.length > 0 && (
        <p className="mc-note">
          <b>{clashes.length === 1 ? "1 thing clashes" : `${clashes.length} things clash`}</b> ·{" "}
          {clashes.map((c) => `${c.field}: ${c.values.map((v) => `${v.name} says ${v.value}`).join(" vs ")}`).join("; ")}. Say which you want in your idea; otherwise the first Soundprint wins.
        </p>
      )}
    </div>
  );
}
