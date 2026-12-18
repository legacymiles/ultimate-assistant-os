// ---------------------------------------------------------------------------
// Drawing on the owner's own graphics card, FROM THE BROWSER.
//
// The bug the owner reported on 17 Dec 2026: *"i cant even generate a image on
// style print so its end to end workflow still needs improved."* They were
// right, and it was not a flaky key — it could never have worked:
//
//   * Styleprint's free lane is Flux 2 Klein in WanGP, which listens on
//     127.0.0.1:3391 on the owner's PC.
//   * bighomieai.com runs on a Cloudflare Worker. `localUp()` in
//     src/lib/images/server/draw.ts asks 127.0.0.1 from THERE, where it is the
//     worker's own loopback, so the answer is always no.
//   * The paid lane is off by their own rule (ALLOW_PAID_IMAGES).
//   * So `pickModel` returned null and the route answered 503 every time.
//
// The server cannot reach the owner's PC — that is the hub's design, the PC
// asks and the hub never pushes. But the owner's BROWSER is on that PC, and
// tools/wangp-image already answers it: the helper sends
// Access-Control-Allow-Origin for the calling origin and
// Access-Control-Allow-Private-Network, exactly so a hub page can call it.
// src/lib/mockup/useCodedMockups.ts has done this for screenshots for weeks.
//
// So the tab draws the picture and hands the bytes to the route to keep. The
// route still decides WHAT is drawn (it renders the style into a prompt) and
// still owns storage, quota and permissions — this module only carries the
// job the last few inches the server cannot reach.
//
// Everything here is best-effort and silent on failure: on a phone, on someone
// else's machine, or with WanGP shut, `probeLocalDrawer` simply says no and
// the page says so in words instead of spinning.
// ---------------------------------------------------------------------------

/** Where WanGP's drawer listens. Loopback by definition — never a public host. */
export const DRAWER = "http://127.0.0.1:3391";

/** A probe must not hold the page up. The helper answers in milliseconds when it is up. */
const PROBE_MS = 3500;

/** A Flux render on a 6 GB card. Minutes, not seconds — the owner's own measurement. */
const DRAW_MS = 10 * 60 * 1000;

export interface DrawerState {
  /** The helper answered and WanGP is behind it. */
  up: boolean;
  /** It is already drawing. It draws one at a time and answers 429 for the second. */
  busy: boolean;
  /** Which model it would use. */
  model: string;
  /** Why it cannot draw, in words for a person. "" when it can. */
  why: string;
}

const DOWN: DrawerState = {
  up: false,
  busy: false,
  model: "",
  why: "The drawer on your PC isn't answering. Open Pinokio and start WanGP, then press Generate again. (On a phone or another computer it can't be reached at all — that's expected.)",
};

let cache: { at: number; state: DrawerState } | null = null;
const TTL_MS = 10_000;

/**
 * Can this tab draw a picture right now?
 *
 * Cached for a few seconds so a page drawing four variations probes once.
 * Never throws: every failure — no helper, no WanGP, wrong machine, blocked by
 * the browser's private-network rules — is the same answer to the person.
 */
export async function probeLocalDrawer(force = false): Promise<DrawerState> {
  if (typeof window === "undefined") return DOWN;
  const now = Date.now();
  if (!force && cache && now - cache.at < TTL_MS) return cache.state;

  let state = DOWN;
  try {
    const res = await fetch(`${DRAWER}/health`, { signal: AbortSignal.timeout(PROBE_MS), cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; hasWanGP?: boolean; busy?: boolean; model?: string };
      state =
        data.ok && data.hasWanGP
          ? { up: true, busy: Boolean(data.busy), model: String(data.model || ""), why: "" }
          : { ...DOWN, why: "The helper on your PC is running but WanGP isn't behind it. Start WanGP in Pinokio, then try again." };
    }
  } catch {
    // Not running, not installed, not this machine. All one answer.
    state = DOWN;
  }
  cache = { at: now, state };
  return state;
}

export interface LocalDrawRequest {
  prompt: string;
  negative?: string;
  width: number;
  height: number;
  seed?: number;
  /**
   * Pictures the person attached, as data URLs -- at most three.
   *
   * This is how a likeness survives. Without it the attached photo only ever
   * reached a vision model, which turned it into WORDS, and Flux drew from the
   * words: the owner uploaded a photo of himself and got a stranger back. The
   * WanGP helper has taken references all along (`refs: true` in its /health)
   * and resolves each one to a file for Flux; nobody was sending them.
   */
  refs?: string[];
}

export interface LocalDrawResult {
  /** A data URL, ready to hand to the route to store. */
  image: string;
  ms: number;
  model: string;
}

/**
 * Draw one picture on the PC's card.
 *
 * Returns a plain Error with a sentence a person can act on, rather than a
 * status code — every caller of this shows the message straight to the owner.
 */
export async function drawLocally(req: LocalDrawRequest): Promise<LocalDrawResult> {
  const res = await fetch(`${DRAWER}/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: req.prompt,
      negative: req.negative || "",
      width: req.width,
      height: req.height,
      seed: Number.isFinite(req.seed) ? req.seed : -1,
      // The helper takes at most three and wants each wrapped: { image }.
      ...(req.refs?.length ? { refs: req.refs.slice(0, 3).map((image) => ({ image })) } : {}),
    }),
    signal: AbortSignal.timeout(DRAW_MS),
  }).catch(() => null);

  if (!res) {
    // The probe said yes a moment ago, so this is the render dying mid-way,
    // not the helper being absent. Say that, rather than "start WanGP".
    cache = null;
    throw new Error("The drawer on your PC stopped answering part-way through. It usually means WanGP ran out of memory — close what else is open and try again.");
  }
  if (res.status === 429) {
    throw new Error("Your PC is already drawing a picture — WanGP draws one at a time. Give it a moment and press Generate again.");
  }
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; image?: string; error?: string; ms?: number; model?: string };
  if (!res.ok || !data.ok || !data.image) {
    throw new Error(data.error || "The picture couldn't be drawn on your PC.");
  }
  return { image: data.image, ms: Number(data.ms) || 0, model: String(data.model || "") };
}
