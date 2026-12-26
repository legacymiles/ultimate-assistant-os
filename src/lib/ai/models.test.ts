import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * The catalogue the hub offers, and the one question the provider asks it.
 *
 * Two things are being pinned here. OrcaRouter's model has to be offered even
 * though OpenRouter's list knows nothing about it — otherwise the picker cannot
 * name the model the owner asked for. And its modalities have to be right,
 * because `canRead` is what stops a text-only request being handed a model that
 * cannot see the picture attached to it (and the reverse).
 */
describe("the model catalogue", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [
            {
              id: "openai/gpt-6-luna-pro",
              name: "GPT-6 Luna Pro",
              architecture: { input_modalities: ["text", "image", "file"], output_modalities: ["text"] },
              pricing: { prompt: "0.0000001", completion: "0.0000005" },
              context_length: 1_050_000,
              supported_parameters: ["response_format"],
              created: 2,
            },
          ],
        }),
      ),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers OrcaRouter's model first, then OpenRouter's own", async () => {
    const { listModels } = await import("./models");
    const ids = (await listModels()).map((m) => m.id);
    expect(ids[0]).toBe("orca/orcacyber-flash-1.0");
    expect(ids).toContain("openai/gpt-6-luna-pro");
  });

  it("does not offer it twice when OpenRouter starts serving it too", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [
            {
              id: "orca/orcacyber-flash-1.0",
              name: "Mirrored",
              architecture: { input_modalities: ["text"], output_modalities: ["text"] },
              pricing: { prompt: "0", completion: "0" },
              context_length: 1000,
              supported_parameters: [],
              created: 1,
            },
          ],
        }),
      ),
    );
    const { listModels } = await import("./models");
    const list = await listModels();
    expect(list.filter((m) => m.id === "orca/orcacyber-flash-1.0")).toHaveLength(1);
  });

  it("knows the abliterated DeepSeek reads pictures but not audio", async () => {
    const { canRead } = await import("./models");
    expect(await canRead("orca/orcacyber-flash-1.0", new Set(["image"]))).toBe(true);
    expect(await canRead("orca/orcacyber-flash-1.0", new Set(["audio"]))).toBe(false);
  });

  it("falls back to OrcaRouter's entry when OpenRouter cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const { listModels } = await import("./models");
    expect((await listModels()).map((m) => m.id)).toEqual(["orca/orcacyber-flash-1.0", "orca/orcacyber-k3.1-pro"]);
  });
});

/**
 * The pinned readers: which free model takes a request that carries media.
 *
 * `pinnedReader` is the whole of the owner's rule in one function — a picture is
 * read by the vision model, a sound by the omni one — so the edges are worth
 * nailing down: a prompt carrying BOTH goes to the one that can do both, and a
 * modality neither reads is left to the ladder rather than sent somewhere it
 * would fail.
 */
