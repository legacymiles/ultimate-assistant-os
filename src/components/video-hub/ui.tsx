"use client";

// The small pieces every Video Studio page is built from. Styles: video-hub.css.

import { useEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import type { HubItem } from "@/lib/video-hub/catalog";
import { posterOf } from "@/lib/video-hub/client";
import type { PublishState } from "@/lib/video-hub/library";
import { STATUS_NAME } from "@/lib/video-hub/registry";
import type { RegStatus, VideoRecord } from "@/lib/video-hub/types";
import { Icon } from "../icons";

export type Flash = (text: string, bad?: boolean) => void;

/** What every hub page is handed. */
export interface PageProps {
  flash: Flash;
  /** Go to another section, optionally opening something there. */
  go: (section: SectionId, focus?: string) => void;
  /** Something to open on arrival (a draft, video or registry id). */
  focus: string | null;
  clearFocus: () => void;
}

export type SectionId = "home" | "create" | "planner" | "library" | "analytics" | "registry";

export function Btn({ tone = "plain", size = "md", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "plain" | "hot" | "ghost" | "bad"; size?: "sm" | "md" }) {
  return <button type="button" {...rest} className={`vh-btn is-${tone} is-${size} ${className}`} />;
}

export function IconBtn({ label, tone = "", className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: "" | "yes" | "no" }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={`vh-icon ${tone ? `is-${tone}` : ""} ${className}`}>
      {children}
    </button>
  );
}

export function RegChip({ status }: { status: RegStatus }) {
  return <span className={`vh-chip is-${status}`}>{STATUS_NAME[status]}</span>;
}

export function StateChip({ state, label }: { state: PublishState; label: string }) {
  return <span className={`vh-state is-${state}`}>{label}</span>;
}

export const hueStyle = (hue: number): CSSProperties => ({ ["--h" as string]: hue });

/** A picture for a workflow, style or skill: its still, or its own tint with its initials. */
export function ItemArt({ item, className = "" }: { item: HubItem; className?: string }) {
  return (
    <span className={`vh-art ${className}`} style={hueStyle(item.hue)} aria-hidden>
      {item.still ? <img src={item.still} alt="" loading="lazy" decoding="async" /> : <i>{item.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("")}</i>}
    </span>
  );
}

export function Poster({ video, className = "" }: { video: VideoRecord; className?: string }) {
  const src = posterOf(video);
  return <span className={`vh-poster ${className}`}>{src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <Icon.Film width={22} height={22} />}</span>;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="vh-empty">
      <p className="vh-empty-t">{title}</p>
      {children && <p className="vh-empty-b">{children}</p>}
      {action}
    </div>
  );
}

/** A side sheet on a desktop, a full-height one on a phone. Escape and the backdrop close it; focus goes in and comes back. */
export function Sheet({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== "Tab" || !box.current) return;
      const f = [...box.current.querySelectorAll<HTMLElement>("button:not([disabled]),[href],input:not([disabled]),select,textarea,video[controls],[tabindex='0']")].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      back?.focus?.();
    };
  }, []);
  return (
    <div className="vh-veil" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className={`vh-sheet ${wide ? "is-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header className="vh-sheet-h">
          <h2>{title}</h2>
          <IconBtn label="Close" onClick={onClose}>
            <Icon.Close width={15} height={15} />
          </IconBtn>
        </header>
        <div className="vh-sheet-b">{children}</div>
        {footer && <footer className="vh-sheet-f">{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="vh-field">
      <span className="vh-field-l">{label}</span>
      {children}
      {hint && <span className="vh-field-h">{hint}</span>}
    </label>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="vh-seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} className={value === o.id ? "is-on" : ""} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Filter chips that scroll sideways on a phone. */
export function Chips<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string; count?: number; hue?: number }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="vh-chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} className={`vh-pick ${value === o.id ? "is-on" : ""}`} style={o.hue === undefined ? undefined : hueStyle(o.hue)} onClick={() => onChange(o.id)}>
          {o.hue !== undefined && <i aria-hidden />}
          {o.label}
          {o.count !== undefined && <b>{o.count}</b>}
        </button>
      ))}
    </div>
  );
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const dayText = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
