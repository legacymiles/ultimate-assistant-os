"use client";

// Writing on the back: typed, or said out loud. A spoken note keeps the sound
// and, where the browser can listen, the words too.

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/images-videos/client";
import { ago } from "@/lib/images-videos/format";
import type { NoteView } from "@/lib/images-videos/types";
import { recordNote, useDictation, type Recording } from "@/lib/images-videos/voice";
import { useKitchen } from "../shell/Kitchen";

export function NoteList({ notes, fileId, onChange }: { notes: NoteView[]; fileId: string; onChange: (n: NoteView[]) => void }) {
  const { say, oops, sure } = useKitchen();
  const [busy, setBusy] = useState("");
  const remove = async (n: NoteView) => {
    if (n.audio && !(await sure({ title: "Rub this one out?", text: "The recording goes with it, and we can't bring a voice back.", yes: "Rub it out" }))) return;
    setBusy(n.id);
    try {
      onChange(await api.del<NoteView[]>(`files/${fileId}/notes?note=${n.id}`));
      // A voice can't be put back, so only written words offer Undo.
      say("Rubbed out.", n.audio ? undefined : async () => { onChange(await api.post<NoteView[]>(`files/${fileId}/notes`, { body: n.body, source: n.source })); });
    } catch (e) { oops(e, () => void remove(n)); } finally { setBusy(""); }
  };
  return (
    <ul className="notes">
      {notes.map((n) => (
        <li key={n.id}>
          <p>{n.body}</p>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- the words are written right above it */}
          {n.audio && <audio controls preload="none" src={n.audio} aria-label={`Voice note: ${n.body}`} />}
          <small>{n.source === "spoken" ? "Said" : "Written"} {ago(n.at)}<button type="button" className="txt" disabled={busy === n.id} aria-label={`Rub out: ${n.body}`} onClick={() => void remove(n)}>Rub it out</button></small>
        </li>
      ))}
    </ul>
  );
}

export function NoteForm({ fileId, talk, onSaved }: { fileId: string; talk: number; onSaved: (n: NoteView[]) => void }) {
  const { say, oops } = useKitchen();
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(false);
  const words = useRef("");
  const rec = useRef<Recording | null>(null);
  /** Kept when a save fails, so nobody has to say it twice. */
  const sound = useRef<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const write = (v: string) => { words.current = v; setText(v); setWrong(""); };
  const hear = useDictation(() => words.current, write);
  const stopHearing = hear.stop;
  useEffect(() => () => rec.current?.cancel(), []);

  const save = useCallback(async () => {
    const body = words.current.trim();
    if (!body && !sound.current) { setWrong("Write or say something first."); box.current?.focus(); return; }
    setBusy(true); setWrong("");
    try {
      const notes = await api.post<NoteView[]>(`files/${fileId}/notes`, { body, source: sound.current ? "spoken" : "typed", ...(sound.current ? { audioDataUrl: sound.current } : {}) });
      const spoke = !!sound.current;
      sound.current = null; words.current = ""; setText("");
      onSaved(notes);
      say(spoke ? (body ? "Heard you. It's written on the back." : "Kept your voice. This browser couldn't write the words down.") : "Written on the back. You can search those words now.");
    } catch (e) { oops(e, () => void save()); } finally { setBusy(false); }
  }, [fileId, onSaved, say, oops]);

  const finish = useCallback(async () => {
    const r = rec.current;
    rec.current = null;
    if (!r) return;
    stopHearing(); setOn(false);
    try {
      const got = await r.stop();
      if (!got) return setWrong("Nothing came through the mic. Try once more, or type it.");
      sound.current = got.audioDataUrl;
      await save();
    } catch (e) { oops(e); }
  }, [stopHearing, save, oops]);

  const start = useCallback(async () => {
    setWrong(""); sound.current = null;
    const r = await recordNote(() => void finish());
    if (!r) return setWrong("The mic is off for this site. Turn it on beside the web address, or type it here.");
    rec.current = r; setOn(true);
    if (hear.supported && !hear.on) hear.toggle();
  }, [finish, hear]);

  // "Say something" on the strip above starts the same recording.
  const begin = useRef(start);
  begin.current = start;
  const asked = useRef(talk);
  useEffect(() => {
    if (talk === asked.current) return;
    asked.current = talk;
    box.current?.scrollIntoView({ block: "center" });
    if (!rec.current) void begin.current();
  }, [talk]);

  return (
    <form noValidate style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); if (busy) return; if (rec.current) void finish(); else void save(); }}>
      <label htmlFor="iv-note">Write on the back</label>
      <input id="iv-note" ref={box} className="field" placeholder="Who, where, what was funny" maxLength={2000} value={text} onChange={(e) => write(e.target.value)} aria-invalid={!!wrong} aria-describedby={wrong ? "iv-note-wrong" : undefined} />
      {wrong && <b id="iv-note-wrong" role="alert" style={{ color: "var(--tom)" }}>{wrong}</b>}
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn" data-primary disabled={busy}>{busy ? "Saving…" : "Save the note"}</button>
        <button type="button" className={`btn${on ? "" : " line"}`} aria-pressed={on} disabled={busy} onClick={() => void (on ? finish() : start())}>{on ? <><i className="rec-dot" />Listening. Tap to stop</> : "Say it instead"}</button>
      </div>
    </form>
  );
}
