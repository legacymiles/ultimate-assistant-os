import { describe, expect, it } from "vitest";
import { deviceOf, parseTextTarget, PHONE_MAX, textTarget, usableId } from "./client";
import { fragileReason, isFragile, resolveStep } from "./targets";
import type { TutorialStep } from "./types";

// The DOM walk itself is checked in a browser; these are the rules it is built
// on, which are the parts that go quietly wrong.

describe("which screen this is", () => {
  it("splits where the stylesheet splits", () => {
    expect(deviceOf(390)).toBe("phone");
    expect(deviceOf(PHONE_MAX)).toBe("phone");
    expect(deviceOf(PHONE_MAX + 1)).toBe("laptop");
    expect(deviceOf(1440)).toBe("laptop");
  });
});

describe("pointing at a control by the words on it", () => {
  it("writes and reads the target back", () => {
    expect(textTarget("Send")).toBe("text=Send");
    expect(parseTextTarget("text=Send")).toEqual({ words: "Send", nth: 1 });
  });

  it("counts controls that say the same thing", () => {
    expect(textTarget("Copy", 2)).toBe("text=Copy#2");
    expect(parseTextTarget("text=Copy#2")).toEqual({ words: "Copy", nth: 2 });
  });

  it("keeps words that contain a hash", () => {
    expect(parseTextTarget("text=Tag #1")).toEqual({ words: "Tag #1", nth: 1 });
    expect(parseTextTarget("text=Tag #1#2")).toEqual({ words: "Tag #1", nth: 2 });
  });

  it("is not a CSS selector and is never judged as one", () => {
    // Long button text has spaces in it, which the "long chain of parents"
    // rule would otherwise read as four nested elements and call shaky.
    expect(isFragile("text=Approve this and send it now")).toBe(false);
    expect(fragileReason("text=Send")).toBeNull();
    expect(parseTextTarget("button.send")).toBeNull();
    expect(parseTextTarget("text=")).toBeNull();
  });

  it("skips with a note when those words are gone, like any other target", () => {
    const step: TutorialStep = {
      id: "s1",
      title: "Press Send",
      body: "Send it.",
      targets: ["text=Send"],
      side: "bottom",
      device: "any",
    };
    expect(resolveStep(step, () => false).kind).toBe("missing");
    expect(resolveStep(step, (s) => s === "text=Send")).toEqual({ kind: "found", selector: "text=Send", fragile: false });
  });
});

describe("which ids are worth offering", () => {
  it("takes a real, stable id", () => {
    expect(usableId("ipn-setup")).toBe(true);
    expect(usableId("mainNav")).toBe(true);
  });

  it("refuses a generated one", () => {
    // React and Radix mint these per render; they are different next reload.
    expect(usableId(":r3:")).toBe(false);
    expect(usableId("radix-7")).toBe(false);
    expect(usableId("_R_")).toBe(false);
    expect(usableId("")).toBe(false);
    expect(usableId("9lives")).toBe(false);
  });
});
