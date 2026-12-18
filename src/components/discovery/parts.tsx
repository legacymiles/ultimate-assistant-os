"use client";

// ---------------------------------------------------------------------------
// The pieces every Discovery screen reuses: icons, the scroll reveal, the
// provenance badge, the listing card, the sheet.
//
// One card, three entities. A place, an event and a deal are genuinely
// different rows (the brief insists on that, and the schema keeps them apart),
// but on screen they are the same object with different lines on it — so
// there is one card here rather than three that drift.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState, type ReactNode } from "react";

import { categoryHue, categoryLabel } from "@/lib/discovery/categories";
import type { CategoryId } from "@/lib/discovery/types";

// ----- icons -------------------------------------------------------------
// Line icons, 22px, one stroke weight. Never an emoji (house-standard), and
// never on their own: every icon in this app sits beside its own word.

const ICONS: Record<string, string> = {
  discover: "M4 7h16M4 12h10M4 17h7",
  map: "m9 4-5 2.4v13.2L9 17l6 3 5-2.4V4.4L15 7zM9 4v13M15 7v13",
  events: "M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 3.5v4M15.5 3.5v4",
  collections: "M4 6.5h7v5H4zM13 6.5h7v11H13zM4 13.5h7v4H4z",
  deals: "m12 3 2.5 5.2 5.5.8-4 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4-3.9 5.5-.8z",
  community: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16.5 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM2.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5M15 14.8c2.8.2 4.5 2 4.5 4.7",
  agent: "M12 3.2 20 7.6v8.8L12 20.8 4 16.4V7.6zM12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2z",
  admin: "M4.5 19.5V9.2l7.5-4.7 7.5 4.7v10.3zM9.5 19.5v-5.8h5v5.8",
  heart: "M12 20s-7.5-4.3-7.5-9.3A4.2 4.2 0 0 1 12 8.2a4.2 4.2 0 0 1 7.5 2.5C19.5 15.7 12 20 12 20z",
  bookmark: "M6.5 4.5h11v15l-5.5-3.6-5.5 3.6z",
  gas: "M5.5 20.5V5.2c0-.9.7-1.7 1.7-1.7h4.6c1 0 1.7.8 1.7 1.7v15.3M4.5 20.5h11M6 10.5h8M15.5 8.5l2.5 2.3v6.4a1.6 1.6 0 1 0 3.2 0V12",
  cake: "M4.5 20.5v-5.3c0-1 .8-1.9 1.9-1.9h11.2c1 0 1.9.9 1.9 1.9v5.3zM4.5 20.5h15M8 13.3V9.8M12 13.3V9.5M16 13.3V9.8M8 7.2V6M12 6.9V5.6M16 7.2V6",
  wallet: "M3.5 7.5h17v12h-17zM3.5 11.2h17M16.5 15.4h2M3.5 7.5 15 4.2l1 3.3",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.2 16.2 21 21",
  pin: "M12 21.5s7-6.3 7-11.2A7 7 0 1 0 5 10.3c0 4.9 7 11.2 7 11.2zM12 12.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2z",
  list: "M4.5 7h15M4.5 12h15M4.5 17h15",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  check: "m5 12.5 4.5 4.5L19 7.5",
  clock: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2",
  spark: "M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6.3 6.3l2.8 2.8M14.9 14.9l2.8 2.8M17.7 6.3l-2.8 2.8M9.1 14.9l-2.8 2.8",
  shield: "M12 3.5 19 6v6c0 4-3 7-7 8.5C8 19 5 16 5 12V6z",
  flag: "M6 21V4.5h11l-2 3.5 2 3.5H6",
};

