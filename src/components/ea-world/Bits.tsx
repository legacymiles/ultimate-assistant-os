"use client";

// ---------------------------------------------------------------------------
// The visual vocabulary.
//
// A dense table is only fast to read if the same fact always looks the same.
// So every number that carries a judgement gets a mark defined exactly once
// here — a meter, a chip, a band, a dot row — and every surface uses these
// rather than inventing its own.
//
// Two rules run through all of it:
//
//   A missing number is never drawn as zero. "Unmeasured" and "0%" are
//   opposite facts, and a table that renders them the same way is lying in
//   the direction that loses money.
//
//   Colour never carries meaning alone. Every chip and band says its word too,
//   so the table survives being printed, being looked at by someone
//   colour-blind, and being glanced at from an angle.
// ---------------------------------------------------------------------------

import { Icon } from "../icons";
import { hues } from "@/lib/ea-world/categories";

export function Dash() {
  return <span className="text-ink-faint" title="Not measured">—</span>;
}

/** A hue-tinted label. The one chip used everywhere. */
export function Chip({
  hue,
  children,
  title,
  solid,
}: {
  hue: number;
  children: React.ReactNode;
  title?: string;
  solid?: boolean;
}) {
  const h = hues(hue);
  return (
    <span
      title={title}
      className="inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-px font-mono text-[9.5px] uppercase leading-[1.5] tracking-wide"
      style={{
        color: h.text,
        borderColor: solid ? h.edge : `color-mix(in oklab, ${h.edge} 45%, transparent)`,
        background: h.wash,
      }}
    >
      {children}
    </span>
  );
}

/**
 * A horizontal meter. `value` is 0-1 of the track.
 *
 * `inverse` flips which end is good, so drawdown (lower is better) and win
 * rate (higher is better) can share one component without either reading
 * backwards.
 */
export function Meter({
  value,
  hue,
  width = 46,
  title,
}: {
  value: number;
  hue: number;
  width?: number;
  title?: string;
}) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const h = hues(hue);
  return (
    <span
      title={title}
      aria-hidden
      className="inline-block shrink-0 overflow-hidden rounded-[2px] align-middle"
      style={{ width, height: 4, background: "var(--color-line)" }}
    >
      <span
        className="block h-full rounded-[2px]"
        style={{ width: `${v * 100}%`, background: h.edge, boxShadow: `0 0 6px ${h.wash}` }}
      />
    </span>
  );
}

/** Steal value, 1-5. Dots rather than stars: it is a rank, not a review. */
export function Dots({ n, hue = 220 }: { n: number; hue?: number }) {
  const h = hues(hue);
  return (
    <span className="inline-flex gap-[2px] align-middle" title={`${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className="block h-[5px] w-[5px] rounded-full"
          style={{ background: i <= n ? h.edge : "var(--color-line)" }}
        />
      ))}
    </span>
  );
}

/** Complexity, 1-5, drawn as rising bars so it never reads as a quality score. */
export function Steps({ n }: { n: number }) {
  return (
    <span className="inline-flex items-end gap-[2px] align-middle" title={`Complexity ${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className="block w-[3px] rounded-[1px]"
          style={{
            height: 2 + i * 1.6,
            background: i <= n ? "var(--color-ink-muted)" : "var(--color-line)",
          }}
        />
      ))}
    </span>
  );
}

/** One figure in the header. The number is the point; the label explains it. */
export function StatTile({
  label,
  value,
  sub,
  hue,
  alert,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  hue?: number;
  alert?: boolean;
}) {
  const h = hues(hue ?? 220);
  return (
    <div
      className="eaw-tile min-w-[96px] flex-1 rounded-md border px-2.5 py-1.5"
      style={{
        borderColor: alert ? h.edge : "var(--color-line)",
        background: alert ? h.wash : "var(--color-panel)",
      }}
    >
      <div className="text-[9.5px] font-medium uppercase tracking-[0.08em] text-ink-muted">{label}</div>
      <div
        className="mt-0.5 font-mono text-[17px] font-semibold leading-none tabular-nums"
        style={{ color: hue !== undefined ? h.text : "var(--color-ink)" }}
      >
        {value}
      </div>
      {sub && <div className="mt-1 truncate text-[10px] leading-tight text-ink-faint">{sub}</div>}
    </div>
  );
}

