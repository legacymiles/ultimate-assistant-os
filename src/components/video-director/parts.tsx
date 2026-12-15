"use client";

// Small shared pieces: category icons, the feature rail, the toast.

import { Clapperboard, Megaphone, Music2, Palette, Sparkles, type LucideIcon } from "lucide-react";
import type { CategoryId } from "@/lib/video-director/types";

export const CAT_ICON: Record<CategoryId, LucideIcon> = {
  film: Clapperboard,
  music: Music2,
  style: Palette,
  commercial: Megaphone,
  custom: Sparkles,
};

export interface RailItem {
  icon: LucideIcon;
  label: string;
  line: string;
  onClick?: () => void;
}

/** The page introducing itself: what it can do, in words, always visible. */
export function FeatureRail({ page, items, className = "vd-rail" }: { page: string; items: RailItem[]; className?: string }) {
  return (
    <nav className={className} data-rail={page} aria-label="What you can do here">
      {items.map((it) => {
        const Icon = it.icon;
        const body = (
          <>
            <Icon size={22} aria-hidden />
            <div>
              <b>{it.label}</b>
              <span>{it.line}</span>
            </div>
          </>
        );
        return it.onClick ? (
          <button key={it.label} type="button" className="vd-rail-item" onClick={it.onClick}>
            {body}
          </button>
        ) : (
          <div key={it.label} className="vd-rail-item">
            {body}
          </div>
        );
      })}
    </nav>
  );
}

export function Toast({ text, bad, onDone }: { text: string; bad?: boolean; onDone: () => void }) {
  return (
    <div className={`vd-toast${bad ? " bad" : ""}`} role="status" onAnimationEnd={onDone}>
      {text}
    </div>
  );
}

export function scoreColor(n: number | undefined): string {
  if (n == null) return "var(--vd-ink-3)";
  return n >= 7 ? "var(--vd-ok)" : n >= 5 ? "var(--vd-warn)" : "var(--vd-bad)";
}

export function ago(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
