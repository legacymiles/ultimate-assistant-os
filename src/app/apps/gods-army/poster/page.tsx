import type { Metadata, Viewport } from "next";
import GodsArmyClient from "../GodsArmyClient";

// A copy of God's Army to try a new look without touching the original: a
// fighter with a whole body built from its own poster wears it here, and the
// frame is upscaled with FidelityFX Super Resolution. Same rules, maps and
// saves — /apps/gods-army itself is unchanged.
export const metadata: Metadata = {
  title: "God's Army · Poster bodies (copy)",
  description: "A copy of God's Army where the fighters are built whole from their own poster art.",
  robots: { index: false },
};

export const viewport: Viewport = {
  themeColor: "#05060a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function Page() {
  return <GodsArmyClient look="poster" />;
}