describe("the pinned readers", () => {
  it("sends a picture or a video prompt to the free vision model", async () => {
    const { pinnedReader, VISION_MODEL } = await import("./models");
    expect(pinnedReader(new Set(["image"]))).toBe(VISION_MODEL);
    expect(pinnedReader(new Set(["video"]))).toBe(VISION_MODEL);
    expect(pinnedReader(new Set(["image", "video"]))).toBe(VISION_MODEL);
  });

  it("sends anything with sound in it to the free omni model, pictures included", async () => {
    const { pinnedReader, AUDIO_MODEL } = await import("./models");
    expect(pinnedReader(new Set(["audio"]))).toBe(AUDIO_MODEL);
    expect(pinnedReader(new Set(["audio", "image"]))).toBe(AUDIO_MODEL);
    expect(pinnedReader(new Set(["audio", "video"]))).toBe(AUDIO_MODEL);
  });

  /**
   * One rung is not a ladder.
   *
   * On 26 Dec 2026 Styleprint's Create screen stopped reading uploaded
   * pictures. Nothing in Styleprint had changed: the pinned reader answered 503
   * "content safety screening is temporarily unavailable" four times in a row,
   * and the only model behind it reads audio as well and takes three minutes,
   * so the Director timed out too. Every free pool refuses sometimes — they are
   * shared and the providers rate-limit them — so what matters is that a
   * refusal has somewhere to go. These tests are that somewhere.
   */
  it("hands back EVERY free reader that can take the request, best first", async () => {
    const { freeReaders, VISION_MODEL, AUDIO_MODEL } = await import("./models");
    const forPhoto = freeReaders(new Set(["image"]));
    expect(forPhoto[0]).toBe(VISION_MODEL);
    expect(forPhoto.length).toBeGreaterThan(2);
    expect(new Set(forPhoto).size).toBe(forPhoto.length);
    // The slow all-modality one is the last resort, never the second try.
    expect(forPhoto[forPhoto.length - 1]).toBe(AUDIO_MODEL);
  });

  it("drops the readers that cannot take what the request carries", async () => {
    const { freeReaders, AUDIO_MODEL } = await import("./models");
    expect(freeReaders(new Set(["audio"]))).toEqual([AUDIO_MODEL]);
    expect(freeReaders(new Set(["video"])).length).toBeGreaterThan(1);
    expect(freeReaders(new Set(["video"]))).not.toContain("particle-ai/particle-1:free");
    expect(freeReaders(new Set(["file"]))).toEqual([]);
    expect(freeReaders(new Set())).toEqual([]);
  });

  it("drops a reader with no JSON mode when strict JSON was asked for", async () => {
    const { freeReaders, AUDIO_MODEL } = await import("./models");
    expect(freeReaders(new Set(["image"]), true)).not.toContain(AUDIO_MODEL);
    expect(freeReaders(new Set(["audio"]), true)).toEqual([]);
  });

  it("agrees with pinnedReader about who leads", async () => {
    const { freeReaders, pinnedReader } = await import("./models");
    for (const need of [["image"], ["video"], ["audio"], ["image", "video"], ["audio", "image"]]) {
      expect(pinnedReader(new Set(need))).toBe(freeReaders(new Set(need))[0] ?? null);
    }
  });

  it("pins nothing to plain text, or to a PDF neither of them reads", async () => {
    const { pinnedReader } = await import("./models");
    expect(pinnedReader(new Set())).toBeNull();
    expect(pinnedReader(new Set(["file"]))).toBeNull();
    expect(pinnedReader(new Set(["image", "file"]))).toBeNull();
  });

  // The omni model has no JSON mode, so leading with it on a call that demands
  // response_format would be a guaranteed 400. The vision model does, so it
  // keeps the call.
  it("stands aside for strict JSON only where the reader has no JSON mode", async () => {
    const { pinnedReader, VISION_MODEL } = await import("./models");
    expect(pinnedReader(new Set(["image"]), true)).toBe(VISION_MODEL);
    expect(pinnedReader(new Set(["audio"]), true)).toBeNull();
  });

  it("reads response_format the same way the provider sends it", async () => {
    const { wantsStrictJson } = await import("./models");
    expect(wantsStrictJson({ response_format: { type: "json_object" } })).toBe(true);
    expect(wantsStrictJson({ response_format: { type: "json_schema", json_schema: {} } })).toBe(true);
    expect(wantsStrictJson({ response_format: { type: "text" } })).toBe(false);
    expect(wantsStrictJson({})).toBe(false);
  });
});

describe("the default chain spends nothing", () => {
  it("is free, and leads with the only free model that has a JSON mode", async () => {
    const { DEFAULT_FALLBACKS, LEGACY_PAID_FALLBACKS, VISION_MODEL, AUDIO_MODEL } = await import("./models");
    // Every id free, because this is what answers when nobody chose.
    for (const id of DEFAULT_FALLBACKS) expect(id.endsWith(":free")).toBe(true);
    // The same two the router free tier uses, not a third opinion, and in the
    // order that matters: UNPICKED_MODEL is DEFAULT_FALLBACKS[0], and a call
    // asking for strict JSON can only be served by the first of them.
    expect(DEFAULT_FALLBACKS).toEqual([VISION_MODEL, AUDIO_MODEL]);
    for (const id of LEGACY_PAID_FALLBACKS) expect(id.endsWith(":free")).toBe(false);
  });
});

describe("the stored fallback chain", () => {
  it("replaces an untouched copy of the old paid default, and nothing else", async () => {
    vi.doMock("@/lib/server/docStore", () => ({ readDoc: async () => null, writeDoc: async () => {} }));
    vi.doMock("@/lib/new-jarvis/chatModels", () => ({ isSubscription: () => false }));
    const { fallbacksOf } = await import("./settings");
    const { DEFAULT_FALLBACKS, LEGACY_PAID_FALLBACKS } = await import("./models");

    // Written from the old default, never chosen: migrated.
    expect(fallbacksOf([...LEGACY_PAID_FALLBACKS])).toEqual(DEFAULT_FALLBACKS);
    // Nothing stored at all: the current default.
    expect(fallbacksOf(undefined)).toEqual(DEFAULT_FALLBACKS);
    // A real choice is a real choice, even when it costs money, and even when
    // it merely CONTAINS one of the old pair.
    expect(fallbacksOf(["openai/gpt-5.6-sol"])).toEqual(["openai/gpt-5.6-sol"]);
    expect(fallbacksOf(["google/gemini-3.8-flash", "openai/gpt-5.6-sol", "anthropic/claude-opus-5"])).toEqual([
      "google/gemini-3.8-flash",
      "openai/gpt-5.6-sol",
      "anthropic/claude-opus-5",
    ]);
    expect(fallbacksOf([LEGACY_PAID_FALLBACKS[1], LEGACY_PAID_FALLBACKS[0]])).toEqual([LEGACY_PAID_FALLBACKS[1], LEGACY_PAID_FALLBACKS[0]]);
  });
});
