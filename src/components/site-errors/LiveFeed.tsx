"use client";

// What is broken right now — the live incident feed.
//
// The log used to be newest-first, which says nothing about what to fix. Every
// entry is weighed (site-errors/log.ts › weigh) by what broke, how many
// browsers hit it, how often, how recently, and whether it arrived with the
// deploy that is live. The worst few ride at the top and each new one slides
// in as it lands (Magic UI Animated List).
//
// It lives here, not in the Jarvis rail: the owner took Site errors off the
// rail on 2026-12-23 ("remove 'site errors' its a 'app' in my side panel"), and
// asked on 2026-12-24 for error features in Self-Improving Apps instead. So
// Self-Improving Apps is where it shows, next to the app tiles it is about.

import { useEffect, useState } from "react";
import { AnimatedList } from "@/components/ui/animated-list";
import { byImpact, type ErrorEntry, type Weighed } from "@/lib/site-errors/log";

const URGENCY: Record<Weighed["urgency"], { label: string; cls: string }> = {
  now: { label: "Fix now", cls: "border-rose-400/40 bg-rose-500/15 text-rose-200" },
  soon: { label: "Soon", cls: "border-amber-400/40 bg-amber-500/15 text-amber-200" },
  watch: { label: "Watch", cls: "border-white/15 bg-white/5 text-white/50" },
};

export function UrgencyPill({ urgency }: { urgency: Weighed["urgency"] }) {
  const u = URGENCY[urgency];
  return <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${u.cls}`}>{u.label}</span>;
}

/** The reasons, minus the one the headline already said. */
export function reasons(w: Weighed): string {
  return w.why.filter((r) => r !== "new since this deploy").join(" · ");
}

export function LiveFeed({ ranked, max = 4 }: { ranked: Weighed[]; max?: number }) {
  const top = ranked.filter((w) => w.urgency !== "watch").slice(0, max);
  if (top.length === 0) return null;
  return (
    <AnimatedList delay={0} className="items-stretch" data-component="@magicui/animated-list">
      {top.map((w) => (
        <article key={w.entry.id} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 backdrop-blur-sm">
          <div className="flex items-baseline gap-2">
            <UrgencyPill urgency={w.urgency} />
            <p className="min-w-0 flex-1 truncate text-[12.5px]" title={w.entry.message}>
              {w.entry.message}
            </p>
            <span className="shrink-0 font-mono text-[10.5px] opacity-70" data-num>
              {w.entry.count}×
            </span>
          </div>
          <p className="mt-1 text-[11px] opacity-70">
            {w.isNew && <span className="mr-1 font-semibold text-rose-300">New since this deploy.</span>}
            {reasons(w) || "logged once"}
            {w.entry.urls[0] ? ` · ${w.entry.urls[0]}` : ""}
          </p>
        </article>
      ))}
    </AnimatedList>
  );
}

/**
 * The feed with its own data, for a page that is not already holding the log.
 * Reads every 60 s, says nothing at all while there is nothing wrong, and
 * never shows an error of its own — a widget that shouts because the error
 * list would not load is noise on top of noise.
 */
export function BrokenNow() {
  const [ranked, setRanked] = useState<Weighed[] | null>(null);

  useEffect(() => {
    let gone = false;
    const load = async () => {
      try {
        const res = await fetch("/api/site-errors", { cache: "no-store" });
        if (!res.ok) return;
        const data: { open?: ErrorEntry[] } = await res.json();
        if (gone) return;
        setRanked(byImpact({ entries: data.open ?? [] }, new Date(), process.env.NEXT_PUBLIC_RELEASE));
      } catch {
        // Could not read the log this minute; the next poll tries again, and
        // the failed request reports itself through the fetch wrapper anyway.
      }
    };
    void load();
    const t = window.setInterval(load, 60_000);
    return () => {
      gone = true;
      window.clearInterval(t);
    };
  }, []);

  if (!ranked) return null;
  const urgent = ranked.filter((w) => w.urgency !== "watch");
  if (urgent.length === 0) return null;
  const fresh = urgent.filter((w) => w.isNew).length;

  return (
    <section className="mb-4 rounded-2xl border border-rose-400/20 bg-rose-500/[0.04] p-3">
      <h2 className="mb-2 flex items-baseline gap-2 text-[12px] font-semibold tracking-wide uppercase opacity-80">
        Broken right now
        <span className="text-[11px] font-normal normal-case opacity-70">
          {urgent.length} worth fixing{fresh > 0 ? ` · ${fresh} this deploy caused` : ""}
        </span>
      </h2>
      <LiveFeed ranked={urgent} />
    </section>
  );
}