/** The category's icon in its own tinted tile. */
export function CatIcon({
  icon,
  hue,
  size = 20,
}: {
  icon: keyof typeof Icon;
  hue: number;
  size?: number;
}) {
  const h = hues(hue);
  const Glyph = Icon[icon] ?? Icon.Square;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded"
      style={{ width: size, height: size, background: h.wash, color: h.text }}
    >
      <Glyph width={size * 0.56} height={size * 0.56} />
    </span>
  );
}

/**
 * A percentage where lower is better — drawdown, chiefly.
 *
 * The scale tops out at 50% rather than 100 because every figure above about
 * half is equally fatal, and a meter that spends its whole range on the
 * difference between "dead" and "very dead" wastes the part people read.
 */
export function DrawdownCell({ pct }: { pct?: number }) {
  if (pct === undefined) return <Dash />;
  const hue = pct >= 40 ? 2 : pct >= 25 ? 24 : pct >= 12 ? 50 : 150;
  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      <Meter value={pct / 50} hue={hue} width={34} title={`Max drawdown ${pct.toFixed(1)}%`} />
      <span className="font-mono text-[11px] tabular-nums" style={{ color: hues(hue).text }}>
        {pct.toFixed(1)}%
      </span>
    </span>
  );
}

/** Profit factor, with 1.0 as the line between making and losing money. */
export function PfCell({ pf }: { pf?: number }) {
  if (pf === undefined || !Number.isFinite(pf)) return <Dash />;
  const hue = pf >= 1.6 ? 150 : pf >= 1.2 ? 96 : pf >= 1 ? 50 : 2;
  return (
    <span className="font-mono text-[11px] tabular-nums" style={{ color: hues(hue).text }}>
      {pf.toFixed(2)}
    </span>
  );
}

export function NumCell({
  n,
  digits = 0,
  suffix = "",
}: {
  n?: number;
  digits?: number;
  suffix?: string;
}) {
  if (n === undefined || !Number.isFinite(n)) return <Dash />;
  return (
    <span className="font-mono text-[11px] tabular-nums text-ink-muted">
      {n.toFixed(digits)}
      {suffix}
    </span>
  );
}

/**
 * A star. Favouriting is kept separate from rating on purpose: a bot can be a
 * favourite because it is worth studying rather than because it is any good,
 * and collapsing the two would lose exactly that distinction.
 */
export function Star({
  on,
  onToggle,
  what,
  size = 14,
}: {
  on: boolean;
  onToggle: () => void;
  what: string;
  size?: number;
}) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={on}
      aria-label={on ? `Remove ${what} from favourites` : `Add ${what} to favourites`}
      title={on ? "A favourite" : "Mark as a favourite"}
      className={`eaw-star shrink-0 rounded p-0.5 leading-none transition ${
        on ? "text-amber-400" : "text-ink-faint hover:text-ink"
      }`}
      data-on={on}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <path
          d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4 6.2 20.5l1.1-6.5L2.6 9.4l6.5-.9L12 2.6z"
          fill={on ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

/**
 * The rank control: five dots you click to set a score.
 *
 * The same mark the tables already use to SHOW a rating, made clickable — so
 * ranking something never means opening an editor, which is the whole reason
 * ratings go stale. Clicking the dot that is already the score clears it,
 * because the only other way back to "unrated" would be a second control.
 *
 * `value` is undefined for unrated. Rendering that as five empty dots is
 * deliberate: it reads as a question rather than as a score of zero.
 */
export function RankDots({
  value,
  onChange,
  hue = 38,
  what,
  allowClear = true,
}: {
  value: number | undefined;
  onChange: (next: number | undefined) => void;
  hue?: number;
  what: string;
  /** False where the score is required — a feature's steal value always has one. */
  allowClear?: boolean;
}) {
  const h = hues(hue);
  return (
    <span
      className="eaw-rank inline-flex items-center gap-[3px] align-middle"
      role="group"
      aria-label={`Rank ${what}`}
    >
      {[1, 2, 3, 4, 5].map((i) => {
        const lit = value !== undefined && i <= value;
        return (
          <button
            key={i}
            onClick={(e) => {
              e.stopPropagation();
              onChange(allowClear && value === i ? undefined : i);
            }}
            aria-label={`${i} of 5`}
            aria-pressed={lit}
            title={allowClear && value === i ? "Click again to clear" : `Rank ${i} of 5`}
            className="eaw-rank-dot"
            style={{ ["--eaw-dot" as string]: lit ? h.edge : "var(--color-line)" }}
          />
        );
      })}
    </span>
  );
}
