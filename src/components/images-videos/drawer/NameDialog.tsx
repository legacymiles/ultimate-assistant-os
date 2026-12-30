"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ApiFailure } from "@/lib/images-videos/client";
import { asFailure } from "../shell/Kitchen";

/** Ask for a name. Stays open, with what was typed, until the server says it's saved. */
export function NameDialog({ title, start = "", yes, placeholder, save, onClose }: {
  title: string; start?: string; yes: string; placeholder?: string; save: (name: string) => Promise<void>; onClose: () => void;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(start);
  const [wrong, setWrong] = useState("");
  const [way, setWay] = useState<ApiFailure["button"] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!dlg.current?.open) dlg.current?.showModal(); }, []);
  const go = async () => {
    const v = name.trim();
    if (!v) return setWrong("Give it a name first.");
    setBusy(true); setWrong(""); setWay(null);
    try { await save(v); onClose(); } catch (e) { const f = asFailure(e, "images-videos/albums"); setWrong(f.message); setWay(f.button); setBusy(false); }
  };
  return (
    <dialog ref={dlg} className="dlg" aria-labelledby="iv-name-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2 id="iv-name-title">{title}</h2>
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void go(); }}>
        <p>
          <input className="field" aria-label="Album name" aria-invalid={!!wrong} aria-describedby={wrong ? "iv-name-wrong" : undefined} placeholder={placeholder} maxLength={80} value={name} onChange={(e) => { setName(e.target.value); setWrong(""); setWay(null); }} autoFocus />
          {wrong && <b id="iv-name-wrong" role="alert" style={{ display: "block", color: "var(--tom)", marginTop: 8 }}>{wrong}</b>}
          {way?.href && <Link className="back" href={way.href} onClick={onClose}>{way.label}</Link>}
        </p>
        <div className="row">
          <button className="btn" disabled={busy}>{busy ? "Saving…" : yes}</button>
          <button type="button" className="btn line" onClick={onClose}>Never mind</button>
        </div>
      </form>
    </dialog>
  );
}
