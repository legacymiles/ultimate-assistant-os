// ---------------------------------------------------------------------------
// The router's door on this PC.
//
// The DeepSeek harness (dsh) speaks to any OpenAI-style address. This is that
// address, on loopback only, and behind it is the hub's OWN router: the same
// src/lib/ai/router.ts the website runs, loaded from this checkout, so there is
// no second table of models to drift.
//
//   dsh ──► this door ──► planRoute() ──► OpenRouter
//
// Three things it does that dsh could not:
//
//   1. FREE UNLESS NAMED. The router's paid rungs are left out. A paid model
//      runs only when the pick names it, and nothing steps down into another.
//   2. IT KEEPS THE KEY. dsh gets a token that is only good for this door, in
//      this process. The OpenRouter key never enters its environment, and every
//      key value the bridge knows is blanked out of what is sent.
//   3. A BUSY MODEL IS NOT A FAILED STEP. A model that refuses, or dies before
//      its first word, hands the same request to the next one. Nothing is sent
//      back until a model has really started answering, so dsh never sees half
//      an answer from one model and half from another.
// ---------------------------------------------------------------------------

import { randomBytes } from "node:crypto";
import http from "node:http";

import { FREE_LADDER, makeScrubber } from "./harness-jarvis.mjs";
import { openRouterKey } from "./harness-models.mjs";

const API = "https://openrouter.ai/api/v1/chat/completions";
/** A model that just refused is asked last for this long. */
const REST_MS = 90_000;
/** No first word by now means it is not answering. */
const FIRST_WORD_MS = 60_000;
const MAX_BODY = 40 * 1024 * 1024;

/** The id dsh asks for when the router should choose. */
export const ROUTER_MODEL = "router";

let hubRouter;
/** The hub's router, or null when this checkout cannot load it. */
export async function loadRouter() {
  hubRouter ??= import(new URL("../../src/lib/ai/router.ts", import.meta.url).href).catch((e) => {
    console.error("  router: the hub's router would not load, using the built-in free list:", e?.message ?? e);
    return null;
  });
  return hubRouter;
}

const resting = new Map();

/** The models to try for this request, in order. */
export async function modelsFor(body, { pick = "", now = Date.now(), router } = {}) {
  const r = router === undefined ? await loadRouter() : router;
  let planned = [];
  if (r) {
    const req = r.readRequest(body);
    const free = new Set(r.freeFallback(req));
    planned = [...r.planRoute(req).models.filter((m) => free.has(m)), ...free];
  }
  const carriesMedia = JSON.stringify(body?.messages ?? []).includes('"image_url"');
  // The measured tool-callers behind the router's own rungs. Not for pictures:
  // the router has already said which free models can see one.
  const ladder = [...new Set([...planned, ...(carriesMedia && planned.length ? [] : FREE_LADDER)])];
  const awake = ladder.filter((m) => (resting.get(m) ?? 0) <= now);
  const asleep = ladder.filter((m) => (resting.get(m) ?? 0) > now);
  return [...new Set([...(pick ? [pick] : []), ...awake, ...asleep])];
}

const why = (text, status) => {
  try {
    const e = JSON.parse(text).error;
    return String((typeof e?.metadata?.raw === "string" && e.metadata.raw) || e?.message || `HTTP ${status}`).slice(0, 240);
  } catch {
    return `HTTP ${status}`;
  }
};

/** Reads a stream until a model has said something real. Throws when it never does. */
async function firstWord(reader) {
  const held = [];
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value) {
      held.push(value);
      text += decoder.decode(value, { stream: true });
    }
    for (const line of text.split("\n")) {
      if (!line.startsWith("data:")) continue;
      let j;
      try {
        j = JSON.parse(line.slice(5));
      } catch {
        continue; // [DONE], or a line that is still arriving.
      }
      if (j.error) throw new Error(String(j.error.message ?? "It stopped before answering.").slice(0, 240));
      const d = j.choices?.[0]?.delta;
      if (d?.content || d?.reasoning || d?.reasoning_content || d?.tool_calls?.length) return held;
    }
    if (done) throw new Error("It answered with nothing.");
  }
}

