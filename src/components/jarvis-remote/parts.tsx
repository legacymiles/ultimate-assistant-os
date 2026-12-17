"use client";

// Shared pieces: the spotlight device card, the device picture, sheets, buttons.

import { motion, useMotionTemplate, useMotionValue } from "motion/react";
import {
  AirVent, Blinds, Fan, Lamp, Plug, Power, Speaker, Thermometer, ToggleRight, Tv, Wifi, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { KIND_LABEL } from "@/lib/jarvis-remote/engine";
import type { Device, Kind } from "@/lib/jarvis-remote/types";

export const KIND_ICON: Record<Kind, LucideIcon> = {
  light: Lamp, tv: Tv, speaker: Speaker, fan: Fan, thermostat: Thermometer, ac: AirVent, plug: Plug, switch: ToggleRight, curtain: Blinds, other: Wifi,
};

/** The device's picture, or a large drawing of its kind with make and model. */
export function Picture({ d, className = "" }: { d: Device; className?: string }) {
  const [broken, setBroken] = useState(false);
  const Icon = KIND_ICON[d.kind];
  const src = d.photo && !broken ? `/api/jarvis-remote/photo?d=${encodeURIComponent(d.id)}&v=${encodeURIComponent(d.photo.at)}` : null;
  return (
    <div className={`jr-pic ${className}`} data-on={d.state.on ? "" : undefined} style={d.state.on && d.state.color ? { ["--lamp" as string]: d.state.color } : undefined}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, session-gated picture
        <img src={src} alt={`${d.brand} ${d.model}`} onError={() => setBroken(true)} />
      ) : (
        <span className="jr-pic-draw">
          <Icon aria-hidden strokeWidth={1.1} />
          <span>{d.brand === "Practice" ? `Practice ${KIND_LABEL[d.kind].toLowerCase()}` : `${d.brand} ${d.model}`}</span>
        </span>
      )}
      {d.photo && !d.photo.confirmed ? <span className="jr-pic-note">Suggested photo</span> : null}
    </div>
  );
}

/**
 * Aceternity's Card Spotlight: a light that follows the pointer so the card you
 * are about to press stands out. Their canvas dot effect is left out (one WebGL
 * context per card is too heavy for a list of devices).
 */
export function SpotlightCard({ children, className = "", active }: { children: ReactNode; className?: string; active?: boolean }) {
  const x = useMotionValue(-400);
  const y = useMotionValue(-400);
  const mask = useMotionTemplate`radial-gradient(320px circle at ${x}px ${y}px, white, transparent 80%)`;
  return (
    <div
      className={`jr-spot ${className}`}
      data-component="@aceternity/card-spotlight"
      data-active={active ? "" : undefined}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        x.set(e.clientX - box.left);
        y.set(e.clientY - box.top);
      }}
    >
      <motion.div aria-hidden className="jr-spot-light" style={{ maskImage: mask, WebkitMaskImage: mask }} />
      {children}
    </div>
  );
}

export function PowerButton({ d, onPress }: { d: Device; onPress: () => void }) {
  return (
    <button type="button" className="jr-btn jr-power" aria-pressed={Boolean(d.state.on)} onClick={onPress} disabled={!d.online}>
      <Power aria-hidden />
      {d.state.on ? "Turn off" : "Turn on"}
    </button>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  // Keyboard focus goes into the sheet, and back to what opened it afterwards.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => before?.focus();
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return (
    <div className="jr-scrim" onClick={onClose}>
      <motion.section
        className="jr-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 320, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="jr-sheet-head">
          <h2>{title}</h2>
          <button ref={close} type="button" className="jr-btn jr-icon" onClick={onClose} aria-label="Close" title="Close">
            <X aria-hidden />
          </button>
        </header>
        {children}
      </motion.section>
    </div>
  );
}

export function Empty({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="jr-empty">
      <Icon aria-hidden strokeWidth={1.2} />
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
    </div>
  );
}
