"use client";

import dynamic from "next/dynamic";
import { gaDisplay, gaHeavy, gaMono } from "@/lib/fonts";
import { LookContext, type Look } from "@/components/gods-army/look";

/**
 * What a player sees while the 3D game downloads. Server-rendered, so it is
 * real content (title, what the game is, a frame from a real match) instead of
 * a blank "loading" screen — on a phone the game bundle takes a while.
 */
function Muster() {
  return (
    <main
      id="ga-main"
      style={{
        position: "relative",
        minHeight: "100dvh",
        display: "grid",
        alignContent: "end",
        padding: "clamp(24px, 6vw, 72px)",
        background: "#05060a",
        color: "#f4ecd8",
        overflow: "hidden",
        fontFamily: "var(--font-ga-display), system-ui, sans-serif",
      }}
    >
      {/* A frame from a real match: an angel soldier firing on the Zoo map. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/game-studio/assets/gods-army-arena.webp"
        alt="An angel soldier with gold-edged wings and a halo firing a rifle in the Zoo arena"
        width={1280}
        height={720}
        fetchPriority="high"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.55 }}
      />
      <div
        aria-hidden
        style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(5,6,10,0.2) 0%, rgba(5,6,10,0.55) 50%, #05060a 100%)" }}
      />
      <div style={{ position: "relative", maxWidth: 900 }}>
        <p style={{ margin: 0, fontSize: "1rem", fontWeight: 700, letterSpacing: "0.22em", textTransform: "uppercase", color: "#ffd25e" }}>
          Angels vs demons · third-person arena shooter
        </p>
        <h1 style={{ margin: "12px 0 16px", fontSize: "clamp(3rem, 9vw, 7.5rem)", lineHeight: 0.92, fontFamily: "var(--font-ga-heavy), system-ui, sans-serif" }}>
          God&rsquo;s Army
        </h1>
        <p style={{ margin: 0, fontSize: "clamp(1.1rem, 2vw, 1.4rem)", lineHeight: 1.45, maxWidth: 640, color: "rgba(244,236,216,0.86)" }}>
          Your team sees angels. The other team sees demons. Thirteen soldiers, seven maps, eight modes and
          bots that fight back.
        </p>
        <p role="status" style={{ margin: "28px 0 0", fontSize: "1.05rem", fontWeight: 700, letterSpacing: "0.3em", textTransform: "uppercase", color: "#9aa3bb" }}>
          Mustering the army…
        </p>
      </div>
    </main>
  );
}

const GodsArmyApp = dynamic(() => import("@/components/gods-army/GodsArmyApp"), {
  ssr: false,
  loading: () => <Muster />,
});

export default function GodsArmyClient({ look = "standard" }: { look?: Look } = {}) {
  return (
    <div className={`${gaDisplay.variable} ${gaHeavy.variable} ${gaMono.variable}`}>
      <LookContext.Provider value={look}>
        <GodsArmyApp />
      </LookContext.Provider>
    </div>
  );
}
