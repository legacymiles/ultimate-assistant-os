import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// `doc` is the ai-settings document; other documents (ai-health) live in `others`.
let doc: unknown = null;
const others: Record<string, unknown> = {};
vi.mock("@/lib/server/docStore", () => ({
  readDoc: vi.fn(async (name: string) => (name === "ai-settings" ? doc : (others[name] ?? null))),
  writeDoc: vi.fn(async (name: string, _d: string, data: unknown) => {
    if (name === "ai-settings") doc = data;
    else others[name] = data;
    return true;
  }),
}));

// Every test here calls fresh(), which resets the module registry and re-imports
// the provider and settings graphs. That cold transform is the cost, not anything
// the provider does: on a shared machine it went past vitest's 5s default and
// failed commits that had touched nothing near this file — the repo's verify hook
// on 2026-12-03, and a full-suite run the day before. 20s is a ceiling to catch a
// genuine hang, not a claim about how fast this code is.
vi.setConfig({ testTimeout: 20_000 });

const OR = "https://openrouter.ai/api/v1/chat/completions";
const GW = "https://ai-gateway.vercel.sh/v1/chat/completions";

async function fresh() {
  vi.resetModules();
  const provider = await import("./provider");
  const settings = await import("./settings");
  return { ...provider, ...settings };
}

describe("aiFetch", () => {
  const calls: { url: string; auth: string | null }[] = [];
  let answers: Record<string, () => Response>;

  beforeEach(() => {
    doc = null;
    calls.length = 0;
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("AI_GATEWAY_API_KEY", "gw-key");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    answers = { [OR]: () => Response.json({ ok: "or" }), [GW]: () => Response.json({ ok: "gw" }) };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, auth: new Headers(init.headers).get("Authorization") });
        return answers[url]();
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses OpenRouter by default and sets the key itself", async () => {
    const { aiFetch } = await fresh();
    const res = await aiFetch({ body: "{}" });
    expect(await res.json()).toEqual({ ok: "or" });
    expect(calls).toEqual([{ url: OR, auth: "Bearer or-key" }]);
  });

  it("lets the router choose when the caller names no model, and never sends an empty id", async () => {
    const { aiFetch } = await fresh();
    await aiFetch({ body: JSON.stringify({ model: undefined, messages: [{ role: "user", content: "save this supplier" }], max_tokens: 900 }) });
    const sent = vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)).model);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((m) => typeof m === "string" && m.length > 0)).toBe(true);
  });

  it("follows the owner's choice", async () => {
    doc = { choice: "vercel-gateway" };
    const { aiFetch } = await fresh();
    await aiFetch({ body: "{}" });
    expect(calls[0]).toEqual({ url: GW, auth: "Bearer gw-key" });
  });

  it("falls back when the chosen provider is out of credit, and records why", async () => {
    answers[OR] = () => Response.json({ error: { message: "Insufficient credits" } }, { status: 402 });
    const { aiFetch, cachedSettings } = await fresh();
    const res = await aiFetch({ body: "{}" });
    expect(await res.json()).toEqual({ ok: "gw" });
    expect(calls.map((c) => c.url)).toEqual([OR, GW]);
    expect(cachedSettings().lastError.openrouter?.message).toMatch(/402 Insufficient credits/);
  });

  it("does not fall back on a bad request, or when fallback is off", async () => {
    answers[OR] = () => Response.json({ error: "bad body" }, { status: 400 });
    let { aiFetch } = await fresh();
    expect((await aiFetch({ body: "{}" })).status).toBe(400);
    expect(calls).toHaveLength(1);

    calls.length = 0;
    doc = { fallback: false };
    answers[OR] = () => new Response("down", { status: 503 });
    ({ aiFetch } = await fresh());
    expect((await aiFetch({ body: "{}" })).status).toBe(503);
    expect(calls).toHaveLength(1);
  });

  it("answers 503 instead of throwing when no provider has a key", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    const { aiFetch } = await fresh();
    expect((await aiFetch({ body: "{}" })).status).toBe(503);
    expect(calls).toHaveLength(0);
  });
});

