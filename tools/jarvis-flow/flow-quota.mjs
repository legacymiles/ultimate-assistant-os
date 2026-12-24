// ---------------------------------------------------------------------------
// What is left to draw today, per model pool.
//
// Flow's image limits are NOT a midnight reset and NOT a credit balance. From
// https://support.google.com/flow/answer/16729550:
//
//   - "All image generations and upscales in Google Flow currently cost 0
//     credits. Instead, each Google AI plan has a daily image generation limit
//     per model."  So the monthly credit balance is irrelevant here.
//   - "Your daily limit for an image model resets 24 hours after your first
//     generation with that model or shared model pool."  A rolling window that
//     each pool opens for itself, not a calendar day.
//   - Nano Banana 2.1 and Nano Banana 2 Lite "share a single combined pool of
//     images per day."  One counter for both.
//   - Failed or safety-blocked generations do not count toward the limit.
//
// Encoding the real rule matters: a midnight assumption would spend the last
// NB3 call of a window believing a fresh one had started, and the owner would
// find out as a mid-build failure rather than a step-down.
//
// This file is PURE. It decides and counts; it never launches a browser and
// never touches disk. `now` is always passed in, so the 24h boundary is a test
// case rather than something you wait a day to observe.
// ---------------------------------------------------------------------------

/** A pool is one daily counter. NB 2.1 and NB 2 Lite deliberately share one. */
export const POOLS = /** @type {const} */ ({
  NB3_1K: "nb3-1k",
  NB3_2K: "nb3-2k",
  NB21: "nb21",
  UPSCALE_2K: "upscale-2k",
  UPSCALE_4K: "upscale-4k",
});

/**
 * The pool a caller means, from whatever they typed -- or null.
 *
 * This exists in ONE place because it was wrong in two. POOLS is keyed by
 * constant NAME (NB3_1K), not by pool id, so the endpoint's
 * `POOLS[body.model] ? body.model : null` was always undefined: it silently
 * ignored `model` and drew the default ladder instead. Nothing failed, the
 * picture came back fine, and only the quota ledger not adding up gave it
 * away -- a wrong pool is invisible at the point of use, which is exactly the
 * kind of bug that should not be re-implemented per caller.
 *
 * Returns null for anything unknown, so a caller gets the ladder rather than
 * an error; the ladder is always a reasonable answer.
 */
export function poolFromName(name) {
  const key = String(name ?? "").trim().toLowerCase();
  if (!key) return null;
  const alias = {
    nb3: POOLS.NB3_1K,
    "nano banana 3": POOLS.NB3_1K,
    "2.1": POOLS.NB21,
    nb2: POOLS.NB21,
    "nano banana 2.1": POOLS.NB21,
  };
  if (alias[key]) return alias[key];
  return Object.values(POOLS).includes(key) ? key : null;
}

/** Which Google AI plan the throwaway account is on. */
export const PLANS = /** @type {const} */ ({ NONE: "none", PRO: "pro", ULTRA: "ultra" });

/**
 * The published caps. `pro` is the help page's single "Google AI Plus & Pro"
 * column — Google does not split Plus from Pro, so neither do we.
 * 0 means "Not available" on that plan, which is a different thing from
 * "available but spent", and the caller is told which.
 */
const LIMITS = {
  [PLANS.NONE]: { "nb3-1k": 20, "nb3-2k": 0, nb21: 400, "upscale-2k": 200, "upscale-4k": 0 },
  [PLANS.PRO]: { "nb3-1k": 150, "nb3-2k": 75, nb21: 1000, "upscale-2k": 500, "upscale-4k": 0 },
  [PLANS.ULTRA]: { "nb3-1k": 600, "nb3-2k": 300, nb21: 1000, "upscale-2k": 500, "upscale-4k": 200 },
};

export const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Human labels, for the one line the CLI prints per image. */
export const POOL_LABEL = {
  "nb3-1k": "Nano Banana 3 (1K)",
  "nb3-2k": "Nano Banana 3 (2K)",
  nb21: "Nano Banana 2.1 / 2 Lite",
  "upscale-2k": "2K upscale",
  "upscale-4k": "4K upscale",
};

/** A ledger with nothing drawn yet. */
export function emptyLedger() {
  return { pools: {} };
}

/** The cap for a pool on a plan, or 0 when that plan cannot use it at all. */
export function limitFor(pool, plan) {
  return LIMITS[plan]?.[pool] ?? 0;
}

/** Is this pool offered on this plan at all? */
export function available(pool, plan) {
  return limitFor(pool, plan) > 0;
}

/**
 * The live window for a pool, or null when none is open.
 *
 * A window is open from its first generation until exactly 24h later. At or
 * past that instant it has lapsed and the next generation opens a fresh one —
 * so `>=`, not `>`: at t+24h the owner is entitled to a new window, and
 * rounding that against them would strand a call.
 */
export function windowOf(ledger, pool, now) {
  const entry = ledger?.pools?.[pool];
  if (!entry || typeof entry.firstAt !== "number") return null;
  if (now - entry.firstAt >= WINDOW_MS) return null;
  return entry;
}

/**
 * How many this pool has drawn inside the window that is open right now.
 *
 * `remaining` answers "can I draw"; this answers "have I drawn", which is a
 * different question and the one the one-a-day lead rule needs.
 */
export function usedToday(ledger, pool, now) {
  return windowOf(ledger, pool, now)?.used ?? 0;
}

/** How many this pool can still draw right now. */
export function remaining(ledger, pool, plan, now) {
  const cap = limitFor(pool, plan);
  if (cap <= 0) return 0;
  const open = windowOf(ledger, pool, now);
  if (!open) return cap;
  return Math.max(0, cap - open.used);
}

/** When the pool's window lapses, or null when none is open. */
export function resetsAt(ledger, pool, now) {
  const open = windowOf(ledger, pool, now);
  return open ? open.firstAt + WINDOW_MS : null;
}

/**
 * Count one SUCCESSFUL generation. Returns a new ledger; never mutates.
 *
 * Only successes are passed here. Flow does not count failed or safety-blocked
 * generations against the limit, so neither do we — counting them would make
 * the drawer step down to a worse model because of an error that cost nothing.
 */
export function record(ledger, pool, now) {
  const open = windowOf(ledger, pool, now);
  const entry = open ? { firstAt: open.firstAt, used: open.used + 1 } : { firstAt: now, used: 1 };
  return { ...ledger, pools: { ...(ledger?.pools ?? {}), [pool]: entry } };
}

/** Drop lapsed windows, so a ledger left alone for a week does not grow stale entries. */
export function prune(ledger, now) {
  const pools = {};
  for (const [pool, entry] of Object.entries(ledger?.pools ?? {})) {
    if (now - entry.firstAt < WINDOW_MS) pools[pool] = entry;
  }
  return { ...ledger, pools };
}

/** One readable line per pool, for `flow quota`. */
export function summary(ledger, plan, now) {
  return Object.values(POOLS).map((pool) => {
    const cap = limitFor(pool, plan);
    const left = remaining(ledger, pool, plan, now);
    const at = resetsAt(ledger, pool, now);
    return {
      pool,
      label: POOL_LABEL[pool],
      available: cap > 0,
      limit: cap,
      remaining: left,
      resetsAt: at,
      text:
        cap <= 0
          ? `${POOL_LABEL[pool]}: not available on this plan`
          : `${POOL_LABEL[pool]}: ${left} of ${cap} left${at ? ` — resets ${new Date(at).toLocaleString()}` : ""}`,
    };
  });
}
