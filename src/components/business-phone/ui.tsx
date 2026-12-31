"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { asError, type ApiError, type Load } from "./api";

// ----- messages at the foot of the page --------------------------------------

export interface ToastAction { label: string; run?: () => void; href?: string }
interface Toast { words: string; bad?: boolean; action?: ToastAction; n: number }
interface Say {
  /** "Saved." with an optional Undo. */
  toast: (words: string, undo?: () => void) => void;
  /** A failure in plain words, always with a way on. The request itself was already logged by api(). */
  fail: (e: unknown, action?: ToastAction) => void;
}
const SayContext = createContext<Say>({ toast: () => undefined, fail: () => undefined });
export const useSay = () => useContext(SayContext);

export function Toaster({ children }: { children: ReactNode }) {
  const [now, setNow] = useState<Toast | null>(null), [on, setOn] = useState(false), n = useRef(0);
  const show = useCallback((t: Omit<Toast, "n">) => { setNow({ ...t, n: ++n.current }); setOn(true); }, []);
  useEffect(() => { if (!now) return; const t = setTimeout(() => setOn(false), now.bad ? 12_000 : 6000); return () => clearTimeout(t); }, [now]);
  const say = useMemo<Say>(() => ({
    toast: (words, undo) => show({ words, action: undo && { label: "Undo", run: undo } }),
    fail: (e, action) => show({ words: asError(e).message, bad: true, action: action ?? { label: "Close" } }),
  }), [show]);
  const a = now?.action;
  return <SayContext.Provider value={say}>{children}
    <div id="kit-toast" role={now?.bad ? "alert" : "status"} data-on={on ? "" : undefined} data-bad={now?.bad ? "" : undefined} inert={!on}>{now?.words}{a && (a.href ? <Link href={a.href}>{a.label}</Link> : <button type="button" onClick={() => { setOn(false); a.run?.(); }}>{a.label}</button>)}</div>
  </SayContext.Provider>;
}

// ----- a sheet over the page ---------------------------------------------------

/** Render it to open it. Escape, the backdrop and Close all close it. */
export function Sheet({ title, onClose, children, className = "" }: { title: ReactNode; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => { const d = ref.current!, was = document.activeElement as HTMLElement | null; if (!d.open) d.showModal(); return () => { d.close(); was?.focus?.({ preventScroll: true }); }; }, []);
  return <dialog ref={ref} className={`sheet ${className}`} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); close.current(); }} onClick={(e) => { if (e.target === e.currentTarget) close.current(); }}>
    <button type="button" className="x" onClick={() => close.current()}>Close</button><h2 id={id}>{title}</h2>{children}
  </dialog>;
}

// ----- forms ---------------------------------------------------------------------

/** A button that shows it is working and cannot be pressed twice. */
export function Go({ busy, className = "btn teal", children, ...rest }: { busy?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="submit" {...rest} className={className} aria-busy={busy || undefined} disabled={busy || rest.disabled}>{children}</button>;
}
/** A labelled field with help above and a plain error below. Give the control inside `id={id}` when it is not nested. */
export function Field({ label, help, error, children, className = "" }: { label: ReactNode; help?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return <label className={`f ${className}`}>{label}{help && <span>{help}</span>}{children}{error && <em className="err" role="alert" style={{ fontStyle: "normal" }}>{error}</em>}</label>;
}
export function Switch({ label, help, on, set, disabled }: { label: ReactNode; help?: ReactNode; on: boolean; set: (on: boolean) => void; disabled?: boolean }) {
  return <label className="sw"><span>{label}{help && <small>{help}</small>}</span><input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => set(e.target.checked)} /></label>;
}
/** Runs one request at a time: `busy` while it runs, false when it failed. The failure is shown for you. */
export function useDo() {
  const { fail } = useSay(), [busy, setBusy] = useState(""), running = useRef(false);
  const run = useCallback(async (work: () => Promise<unknown>, name = "yes", onError?: (e: ApiError) => boolean | void): Promise<boolean> => {
    if (running.current) return false;
    running.current = true; setBusy(name);
    try { await work(); return true; }
    catch (e) { const err = asError(e); if (!onError?.(err)) fail(err, err.code === "no_plan" ? { label: "Choose a plan", href: "/apps/business-phone/dashboard/billing" } : undefined); return false; }
    finally { running.current = false; setBusy(""); }
  }, [fail]);
  return { busy, run };
}

// ----- what a page shows while it has nothing to show ----------------------------

export const Waiting = ({ rows = 2 }: { rows?: number }) => <div className="stack" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <span key={i} className="wait-line" />)}</div>;

export function Trouble({ error, retry, help }: { error: ApiError; retry?: () => void; help?: ReactNode }) {
  return <div className={`tell ${error.notConnected ? "" : "bad"}`} role="alert"><span>{error.message}</span>{retry && !error.notConnected && <button type="button" className="btn line small" onClick={retry}>Try again</button>}{help}</div>;
}
/** Loading, then the failure with a way on, then the page. Old data stays up when only a refresh failed. */
export function Loaded<T>({ from, rows, children, help }: { from: Load<T>; rows?: number; help?: ReactNode; children: (data: T) => ReactNode }) {
  if (from.data === null) return from.error ? <Trouble error={from.error} retry={() => void from.reload()} help={help} /> : <Waiting rows={rows} />;
  return <>{from.error && <div style={{ marginBottom: 16 }}><Trouble error={from.error} retry={() => void from.reload()} help={help} /></div>}{children(from.data)}</>;
}
export const Empty = ({ title, children, actions }: { title?: string; children?: ReactNode; actions?: ReactNode }) => <div className="empty">{title && <h2 style={{ fontSize: "2.200rem" }}>{title}</h2>}{children}{actions && <div className="acts">{actions}</div>}</div>;

// ----- small pieces ------------------------------------------------------------------

export const Li = ({ a, b, c }: { a: ReactNode; b?: ReactNode; c?: ReactNode }) => <div className="li"><span>{a}</span><span className="num">{b}</span>{c && <small>{c}</small>}</div>;
export const Meter = ({ name, used, of }: { name: string; used: number; of: number }) => <div className="meter"><p>{name}<span className="num">{used.toLocaleString("en-US")} of {of.toLocaleString("en-US")}</span></p><div><i style={{ width: `${of ? Math.min(100, (used / of) * 100) : 0}%`, ...(used > of ? { background: "var(--coral)" } : {}) }} /></div></div>;
export const St = ({ kind = "", children }: { kind?: "" | "warn" | "bad" | "off"; children: ReactNode }) => <span className={`st ${kind}`}>{children}</span>;
/** One choice out of a few, as pills. */
export function Tabs<T extends string>({ label, list, now, pick, className = "tabs" }: { label: string; list: [T, ReactNode][]; now: T; pick: (v: T) => void; className?: string }) {
  return <div className={className} role="group" aria-label={label}>{list.map(([v, n]) => <button key={v} type="button" aria-pressed={v === now} onClick={() => pick(v)}>{n}</button>)}</div>;
}
