// ---------------------------------------------------------------------------
// Models on the owner's OWN graphics card, via Bionic (LM Studio, renamed in
// Dec 2026).
//
// WHY THIS LIVES IN THE BRIDGE AND NOT IN THE PAGE
//
// It was written in the page first, on 16 Dec 2026, and that version could
// never have worked: Bionic sends no `Access-Control-Allow-Origin` header at
// all, so the browser blocks every request to it. Measured, not assumed —
// `curl` gets HTTP 200 from 127.0.0.1:1235 while the same URL from a tab is
// refused before Bionic ever sees it:
//
//   Access to fetch at 'http://127.0.0.1:1235/api/v0/models' from origin
//   'http://localhost:3211' has been blocked by CORS policy
//
// Bionic can be started with `--cors`, but its own help says that lets ANY
// website the owner visits talk to their local models, which is a real cost
// for one convenience. This bridge is already the one door to this PC, already
// paired with a token, and already answers the preflight (including
// Access-Control-Allow-Private-Network, which is what lets a public page reach
// loopback at all). So the page asks the bridge, and the bridge — a process on
// the same machine, with no CORS between them — asks Bionic.
//
// TWO TRAPS, both of which look exactly like a broken model:
//
//  1. THE PORT IS 1235. Every LM Studio doc says 1234. Bionic moved it.
//     Nothing listens on 1234, so a request there fails as "PC off" while
//     Bionic sits there answering.
//
//  2. A SMALL max_tokens LOOKS LIKE AN EMPTY MODEL. These reason first and
//     answer second, out of one budget. Starve it and the API returns
//     `content: ""` with `finish_reason: "length"` — the answer never began.
//     Three separate GGUF builds of Qwen3.5 were called corrupt and deleted
//     over this before anyone raised the ceiling. MIN_TOKENS is the floor that
//     stops it recurring; do not lower it to save time.
// ---------------------------------------------------------------------------

const ORIGIN = "http://127.0.0.1:1235";

/**
 * The smallest answer budget that is not a trap.
 *
 * Measured on this hardware: one blunt opinion cost 832 tokens of thinking
 * plus answer, a single line of dialogue 437. A ceiling of 250 returned
 * nothing at all, twice.
 */
export const MIN_TOKENS = 2000;

// Muse Glimmer 30B spills out of 6 GB of VRAM into system RAM and runs at
// about 1.2 tokens a second, so a 400-token answer legitimately takes five
// minutes. A timeout tuned for a cloud model would cancel a working answer.
const ANSWER_MS = 6 * 60_000;
const LIST_MS = 4_000;

const PC_OFF =
  "Bionic isn't answering on this PC. Open it (or its server) and the models on your graphics card come back.";

/** Turn Bionic's native model list into ours. Pure, so the shape is tested. */
export function readModels(body) {
  return (body?.data ?? [])
    .filter((m) => m?.type !== "embeddings") // an embedding model cannot hold a conversation
    .map((m) => ({
      id: typeof m?.id === "string" ? m.id : "",
      // "loaded" / "not-loaded"; anything else counts as not loaded, because
      // guessing "yes" makes a picker lie about readiness.
      loaded: m?.state === "loaded",
      // Only Bionic knows whether a build can be shown a picture. Guessing
      // "yes" is how a photo reaches a model that cannot see it.
      sees: m?.type === "vlm",
      maxContext: typeof m?.max_context_length === "number" ? m.max_context_length : 0,
    }))
    .filter((m) => m.id);
}

/**
 * What has this PC got?
 *
 * Never throws: Bionic being closed is the normal case, not a failure, and
 * every caller treats it as "offer something else" rather than "stop".
 */
export async function list() {
  try {
    // Bionic's NATIVE endpoint, not the OpenAI-compatible `/v1/models`.
    // Verified against the running server: `/v1/models` returns only
    // `{id, object, owned_by}` — no load state at all — so reading state from
    // it reports every model cold even while one is answering.
    const res = await fetch(`${ORIGIN}/api/v0/models`, { signal: AbortSignal.timeout(LIST_MS) });
    if (!res.ok) return { reachable: false, models: [], why: PC_OFF };
    return { reachable: true, models: readModels(await res.json()) };
  } catch {
    return { reachable: false, models: [], why: PC_OFF };
  }
}

/** Read one completion. Pure; throws the sentence a person can act on. */
export function readAnswer(body) {
  const choice = body?.choices?.[0];
  const text = typeof choice?.message?.content === "string" ? choice.message.content.trim() : "";
  const reasoning =
    typeof choice?.message?.reasoning_content === "string" ? choice.message.reasoning_content.trim() : "";
  const finish = typeof choice?.finish_reason === "string" ? choice.finish_reason : "";
  const tokens = typeof body?.usage?.completion_tokens === "number" ? body.usage.completion_tokens : 0;

  // Trap 2, caught where it happens. An empty answer after real thinking is a
  // budget that ended mid-thought — not a broken file, and emphatically not a
  // reason to redownload anything.
  if (!text) {
    if (reasoning) {
      const e = new Error(
        "That model ran out of room while it was still thinking, so it never got to the answer. Ask for a shorter answer, or raise the limit.",
      );
      e.status = 502;
      throw e;
    }
    const e = new Error("That model returned nothing at all. It may still be loading in Bionic — try once more.");
    e.status = 502;
    throw e;
  }
  return { text, ...(reasoning ? { reasoning } : {}), finish, tokens };
}

/**
 * Ask a model on this PC's GPU, once.
 *
 * `model` must NAME one. Verified: naming it makes Bionic load it on demand
 * (it comes up with an hour's idle TTL), while leaving the field out — or
 * sending "" — does not, and both fail identically with "No models loaded"
 * whenever nothing happens to be warm. So "" is not "use whatever is loaded";
 * it is "work only if I got lucky".
 */
export async function think({ model = "", messages = [], maxTokens, temperature } = {}) {
  if (!Array.isArray(messages) || !messages.length) {
    const e = new Error("Nothing to ask.");
    e.status = 400;
    throw e;
  }

  const res = await fetch(`${ORIGIN}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(ANSWER_MS),
    body: JSON.stringify({
      ...(model ? { model } : {}),
      messages,
      max_tokens: Math.max(Number(maxTokens) || MIN_TOKENS, MIN_TOKENS),
      ...(temperature === undefined ? {} : { temperature }),
    }),
  }).catch(() => {
    const e = new Error(PC_OFF);
    e.status = 503;
    throw e;
  });

  if (!res.ok) {
    // Bionic says WHY in a shape worth reading: the common one is not a crash
    // but an empty bay, and the fix for that is one click rather than a bug
    // report.
    const detail = await res
      .json()
      .then((b) => (typeof b?.error?.message === "string" ? b.error.message : ""))
      .catch(() => "");
    const e = new Error(
      /no models loaded/i.test(detail)
        ? model
          ? `Bionic has no model loaded and couldn't start ${model}. Open Bionic and load it there.`
          : "Bionic has no model loaded. Pick one of your models, or load one in Bionic."
        : res.status === 404
          ? "Bionic doesn't have that model. Pick another, or install it in Bionic."
          : "Bionic couldn't answer that. Check it is still running on this PC.",
    );
    e.status = res.status === 404 ? 404 : 502;
    throw e;
  }

  return { ...readAnswer(await res.json()), model };
}
