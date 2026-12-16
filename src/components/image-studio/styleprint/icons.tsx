// The icon set, ported from the prototype. Every one of these sits next to a
// word label — an icon on its own is not a control in this app (the Obvious
// Features Law), the only exceptions being close and back.

import type { ReactNode } from "react";

const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export type IconName =
  | "explore"
  | "create"
  | "mixer"
  | "mine"
  | "fav"
  | "history"
  | "spark"
  | "upload"
  | "chat"
  | "eye"
  | "check"
  | "lock"
  | "globe"
  | "branch"
  | "warn"
  | "info"
  | "down"
  | "people"
  | "flag"
  | "copy"
  | "trash"
  | "wand"
  | "search"
  | "close";

const PATHS: Record<IconName, ReactNode> = {
  explore: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2.2 5.1-5.1 2.2 2.2-5.1z" />
    </>
  ),
  create: (
    <>
      <path d="M12 3v18M3 12h18" />
      <rect x="3" y="3" width="18" height="18" rx="4" />
    </>
  ),
  mixer: (
    <>
      <path d="M5 4v7M5 15v5M12 4v3M12 11v9M19 4v11M19 19v1" />
      <circle cx="5" cy="13" r="2" />
      <circle cx="12" cy="9" r="2" />
      <circle cx="19" cy="17" r="2" />
    </>
  ),
  mine: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
    </>
  ),
  fav: <path d="M12 20s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.8C19 15.6 12 20 12 20Z" />,
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 4v4h4" />
      <path d="M12 8v4l3 2" />
    </>
  ),
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />,
  upload: (
    <>
      <path d="M12 16V4m0 0L7 9m5-5 5 5" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </>
  ),
  chat: <path d="M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z" />,
  eye: (
    <>
      <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  check: <path d="m4 12 5.5 5.5L20 7" />,
  lock: (
    <>
      <rect x="4" y="10" width="16" height="10" rx="3" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z" />
    </>
  ),
  branch: (
    <>
      <circle cx="6" cy="5" r="2.4" />
      <circle cx="6" cy="19" r="2.4" />
      <circle cx="18" cy="12" r="2.4" />
      <path d="M6 7.4v9.2M8.4 19h3.2A6 6 0 0 0 15.6 13" />
    </>
  ),
  warn: (
    <>
      <path d="M12 4 2.8 20h18.4Z" />
      <path d="M12 10v4M12 17.4v.2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.6v.2" />
    </>
  ),
  down: (
    <>
      <path d="M12 4v12m0 0 5-5m-5 5-5-5" />
      <path d="M4 20h16" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="M16 5.5a3.2 3.2 0 0 1 0 6M18 20a6 6 0 0 0-2-4.5" />
    </>
  ),
  flag: <path d="M5 21V4M5 5h11l-1.6 3.5L16 12H5" />,
  copy: (
    <>
      <rect x="9" y="9" width="12" height="12" rx="3" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </>
  ),
  trash: <path d="M4 7h16M10 7V5h4v2M6 7l1 13h10l1-13" />,
  wand: (
    <>
      <path d="m4 20 11-11" />
      <path d="M15 4h.01M19 8h.01M20 3l.5 1.5L22 5l-1.5.5L20 7l-.5-1.5L18 5l1.5-.5Z" />
      <path d="m14 6 4 4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.5 16.5 4 4" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
};

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" {...S}>
      {PATHS[name]}
    </svg>
  );
}

export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="3" y="3" width="26" height="26" rx="8" stroke="oklch(0.80 0.15 75)" strokeWidth="1.6" />
      <path d="M10 22c0-6 2.7-9 6-9s6 3 6 9" stroke="oklch(0.80 0.15 75)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="16" cy="11" r="2.6" fill="oklch(0.80 0.15 75)" />
    </svg>
  );
}
