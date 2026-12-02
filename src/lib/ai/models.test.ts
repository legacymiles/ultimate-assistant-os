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
