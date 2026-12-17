import { describe, expect, it } from "vitest";
import {
  CHAT_MODELS,
  CLAUDE_API_MODELS,
  CLAUDE_SUBSCRIPTION,
  LOCAL_MODELS,
  SUBSCRIPTION_MODELS,
  groupedChatModels,
  isLocal,
  isModelId,
  isSubscription,
  localModel,
  localModelsToShow,
  modelLabel,
  subscriptionModel,
} from "./chatModels";

/** "claude-opus-5-5" and "claude-opus-5.5" are the same model; compare on this. */
const family = (id: string) =>
  id
    .replace(`${CLAUDE_SUBSCRIPTION}:`, "")
    .replace("anthropic/", "")
    .replace(/[.-](\d)$/, "$1");

describe("the chat's Claude lineup", () => {
  it("offers the same Claude on the plan and on the API", () => {
    // The point of the menu: every Claude is there twice, once per bill. A model
    // added to one route and forgotten on the other is what this catches.
    const plan = SUBSCRIPTION_MODELS.filter((m) => m.id !== CLAUDE_SUBSCRIPTION).map((m) => family(m.id));
    const api = CLAUDE_API_MODELS.filter((m) => m.id).map((m) => family(m.id));
    expect(plan).toEqual(api);
    expect(plan.length).toBeGreaterThanOrEqual(5);
  });

  it("names a plan model the way Claude Code does, and an API model the way OpenRouter does", () => {
    for (const m of SUBSCRIPTION_MODELS) {
      expect(isSubscription(m.id)).toBe(true);
      if (m.id !== CLAUDE_SUBSCRIPTION) expect(subscriptionModel(m.id)).toMatch(/^claude-[a-z0-9-]+$/);
    }
    for (const m of CLAUDE_API_MODELS) {
      expect(isSubscription(m.id)).toBe(false);
      if (m.id) expect(m.id).toMatch(/^anthropic\/claude-[a-z0-9.-]+$/);
    }
  });

  it("labels every pick so the menu never shows a bare id", () => {
    for (const m of CHAT_MODELS) expect(modelLabel(m.id)).toBe(m.label);
    expect(modelLabel("made-up/model")).toBe("model");
  });

  it("hides both PC groups where only the server runs the call", () => {
    const all = groupedChatModels();
    expect(all.map((g) => g.route)).toEqual(["subscription", "claude-api", "local", "other"]);
    expect(all.flatMap((g) => g.items)).toHaveLength(CHAT_MODELS.length);

    const cloud = groupedChatModels(true);
    expect(cloud.map((g) => g.route)).toEqual(["claude-api", "other"]);
    expect(cloud.flatMap((g) => g.items).some((m) => isSubscription(m.id))).toBe(false);
    // The owner's GPU is as unreachable from the server as their Claude plan
    // is, so the local group has to disappear with it. Leaving it in is how a
    // server-run surface offers a brain on a machine it cannot see.
    expect(cloud.flatMap((g) => g.items).some((m) => isLocal(m.id))).toBe(false);
    // Still several Claudes to choose from with the PC out of the picture.
    expect(cloud[0].items.length).toBeGreaterThanOrEqual(6);
  });

  it("ids every local model under the local prefix, and never as an OpenRouter id", () => {
    expect(LOCAL_MODELS.length).toBeGreaterThan(0);
    for (const m of LOCAL_MODELS) {
      expect(isLocal(m.id)).toBe(true);
      expect(m.route).toBe("local");
      // A `local:` id must never pass as an OpenRouter id: provider.ts skips
      // these, and anything that looked like a vendor/model pair would be sent
      // to a provider that has never heard of it.
      expect(isModelId(m.id)).toBe(false);
      // The name Bionic answers to is what is left after the prefix.
      expect(localModel(m.id)).toBe(m.id.slice("local:".length));
      expect(localModel(m.id)).not.toContain(":");
    }
  });

  it("offers a model installed in Bionic that nobody curated", () => {
    const shown = localModelsToShow([
      // Already curated: must not appear twice.
      { id: "huihui-qwen3.5-4b-abliterated" },
      // New since this list was written.
      { id: "some-new-model-7b", sees: false },
      { id: "a-vision-one-12b", sees: true },
    ]);
    expect(shown).toHaveLength(LOCAL_MODELS.length + 2);
    const ids = shown.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("local:some-new-model-7b");
    // Bionic says which can see; guessing "yes" sends a photo to a blind model.
    expect(shown.find((m) => m.id === "local:a-vision-one-12b")!.reads).toEqual(["text", "image"]);
    expect(shown.find((m) => m.id === "local:some-new-model-7b")!.reads).toEqual(["text"]);
    for (const m of shown) expect(m.route).toBe("local");
  });

  it("falls back to the curated list when nothing has been discovered yet", () => {
    // What the menu shows while the probe is still out, or on a device that
    // will never reach the PC at all. Never empty.
    expect(localModelsToShow([])).toEqual(LOCAL_MODELS);
  });

  it("keeps the local and subscription prefixes from colliding", () => {
    for (const m of SUBSCRIPTION_MODELS) expect(isLocal(m.id)).toBe(false);
    for (const m of LOCAL_MODELS) expect(isSubscription(m.id)).toBe(false);
  });
});