/**
 * Open the door for one thread. Returns `{ url, token, close }`.
 *
 * `onNote` hears, in plain words, when a model steps aside. `onServed` hears
 * which model took each request.
 */
export async function openRouterDoor({ pick = "", key = openRouterKey(), onNote = () => {}, onServed = () => {}, fetchImpl = fetch, router } = {}) {
  const token = randomBytes(24).toString("hex");
  const scrub = makeScrubber({ ...process.env, OPENROUTER_API_KEY: key });

  async function answer(req, res) {
    const say = (status, message) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message, code: status } }));
    };
    if (req.headers.authorization !== `Bearer ${token}`) return say(401, "Wrong token.");
    if (req.method === "GET" && /\/models$/.test(req.url)) {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ object: "list", data: [{ id: ROUTER_MODEL, object: "model" }] }));
    }
    if (req.method !== "POST" || !/\/chat\/completions$/.test(req.url)) return say(404, "Nothing here.");

    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) return say(413, "That request is too big.");
      chunks.push(c);
    }
    let body;
    try {
      body = JSON.parse(scrub(Buffer.concat(chunks).toString("utf8")));
    } catch {
      return say(400, "That was not JSON.");
    }

    const gone = new AbortController();
    res.on("close", () => gone.abort());
    const refusals = [];
    for (const model of await modelsFor(body, { pick, router })) {
      if (gone.signal.aborted) return undefined;
      const slow = new AbortController();
      const timer = setTimeout(() => slow.abort(), FIRST_WORD_MS);
      try {
        const up = await fetchImpl(API, {
          method: "POST",
          signal: AbortSignal.any([gone.signal, slow.signal]),
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, model }),
        });
        if (!up.ok) {
          if (up.status === 401) return say(401, "OpenRouter refused the key on this PC. Check it in Jarvis › Dashboard › Profile › Connections.");
          throw new Error(why(await up.text().catch(() => ""), up.status));
        }
        const type = up.headers.get("content-type") ?? "application/json";
        if (!body.stream) {
          const text = await up.text();
          clearTimeout(timer);
          if (JSON.parse(text).error) throw new Error(why(text, 502));
          onServed(model);
          res.writeHead(200, { "Content-Type": type });
          return res.end(text);
        }
        const reader = up.body.getReader();
        const held = await firstWord(reader);
        clearTimeout(timer);
        resting.delete(model);
        onServed(model);
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
        for (const h of held) res.write(h);
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return res.end();
          res.write(value);
        }
      } catch (e) {
        if (gone.signal.aborted) return undefined;
        // Already talking: the answer cannot be moved to another model now.
        // Cutting the line makes dsh retry the step rather than keep half of it.
        if (res.headersSent) return res.destroy();
        const reason = slow.signal.aborted ? "It did not start answering." : scrub(e?.message ?? e);
        resting.set(model, Date.now() + REST_MS);
        refusals.push(`${model}: ${reason}`);
        onNote(`${model} couldn't take this step (${reason}).`);
      } finally {
        clearTimeout(timer);
      }
    }
    // "rate limit" is what build-jobs.mjs reads to park a build and resume it.
    return say(429, `Every free model is at its rate limit or busy. ${refusals.join(" · ")}`);
  }

  const server = http.createServer((req, res) => {
    answer(req, res).catch((e) => {
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: scrub(e?.message ?? e) } }));
    });
  });
  await new Promise((ok, no) => server.once("error", no).listen(0, "127.0.0.1", ok));
  server.unref();
  return {
    url: `http://127.0.0.1:${server.address().port}/v1`,
    token,
    close: () => {
      server.closeAllConnections?.();
      server.close();
    },
  };
}

/** Tests only. */
export const forgetRefusals = () => resting.clear();