describe("aiFetch model choice", () => {
  const models: string[] = [];
  let answer: (model: string) => Response;

  beforeEach(() => {
    doc = null;
    models.length = 0;
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    vi.stubEnv("AI_MODEL", "");
    // A free reader's 429 is asked again a moment later; tests do not wait.
    vi.stubEnv("AI_READER_RETRY_PAUSE_MS", "0");
    answer = (model) => Response.json({ model });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const model = String(JSON.parse(String(init.body)).model);
        models.push(model);
        return answer(model);
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const ask = (model: string) => JSON.stringify({ model, messages: [{ role: "user", content: "hi" }] });

  it("sends general calls to the owner's picked model", async () => {
    doc = { model: "google/gemini-3.8-flash" };
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: ask(DEFAULT_MODEL) })).json()).toEqual({ model: "google/gemini-3.8-flash" });
  });

  it("walks the fallback models when the pick fails", async () => {
    doc = { model: "x-ai/grok-4.6", fallbackModels: ["deepseek/deepseek-v4-pro-0813", "openai/gpt-5.6-sol"] };
    answer = (model) => (model === "x-ai/grok-4.6" ? new Response("down", { status: 503 }) : Response.json({ model }));
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: ask(DEFAULT_MODEL) })).json()).toEqual({ model: "deepseek/deepseek-v4-pro-0813" });
    expect(models).toEqual(["x-ai/grok-4.6", "deepseek/deepseek-v4-pro-0813"]);
  });

  // The bug that emptied $20 of OpenRouter credit: with nothing picked, every
  // general call in the hub went to the model the route had NAMED — Opus 5, the
  // most expensive id in the catalogue — because the sentinel was also used as
  // the destination. With nothing picked the ROUTER decides now, and its
  // ordinary-work rung is free.
  it("with no pick, the router answers and never sends the Claude sentinel", async () => {
    doc = null;
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: ask(DEFAULT_MODEL) })).json()).toEqual({ model: "prime-intellect/intellect-4:free" });
    expect(models.some((m) => m.startsWith("anthropic/"))).toBe(false);
  });

  it("with no pick, an app's hard-coded Claude id is routed too", async () => {
    doc = null;
    const { aiFetch } = await fresh();
    await aiFetch({ body: ask("anthropic/claude-sonnet-5") });
    expect(models.some((m) => m.startsWith("anthropic/"))).toBe(false);
  });

  // The free rung first, then the next cheapest thing that can take it: the
  // retry is sorted by cost, so a free model that will not answer hands the
  // request down the ladder rather than up it.
  it("with no pick, a failing free model retries on the next cheapest one", async () => {
    doc = null;
    answer = (model) => (model === "prime-intellect/intellect-4:free" ? new Response("nope", { status: 404 }) : Response.json({ model }));
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: ask(DEFAULT_MODEL) })).json()).toEqual({ model: "nvidia/nemotron-3.5-super-vl:free" });
  });

  // 7 Dec 2026, the failure that forced the last-resort rung: an OpenRouter
  // balance of -$0.20 made every PAID model answer 402, the rank rule forbade
  // retrying below the chosen rung, and the Jarvis chat told the owner "neither
  // brain could answer" while a free model that works fine sat one call away.
  // No credit says nothing about whether a cheaper model could have answered.
  const hard = (model: string) => JSON.stringify({ model, messages: [{ role: "user", content: "hi" }], reasoning_effort: "high" });

  it("drops below the chosen rank when every paid model is out of credit", async () => {
    doc = null;
    answer = (model) =>
      model.endsWith(":free") ? Response.json({ model }) : Response.json({ error: { message: "Insufficient credits" } }, { status: 402 });
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({ body: hard(DEFAULT_MODEL) });
    expect(res.ok).toBe(true);
    expect(String((await res.json()).model)).toMatch(/:free$/);
    // The paid rung it was routed to was still tried FIRST — the rescue is a
    // last resort, not a cheaper default.
    expect(models[0].endsWith(":free")).toBe(false);
  });

  // The other half, and the reason the rule is about money and not about
  // failure: a malformed request must fail where the caller can see it rather
  // than get quietly answered by something weaker.
  it("does not drop below the rank when the request itself was refused", async () => {
    doc = null;
    answer = (model) => (model.endsWith(":free") ? Response.json({ model }) : Response.json({ error: { message: "bad body" } }, { status: 400 }));
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({ body: hard(DEFAULT_MODEL) });
    expect(res.ok).toBe(false);
    expect(models.some((m) => m.endsWith(":free"))).toBe(false);
  });

  // The owner's own front-page pick has no rank to reason about, so it carries
  // the free rungs that can serve the request instead.
  it("rescues the owner's own pick to a free model when the credit runs out", async () => {
    doc = { model: "openai/gpt-6-luna-pro", fallbackModels: ["xiaomi/mimo-v2.6-flash"] };
    answer = (model) =>
      model.endsWith(":free") ? Response.json({ model }) : Response.json({ error: { message: "Insufficient credits" } }, { status: 402 });
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({ body: ask(DEFAULT_MODEL) });
    expect(res.ok).toBe(true);
    expect(String((await res.json()).model)).toMatch(/:free$/);
    expect(models[0]).toBe("openai/gpt-6-luna-pro");
  });

  // The brain ladder's bottom rung names this model by hand (jarvis-brain's
  // FREE_BRAIN_MODEL). A specialist id normally gets no retries at all, but the
  // floor of the ladder is the one place that rule would cost the owner a turn.
  it("backs the free floor with the other free models, on any refusal", async () => {
    doc = null;
    answer = (model) => (model === "nvidia/nemotron-3.5-super-vl:free" ? new Response("busy", { status: 429 }) : Response.json({ model }));
    const { aiFetch } = await fresh();
    const res = await aiFetch({ body: ask("nvidia/nemotron-3.5-super-vl:free") });
    expect(res.ok).toBe(true);
    expect(String((await res.json()).model)).toMatch(/:free$/);
  });

  // And no other specialist gets that treatment: an image painter answering in
  // words would read as a success.
  it("still gives a paid specialist no retries of its own", async () => {
    doc = null;
    answer = () => new Response("busy", { status: 429 });
    const { aiFetch } = await fresh();
    const res = await aiFetch({ body: ask("google/gemini-3.8-flash-image") });
    expect(res.ok).toBe(false);
    expect(models).toEqual(["google/gemini-3.8-flash-image"]);
  });

  // 7 Dec 2026, the owner: "it shouldn't charge openrouter with my claude code
  // subscription option selected." The plan itself lives behind a bridge only a
  // browser tab can reach, so what this server owes them is the other half of
  // the promise: spend nothing.
  describe("when the owner picked their own Claude plan", () => {
    it("never sends the subscription id to a provider", async () => {
      doc = { model: "claude-subscription:claude-opus-5-5" };
      const { aiFetch, DEFAULT_MODEL } = await fresh();
      await aiFetch({ body: ask(DEFAULT_MODEL) });
      expect(models.some((m) => m.includes("claude-subscription"))).toBe(false);
    });

    it("answers on a free model rather than the paid fallbacks behind the pick", async () => {
      doc = { model: "claude-subscription", fallbackModels: ["openai/gpt-6-luna-pro", "xiaomi/mimo-v2.6-flash"] };
      const { aiFetch, DEFAULT_MODEL } = await fresh();
      const res = await aiFetch({ body: ask(DEFAULT_MODEL) });
      expect(String((await res.json()).model)).toMatch(/:free$/);
      expect(models).toEqual(["nvidia/nemotron-3.5-super-vl:free"]);
    });

    // The hub's model menu offered the plan and the settings route answered
    // 400, so the one pick that costs nothing was the one pick that would not
    // stick. Found by clicking it on a real preview, not by reading the code.
    it("is a pick the hub will actually save", async () => {
      const { modelId } = await fresh();
      expect(modelId("claude-subscription")).toBe("claude-subscription");
      expect(modelId("claude-subscription:claude-opus-5-5")).toBe("claude-subscription:claude-opus-5-5");
      // And nothing that merely looks like one.
      expect(modelId("claude-subscriptionx")).toBe(null);
    });

    it("still reads a picture, because a free model that cannot see is not a saving", async () => {
      doc = { model: "claude-subscription" };
      const withPhoto = JSON.stringify({
        model: "anthropic/claude-opus-5",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "what is this" },
              { type: "image_url", image_url: { url: "data:image/png;base64,iVBOR" } },
            ],
          },
        ],
      });
      const { aiFetch } = await fresh();
      await aiFetch({ body: withPhoto });
      expect(models[0]).toBe("nvidia/nemotron-3.5-super-vl:free");
    });
  });

  // Routing is what happens when NOTHING is picked. Turning it off has to fall
  // back to the single default, and since 11 Dec 2026 that default is FREE:
  // "no reason to be using my credits unless i know what its for". With the
  // router off and no pick, nobody has chosen anything, so nothing is billed.
  it("router off falls back to the one default, which costs nothing", async () => {
    doc = { router: false };
    const { aiFetch, DEFAULT_MODEL, UNPICKED_MODEL } = await fresh();
    expect(UNPICKED_MODEL).toBe("nvidia/nemotron-3.5-super-vl:free");
    expect(await (await aiFetch({ body: ask(DEFAULT_MODEL) })).json()).toEqual({ model: UNPICKED_MODEL });
  });

  it("routes a harder request up a rung, and one with audio to the model that listens", async () => {
    doc = null;
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: "A", format: "mp3" } }] }],
      }),
    });
    expect(models[0]).toBe("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free");

    models.length = 0;
    await aiFetch({ body: JSON.stringify({ model: DEFAULT_MODEL, messages: [{ role: "user", content: "hi" }], task: { difficulty: "hardest" } }) });
    expect(models[0]).toBe("openai/gpt-6-luna-pro");
  });

  // The hint is this hub's, not a provider's parameter.
  it("strips the task hint and asks OpenRouter for the real cost", async () => {
    doc = null;
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        bodies.push(body);
        models.push(String(body.model));
        return Response.json({ model: body.model });
      }),
    );
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({ body: JSON.stringify({ model: DEFAULT_MODEL, messages: [{ role: "user", content: "hi" }], task: { app: "Jarvis chat" } }) });
    expect(bodies[0]).not.toHaveProperty("task");
    expect(bodies[0].usage).toEqual({ include: true });
  });

  // The Studio's Film setup deck sets its own chain. It outranks the ladder,
  // because there the choice of brain is part of the creative setup.
  it("follows a surface's own declared chain instead of the ladder", async () => {
    doc = null;
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        messages: [{ role: "user", content: "plan the film" }],
        task: { app: "Jarvis Studio", models: ["openai/gpt-6-luna-pro", "xiaomi/mimo-v2.6-flash"] },
      }),
    });
    expect(models[0]).toBe("openai/gpt-6-luna-pro");
  });

  it("walks a declared chain in order when the first one is down", async () => {
    doc = null;
    answer = (model) => (model === "openai/gpt-6-luna-pro" ? new Response("down", { status: 503 }) : Response.json({ model }));
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        messages: [{ role: "user", content: "plan the film" }],
        task: { models: ["openai/gpt-6-luna-pro", "xiaomi/mimo-v2.6-flash"] },
      }),
    });
    expect(await res.json()).toEqual({ model: "xiaomi/mimo-v2.6-flash" });
    expect(models).toEqual(["openai/gpt-6-luna-pro", "xiaomi/mimo-v2.6-flash"]);
  });

  it("an empty declared chain is no opinion, not a broken call", async () => {
    doc = null;
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({
      body: JSON.stringify({ model: DEFAULT_MODEL, messages: [{ role: "user", content: "hi" }], task: { models: [] } }),
    });
    expect(models[0]).toBe("prime-intellect/intellect-4:free");
  });

  // The body is built per ATTEMPT, not per model: `usage: {include: true}` is
  // OpenRouter's alone, and reusing one serialised body across a fallback sent
  // that flag to the gateway and then dropped it from the next OpenRouter call,
  // silently losing the per-call cost the ledger depends on.
  it("shapes the body for whichever provider is actually taking the call", async () => {
    doc = null;
    vi.stubEnv("AI_GATEWAY_API_KEY", "gw-key");
    const sent: { url: string; usage: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        sent.push({ url, usage: body.usage });
        models.push(String(body.model));
        // OpenRouter is down, so every model falls through to the gateway.
        return url.includes("openrouter")
          ? new Response("down", { status: 503 })
          : Response.json({ model: body.model });
      }),
    );
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({ body: ask(DEFAULT_MODEL) });

    expect(sent.length).toBeGreaterThanOrEqual(2);
    for (const s of sent) {
      if (s.url.includes("openrouter")) expect(s.usage).toEqual({ include: true });
      else expect(s.usage).toBeUndefined();
    }
  });

  // The point of the whole trail: after routing, the LAST failure is rarely the
  // one that explains anything, and that is all a caller used to see.
  it("hands back a failure that names every model it tried and why", async () => {
    doc = null;
    answer = (model) =>
      model.endsWith(":free")
        ? Response.json({ error: { message: "Rate limit exceeded" } }, { status: 429 })
        : Response.json({ error: { message: "Insufficient credits" } }, { status: 402 });
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({ body: ask(DEFAULT_MODEL) });
    expect(res.ok).toBe(false);

    const body = (await res.json()) as { error: { message: string; kind: string; attempts: unknown[] } };
    // Leads with the cause worth acting on, not the first one that happened.
    expect(body.error.kind).toBe("no-credit");
    expect(body.error.message).toContain("out of credit");
    expect(body.error.message).toContain("openrouter.ai/credits");
    // And every model is named, with what it actually said.
    expect(body.error.message).toContain("nemotron-3.5-super-vl free");
    expect(body.error.message).toContain("Rate limit exceeded");
    expect(body.error.message).toContain("Insufficient credits");
    expect(body.error.attempts.length).toBeGreaterThan(1);
  });

  // ---------------------------------------------------------------------------
  // The pinned readers.
  //
  // "The vision model couldn't read that image" came from here: the front-page
  // model pick won over capability, so Inspire's Reverse Prompt handed a photo
  // to whatever the owner had picked, and a text-only pick refused it. The pick
  // is a preference about how WELL a question is answered; it was never a claim
  // that the model can see. So anything carrying a picture or a sound now leads
  // with the free reader pinned to it, and the chain that would have taken the
  // call follows behind as the retry.
  // ---------------------------------------------------------------------------

  const withImage = (model: string) =>
    JSON.stringify({
      model,
      messages: [{ role: "user", content: [{ type: "text", text: "what is in this" }, { type: "image_url", image_url: { url: "data:image/png;base64,AA" } }] }],
    });
  const withAudio = (model: string) =>
    JSON.stringify({
      model,
      messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: "AA", format: "mp3" } }] }],
    });

  it("reads a picture with the pinned free vision model even when a text-only model is picked", async () => {
    doc = { model: "nvidia/nemotron-3.5-lightning:free", fallbackModels: [] };
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: withImage(DEFAULT_MODEL) })).json()).toEqual({ model: "nvidia/nemotron-3.5-super-vl:free" });
  });

  it("keeps the owner's pick as the retry behind it, rather than dropping it", async () => {
    doc = { model: "google/gemini-3.8-flash", fallbackModels: [] };
    answer = (model) => (model === "nvidia/nemotron-3.5-super-vl:free" ? new Response("rate limited", { status: 429 }) : Response.json({ model }));
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: withImage(DEFAULT_MODEL) })).json()).toEqual({ model: "google/gemini-3.8-flash" });
    // The reader is a free picture-reader, so its 429 was asked again
    // READER_RETRIES more times (one budget per call) before the pick got it.
    const vl = "nvidia/nemotron-3.5-super-vl:free";
    const { READER_RETRIES } = await import("./provider");
    expect(models).toEqual([...Array(1 + READER_RETRIES).fill(vl), "google/gemini-3.8-flash"]);
  });

  // 27 Dec 2026: particle-1:free answered 1 of 8 identical image calls, each
  // refusal in 0.3 s, and a single 429 benched it for five minutes — so every
  // picture after the first refusal went to the reader that hangs for three.
  it("asks a rate-limited free picture-reader again, and takes its answer", async () => {
    doc = null;
    let n = 0;
    answer = (model) => (model === "nvidia/nemotron-3.5-super-vl:free" && n++ < 2 ? new Response("temporarily rate-limited upstream", { status: 429 }) : Response.json({ model }));
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: withImage(DEFAULT_MODEL) })).json()).toEqual({ model: "nvidia/nemotron-3.5-super-vl:free" });
    expect(models.filter((m) => m === "nvidia/nemotron-3.5-super-vl:free")).toHaveLength(3);
  });

  it("does not bench a picture-reader for its 429, so the NEXT picture still reaches it", async () => {
    doc = null;
    answer = (model) => (model === "nvidia/nemotron-3.5-super-vl:free" ? new Response("temporarily rate-limited upstream", { status: 429 }) : Response.json({ model }));
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({ body: withImage(DEFAULT_MODEL) });
    const { cooling } = await import("./cooldown");
    expect(cooling().map((c) => c.model)).not.toContain("nvidia/nemotron-3.5-super-vl:free");
  });

  it("still asks a text model only once on a 429, and benches it as before", async () => {
    doc = { model: "google/gemini-3.8-flash", fallbackModels: ["openai/gpt-5.5-mini"] };
    answer = (model) => (model === "google/gemini-3.8-flash" ? new Response("rate limited", { status: 429 }) : Response.json({ model }));
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({ body: ask(DEFAULT_MODEL) });
    expect(models.filter((m) => m === "google/gemini-3.8-flash")).toHaveLength(1);
  });

  it("listens with the pinned free omni model, pick or no pick", async () => {
    doc = { model: "google/gemini-3.8-flash", fallbackModels: [] };
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: withAudio(DEFAULT_MODEL) })).json()).toEqual({ model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free" });

    models.length = 0;
    doc = null;
    const again = await fresh();
    await again.aiFetch({ body: withAudio(again.DEFAULT_MODEL) });
    expect(models[0]).toBe("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free");
  });

  // A picture does not make a request multimodal in a way the pin should ignore:
  // plain text keeps going wherever it was going.
  it("leaves a text-only request alone", async () => {
    doc = { model: "google/gemini-3.8-flash", fallbackModels: [] };
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    expect(await (await aiFetch({ body: ask(DEFAULT_MODEL) })).json()).toEqual({ model: "google/gemini-3.8-flash" });
  });

  // The listener has no JSON mode. Leading with it on a call that demands
  // response_format would be a guaranteed 400, which is worse than paying.
  it("does not pin the listener to a call that demands strict JSON", async () => {
    doc = null;
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: "AA", format: "mp3" } }] }],
      }),
    });
    expect(models[0]).not.toBe("nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free");
  });

  // Reasoning tokens come out of max_tokens. Measured: Inspire's reverse call at
  // max_tokens 1800 spent the lot on thinking and returned JSON cut off in the
  // middle of a word — the app showed "the vision model couldn't read that
  // image" for a model that had read it perfectly well.
  it("turns thinking off when the caller capped the reply, and leaves it alone otherwise", async () => {
    doc = null;
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        sent.push(body);
        models.push(String(body.model));
        return Response.json({ model: body.model });
      }),
    );
    const { aiFetch, DEFAULT_MODEL, THINKING_ROOM } = await fresh();
    const image = JSON.parse(withImage(DEFAULT_MODEL)) as Record<string, unknown>;

    await aiFetch({ body: JSON.stringify({ ...image, max_tokens: 1800 }) });
    expect(sent[0].reasoning).toEqual({ enabled: false });

    // No cap: the answer has room to think in.
    sent.length = 0;
    await aiFetch({ body: JSON.stringify(image) });
    expect(sent[0]).not.toHaveProperty("reasoning");

    // The caller asked for thinking: that is their call, not ours.
    sent.length = 0;
    await aiFetch({ body: JSON.stringify({ ...image, max_tokens: 1800, reasoning: { effort: "high" } }) });
    expect(sent[0].reasoning).toEqual({ effort: "high" });

    // Plain text used to be left alone, and that was the hole: no picture means
    // no pinned reader, so the guard never ran — while the model the ROUTER
    // sends plain text to is INTELLECT-4 (free), a reasoning model. A capped
    // turn there is an empty reply for the same reason as a capped turn with a
    // photo in it, so the guard now follows the chain, not just the pin. It
    // cannot be switched off there, so it gets the lightest effort and room.
    sent.length = 0;
    await aiFetch({ body: JSON.stringify({ model: DEFAULT_MODEL, max_tokens: 1800, messages: [{ role: "user", content: "hi" }] }) });
    expect(sent[0]).toMatchObject({ model: "prime-intellect/intellect-4:free", reasoning: { effort: "low" }, max_tokens: 1800 + THINKING_ROOM });

    // A chain with no thinker in it keeps its own behaviour: the guard reads the
    // models the router chose, not "capped, so switch it off everywhere".
    sent.length = 0;
    await aiFetch({
      body: JSON.stringify({ model: DEFAULT_MODEL, max_tokens: 1800, task: { difficulty: "hardest" }, messages: [{ role: "user", content: "hi" }] }),
    });
    expect(sent[0]).not.toHaveProperty("reasoning");
  });

  // A surface that declares its own chain is the owner choosing per job, so a
  // chain that CAN see keeps the call. One that cannot still loses it.
  it("leaves a declared chain that can see alone, and rescues one that cannot", async () => {
    doc = null;
    // The catalogue has to be real here: it is what says Lightning is text-only,
    // and an unknown model gets the benefit of the doubt by design.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        if (String(url).includes("/v1/models")) {
          return Response.json({
            data: [
              { id: "nvidia/nemotron-3.5-lightning:free", architecture: { input_modalities: ["text"], output_modalities: ["text"] }, pricing: {}, context_length: 1000, supported_parameters: [] },
              { id: "openai/gpt-6-luna-pro", architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] }, pricing: {}, context_length: 1000, supported_parameters: [] },
            ],
          });
        }
        const model = String(JSON.parse(String(init.body)).model);
        models.push(model);
        return Response.json({ model });
      }),
    );
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({ body: JSON.stringify({ ...JSON.parse(withImage(DEFAULT_MODEL)), task: { models: ["openai/gpt-6-luna-pro"] } }) });
    expect(models[0]).toBe("openai/gpt-6-luna-pro");

    models.length = 0;
    await aiFetch({ body: JSON.stringify({ ...JSON.parse(withImage(DEFAULT_MODEL)), task: { models: ["nvidia/nemotron-3.5-lightning:free"] } }) });
    expect(models[0]).toBe("nvidia/nemotron-3.5-super-vl:free");
  });

  // A model named outright is a specialist, not a general call, and the pin must
  // not reach into it — an image PAINTER takes a picture in and is the whole
  // point of the surface that called it.
  it("never overrules a model the caller named itself", async () => {
    doc = null;
    const { aiFetch } = await fresh();
    await aiFetch({ body: withImage("google/gemini-3.1-flash-image") });
    expect(models).toEqual(["google/gemini-3.1-flash-image"]);
  });

  it("leaves specialist models alone", async () => {
    doc = { model: "x-ai/grok-4.6" };
    const { aiFetch } = await fresh();
    await aiFetch({ body: ask("google/gemini-3.1-flash-image") });
    expect(models).toEqual(["google/gemini-3.1-flash-image"]);
  });
});

