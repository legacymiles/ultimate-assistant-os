import { describe, expect, it } from "vitest";

import {
  AUDIO_MODEL,
  DEFAULT_FALLBACKS,
  MODALITY,
  MODALITY_ORDER,
  PINNED,
  VISION_MODEL,
  assignedModels,
  modalitiesOf,
  orderModalities,
  shortName,
} from "./assigned";
import { ROUTER_MODELS } from "./router";

const rows = () => assignedModels({ freeDecider: "nvidia/nemotron-3.5-super-vl:free", paidDecider: "typesafe/jev-1.14" });

describe("the modality table", () => {
  it("names and icons every modality the router can route on", () => {
    for (const m of MODALITY_ORDER) {
      expect(MODALITY[m].word.length).toBeGreaterThan(2);
      expect(MODALITY[m].short.length).toBeGreaterThan(2);
      expect(MODALITY[m].icon).toMatch(/^[A-Z]/);
    }
    expect(MODALITY_ORDER).toEqual(["text", "image", "audio", "video", "file"]);
  });

  it("puts a model's modalities in one order whatever order they were written in", () => {
    expect(orderModalities(["video", "text", "image"])).toEqual(["text", "image", "video"]);
    // Junk and duplicates leave rather than render as an empty chip.
    expect(orderModalities(["image", "image", "sparkles"])).toEqual(["image"]);
    expect(orderModalities([])).toEqual([]);
  });
});

describe("what a model takes and makes", () => {
  it("answers a catalogued model off the ladder rather than its name", () => {
    for (const rung of ROUTER_MODELS) {
      expect(modalitiesOf(rung.id).takes).toEqual(orderModalities(rung.reads));
      expect(modalitiesOf(rung.id).makes).toEqual(["text"]);
    }
  });

  it("says an engine that DRAWS makes a picture, not words", () => {
    expect(modalitiesOf("gflow:nano-banana-3").makes).toEqual(["image"]);
    expect(modalitiesOf("wangp:minimax_h3").makes).toEqual(["video"]);
  });

  it("gives an unknown model text only, because a picture it cannot see is noise", () => {
    expect(modalitiesOf("someone/brand-new-model").takes).toEqual(["text"]);
    // A name that says it sees is believed; this is the same net seesPictures uses.
    expect(modalitiesOf("qwen/qwen3-72b-vl").takes).toContain("image");
    expect(modalitiesOf("google/gemini-9-flash").takes).toEqual(["text", "image", "audio", "video"]);
  });
});

describe("the set models", () => {
  it("pins a free reader to pictures and to sound", () => {
    const [pictures, sound] = rows();
    expect(pictures.model).toBe(VISION_MODEL);
    expect(pictures.takes).toContain("image");
    expect(pictures.cost).toBe("free");
    expect(sound.model).toBe(AUDIO_MODEL);
    expect(sound.takes).toContain("audio");
    expect(sound.cost).toBe("free");
  });

  it("agrees with the pinned table the provider actually routes on", () => {
    // The Router page shows two jobs — who reads pictures, who listens — and
    // those are the ends of the pinned table: the picture reader leads it, the
    // listener closes it. What sits between them are the readers that catch a
    // refusal (26 Dec 2026: the leader answered every image with a 503), so the
    // table being longer than the page is the point, not a drift.
    const models = PINNED.map((p) => p.model);
    expect(models[0]).toBe(VISION_MODEL);
    expect(models[models.length - 1]).toBe(AUDIO_MODEL);
    expect(models.length).toBeGreaterThanOrEqual(2);
    // Every rung of it is free, or the hub would spend the owner's credits on a
    // picture nobody asked to pay for.
    expect(models.every((m) => m.endsWith(":free"))).toBe(true);
    // And each one really takes pictures, which is the only reason it is here.
    expect(PINNED.every((p) => p.reads.includes("image"))).toBe(true);
    expect(DEFAULT_FALLBACKS).toEqual([VISION_MODEL, AUDIO_MODEL]);
  });

  it("says in words that nothing is picked, instead of showing a blank row", () => {
    const none = rows().find((r) => r.job === "Your own pick")!;
    expect(none.model).toBe("");
    expect(none.cost).toBe("none");
    expect(none.label).toMatch(/nothing picked/);
    const mine = assignedModels({
      picked: "anthropic/claude-opus-5.5",
      freeDecider: "nvidia/nemotron-3.5-super-vl:free",
      paidDecider: "typesafe/jev-1.14",
    }).find((r) => r.job === "Your own pick")!;
    expect(mine.model).toBe("anthropic/claude-opus-5.5");
    expect(mine.cost).toBe("paid");
    expect(mine.takes).toContain("image");
  });

  it("follows the owner's own fallback list when they have changed it", () => {
    const changed = assignedModels({
      fallbacks: ["xiaomi/mimo-v2.6-flash", "openai/gpt-6-luna-pro"],
      freeDecider: "nvidia/nemotron-3.5-super-vl:free",
      paidDecider: "typesafe/jev-1.14",
    });
    expect(changed.find((r) => r.job === "When nobody picked")!.model).toBe("xiaomi/mimo-v2.6-flash");
    expect(changed.find((r) => r.job === "When that one fails")!.model).toBe("openai/gpt-6-luna-pro");
  });

  it("gives every row a job, a reason and somewhere to find it", () => {
    for (const r of rows()) {
      expect(r.job.length).toBeGreaterThan(3);
      expect(r.why.length).toBeGreaterThan(20);
      expect(r.where.length).toBeGreaterThan(5);
      expect(r.label.length).toBeGreaterThan(3);
    }
  });

  it("shows the free decider as free and the paid one as paid", () => {
    const free = rows().find((r) => r.job === "Free decisions")!;
    const paid = rows().find((r) => r.job === "Paid decisions")!;
    expect(free.cost).toBe("free");
    expect(free.takes).toContain("image");
    expect(paid.cost).not.toBe("free");
  });
});

describe("shortName", () => {
  it("never invents a name, and never shows a raw :free suffix", () => {
    expect(shortName("")).toBe("nothing set");
    expect(shortName("nvidia/nemotron-3.5-super-vl:free")).toBe("Nemotron 3.5 Super VL (free)");
    expect(shortName("someone/thing-1:free")).toBe("thing-1 (free)");
  });
});
