"use client";

// The kitchen every page is in: who is here, the little messages with Undo,
// and "are you sure?". Mounted once by the layout.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiFailure } from "@/lib/images-videos/client";
import { reportCaught } from "@/lib/site-errors/client";
import type { Me } from "@/lib/images-videos/types";

interface Say { text: string; undo?: () => void | Promise<void>; button?: { label: string; run: () => void } }
interface Sure { title: string; text: string; yes: string; no?: string; /** Make them type this word first. */ word?: string }
interface Kitchen {
  me: Me | null;
  meError: ApiFailure | null;
  refreshMe: () => Promise<void>;
  say: (text: string, undo?: Say["undo"]) => void;
  /** Say what went wrong, with a way out. Unknown errors are logged here. */
  oops: (err: unknown, retry?: () => void) => void;
  sure: (q: Sure) => Promise<boolean>;
}
const Ctx = createContext<Kitchen | null>(null);
export function useKitchen(): Kitchen {
  const k = useContext(Ctx);
  if (!k) throw new Error("useKitchen outside the Images & Videos layout");
  return k;
}

export function asFailure(err: unknown, where = "images-videos/page"): ApiFailure {
  if (err instanceof ApiFailure) return err;
  reportCaught(err, where);
  return new ApiFailure("Something slipped on our side. Nothing was lost.", "page", 0, { label: "Try again", action: "retry" });
}

export function KitchenProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [meError, setMeError] = useState<ApiFailure | null>(null);
  const [msg, setMsg] = useState<Say | null>(null);
  const [q, setQ] = useState<(Sure & { done: (v: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState("");
  const dlg = useRef<HTMLDialogElement>(null);
  const timer = useRef(0);

  const refreshMe = useCallback(async () => {
    try { setMe(await api.get<Me>("me")); setMeError(null); } catch (e) { setMeError(asFailure(e, "images-videos/me")); }
  }, []);
  useEffect(() => { void refreshMe(); }, [refreshMe]);

  const show = useCallback((m: Say) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    // A message with a button waits longer: it may be the only way to undo.
    timer.current = window.setTimeout(() => setMsg(null), m.undo || m.button ? 10_000 : 5_000);
  }, []);
  const say = useCallback((text: string, undo?: Say["undo"]) => show({ text, undo }), [show]);
  const oops = useCallback((err: unknown, retry?: () => void) => {
    const f = asFailure(err);
    const go = f.button.href ? () => window.location.assign(f.button.href!) : f.button.action === "back" ? () => window.history.back() : retry;
    show({ text: f.message, button: go ? { label: f.button.label, run: go } : undefined });
  }, [show]);
  const sure = useCallback((s: Sure) => new Promise<boolean>((done) => { setTyped(""); setQ({ ...s, done }); }), []);
  useEffect(() => { if (q && !dlg.current?.open) dlg.current?.showModal(); }, [q]);
  const answer = (v: boolean) => { q?.done(v); setQ(null); dlg.current?.close(); };

  const value = useMemo(() => ({ me, meError, refreshMe, say, oops, sure }), [me, meError, refreshMe, say, oops, sure]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <dialog ref={dlg} className="dlg" aria-labelledby="iv-sure" onCancel={(e) => { e.preventDefault(); answer(false); }}>
        {q && (
          <form onSubmit={(e) => { e.preventDefault(); if (!q.word || typed.trim().toUpperCase() === q.word) answer(true); }}>
            <h2 id="iv-sure">{q.title}</h2>
            <p>{q.text}</p>
            {q.word && <p><label htmlFor="iv-word">Type {q.word} to go ahead</label><input id="iv-word" className="field" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></p>}
            <div className="row">
              <button className="btn" disabled={!!q.word && typed.trim().toUpperCase() !== q.word}>{q.yes}</button>
              <button type="button" className="btn line" onClick={() => answer(false)}>{q.no ?? "Never mind"}</button>
            </div>
          </form>
        )}
      </dialog>
      <div className={`say${msg ? " on" : ""}`} role="status">
        {msg && <span>{msg.text}</span>}
        {msg?.undo && <button onClick={async () => { const u = msg.undo!; setMsg(null); try { await u(); } catch (e) { oops(e, () => void u()); } }}>Undo</button>}
        {msg?.button && <button onClick={() => { setMsg(null); msg.button!.run(); }}>{msg.button.label}</button>}
      </div>
    </Ctx.Provider>
  );
}