describe("a model that lives at one provider", () => {
  const ORCA = "https://api.orcarouter.ai/v1/chat/completions";
  const calls: { url: string; model: string; auth: string }[] = [];
  let answer: (url: string, model: string) => Response;

  beforeEach(() => {
    doc = null;
    calls.length = 0;
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("ORCAROUTER_API_KEY", "orca-key");
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    vi.stubEnv("AI_MODEL", "");
    answer = (_url, model) => Response.json({ model });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        const model = String(JSON.parse(String(init.body)).model);
        calls.push({ url, model, auth: new Headers(init.headers).get("Authorization") ?? "" });
        return answer(url, model);
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const ask = (model: string) => JSON.stringify({ model, messages: [{ role: "user", content: "hi" }] });
  /** A surface that names its own chain, as the Studio and Client Review do. */
  const chain = (model: string, models: string[]) => JSON.stringify({ model, messages: [{ role: "user", content: "hi" }], task: { models } });

  // Routing assumed every model string worked at every provider. An `orca/` id
  // does not: it is a 400 at OpenRouter, so the id itself has to decide where the
  // call goes, not the provider the owner happened to leave selected.
  it("sends an OrcaRouter id to OrcaRouter, and its own key with it", async () => {
    doc = { model: "orca/orcacyber-flash-1.0" };
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({ body: ask(DEFAULT_MODEL) });
    expect(calls).toEqual([{ url: ORCA, model: "orca/orcacyber-flash-1.0", auth: "Bearer orca-key" }]);
  });

  // The other half of the same rule: when OrcaRouter refuses, the retry must be
  // the NEXT MODEL, never the same id at OpenRouter.
  it("does not retry that id at OpenRouter when OrcaRouter refuses", async () => {
    doc = { model: "orca/orcacyber-flash-1.0", fallbackModels: ["google/gemini-3.8-flash"] };
    answer = (url, model) =>
      url === ORCA
        ? Response.json({ error: { code: "tier_not_granted", message: "This model requires Security Research tier access." } }, { status: 403 })
        : Response.json({ model });
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({ body: ask(DEFAULT_MODEL) });
    expect(await res.json()).toEqual({ model: "google/gemini-3.8-flash" });
    expect(calls.map((c) => c.url)).toEqual([ORCA, "https://openrouter.ai/api/v1/chat/completions"]);
    expect(calls[1].model).toBe("google/gemini-3.8-flash");
  });

  it("skips a model whose provider has no key rather than sending its id elsewhere", async () => {
    vi.stubEnv("ORCAROUTER_API_KEY", "");
    doc = null;
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({ body: chain(DEFAULT_MODEL, ["orca/orcacyber-flash-1.0", "google/gemini-3.8-flash"]) });
    expect(await res.json()).toEqual({ model: "google/gemini-3.8-flash" });
    expect(calls.map((c) => c.model)).toEqual(["google/gemini-3.8-flash"]);
  });

  // Without this the owner is told "the provider refused" for a key that is
  // simply not in .env.local — advice that sends them to the wrong page.
  it("names the missing key when that is all that stopped the call", async () => {
    vi.stubEnv("ORCAROUTER_API_KEY", "");
    doc = null;
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({ body: chain(DEFAULT_MODEL, ["orca/orcacyber-flash-1.0"]) });
    expect(res.ok).toBe(false);
    const body = (await res.json()) as { error: { kind: string; message: string } };
    expect(body.error.kind).toBe("no-key");
    expect(body.error.message).toContain("ORCAROUTER_API_KEY");
    expect(calls).toHaveLength(0);
  });

  // A pick that cannot be served must not quietly become "the next model in the
  // chain" for every call in the hub. Until the key exists the hub keeps routing
  // exactly as it did, and the pick takes over the moment the key is added.
  it("keeps routing normally while the picked model's provider has no key", async () => {
    vi.stubEnv("ORCAROUTER_API_KEY", "");
    doc = { model: "orca/orcacyber-flash-1.0", fallbackModels: ["google/gemini-3.8-flash"] };
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    const res = await aiFetch({ body: ask(DEFAULT_MODEL) });
    expect(await res.json()).toEqual({ model: "prime-intellect/intellect-4:free" });
    expect(calls.map((c) => c.model)).toEqual(["prime-intellect/intellect-4:free"]);
  });

  // Measured on OrcaRouter, 7 Dec 2026: `max_tokens: 16` to orcacyber-flash came
  // back with `content: ""` and the whole budget spent in `reasoning_content`;
  // the same request with reasoning off answered "Ready." The Jarvis chat caps
  // every turn at 1,600 tokens, so picking one of these in the chat's own menu
  // would have shown an empty reply every time. Reasoning-off-when-capped was
  // already the rule for the pinned readers; a model named BY HAND — which is
  // what every one of those menus does — never reached it.
  it("turns thinking off for a capped call to a model that thinks by default", async () => {
    const sent: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        sent.push(body);
        return Response.json({ model: body.model });
      }),
    );
    const { aiFetch } = await fresh();
    const hi = [{ role: "user", content: "hi" }];

    await aiFetch({ body: JSON.stringify({ model: "orca/orcacyber-flash-1.0", max_tokens: 1600, messages: hi }) });
    expect(sent[0].reasoning).toEqual({ enabled: false });

    // Uncapped has the room to think in.
    sent.length = 0;
    await aiFetch({ body: JSON.stringify({ model: "orca/orcacyber-k3.1-pro", messages: hi }) });
    expect(sent[0]).not.toHaveProperty("reasoning");

    // And a caller with its own opinion keeps it.
    sent.length = 0;
    await aiFetch({ body: JSON.stringify({ model: "orca/orcacyber-k3.1-pro", max_tokens: 1600, reasoning: { effort: "high" }, messages: hi }) });
    expect(sent[0].reasoning).toEqual({ effort: "high" });
  });
});

