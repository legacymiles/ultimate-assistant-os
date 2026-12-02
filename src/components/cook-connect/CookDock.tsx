"use client";

// The floating dock — Cook Connect's only navigation, owner's pick of
// 2026-12-02 (mockup 2, "Polished"): no side rail, no bottom bar, just icons
// floating in the bottom middle. React Bits' Dock (./fx/Dock.tsx, vendored
// unchanged) does the work; this wrapper picks the destinations for the side
// you are on, colours it espresso and ember, and tunes it so only the icon
// under the pointer grows (distance is narrower than one icon plus its gap, so
// neighbours stay their size). Dock handles reduced motion itself: sizes jump
// instead of springing.

import Dock, { type DockItemData } from "./fx/Dock";
import type { Route } from "./CookConnect";
import type { Side } from "@/lib/cook-connect/sides";
import {
  BookIcon, CompassIcon, FeedIcon, PeopleIcon, PlateIcon, PlayIcon, TrophyIcon, UserIcon,
} from "./icons";

interface Dest { id: string; label: string; route: Route | null; icon: React.ReactNode }

const ICON = 22;

/** Every destination the old rail and phone bar had, per side. */
function destinations(side: Side, profileId: string | null): Dest[] {
  const you: Dest = { id: "profile", label: "You", route: profileId ? { page: "profile", userId: profileId } : null, icon: <UserIcon size={ICON} /> };
  if (side === "connect") {
    return [
      { id: "play", label: "Play", route: { page: "play" }, icon: <PlayIcon size={ICON} /> },
      { id: "feed", label: "Feed", route: { page: "feed" }, icon: <FeedIcon size={ICON} /> },
      { id: "explore", label: "Explore", route: { page: "explore" }, icon: <PeopleIcon size={ICON} /> },
      { id: "leaderboards", label: "Boards", route: { page: "leaderboards" }, icon: <TrophyIcon size={ICON} /> },
      you,
    ];
  }
  return [
    { id: "discover", label: "Discover", route: { page: "discover" }, icon: <CompassIcon size={ICON} /> },
    { id: "cookbooks", label: "Cookbooks", route: { page: "cookbooks" }, icon: <BookIcon size={ICON} /> },
    { id: "feed", label: "Feed", route: { page: "feed" }, icon: <FeedIcon size={ICON} /> },
    { id: "explore", label: "Explore", route: { page: "explore" }, icon: <PeopleIcon size={ICON} /> },
    { id: "journal", label: "Journal", route: { page: "journal" }, icon: <PlateIcon size={ICON} /> },
    { id: "leaderboards", label: "Boards", route: { page: "leaderboards" }, icon: <TrophyIcon size={ICON} /> },
    you,
  ];
}

/** Espresso glass with cream tiles' ink; ember marks where you are. Overrides Dock's own dark tokens. */
const TOKENS = {
  "--dock-panel": "rgba(30, 20, 14, 0.74)",
  "--dock-panel-edge": "rgba(255, 240, 225, 0.10)",
  "--dock-panel-highlight": "rgba(255, 240, 225, 0.09)",
  "--dock-panel-shadow": "0 22px 44px -18px rgba(20, 10, 4, 0.7), 0 6px 16px -8px rgba(20, 10, 4, 0.45)",
  "--dock-tile": "linear-gradient(180deg, #3d2c20 0%, #2a1c13 100%)",
  "--dock-tile-edge": "rgba(255, 240, 225, 0.10)",
  "--dock-tile-highlight": "rgba(255, 240, 225, 0.12)",
  "--dock-ink": "#f8efe3",
  "--dock-label": "#2a1c13",
  "--dock-label-ink": "#f8efe3",
  "--dock-dot": "#f0873c",
  "--dock-separator": "rgba(255, 240, 225, 0.14)",
} as React.CSSProperties;

/** The same dock in the Connect side's navy and holo blue. */
const CONNECT_TOKENS = {
  ...TOKENS,
  "--dock-panel": "rgba(12, 16, 30, 0.78)",
  "--dock-tile": "linear-gradient(180deg, #1d2440 0%, #121729 100%)",
  "--dock-label": "#121729",
  "--dock-dot": "#7aa7ff",
} as React.CSSProperties;

export function CookDock({
  side, section, profileId, navigate, autoHide = false,
}: {
  side: Side;
  /** The rail section the current screen belongs to (CookShell's sectionFor). */
  section: string;
  profileId: string | null;
  navigate: (route: Route) => void;
  /** At the card table the dock tucks away until the pointer reaches the bottom edge. */
  autoHide?: boolean;
}) {
  const dests = destinations(side, profileId);
  const items: DockItemData[] = [];
  dests.forEach((d, i) => {
    // A thin rule sets "You" apart from the places.
    if (i === dests.length - 1) items.push({ separator: true });
    items.push({
      label: d.label,
      icon: d.icon,
      active: section === d.id,
      className: section === d.id ? "cc-dock-current" : undefined,
      onClick: () => { if (d.route) navigate(d.route); },
    });
  });

  return (
    <div className="cc-dock" data-component="@react-bits/Dock-TS-TW" data-autohide={autoHide ? "" : undefined}>
      <Dock
        // Dock reads autoHide when it mounts, so entering or leaving a table remounts it.
        key={autoHide ? "table" : "nav"}
        items={items}
        position="bottom"
        theme="dark"
        baseItemSize={46}
        magnification={74}
        distance={30}
        panelHeight={62}
        gap={10}
        roundness={0.62}
        autoHide={autoHide}
        showLabels
        showIndicators
        accentColor={side === "connect" ? "#7aa7ff" : "#f0873c"}
        style={side === "connect" ? CONNECT_TOKENS : TOKENS}
      />
    </div>
  );
}
