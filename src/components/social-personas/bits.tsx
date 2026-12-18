"use client";

import { NumberTicker } from "@/components/ui/number-ticker";
import { compact } from "@/lib/social-personas/studio";
import { useState } from "react";

import type { SocialPlatform } from "@/lib/social-personas/types";

const PLATFORM_COLOR: Record<string, string> = {
  tiktok: "#ff0050",
  instagram: "#d62976",
  facebook: "#1877f2",
  youtube: "#ff0000",
  other: "#888",
};

export function PlatformDot({ platform }: { platform: SocialPlatform | string }) {
  return <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: PLATFORM_COLOR[platform] ?? "#888" }} />;
}

/**
 * The persona's profile picture.
 *
 * A real image when there is one — these read as social profiles, and an
 * initials circle is the tell that an app is a dashboard pretending to be one.
 * The gradient monogram stays as the fallback, and `onError` falls back to it
 * at runtime too, because a picture can be a pasted URL that rots.
 */
export function Avatar({
  name,
  hue,
  size = 32,
  src,
  alt,
}: {
  name: string;
  hue: number;
  size?: number;
  src?: string | null;
  alt?: string;
}) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

  if (src && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt ?? `${name} profile picture`}
        width={size}
        height={size}
        onError={() => setBroken(true)}
        className="shrink-0 rounded-xl object-cover"
        style={{ width: size, height: size, background: `hsl(${hue} 20% 14%)` }}
      />
    );
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-xl font-bold text-white"
      style={{
        width: size,
        height: size,
        // Nothing reads below 15px. A 30px circle fits 15px initials; a
        // smaller one cannot, so it shows the gradient alone rather than
        // unreadable 8px type — the persona's name is always beside it and
        // this span is aria-hidden, so no information is lost.
        fontSize: Math.max(15, Math.round(size * 0.38)),
        background: `linear-gradient(135deg, hsl(${hue} 75% 55%), hsl(${(hue + 50) % 360} 70% 40%))`,
      }}
      aria-hidden
    >
      {size >= 30 ? initials || "?" : null}
    </span>
  );
}

export function Btn({
  children,
  onClick,
  disabled,
  primary,
  title,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
  title?: string;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={
        "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 " +
        (primary ? "bg-brand text-white hover:bg-brand-2 " : "border border-line text-ink-muted hover:bg-panel-2 hover:text-ink ") +
        className
      }
    >
      {children}
    </button>
  );
}

export const inputCls =
  "w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-brand focus:ring-2 focus:ring-brand/30";

/**
 * A headline figure that counts up to itself.
 *
 * Magic UI's Number Ticker, on the numbers the studio leads with. It exists
 * for a reason beyond motion: these tiles change while you watch — a post
 * lands, followers move — and a figure that slides is a figure you notice
 * changed, where a figure that swaps is one you read as static.
 *
 * `compact` renders 48,200 as "48.2K", which a raw ticker cannot do, so the
 * number and its suffix are split: the ticker runs on 48.2 and the K is
 * written beside it. Under 1,000 there is no suffix and it ticks whole.
 */
export function TickNumber({ value, className }: { value: number; className?: string }) {
  if (!value) return <span className={className}>—</span>;
  const text = compact(value);
  const m = /^([\d.,]+)([A-Za-z]*)$/.exec(text);
  if (!m) return <span className={className}>{text}</span>;
  const n = Number(m[1].replace(/,/g, ""));
  const decimals = m[1].includes(".") ? 1 : 0;
  return (
    <span className={className} data-component="@magicui/number-ticker">
      <NumberTicker value={n} decimalPlaces={decimals} className="tabular-nums text-inherit" />
      {m[2]}
    </span>
  );
}
