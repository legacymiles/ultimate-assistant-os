import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// understand.ts reaches the provider at import time for its endpoint; nothing
// here calls it, so the stubs only have to exist.
vi.mock("@/lib/ai/provider", () => ({
  DEFAULT_MODEL: "anthropic/claude-opus-5",
  aiEndpoint: () => ({ provider: "openrouter", url: "", key: "" }),
  aiFetch: async () => new Response("{}"),
}));

/**
 * Who answered, and who was merely asked.
 *
 * Measured on 12 Dec 2026: a Study of "me at the zoo" reported
 * `… → anthropic/claude-opus-5` while the spend ledger recorded two free
 * Nemotron calls at a cost of 0 and no spend that day at all. Nothing had gone
 * to Claude — the label was printing the model the code ASKED for, which in
 * this hub is a sentinel the router replaces (provider.ts). A field the owner
 * reads to know what they just spent has to name the model that actually
 * replied.
 */
describe("answeredBy", () => {
  it("prefers the model the reply names over the one that was asked for", async () => {
    const { answeredBy } = await import("./understand");
    expect(answeredBy({ model: "nvidia/nemotron-3.5-super-vl:free" }, "anthropic/claude-opus-5")).toBe("nvidia/nemotron-3.5-super-vl:free");
  });

  it("falls back to the ask when the reply says nothing useful", async () => {
    const { answeredBy } = await import("./understand");
    for (const reply of [{}, null, undefined, { model: "" }, { model: "   " }, { model: 7 }, "not an object"]) {
      expect(answeredBy(reply, "asked/model")).toBe("asked/model");
    }
  });

  it("trims what the provider sent", async () => {
    const { answeredBy } = await import("./understand");
    expect(answeredBy({ model: "  openai/gpt-5.6-sol\n" }, "x/y")).toBe("openai/gpt-5.6-sol");
  });
});

/**
 * The video path spends nothing by default (the owner's rule, 11 Dec 2026).
 * Both models it can reach are free: the watcher that listens, and the one-call
 * route behind it.
 */
describe("the models the video path reaches", () => {
  it("are free unless an env var names a paid one on purpose", async () => {
    const { VIDEO_MODEL, PERCEPTION_MODEL } = await import("./understand");
    expect(PERCEPTION_MODEL.endsWith(":free")).toBe(true);
    expect(VIDEO_MODEL.endsWith(":free")).toBe(true);
    // The watcher is the one that hears; the fallback is the one with a JSON
    // mode. Swapping them would break the pass that needs each.
    expect(PERCEPTION_MODEL).toContain("omni");
    expect(VIDEO_MODEL).toContain("super-vl");
  });
});
