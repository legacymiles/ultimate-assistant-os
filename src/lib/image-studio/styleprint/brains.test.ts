import { describe, expect, it } from "vitest";
import { VISION_MODEL } from "@/lib/ai/models";
import { BRAINS, DEFAULT_BRAIN, brainById, brainCosts, brainToSend } from "./brains";

// The owner's rule, 16 Dec 2026: nothing may spend their OpenRouter balance
// without them choosing it. These tests are that rule, because a default that
// drifts back to a paid model is exactly how it was broken the first time.
describe("which brain writes the picture", () => {
  it("the default is free, and it is first in the list", () => {
    expect(BRAINS[0].id).toBe(DEFAULT_BRAIN);
    expect(brainById(DEFAULT_BRAIN)?.free).toBe(true);
    expect(brainCosts(DEFAULT_BRAIN)).toBe(false);
  });

  it("offers at least one free brain that can read an attached picture", () => {
    expect(BRAINS.some((b) => b.free && b.sees)).toBe(true);
  });

  // brains.ts cannot import src/lib/ai/models (it is "server-only" and this
  // list is read by a client component), so the id is copied there. This is
  // what stops the copy going stale: the hub moves its free reader, and the
  // gate says so instead of Styleprint quietly asking for a dead model.
  it("the free reader it names is the hub's actual free reader", () => {
    expect(BRAINS.some((b) => b.id === VISION_MODEL && b.free)).toBe(true);
  });

  it("every brain says what it costs, in words, and whether it is free", () => {
    for (const b of BRAINS) {
      expect(b.label.length).toBeGreaterThan(2);
      expect(b.cost.length).toBeGreaterThan(2);
      expect(b.why.length).toBeGreaterThan(10);
      expect(typeof b.free).toBe("boolean");
    }
  });

  // The one that matters: anything the server does not recognise — a stale id
  // in localStorage, a hand-written request body — lands on free, never on
  // whatever the server's own fallback happens to be that month.
  it("an unknown or missing pick falls back to the free default, never to a paid one", () => {
    for (const bad of ["", undefined, "openai/gpt-6-luna-pro", "anthropic/claude-opus-5", "../../etc", "null"]) {
      const sent = brainToSend(bad as string | undefined);
      expect(brainCosts(sent)).toBe(false);
    }
  });

  it("a paid brain the person picked on purpose is sent as picked", () => {
    const paid = BRAINS.find((b) => !b.free)!;
    expect(brainToSend(paid.id)).toBe(paid.id);
    expect(brainCosts(paid.id)).toBe(true);
  });

  it("brainById is strict, so an unknown id cannot borrow a known one's price", () => {
    expect(brainById("made-up")).toBeNull();
  });
});
