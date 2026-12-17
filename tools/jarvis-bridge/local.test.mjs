import { describe, expect, it } from "vitest";

import { MIN_TOKENS, readAnswer, readModels } from "./local.mjs";

describe("readModels", () => {
  it("leaves out the embedding model, which cannot hold a conversation", () => {
    const models = readModels({
      data: [
        { id: "huihui-qwen3.5-4b-abliterated", state: "loaded", type: "llm", max_context_length: 29952 },
        { id: "text-embedding-nomic-embed-text-v1.5", state: "not-loaded", type: "embeddings" },
      ],
    });
    expect(models.map((m) => m.id)).toEqual(["huihui-qwen3.5-4b-abliterated"]);
  });

  it("only calls a model loaded when Bionic says exactly that", () => {
    // Guessing "yes" from anything truthy makes a picker claim a cold model is
    // warm, and the owner waits on a load nobody told them about.
    const [warm, cold, odd] = readModels({
      data: [
        { id: "a", state: "loaded", type: "llm" },
        { id: "b", state: "not-loaded", type: "llm" },
        { id: "c", state: "loading", type: "llm" },
      ],
    });
    expect([warm.loaded, cold.loaded, odd.loaded]).toEqual([true, false, false]);
  });

  it("takes 'can it see a picture' from Bionic, never from the name", () => {
    const [vlm, llm] = readModels({
      data: [
        { id: "muse-glimmer-30b-abliterated", type: "vlm" },
        { id: "huihui-qwen3.5-4b-abliterated", type: "llm" },
      ],
    });
    expect(vlm.sees).toBe(true);
    expect(llm.sees).toBe(false);
  });

  it("survives a reply with nothing in it", () => {
    expect(readModels({})).toEqual([]);
    expect(readModels(null)).toEqual([]);
  });
});

describe("readAnswer", () => {
  it("reads a finished answer", () => {
    const a = readAnswer({
      choices: [{ message: { content: "  yes  " }, finish_reason: "stop" }],
      usage: { completion_tokens: 42 },
    });
    expect(a).toEqual({ text: "yes", finish: "stop", tokens: 42 });
  });

  it("explains an empty answer that spent its budget thinking", () => {
    // The trap that cost three downloads: the model is fine, the ceiling was
    // too low. The message has to say that, or the next person deletes a GGUF.
    expect(() =>
      readAnswer({
        choices: [{ message: { content: "", reasoning_content: "Let me think..." }, finish_reason: "length" }],
      }),
    ).toThrow(/still thinking/i);
  });

  it("says something different when it returned nothing at all", () => {
    // No thinking either means it never started, which is a loading model, not
    // a budget problem — a different next step for the owner.
    expect(() => readAnswer({ choices: [{ message: { content: "" } }] })).toThrow(/nothing at all/i);
  });
});

describe("MIN_TOKENS", () => {
  it("stays at the measured floor", () => {
    // 250 returned an empty answer twice; one blunt opinion cost 832 tokens of
    // thinking plus answer. Lowering this re-opens the trap above.
    expect(MIN_TOKENS).toBe(2000);
  });
});
