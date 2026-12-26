import type { Metadata, Viewport } from "next";
import { tdaDisplay, tdaMono } from "@/lib/fonts";
import { ThreeDAssetsApp } from "@/components/three-d-assets/ThreeDAssetsApp";

// 3D Assets — every 3D build in one place, on a drafting table. Owner-only data
// (per-account library + private Storage), so it is never indexed.

export const metadata: Metadata = {
  title: "3D Assets · The build table",
  description: "Real 3D machines, three at a time: concept, five views, a parts list, a CAD build and a Three.js model you can take apart.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#2e6d51",
  width: "device-width",
  initialScale: 1,
};

export default function Page() {
  return (
    <div className={`${tdaDisplay.variable} ${tdaMono.variable}`}>
      <ThreeDAssetsApp />
    </div>
  );
}