// Measured 29 Dec 2026: OpenRouter answers INTELLECT-4 (free) with 400 "Reasoning
// is mandatory for this endpoint and cannot be disabled." when a call carries
// `reasoning: {enabled: false}` or `effort: "none"`, and accepts `effort: "low"`.
// Every capped text call in the hub carried the first one.
describe("a model that cannot stop thinking", () => {
  const FREE_TEXT = "prime-intellect/intellect-4:free";
  const hi = [{ role: "user", content: "hi" }];
  let sent: Record<string, unknown>[] = [];
  /** Models that refuse the field, exactly as OpenRouter words it. */
  let mandatory: string[] = [];

  beforeEach(() => {
    doc = null;
    sent = [];
    mandatory = [FREE_TEXT];
    vi.stubEnv("OPENROUTER_API_KEY", "or-key");
    vi.stubEnv("ORCAROUTER_API_KEY", "");
    vi.stubEnv("AI_GATEWAY_API_KEY", "");
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    vi.stubEnv("AI_MODEL", "");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        sent.push(body);
        const r = body.reasoning as { enabled?: boolean; effort?: string } | undefined;
        const off = r?.enabled === false || r?.effort === "none" || body.reasoning_effort === "none";
        if (off && mandatory.includes(String(body.model))) {
          return Response.json({ error: { message: "Reasoning is mandatory for this endpoint and cannot be disabled.", code: 400 } }, { status: 400 });
        }
        return Response.json({ model: body.model });
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("answers a capped text call on the free rung, first time", async () => {
    const { aiFetch, DEFAULT_MODEL, THINKING_ROOM } = await fresh();
    const res = await aiFetch({ body: JSON.stringify({ model: DEFAULT_MODEL, max_tokens: 300, messages: hi }) });
    expect(await res.json()).toEqual({ model: FREE_TEXT });
    expect(sent).toHaveLength(1);
    expect(sent[0].max_tokens).toBe(300 + THINKING_ROOM);
  });

  // The director's route, the style reader and vendor sourcing all write it by hand.
  it.each([{ reasoning: { enabled: false } }, { reasoning: { effort: "none" } }, { reasoning_effort: "none" }])(
    "replaces a caller's own %j",
    async (off) => {
      const { aiFetch, DEFAULT_MODEL, THINKING_ROOM } = await fresh();
      const res = await aiFetch({ body: JSON.stringify({ model: DEFAULT_MODEL, max_tokens: 1400, ...off, messages: hi }) });
      expect(await res.json()).toEqual({ model: FREE_TEXT });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ reasoning: { effort: "low" }, max_tokens: 1400 + THINKING_ROOM });
      // OpenRouter refuses a body that carries both spellings.
      expect(sent[0]).not.toHaveProperty("reasoning_effort");
    },
  );

  it("covers a declared chain and a model named by hand", async () => {
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({ body: JSON.stringify({ model: DEFAULT_MODEL, max_tokens: 500, messages: hi, task: { models: [FREE_TEXT] } }) });
    await aiFetch({ body: JSON.stringify({ model: FREE_TEXT, max_tokens: 500, messages: hi }) });
    expect(sent.map((b) => b.reasoning)).toEqual([{ effort: "low" }, { effort: "low" }]);
  });

  it("leaves a caller that asked for thinking, and an uncapped call, alone", async () => {
    const { aiFetch } = await fresh();
    await aiFetch({ body: JSON.stringify({ model: FREE_TEXT, max_tokens: 500, reasoning: { effort: "high" }, messages: hi }) });
    await aiFetch({ body: JSON.stringify({ model: FREE_TEXT, messages: hi }) });
    expect(sent[0]).toMatchObject({ reasoning: { effort: "high" }, max_tokens: 500 });
    expect(sent[1]).not.toHaveProperty("reasoning");
    expect(sent[1]).not.toHaveProperty("max_tokens");
  });

  it("keeps thinking off, and the caller's own cap, for the next model in the chain", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        sent.push(body);
        return body.model === FREE_TEXT ? Response.json({ error: { message: "busy" } }, { status: 429 }) : Response.json({ model: body.model });
      }),
    );
    const { aiFetch, DEFAULT_MODEL } = await fresh();
    await aiFetch({ body: JSON.stringify({ model: DEFAULT_MODEL, max_tokens: 300, messages: hi }) });
    expect(sent[1].model).not.toBe(FREE_TEXT);
    expect(sent[1]).toMatchObject({ reasoning: { enabled: false }, max_tokens: 300 });
  });

  // The next model to become mandatory should cost one refused request, not the rung.
  it("learns a model it was not told about, from one refusal", async () => {
    mandatory = ["acme/thinker"];
    const { aiFetch, THINKING_ROOM } = await fresh();
    const body = JSON.stringify({ model: "acme/thinker", max_tokens: 200, reasoning: { enabled: false }, messages: hi });
    const res = await aiFetch({ body });
    expect(await res.json()).toEqual({ model: "acme/thinker" });
    expect(sent).toHaveLength(2);
    expect(sent[1]).not.toHaveProperty("reasoning");
    expect(sent[1].max_tokens).toBe(200 + THINKING_ROOM);
    // Remembered: the second call does not pay for the lesson again.
    await aiFetch({ body });
    expect(sent).toHaveLength(3);
  });

  it("does not ask again about any other 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        sent.push(JSON.parse(String(init.body)));
        return Response.json({ error: { message: "messages is malformed" } }, { status: 400 });
      }),
    );
    const { aiFetch } = await fresh();
    const res = await aiFetch({ body: JSON.stringify({ model: "acme/thinker", max_tokens: 200, reasoning: { enabled: false }, messages: hi }) });
    expect(res.status).toBe(400);
    expect(sent).toHaveLength(1);
  });
});

