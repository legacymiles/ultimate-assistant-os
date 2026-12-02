"use client";

// The page shape every screen shares: a main ledger column, and an optional
// rail that carries whatever is live right now. The rail drops below the main
// column on a narrow screen rather than squeezing it.

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Where the cover band goes: a full-width slot the shell renders right under
 * its top bar. Screens lay out inside a centred column (sometimes beside a
 * rail), so the band is portalled out to run edge to edge.
 */
export const CoverSlot = createContext<HTMLElement | null>(null);
import { cx } from "./ui";

export function Columns({
  children, rail, className,
}: { children: ReactNode; rail?: ReactNode; className?: string }) {
  return (
    <div className={cx("mx-auto w-full max-w-[1320px] px-3 py-3 md:px-4 md:py-4", className)}>
      <div className={cx("grid gap-4", !!rail && "lg:grid-cols-[minmax(0,1fr)_320px]")}>
        <div className="min-w-0">{children}</div>
        {rail && <aside className="min-w-0 space-y-4">{rail}</aside>}
      </div>
    </div>
  );
}

/**
 * The cover band every screen opens with (owner's pick of 2026-12-02, mockup 2
 * "Polished"): espresso, full width under the top bar, a big serif title whose
 * last word is set in ember italic, a line of orientation and the screen's own
 * actions. On the Connect side the same band is the dark holo navy.
 */
export function PageHead({
  title, subtitle, action, eyebrow, accent,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  /** The small caps line above the title. */
  eyebrow?: string;
  /** Which word to set in italic ember; the last word when not given. */
  accent?: string;
}) {
  const slot = useContext(CoverSlot);
  const words = title.split(" ");
  const pick = accent && title.includes(accent) ? accent : words[words.length - 1];
  const at = title.lastIndexOf(pick);
  const before = title.slice(0, at);
  const after = title.slice(at + pick.length);
  const band = (
    <header className="cc-band cc-pagecover">
      <div className="cc-pagecover-inner">
        <div className="min-w-0">
          {eyebrow && <p className="cc-pagecover-eyebrow">{eyebrow}</p>}
          <h1 className="cc-pagecover-title" data-standout="cover-title">
            {before}<em>{pick}</em>{after}
          </h1>
          {subtitle && <p className="cc-pagecover-sub">{subtitle}</p>}
        </div>
        {action && <div className="cc-pagecover-actions">{action}</div>}
      </div>
    </header>
  );
  // Until the shell's slot exists (the very first frame), render in place.
  return slot ? createPortal(band, slot) : band;
}
