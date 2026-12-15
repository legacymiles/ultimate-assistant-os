// Side-on silhouettes of the six guns, drawn as SVG so they stay sharp at
// any size and take the HUD's colour. Each reads as its class at a glance:
// the long scope of the sniper, the drum of the heavy, the pump of the shotgun.

import type { WeaponId } from "@/lib/gods-army/weapons";

const PATHS: Record<WeaponId, string> = {
  rifle:
    "M4 15h7l2-3h22l2-2h12v3h9v3H47l-3 2h-6l-2 7h-6l1-7H22l-3 6h-6l2-6H4z M26 9h12v2H26z",
  smg: "M8 15h6l2-3h22l2 2h10v3H40l-2 2h-4l-1 8h-6l1-8h-8l-2 5h-5l2-5H8z M20 10h8v2h-8z",
  shotgun:
    "M3 14h9l3-2h40v3H34v2h12v3H33l-2 2h-8l-3 4h-7l3-4H10l-3 2H3z",
  sniper:
    "M2 15h8l3-2h21v-3h14v3h12v2H48v2h-6l-2 2h-7l-2 6h-6l2-6H14l-4 3H5l2-3H2z M30 6h18v4H30z",
  pistol: "M18 11h26v5H34l-1 2h-5l-3 9h-7l3-9h-3z",
  heavy:
    "M2 14h8l3-3h26l3 2h16v3h4v2H42v2h-5l-1 3h-8l-2-3h-8l-3 5h-7l3-5H6l-4 2z M26 20h9v6h-9z",
};

export function WeaponGlyph({ id, className }: { id: WeaponId; className?: string }) {
  return (
    <svg viewBox="0 0 64 32" className={className} aria-hidden focusable="false">
      <path d={PATHS[id] ?? PATHS.rifle} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
