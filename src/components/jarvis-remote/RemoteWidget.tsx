"use client";

// The remote at a glance, outside its own page: the Dashboard widget and the
// "smart things at home" list on Find My Life. A glance never tells the laptop
// someone is watching, so it doesn't make it check in faster.

import { ExternalLink, Power } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { View } from "@/lib/jarvis-remote/server/service";
import type { Device } from "@/lib/jarvis-remote/types";

export function useGlance() {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/jarvis-remote?glance=1", { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setView(body as View);
      setError("");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn't reach your remote.");
    }
  }, []);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => document.visibilityState === "visible" && void load(), 30_000);
    return () => window.clearInterval(t);
  }, [load]);

  const toggle = useCallback(
    async (d: Device) => {
      const res = await fetch("/api/jarvis-remote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "command", id: d.id, cmd: { action: "power", value: !d.state.on } }),
      }).catch(() => null);
      const body = await res?.json().catch(() => null);
      if (!res?.ok) return setError(body?.error ?? "That didn't go through.");
      setView(body.view as View);
      setError(body.result?.failed?.[0] ?? "");
    },
    [],
  );

  return { view, error, toggle };
}

export function RemoteGlance({ limit = 6 }: { limit?: number }) {
  const { view, error, toggle } = useGlance();
  const devices = (view?.home.devices ?? [])
    .filter((d) => !d.hidden && d.caps.includes("power"))
    .sort((a, b) => Number(Boolean(b.state.on)) - Number(Boolean(a.state.on)))
    .slice(0, limit);
  const row = { display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between", minHeight: 48 } as const;
  const btn = {
    display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, padding: "0 14px", borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.16)", background: "rgba(255,255,255,0.06)", color: "inherit", fontSize: 15, cursor: "pointer",
  } as const;
  return (
    <div style={{ display: "grid", gap: 6, fontSize: 15 }}>
      {view?.demo ? <p>Practice home: nothing real switches yet.</p> : null}
      {devices.map((d) => (
        <div key={d.id} style={row}>
          <span>{d.name}</span>
          <button type="button" style={{ ...btn, background: d.state.on ? "rgba(94,234,212,0.22)" : btn.background }} onClick={() => void toggle(d)}>
            <Power size={16} aria-hidden /> {d.state.on ? "Turn off" : "Turn on"}
          </button>
        </div>
      ))}
      {error ? <p role="alert">{error}</p> : null}
      {!view && !error ? <p>Loading your remote…</p> : null}
      <a href="/apps/jarvis-remote" target="_blank" rel="noopener" style={{ ...btn, justifyContent: "center", textDecoration: "none" }}>
        <ExternalLink size={16} aria-hidden /> Open Jarvis Remote
      </a>
    </div>
  );
}
