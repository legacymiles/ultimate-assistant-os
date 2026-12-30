"use client";

// The pieces every page is made of. Styles are in tokens.css.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { api, type ApiFailure } from "@/lib/images-videos/client";
import { clock, tilt } from "@/lib/images-videos/format";
import type { FileView } from "@/lib/images-videos/types";
import { asFailure } from "./Kitchen";

export const HOME = "/apps/images-videos";
export const to = (page: string, id?: string | null) => `${HOME}${page === "table" ? "" : `/${page}`}${id ? `?id=${encodeURIComponent(id)}` : ""}`;

export function Head({ title, lead, back }: { title: ReactNode; lead: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="head">
      <div>{back && <Link className="back" href={back.href}>{back.label}</Link>}<h1>{title}</h1></div>
      <p className="lead">{lead}</p>
    </div>
  );
}

export interface RailItem { title: string; line: string; href?: string; onClick?: () => void }
export function Rail({ page, items }: { page: string; items: RailItem[] }) {
  return (
    <nav className="rail" data-rail={page} aria-label="What you can do here">
      {items.map((i) => i.href
        ? <Link key={i.title} href={i.href}><b>{i.title}</b>{i.line}</Link>
        : <button key={i.title} type="button" onClick={i.onClick}><b>{i.title}</b>{i.line}</button>)}
    </nav>
  );
}

/** A picture, or words in its place. Never an empty box. */
export function Pic({ file, alt }: { file: FileView | null; alt?: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [file?.preview]);
  if (!file?.preview || broken) return <span className="noprev">{file ? file.name : "No picture yet"}</span>;
  // eslint-disable-next-line @next/next/no-img-element -- private previews from our own route, already sized
  return <img src={file.preview} alt={alt ?? file.caption} draggable={false} loading="lazy" onError={() => setBroken(true)} />;
}

export function Print({ file, i = 0, href, style, children }: { file: FileView; i?: number; href?: string | null; style?: CSSProperties; children?: ReactNode }) {
  const inner = <><Pic file={file} />{file.durationMs !== null && file.kind === "video" && <b className="dur">▶ {clock(file.durationMs)}</b>}<span>{file.caption}</span>{children}</>;
  const css = { "--a": `${tilt(i)}deg`, ...style } as CSSProperties;
  return href === null ? <div className="print" style={css}>{inner}</div> : <Link className="print" style={css} href={href ?? to("photo", file.id)}>{inner}</Link>;
}

export function Blanks({ n = 5 }: { n?: number }) {
  return <div className="blanks" role="status" aria-label="Getting your pictures">{Array.from({ length: n }, (_, i) => <div key={i} className="blank" style={{ "--a": `${tilt(i)}deg` } as CSSProperties}><i /></div>)}</div>;
}

export function Oops({ error, retry }: { error: ApiFailure; retry: () => void }) {
  return (
    <section className="note oops" role="alert">
      <h2>Well, that didn&apos;t work</h2>
      <p>{error.message}</p>
      <div className="row">{error.button.href ? <Link className="btn" href={error.button.href}>{error.button.label}</Link> : <button className="btn" onClick={error.button.action === "back" ? () => window.history.back() : retry}>{error.button.label}</button>}</div>
    </section>
  );
}

export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <section className="note oops"><h2>{title}</h2><p>{children}</p>{action && <div className="row">{action}</div>}</section>;
}

export function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button type="button" className="sw" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />;
}

/** One GET, with loading, failure and "do it again". Pass null to wait. */
export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const turn = useRef(0);
  const reload = useCallback(async () => {
    if (path === null) return;
    const mine = ++turn.current;
    setLoading(true);
    try {
      const v = await api.get<T>(path);
      if (mine === turn.current) { setData(v); setError(null); }
    } catch (e) {
      if (mine === turn.current) setError(asFailure(e, `images-videos/${path.split(/[/?]/)[0]}`));
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => { setData(null); setError(null); void reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}
