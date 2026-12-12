"use client";

import dynamic from "next/dynamic";
import { gaDisplay, gaHeavy, gaMono } from "@/lib/fonts";

const GodsArmyApp = dynamic(() => import("@/components/gods-army/GodsArmyApp"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        background: "#05060a",
        color: "#67718a",
        fontFamily: "system-ui, sans-serif",
        letterSpacing: "0.3em",
        textTransform: "uppercase",
        fontSize: "0.8rem",
      }}
    >
      Mustering…
    </div>
  ),
});

export default function GodsArmyClient() {
  return (
    <div className={`${gaDisplay.variable} ${gaHeavy.variable} ${gaMono.variable}`}>
      <GodsArmyApp />
    </div>
  );
}
