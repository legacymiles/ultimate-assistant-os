import type { Metadata, Viewport } from "next";
import GodsArmyClient from "./GodsArmyClient";

export const metadata: Metadata = {
  title: "God's Army · Son of the Highest",
  description:
    "A third-person arena shooter where your team sees angels and the other team sees demons. Thirteen soldiers, seven maps, eight modes and bots that fight back.",
  openGraph: {
    title: "God's Army · Son of the Highest",
    description: "Angels vs demons, third-person arena shooter. Your team sees angels; theirs sees demons.",
    images: [{ url: "/game-studio/assets/gods-army-arena.webp", width: 1280, height: 720 }],
  },
};

// The hub no longer locks pinch-zoom (that was an axe violation on every
// page), so this is just the lobby saying how far it will zoom; the match
// itself ignores pinch through touch-action on the canvas.
export const viewport: Viewport = {
  themeColor: "#05060a",
  width: "device-width",
  initialScale: 1,
  // Set, not left out: Next merges this over the hub layout's maximumScale: 1.
  maximumScale: 5,
};

export default function Page() {
  return <GodsArmyClient />;
}
