import { describe, expect, it } from "vitest";

import { newPersona } from "./logic";
import { newDraft } from "./studio";
import { CAPTION_LIMIT, type Account, type Draft, type Persona, type SocialPlatform } from "./types";
import { clearVariant, draftVariant, editedCount, effective, fillVariants, intended, overBy, regenerate, setVariant, strandedVariants, variantFor } from "./variants";

const account = (platform: SocialPlatform): Account => ({
  id: `a_${platform}`,
  platform,
  handle: `@barry_${platform}`,
  url: "",
  connectionId: "c1",
  canPost: true,
});

const channel = (platforms: SocialPlatform[] = ["tiktok", "x"]): Persona => ({
  ...newPersona({ name: "Barry" }),
  accounts: platforms.map(account),
});

const post = (over: Partial<Draft> = {}): Draft =>
  newDraft({
    title: "Three knots",
    caption: "Most people tie this wrong.",
    hashtags: ["knots", "diy", "sailing", "rope", "howto", "boats", "tips"],
    accountIds: ["a_tiktok", "a_x"],
    ...over,
  });

describe("effective", () => {
  it("follows the base where a platform has no version of its own", () => {
    const e = effective(channel(), post(), "a_tiktok");
    expect(e.caption).toContain("Most people tie this wrong.");
    expect(e.platform).toBe("tiktok");
  });

  it("uses the platform's own words where it has them", () => {
    const d = setVariant(channel(), post(), "a_x", { caption: "Most people tie this wrong. Here's the fix." });
    expect(effective(channel(), d, "a_x").caption).toBe("Most people tie this wrong. Here's the fix.");
    // And the other platform is untouched.
    expect(effective(channel(), d, "a_tiktok").caption).toContain("#knots");
  });

  it("sends a caption that fits, while reporting what was written", () => {
    const d = setVariant(channel(), post(), "a_x", { caption: "x".repeat(400) });
    const e = effective(channel(), d, "a_x");
    expect(e.written).toHaveLength(400);
    expect(e.caption.length).toBeLessThanOrEqual(CAPTION_LIMIT.x);
    expect(e.caption.endsWith("…")).toBe(true);
  });

  it("has no platform for an account that is gone", () => {
    expect(effective(channel(), post(), "a_missing").platform).toBe(null);
  });
});

describe("intended", () => {
  it("is never cut, which is what makes 'too long' findable", () => {
    const d = setVariant(channel(), post(), "a_x", { caption: "y".repeat(500) });
    expect(intended(d, "a_x")).toHaveLength(500);
    expect(overBy(channel(), d, "a_x")).toBe(500 - CAPTION_LIMIT.x);
  });

  it("is the base with its hashtags when there is no variant", () => {
    const written = intended(post(), "a_tiktok");
    expect(written).toContain("Most people tie this wrong.");
    expect(written).toContain("#knots");
  });
});

describe("draftVariant", () => {
  it("cuts the hashtags to what reads as native on that platform", () => {
    const p = channel();
    expect(draftVariant(p, post(), "a_x")!.hashtags).toEqual(["knots", "diy"]);
    expect(draftVariant(p, post(), "a_tiktok")!.hashtags).toEqual(["knots", "diy", "sailing", "rope", "howto"]);
  });

  it("starts unedited, and fits its platform by construction", () => {
    const v = draftVariant(channel(), post(), "a_x")!;
    expect(v.edited).toBe(false);
    expect(v.caption!.length).toBeLessThanOrEqual(CAPTION_LIMIT.x);
  });

  it("is null for an account the channel does not have", () => {
    expect(draftVariant(channel(), post(), "a_nope")).toBe(null);
  });
});

describe("fillVariants", () => {
  it("gives every account on the post one to edit", () => {
    const d = fillVariants(channel(), post());
    expect(d.variants?.map((v) => v.accountId).sort()).toEqual(["a_tiktok", "a_x"]);
  });

  it("leaves the ones that already exist exactly as they are", () => {
    const edited = setVariant(channel(), post(), "a_x", { caption: "mine" });
    const filled = fillVariants(channel(), edited);
    expect(variantFor(filled, "a_x")).toEqual({ accountId: "a_x", caption: "mine", hashtags: ["knots", "diy"], edited: true });
  });

  it("changes nothing when there is nothing to add", () => {
    const d = fillVariants(channel(), post());
    expect(fillVariants(channel(), d)).toBe(d);
  });
});

describe("regenerate", () => {
  it("NEVER overwrites a version the owner wrote", () => {
    // The one rule that makes this feature trustworthy.
    const d = setVariant(channel(), fillVariants(channel(), post()), "a_x", { caption: "mine, by hand" });
    const base = { ...d, caption: "A completely different base caption." };
    const after = regenerate(channel(), base);
    expect(variantFor(after, "a_x")!.caption).toBe("mine, by hand");
    expect(variantFor(after, "a_tiktok")!.caption).toContain("A completely different base caption.");
  });

  it("returns the same draft when nothing needed rewriting", () => {
    const d = fillVariants(channel(), post());
    expect(regenerate(channel(), d)).toBe(d);
  });

  it("does nothing at all when there are no variants yet", () => {
    const d = post();
    expect(regenerate(channel(), d)).toBe(d);
  });
});

describe("setVariant and clearVariant", () => {
  it("marks an edit as the owner's, for good", () => {
    const d = setVariant(channel(), post(), "a_x", { caption: "mine" });
    expect(variantFor(d, "a_x")!.edited).toBe(true);
    expect(editedCount(d)).toBe(1);
  });

  it("edits an existing variant in place rather than adding a second", () => {
    const once = setVariant(channel(), post(), "a_x", { caption: "one" });
    const twice = setVariant(channel(), once, "a_x", { caption: "two" });
    expect(twice.variants).toHaveLength(1);
    expect(variantFor(twice, "a_x")!.caption).toBe("two");
  });

  it("hands a platform back to following the base", () => {
    const d = clearVariant(setVariant(channel(), post(), "a_x", { caption: "mine" }), "a_x");
    expect(variantFor(d, "a_x")).toBeUndefined();
    expect(effective(channel(), d, "a_x").caption).toContain("Most people tie this wrong.");
  });

  it("ignores a clear for a platform that had nothing", () => {
    const d = post();
    expect(clearVariant(d, "a_x")).toBe(d);
  });
});

describe("strandedVariants", () => {
  it("keeps a caption the owner wrote when its account is unticked", () => {
    // Losing hand-written words to a mis-tap is not recoverable, so they stay.
    const d = setVariant(channel(), post(), "a_x", { caption: "mine" });
    const unticked = { ...d, accountIds: ["a_tiktok"] };
    expect(strandedVariants(unticked).map((v) => v.accountId)).toEqual(["a_x"]);
    expect(variantFor(unticked, "a_x")!.caption).toBe("mine");
  });

  it("is empty when every variant is going somewhere", () => {
    expect(strandedVariants(fillVariants(channel(), post()))).toEqual([]);
  });
});
