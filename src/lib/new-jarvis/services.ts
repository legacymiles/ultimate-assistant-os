// ---------------------------------------------------------------------------
// The helpers running on this PC that are not models and not command-line
// tools — read through the bridge's /services/list.
//
// This exists because of one sentence from the owner (2026-12-23): "i dont see
// my gflow skill, its my main image generation tool right now so it should be
// saved here also." It was missing from every list on the Router because every
// list was built from files — weights on disk, binaries on PATH — and the tool
// they actually reach for most is a program listening on a port.
//
// Pure. The bridge does the asking; this says what the answer MEANS, which is
// the half a person reads: not "pools[0].remaining = 13" but "13 of 20 left
// today".
// ---------------------------------------------------------------------------

/** One quota a service reports. Shapes vary; this is the common part. */
export interface Pool {
  pool: string;
  label: string;
  available: boolean;
  limit: number;
  remaining: number;
  resetsAt?: number | null;
  text?: string;
}

/** The local engine a service falls back to when its own quota runs out. */
export interface Drawer {
  up: boolean;
  model?: string;
  why?: string;
  at?: string;
}

export interface ServiceHealth {
  ok?: boolean;
  busy?: boolean;
  drawer?: Drawer;
  pools?: Pool[];
}

export interface Service {
  id: string;
  label: string;
  at: string;
  why: string;
  start: string;
  up: boolean;
  /** Why it is not answering, in the bridge's words. Empty when it is up. */
  down: string;
  health: ServiceHealth | null;
}

/** Only the quotas that this plan actually has. The rest are noise. */
export function usablePools(service: Service): Pool[] {
  return (service.health?.pools ?? []).filter((p) => p.available && p.limit > 0);
}

/**
 * What is left today, across every quota that is real.
 *
 * Summed rather than listed because the question behind the number is "can I
 * draw something now", and five rows of 0/0 answer it worse than one figure.
 */
export function leftToday(service: Service): { left: number; of: number } | null {
  const pools = usablePools(service);
  if (pools.length === 0) return null;
  return {
    left: pools.reduce((n, p) => n + Math.max(0, p.remaining), 0),
    of: pools.reduce((n, p) => n + p.limit, 0),
  };
}

/**
 * One line a person can act on.
 *
 * Down is never dressed up as a warning: it says what to run. A service with no
 * quota left is still up, and says so, because the fallback still draws.
 */
export function status(service: Service): { tone: "on" | "low" | "off"; text: string } {
  if (!service.up) {
    return { tone: "off", text: service.down === "not running" ? "Not running on this PC" : service.down || "Not answering" };
  }
  const left = leftToday(service);
  const drawer = service.health?.drawer;
  const fallback = drawer?.up ? ` · falls back to ${drawer.model ?? "your own card"}` : "";
  if (!left) return { tone: "on", text: `Running${fallback}` };
  if (left.left === 0) {
    return { tone: "low", text: `Running, but today's free images are used up${fallback || " — nothing left to fall back to"}` };
  }
  return { tone: "on", text: `${left.left} of ${left.of} free images left today${fallback}` };
}

/** The quota lines, each already written for a person by the service itself. */
export function poolLines(service: Service): string[] {
  return usablePools(service).map(
    (p) => p.text ?? `${p.label}: ${p.remaining} of ${p.limit} left`,
  );
}
