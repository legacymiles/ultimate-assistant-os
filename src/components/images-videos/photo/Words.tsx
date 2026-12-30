"use client";

import Link from "next/link";
import { useState, type RefObject } from "react";
import { api } from "@/lib/images-videos/client";
import type { WordView } from "@/lib/images-videos/types";
import { asFailure, useKitchen } from "../shell/Kitchen";
import { to } from "../shell/parts";

export function Words({ words, fileId, box, onChange }: { words: WordView[]; fileId: string; box: RefObject<HTMLInputElement | null>; onChange: (w: WordView[]) => void }) {
  const { say, oops } = useKitchen();
  const [taking, setTaking] = useState(false);
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState("");
  const kept = words.filter((w) => w.state === "kept"), maybe = words.filter((w) => w.state === "suggested");
  const put = (label: string, kind?: WordView["kind"]) => api.post<WordView[]>(`files/${fileId}/words`, { label, ...(kind ? { kind } : {}), source: "typed" });

  const yes = async (list: WordView[]) => {
    setBusy("maybe");
    try { let now = words; for (const w of list) now = await put(w.label, w.kind); onChange(now); } catch (e) { oops(e, () => void yes(list)); } finally { setBusy(""); }
  };
  const off = async (w: WordView) => {
    setBusy(w.id);
    try {
      onChange(await api.del<WordView[]>(`files/${fileId}/words?word=${w.id}`));
      say(w.state === "suggested" ? `Not ${w.label}. We won't ask again.` : `${w.label} is off this one.`, async () => { onChange(await put(w.label, w.kind)); });
    } catch (e) { oops(e, () => void off(w)); } finally { setBusy(""); }
  };
  const add = async () => {
    const v = text.trim();
    if (!v) { setWrong("Type a word first."); box.current?.focus(); return; }
    setBusy("add"); setWrong("");
    try { onChange(await put(v)); setText(""); } catch (e) { setWrong(asFailure(e, "images-videos/words").message); } finally { setBusy(""); }
  };
  return (
    <>
      {kept.length > 0 ? (
        <div className="tags">
          {kept.map((w) => taking
            ? <button key={w.id} type="button" className="off" disabled={busy === w.id} onClick={() => void off(w)}>Take off {w.label}</button>
            : <Link key={w.id} href={`${to("find")}?q=${encodeURIComponent(w.label)}`} aria-label={`Find more: ${w.label}`}>{w.label}</Link>)}
        </div>
      ) : <p>No words on it yet. Add one and Find will know it.</p>}
      {kept.length > 0 && <button type="button" className="txt" aria-pressed={taking} onClick={() => setTaking(!taking)}>{taking ? "Done taking words off" : "Take a word off"}</button>}
      {maybe.length > 0 && (
        <div className="maybe">
          <h3>Did we get these right?</h3>
          <ul>{maybe.map((w) => (
            <li key={w.id}>{w.label}
              <button type="button" className="txt" disabled={!!busy} aria-label={`Yes, ${w.label}`} onClick={() => void yes([w])}>Yes</button>
              <button type="button" className="txt" disabled={!!busy} aria-label={`No, not ${w.label}`} onClick={() => void off(w)}>No</button>
            </li>
          ))}</ul>
          {maybe.length > 1 && <button type="button" className="txt" disabled={!!busy} onClick={() => void yes(maybe)}>Yes to all of them</button>}
        </div>
      )}
      <form className="add" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) void add(); }}>
        <div style={{ flex: 1 }}><label htmlFor="iv-word-add">Add a word</label><input id="iv-word-add" ref={box} className="field" maxLength={60} placeholder="A name, a place, a holiday" value={text} onChange={(e) => { setText(e.target.value); setWrong(""); }} aria-invalid={!!wrong} aria-describedby={wrong ? "iv-word-wrong" : undefined} /></div>
        <button className="btn line" disabled={busy === "add"}>{busy === "add" ? "Adding…" : "Add"}</button>
      </form>
      {wrong && <b id="iv-word-wrong" role="alert" style={{ color: "var(--tom)" }}>{wrong}</b>}
    </>
  );
}