export function Icon({ name, size = 22 }: { name: keyof typeof ICONS | string; size?: number }) {
  const d = ICONS[name] ?? ICONS.discover;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ----- scroll reveal ------------------------------------------------------

/** Fades a block up the first time it comes into view. Once, never again. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }

    // Three ways in, because the one that matters is that nothing stays
    // invisible. A reveal is decoration; the content under it is the app.
    //
    // The observer alone was not enough: in an embedded browser pane that is
    // throttling its rendering, IntersectionObserver callbacks never fire at
    // all — measured, with a fresh observer on a fully on-screen element — so
    // every shelf below the fold sat at opacity 0 and scrolling showed a blank
    // page. Any environment that throttles rAF (a background tab, a low-power
    // phone, an embedded webview) can do the same thing.
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      setShown(true);
    };

    // 1. Is it already on screen? Answered from geometry, which needs no
    //    rendering opportunity and no callback.
    const inView = () => {
      const r = el.getBoundingClientRect();
      const h = window.innerHeight || document.documentElement.clientHeight;
      return r.top < h * 0.92 && r.bottom > 0;
    };
    if (inView()) {
      show();
      return;
    }

    // 2. The observer, for the smooth case.
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) show();
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    io.observe(el);

    // 3. A scroll listener doing the same geometry check, which fires even
    //    where the observer does not.
    const onScroll = () => {
      if (inView()) show();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    // 4. And a backstop. If none of the above has fired in four seconds,
    //    something is wrong with the environment, and the right answer is to
    //    show the content rather than be clever about it.
    const backstop = window.setTimeout(show, 4000);

    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.clearTimeout(backstop);
    };
  }, [shown]);

  return (
    <div ref={ref} className={`dsc-reveal ${className}`} data-shown={shown} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

// ----- provenance ---------------------------------------------------------

/**
 * Who said this, and when.
 *
 * Shown on every single listing, with no "verified" that has no date behind
 * it — that is the claim the brief singles out as the one not to make.
 */
export function Badge({ text, hue, title }: { text: string; hue: number; title?: string }) {
  return (
    <span className="dsc-badge" style={{ ["--dsc-badge-hue" as string]: String(hue) }} title={title}>
      {text}
    </span>
  );
}

// ----- sheet --------------------------------------------------------------

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="dsc-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="dsc-glass p-5 sm:p-7" onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="dsc-h2">{title}</h2>
          <button className="dsc-chip" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ----- the listing card ---------------------------------------------------

export interface CardData {
  kind: "place" | "event" | "deal" | "station";
  id: string;
  title: string;
  category: CategoryId | string;
  city: string;
  photoUrl?: string;
  priceTier: string;
  distanceMi?: number;
  when?: string;
  adultOnly?: boolean;
  reasons?: string[];
  saveCount?: number;
  likeCount?: number;
  commentCount?: number;
  /** "Added by someone local", "From Columbus Metro Parks". Never a guess. */
  contributor?: string;
  badge?: { text: string; hue: number };
  sourceLine?: string;
}

const PRICE_WORDS: Record<string, string> = {
  free: "Free",
  low: "$",
  mid: "$$",
  high: "$$$",
  unknown: "Price not listed",
  donation: "Pay what you can",
};

export function ListingCard({
  item,
  onOpen,
  onSave,
  onDismiss,
  saving = false,
  saved = false,
}: {
  item: CardData;
  onOpen?: () => void;
  onSave?: () => void;
  onDismiss?: () => void;
  saving?: boolean;
  saved?: boolean;
}) {
  const hue = categoryHue(item.category as CategoryId);
  return (
    <article className="dsc-card flex flex-col" style={{ ["--dsc-hue" as string]: String(hue) }}>
      <button
        onClick={onOpen}
        className="relative block w-full text-left"
        aria-label={`Open ${item.title}`}
        style={{ aspectRatio: "16 / 10", background: `linear-gradient(140deg, hsl(${hue} 60% 20%), hsl(${hue + 28} 45% 11%))` }}
      >
        {item.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.photoUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        ) : (
          // No photograph yet. A category glyph at low opacity rather than a
          // grey rectangle or a stock image that belongs to somewhere else.
          <span className="absolute inset-0 grid place-items-center opacity-25" style={{ color: `hsl(${hue} 90% 80%)` }}>
            <Icon name="pin" size={54} />
          </span>
        )}
        <span className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <span
            className="rounded-full px-2.5 py-1 text-[11px] font-bold"
            style={{ background: `hsl(${hue} 85% 55% / 0.9)`, color: "#06131a" }}
          >
            {categoryLabel(item.category as CategoryId)}
          </span>
          {item.adultOnly ? (
            <span className="rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-bold text-[#ffb0b8]">18+</span>
          ) : null}
        </span>
        {item.badge ? (
          <span className="absolute right-3 top-3">
            <Badge text={item.badge.text} hue={item.badge.hue} />
          </span>
        ) : null}
      </button>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-[17px] font-bold leading-tight tracking-[-0.02em]">{item.title}</h3>

        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]" style={{ color: "var(--dsc-dim)" }}>
          <span>{PRICE_WORDS[item.priceTier] ?? item.priceTier}</span>
          {item.city ? <span aria-hidden>·</span> : null}
          {item.city ? <span>{item.city}</span> : null}
          {typeof item.distanceMi === "number" ? <span aria-hidden>·</span> : null}
          {typeof item.distanceMi === "number" ? (
            <span>{item.distanceMi < 10 ? item.distanceMi.toFixed(1) : Math.round(item.distanceMi)} mi</span>
          ) : null}
        </p>

        {item.when ? (
          <p className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: `hsl(${hue} 70% 72%)` }}>
            <Icon name="clock" size={14} />
            {item.when}
          </p>
        ) : null}

        {item.reasons?.length ? (
          // Why this is here, in the app's words. A recommendation with no
          // reason is the one people learn to ignore.
          <p className="text-[12.5px] leading-snug" style={{ color: "var(--dsc-dim)" }}>
            {item.reasons.slice(0, 2).join(" · ")}
          </p>
        ) : null}

        {/* What other people have done with it. Saves before likes before
            comments, because a save is the only one that costs anybody
            anything. Zeroes are left off rather than shown: "0 comments" is
            noise on a card, and a wall of zeroes makes a new app look dead. */}
        {(item.saveCount ?? 0) + (item.likeCount ?? 0) + (item.commentCount ?? 0) > 0 ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] tabular-nums" style={{ color: "var(--dsc-dim)" }}>
            {item.saveCount ? <span>{item.saveCount} saved</span> : null}
            {item.likeCount ? <span>{item.likeCount} liked</span> : null}
            {item.commentCount ? (
              <span>
                {item.commentCount} comment{item.commentCount === 1 ? "" : "s"}
              </span>
            ) : null}
          </p>
        ) : null}

        {item.contributor || item.sourceLine ? (
          <p className="mt-auto pt-1 text-[11.5px]" style={{ color: "var(--dsc-dim)", opacity: 0.85 }}>
            {[item.contributor, item.sourceLine].filter(Boolean).join(" · ")}
          </p>
        ) : null}

        <div className="mt-2 flex items-center gap-2">
          {onSave ? (
            <button
              className="dsc-chip flex-1 justify-center"
              onClick={onSave}
              disabled={saving}
              aria-pressed={saved}
              style={saved ? { color: "#06131a", background: `hsl(${hue} 80% 64%)`, borderColor: "transparent" } : undefined}
            >
              <Icon name="bookmark" size={15} />
              {saving ? "Saving…" : saved ? "Saved" : "Save"}
            </button>
          ) : null}
          {onDismiss ? (
            <button className="dsc-chip" onClick={onDismiss} aria-label={`Not for me: ${item.title}`}>
              <Icon name="close" size={15} />
              Not for me
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

// ----- small helpers used by several screens ------------------------------

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="dsc-glass px-4 py-3">
      <p className="text-[11.5px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--dsc-dim)" }}>
        {label}
      </p>
      <p className="mt-1 text-[26px] font-bold leading-none tracking-[-0.03em]">{value}</p>
      {hint ? (
        <p className="mt-1.5 text-[12px] leading-snug" style={{ color: "var(--dsc-dim)" }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "bad" }) {
  const hue = tone === "bad" ? 352 : tone === "warn" ? 38 : 190;
  return (
    <p
      className="rounded-2xl border px-4 py-3 text-[13.5px] leading-relaxed"
      style={{
        color: `hsl(${hue} 70% 80%)`,
        background: `hsl(${hue} 70% 50% / 0.1)`,
        borderColor: `hsl(${hue} 70% 60% / 0.26)`,
      }}
    >
      {children}
    </p>
  );
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="dsc-glass dsc-empty">
      <p className="mb-1.5 text-[17px] font-bold" style={{ color: "var(--dsc-ink)" }}>
        {title}
      </p>
      <p className="mx-auto max-w-[46ch]">{body}</p>
      {/* Never a dead end: every empty state carries the button that fills it. */}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

/**
 * The "where and when" half of a scope summary, without the count in front.
 *
 * The server writes one sentence — "52 things within 25 miles" — because most
 * places want exactly that. Two screens show the count as a ticker instead, so
 * they need the rest of the sentence on its own rather than a second string to
 * keep in step with the first.
 */
export function scopeWords(summary: string): string {
  return summary.replace(/^\s*\d[\d,]*\s+\S+\s+/, "");
}
