// ---------------------------------------------------------------------------
// Local services: the helpers that run ON this PC and are not models.
//
// The owner's words, 2026-12-23: "i dont see my gflow skill, its my main image
// generation tool right now so it should be saved here also." It was missing
// because every other list here is built from FILES — weights on disk, CLIs on
// PATH — and gflow is neither. It is a program listening on a port.
//
// So it is asked, not assumed: a GET to its own /health, with a short timeout,
// and whatever it answers is what the page shows. Down is an answer too, and a
// more useful one than leaving the row out — that is how it went missing.
//
// Nothing here starts, stops or configures anything. It reads.
// ---------------------------------------------------------------------------

const TIMEOUT_MS = 2500;

/**
 * The services worth asking about.
 *
 * `at` is always a loopback address: these are things running on this machine,
 * and a service on someone else's host is not this list's business.
 */
export const KNOWN = [
  {
    id: "gflow",
    label: "gflow",
    at: "http://127.0.0.1:3392",
    health: "/health",
    why: "Draws with Nano Banana through Google Flow, and falls back to Flux 2 on your own card.",
    start: "node tools/jarvis-flow/server.mjs",
  },
];

async function ask(url) {
  const stop = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: stop, headers: { accept: "application/json" } });
    if (!res.ok) return { up: false, why: `answered ${res.status}` };
    const body = await res.json();
    return { up: true, body };
  } catch (e) {
    const msg = String(e?.message ?? e);
    // A refused connection is the ordinary "it is not running", not a fault.
    return { up: false, why: /refus|ECONNREFUSED|fetch failed/i.test(msg) ? "not running" : msg.slice(0, 120) };
  }
}

/** Every known local service, each with whatever its own health route said. */
export async function list() {
  const services = await Promise.all(
    KNOWN.map(async (s) => {
      const got = await ask(s.at + s.health);
      return {
        id: s.id,
        label: s.label,
        at: s.at,
        why: s.why,
        start: s.start,
        up: got.up,
        down: got.why ?? "",
        // Passed through untouched: the service owns the shape of its own
        // report, and a translation layer here would go stale the day it
        // changes. The page reads what it needs and ignores the rest.
        health: got.body ?? null,
      };
    }),
  );
  return { services };
}
