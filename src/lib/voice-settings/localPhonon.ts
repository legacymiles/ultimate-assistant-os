// ---------------------------------------------------------------------------
// Phonon, asked by the BROWSER.
//
// Jarvis's voice is Phonon on the owner's own PC (tools/phonon-tts, free, no
// key, works with the Wi-Fi off). `/api/tts` has always known how to reach it —
// but the hub now runs as a Cloudflare Worker, and a Worker cannot reach
// 127.0.0.1. So on the live site that route answered "no backend", and every
// spoken answer came out in the browser's robot voice. Owner, 2026-12-29: "i
// dont like the voice model u selected… use phonon instead."
//
// The fix is the one docs/images.md already uses for drawing: the TAB does it.
// The page is on the same machine as Phonon, so it asks Phonon directly and
// only falls back to `/api/tts` (fish.audio, or the browser) when there is no
// Phonon here — a phone, or the laptop with the server off.
//
// http://127.0.0.1 counts as a secure origin, so an HTTPS page may call it.
// ---------------------------------------------------------------------------

const DEFAULT_URL = "http://127.0.0.1:8123";
/** Set by hand when Phonon listens somewhere else (PHONON_PORT). */
const URL_KEY = "phonon-url";
/** How long a "there is no Phonon here" answer is trusted before asking again. */
export const PROBE_MS = 30_000;

/** Where Phonon is, as this device has it. */
export function phononUrl(read: (k: string) => string | null = (k) => localStorage.getItem(k)): string {
  try {
    const saved = (read(URL_KEY) ?? "").trim().replace(/\/$/, "");
    if (/^https?:\/\//i.test(saved)) return saved;
  } catch {
    // Private mode: the default is the answer.
  }
  return DEFAULT_URL;
}

/**
 * `/api/tts`'s body in Phonon's own words.
 *
 * The two differ in one field — the route renames `voiceId` to `voice` before
 * forwarding — and sending the wrong one is silent: Phonon just answers in its
 * default voice, which is exactly the bug this file exists to stop.
 */
export function phononBody(body: Record<string, unknown>, format: "wav" | "mp3" = "mp3"): Record<string, unknown> {
  const { voiceId, ...rest } = body;
  const voice = typeof voiceId === "string" && voiceId && voiceId !== "default" ? voiceId : "";
  return { ...rest, ...(voice ? { voice } : {}), format };
}

let probedAt = 0;
let here: boolean | null = null;

/** Forget what was probed — for tests, and after the owner starts the server. */
export function forgetPhonon(): void {
  probedAt = 0;
  here = null;
}

/**
 * Is Phonon answering on this machine? Asked at most once every PROBE_MS, so a
 * laptop without it does not pay for a refused connection on every sentence.
 */
export async function phononHere(now: () => number = Date.now, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (here !== null && now() - probedAt < PROBE_MS) return here;
  probedAt = now();
  try {
    const res = await fetcher(`${phononUrl()}/health`, { signal: AbortSignal.timeout(1200) });
    here = res.ok;
  } catch {
    here = false;
  }
  return here;
}

/**
 * Speak it with Phonon, or null when there is none here.
 *
 * Never throws: a voice that cannot be reached must fall through to the next
 * one, not end the answer.
 */
export async function phononSpeak(
  body: Record<string, unknown>,
  format: "wav" | "mp3" = "mp3",
  fetcher: typeof fetch = fetch,
): Promise<Blob | null> {
  try {
    if (!(await phononHere(Date.now, fetcher))) return null;
    const res = await fetcher(`${phononUrl()}/v1/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(phononBody(body, format)),
      // Measured at ~5.5x realtime on the owner's laptop, so a long answer is
      // still seconds; past this it is not worth the silence.
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("audio")) {
      // It is here but could not say this one. Keep it marked present: the
      // next sentence usually works, and dropping to the robot voice for the
      // rest of the conversation is the louder failure.
      return null;
    }
    return await res.blob();
  } catch {
    here = false;
    return null;
  }
}