describe("saving the model pick", () => {
  beforeEach(() => {
    doc = null;
  });

  it("keeps an OpenRouter alias id like ~openai/gpt-sol-latest", async () => {
    const { PUT } = await import("@/app/api/ai/settings/route");
    const { loadSettings } = await fresh();
    const res = await PUT(new Request("http://x", { method: "PUT", body: JSON.stringify({ model: "~openai/gpt-sol-latest" }) }));
    expect(res.status).toBe(200);
    expect((await loadSettings(true)).model).toBe("~openai/gpt-sol-latest");
  });

  it("rejects a bad id out loud instead of silently keeping the old one", async () => {
    vi.resetModules();
    const { PUT } = await import("@/app/api/ai/settings/route");
    const res = await PUT(new Request("http://x", { method: "PUT", body: JSON.stringify({ model: "not a model" }) }));
    expect(res.status).toBe(400);
  });

  it("a provider health write never overwrites the pick", async () => {
    const { saveSettings, recordOk, recordError } = await fresh();
    await saveSettings({ model: "x-ai/grok-4.6" });
    recordError("openrouter", { status: 429, message: "slow down" });
    recordOk("vercel-gateway");
    await new Promise((r) => setTimeout(r, 20));
    const again = await fresh();
    const loaded = await again.loadSettings(true);
    expect(loaded.model).toBe("x-ai/grok-4.6");
    expect(loaded.lastError.openrouter?.status).toBe(429);
  });
});
