"use client";

// ---------------------------------------------------------------------------
// The apps, as a board.
//
// Not a list of names: a readout. Each tile says how many improvements are
// waiting on that app, how it is doing and why, and gives the two moves that
// matter — see its ideas, or ask for a deeper look. The ones in trouble are
// first and ringed, because an app that is crashing should not be something
// you have to scroll for.
//
// Every number on a tile was measured (see src/lib/self-improving/facts.ts).
// Nothing here is a score someone invented.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import Link from "next/link";
import { NumberTicker } from "@/components/ui/number-ticker";
import { BorderBeam } from "@/components/ui/border-beam";
import { Icon } from "../icons";
import { driftWhy, severityOf, worstOf, type AppHealth, type AppTile } from "@/lib/self-improving/facts";

/**
 * What the dot means. "Nothing broken" rather than "Healthy", because a tile
 * can honestly say nothing is broken while ten improvements wait on it —
 * "Healthy · 10 ideas" reads like a contradiction and this does not.
 */
const HEALTH_WORD: Record<AppTile["health"], string> = {
  good: "Nothing broken",
  watch: "Drifting",
  attention: "Needs you",
};

function ago(date: string | null): string {
  if (!date) return "never";
  const days = Math.floor((Date.now() - Date.parse(`${date}T12:00:00Z`)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months < 24 ? `${months} month${months === 1 ? "" : "s"} ago` : `${Math.round(days / 365)} years ago`;
}

export function AppsBoard({
  tiles,
  selected,
  onSelect,
  onDeepen,
  thinking,
}: {
  tiles: AppTile[];
  selected: string;
  onSelect: (slug: string) => void;
  onDeepen: (slug: string) => void;
  thinking: boolean;
}) {
  const [show, setShow] = useState<"needs" | "all">("needs");
  const [find, setFind] = useState("");

  const list = useMemo(() => {
    const needle = find.trim().toLowerCase();
    return tiles.filter((t) => {
      if (needle && !`${t.title} ${t.slug} ${t.category}`.toLowerCase().includes(needle)) return false;
      if (show === "needs") return t.openIdeas > 0 || t.health !== "good";
      return true;
    });
  }, [tiles, show, find]);

  const needing = tiles.filter((t) => t.openIdeas > 0 || t.health !== "good").length;

  return (
    <section aria-label="Your apps" className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="sia-rail" role="tablist" aria-label="Which apps to show">
  <button
    role="tab"
    aria-selected={show === "needs"}
    className="sia-tab"
    onClick={() => setShow("needs")}
  >
    Want something
    <span className="sia-tab-count" data-tone={needing ? "need" : undefined}>
      {needing}
    </span>
  </button>
  <button role="tab" aria-selected={show === "all"} className="sia-tab" onClick={() => setShow("all")}>
    Every app
    <span className="sia-tab-count">{tiles.length}</span>
  </button>
        </div>
        <label className="ml-auto flex min-w-[240px] flex-1 items-center gap-2 rounded-2xl border border-[var(--sia-line)] bg-[rgba(255,255,255,0.04)] px-4 py-3 sm:max-w-sm">
  <Icon.Search width={17} height={17} className="shrink-0 opacity-60" />
  <input
    value={find}
    onChange={(e) => setFind(e.target.value)}
    placeholder="Find an app"
    aria-label="Find an app"
    className="sia-focus w-full bg-transparent text-[15px] outline-none placeholder:text-[var(--sia-faint)]"
  />
        </label>
      </div>

      {list.length === 0 ? (
        <p className="sia-glass p-8 text-center text-[15px] text-[var(--sia-muted)]">
  {show === "needs"
    ? "Nothing is asking for anything right now. Switch to Every app to look around."
    : "No app matched that."}
        </p>
      ) : (
        <div data-component="@magicui/bento-grid" className="space-y-7">
  {BANDS.map((band) => {
            const inBand = list.filter((t) => t.health === band.health);
            if (inBand.length === 0) return null;
            // One scale per band: a bar means "how far gone compared with the
            // worst thing in this group", not against the whole portfolio,
            // where one 400-behind app would flatten everything else to a dot.
            const worst = worstOf(inBand);
    return (
      <section key={band.health} aria-label={band.label}>
        {/* Six screens of identical cards say nothing. The page already
            knows which apps are in trouble, so it says it out loud and
            draws a line between them. */}
        <h2 className="sia-band" data-health={band.health}>
          <span className="sia-dot" data-health={band.health} />
          <span>{band.label}</span>
          <span className="sia-band-count">{inBand.length}</span>
          <span className="sia-band-why">{band.why}</span>
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {inBand.map((tile, n) => (
            <Tile
              key={tile.slug}
              t={tile}
              open={selected === tile.slug}
              onSelect={onSelect}
              onDeepen={onDeepen}
              thinking={thinking}
              worst={worst}
              lead={n === 0 && band.health !== "good" && inBand.length > 2}
            />
          ))}
        </div>
      </section>
    );
  })}
        </div>
      )}
    </section>
  );
}

/**
 * The three bands, worst first. They are the health the scan already works
 * out — nothing new is decided here, it is only made visible.
 */
const BANDS: { health: AppHealth; label: string; why: string }[] = [
  { health: "attention", label: "Needs you", why: "something is broken or stuck" },
  {
    health: "watch",
    label: "Drifting",
    why: "its written record (docs/apps/<app>.md) is 5+ shipped changes out of date, or its routes have no test",
  },
  { health: "good", label: "Nothing broken", why: "ideas here are improvements, not repairs" },
];

function Tile({
  t,
  open,
  onSelect,
  onDeepen,
  thinking,
  worst,
  lead,
}: {
  t: AppTile;
  open: boolean;
  onSelect: (slug: string) => void;
  onDeepen: (slug: string) => void;
  thinking: boolean;
  /** The band's worst drift, so every bar in it is drawn to one scale. */
  worst: number;
  /** The worst app in the band takes the width of two, so the eye lands there first. */
  lead?: boolean;
}) {
  const drift = severityOf(t);
  const why = driftWhy(t);
  const share = Math.round((drift / worst) * 100);
  return (
    <article
      className={`sia-tile${lead ? " sia-tile-lead" : ""}`}
      data-health={t.health}
      data-open={open ? "" : undefined}
    >
      {t.health === "attention" && (
        <BorderBeam
          size={120}
          duration={7}
          colorFrom="#f87171"
          colorTo="#fb923c"
          className="pointer-events-none"
        />
      )}

      <header className="flex items-start gap-3">
        <span className="sia-dot mt-2" data-health={t.health} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[17px] font-semibold tracking-[-0.015em]">{t.title}</h3>
          <p className="mt-0.5 truncate text-[15px] text-[var(--sia-faint)]">
            {t.category} · {HEALTH_WORD[t.health]}
          </p>
          {/* Drift, drawn. A number said "127 behind" and read the same as
              "13 behind"; this is the same fact as a length, scaled against
              the worst app in its own band, so the band reads as a shape. */}
          {drift > 0 && (
            <div className="sia-driftrow" title={`drift ${drift} — ${why.join(", ")}`}>
              <div className="sia-drift" data-health={t.health} aria-hidden>
                <span style={{ width: `${Math.max(4, share)}%` }} />
              </div>
              {/* The figure that sorts the band, said out loud. Without it a
                  card can sit above one with a bigger "behind" number and
                  read as a bug. */}
              <span className="sia-mono sia-driftnum" aria-hidden>
                {drift}
              </span>
              <span className="sr-only">Drift {drift}: {why.join(", ")}.</span>
            </div>
          )}
        </div>
        {/* The ticker animates its digits in, so the number itself is
            never in the accessibility tree. A read-aloud line carries
            it instead of aria-label, which a plain div may not have. */}
        <div className="text-right" data-component="@magicui/number-ticker">
          <span className="sr-only">
            {t.openIdeas} {t.openIdeas === 1 ? "idea" : "ideas"} waiting
          </span>
          <div className="sia-mono text-[28px] font-semibold leading-none" aria-hidden>
            <NumberTicker value={t.openIdeas} className="text-[var(--sia-ink)]" />
          </div>
          <p className="mt-1 text-[15px] uppercase tracking-[0.12em] text-[var(--sia-faint)]" aria-hidden>
            {t.openIdeas === 1 ? "idea" : "ideas"}
          </p>
        </div>
      </header>

      {t.tag && <p className="line-clamp-2 text-[15px] leading-snug text-[var(--sia-muted)]">{t.tag}</p>}

      <dl className="sia-mono grid grid-cols-2 gap-x-4 gap-y-1.5 text-[15px] text-[var(--sia-faint)]">
        <div className="flex justify-between gap-2 whitespace-nowrap">
          <dt>shipped</dt>
          <dd className="text-[var(--sia-muted)]">{t.editCount}</dd>
        </div>
        <div className="flex justify-between gap-2 whitespace-nowrap">
          <dt>last</dt>
          <dd className="text-[var(--sia-muted)]">{ago(t.lastEdit)}</dd>
        </div>
        {t.crashes > 0 && (
          <div className="flex justify-between gap-2 whitespace-nowrap">
            <dt>crashes</dt>
            <dd className="text-[var(--sia-bad)]">{t.crashes}</dd>
          </div>
        )}
        {t.queueOpen > 0 && (
          <div className="flex justify-between gap-2 whitespace-nowrap">
            <dt>queued</dt>
            <dd className="text-[var(--sia-muted)]">{t.queueOpen}</dd>
          </div>
        )}
        {t.editsSinceReview >= 5 && (
          <div className="flex justify-between gap-2 whitespace-nowrap">
            <dt>record</dt>
            <dd className="text-[var(--sia-need)]">{t.editsSinceReview} behind</dd>
          </div>
        )}
        {!t.hasRecord && (
          <div className="col-span-2 flex justify-between gap-2 whitespace-nowrap">
            <dt>record</dt>
            <dd className="text-[var(--sia-need)]">none yet</dd>
          </div>
        )}
      </dl>

      <footer className="mt-auto flex flex-wrap gap-2 pt-1">
        <button
          className="sia-btn flex-1"
          data-size="sm"
          data-kind={open ? undefined : "quiet"}
          onClick={() => onSelect(open ? "" : t.slug)}
        >
          {open ? "Showing its ideas" : "See its ideas"}
        </button>
        <button
          className="sia-btn"
          data-size="sm"
          data-kind="quiet"
          disabled={thinking || !t.hasRecord}
          aria-label={
            t.hasRecord
              ? `Look deeper — ask Jarvis to look harder at ${t.title}`
              : `Look deeper — ${t.title} has no record to read yet`
          }
          onClick={() => onDeepen(t.slug)}
        >
          {thinking ? "Looking…" : "Look deeper"}
        </button>
        <Link
          href={t.route}
          className="sia-btn"
          data-size="sm"
          data-kind="quiet"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open
        </Link>
      </footer>
    </article>
  );
}

