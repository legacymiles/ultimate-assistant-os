"use client";

import { useEffect, useState } from "react";
import { ENGINE_LABEL, preferredEngine, setPreferredEngine, type Engine } from "@/lib/images/pcDraw";

/**
 * Which engine draws the pictures on this PC -- one switch shared by every
 * Image Studio screen (agents, Inspire, Styleprint).
 *
 * Owner, 2026-12-23: gflow (Nano Banana) is the main engine "until further
 * notice". This is the visible way back to Flux 2 Klein when that ends, so
 * nobody has to ask for a code change to undo it. Labelled and large on
 * purpose: nothing small, nothing hidden.
 */
export function EngineSwitch({ className }: { className?: string }) {
  // Start on the default, then read the real choice after mount, so the server
  // render and the first client render agree.
  const [engine, setEngine] = useState<Engine>("gflow");
  useEffect(() => {
    setEngine(preferredEngine());
    const on = () => setEngine(preferredEngine());
    window.addEventListener("image-engine-change", on);
    return () => window.removeEventListener("image-engine-change", on);
  }, []);

  return (
    <label
      className={className}
      title="gflow draws with Nano Banana on your free Flow quota, and can draw from a photo you attach so a character stays the same. Until Flow has been allowed to accept uploads, a draw with a photo uses Flux 2 Klein instead."
      style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 14, minHeight: 40 }}
    >
      <span style={{ opacity: 0.75 }}>Draws with</span>
      <select
        value={engine}
        onChange={(e) => setPreferredEngine(e.target.value as Engine)}
        aria-label="Which engine draws the pictures"
        style={{
          minHeight: 40,
          padding: "0 14px",
          fontSize: 14,
          color: "inherit",
          background: "rgba(255,255,255,0.07)",
          border: "1px solid rgba(255,255,255,0.22)",
          borderRadius: 999,
          cursor: "pointer",
        }}
      >
        <option value="gflow" style={{ color: "#111", background: "#fff" }}>{ENGINE_LABEL.gflow}</option>
        <option value="flux" style={{ color: "#111", background: "#fff" }}>{ENGINE_LABEL.flux}</option>
      </select>
    </label>
  );
}
