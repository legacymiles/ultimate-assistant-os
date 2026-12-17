// Watts over time → kWh. Pure.

import type { Sample } from "./types";

/** A reading counts for at most this long; gaps (laptop asleep) are not guessed. */
const MAX_GAP_MS = 10 * 60_000;
const KEEP_DAYS = 31;

export function addSample(samples: Sample[], next: Sample): Sample[] {
  const last = [...samples].reverse().find((s) => s.deviceId === next.deviceId);
  // One reading every 5 minutes is plenty, unless the power really changed.
  if (last && Date.parse(next.at) - Date.parse(last.at) < 5 * 60_000 && Math.abs(last.watts - next.watts) < 3) return samples;
  const cutoff = Date.parse(next.at) - KEEP_DAYS * 86_400_000;
  return [...samples.filter((s) => Date.parse(s.at) >= cutoff), next].slice(-4000);
}

export function kwhByDevice(samples: Sample[], now: Date, days: number): Record<string, number> {
  const from = now.getTime() - days * 86_400_000;
  const byId = new Map<string, Sample[]>();
  for (const s of samples) byId.set(s.deviceId, [...(byId.get(s.deviceId) ?? []), s]);
  const out: Record<string, number> = {};
  for (const [id, list] of byId) {
    let kwh = 0;
    for (let i = 0; i < list.length; i++) {
      const at = Date.parse(list[i].at);
      const next = i + 1 < list.length ? Date.parse(list[i + 1].at) : now.getTime();
      const span = Math.min(next, at + MAX_GAP_MS) - Math.max(at, from);
      if (span > 0) kwh += (list[i].watts * span) / 3_600_000 / 1000;
    }
    out[id] = kwh;
  }
  return out;
}
