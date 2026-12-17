import { describe, expect, it } from "vitest";

import { newPersona } from "./logic";
import { PLATFORM_SPECS, composeCaption, platformsFor, previewFor } from "./preview";
import { captionFor, newDraft } from "./studio";
import { CAPTION_LIMIT, SOCIAL_PLATFORMS, type Account, type Draft, type Persona, type SocialPlatform } from "./types";

const account = (platform: SocialPlatform, over: Partial<Account> = {}): Account => ({
  id: `a_${platform}`,
  platform,
  handle: `@barry_${platform}`,
  url: "",
  ...over,
});

const channel = (accounts: Account[] = [], over: Partial<Persona> = {}): Persona => ({
  ...newPersona({ name: "Barry" }),
  accounts,
  ...over,
});

const post = (over: Partial<Draft> = {}): Draft =>
  newDraft({ title: "Three knots", caption: "Most people tie this wrong.", hashtags: ["diy"], media: { key: "k", name: "v.mp4", size: 1, type: "video/mp4" }, ...over });

describe("composeCaption", () => {
  it("puts the hashtags under the caption where they belong", () => {
    const out = composeCaption(post({ hashtags: ["diy", "tools"] }), PLATFORM_SPECS.tiktok);
    expect(out).toBe("Most people tie this wrong.\n\n#diy #tools");
  });

  it("does not double a # the owner already typed", () => {
    expect(composeCaption(post({ hashtags: ["#diy"] }), PLATFORM_SPECS.tiktok)).toContain("#diy");
    expect(composeCaption(post({ hashtags: ["#diy"] }), PLATFORM_SPECS.tiktok)).not.toContain("##");
  });

  it("composes exactly the text the post actually goes out with", () => {
    // The preview is worthless if it disagrees with captionFor, which is what
    // the platform really receives. Under the limit they must be identical.
    const d = post({ caption: "Most people tie this wrong.", hashtags: ["diy", "tools"] });
    for (const platform of SOCIAL_PLATFORMS) {
      const composed = composeCaption(d, PLATFORM_SPECS[platform]);
      expect(composed.length).toBeLessThanOrEqual(CAPTION_LIMIT[platform]);
      expect(captionFor(d, platform)).toBe(composed);
    }
  });

  it("falls back to the title when there is no caption, exactly as the real one does", () => {
    const d = post({ caption: "", hashtags: [] });
    expect(composeCaption(d, PLATFORM_SPECS.tiktok)).toBe("Three knots");
    expect(captionFor(d, "tiktok")).toBe("Three knots");
  });

  it("is just the tags when there is no caption and no title", () => {
    expect(composeCaption(post({ title: "", caption: "", hashtags: ["diy"] }), PLATFORM_SPECS.tiktok)).toBe("#diy");
  });
});

describe("previewFor", () => {
  it("shows the persona's own handle for that platform", () => {
    const p = previewFor(post(), channel([account("tiktok"), account("instagram")]), "tiktok");
    expect(p.handle).toBe("@barry_tiktok");
    expect(p.spec.label).toBe("TikTok");
  });

  it("says so when there is no account on that platform, instead of showing a blank", () => {
    const p = previewFor(post(), channel([account("tiktok")]), "youtube");
    expect(p.handle).toBe(null);
    expect(p.warnings.join(" ")).toContain("no YouTube Short account connected");
  });

  it("knows a handle is not a connection", () => {
    const typed = previewFor(post(), channel([account("tiktok")]), "tiktok");
    const linked = previewFor(post(), channel([account("tiktok", { connectionId: "c1" })]), "tiktok");
    expect(typed.connected).toBe(false);
    expect(linked.connected).toBe(true);
  });

  it("counts how far over the limit a caption is, per platform", () => {
    const long = post({ caption: "x".repeat(400), hashtags: [] });
    expect(previewFor(long, channel([account("x")]), "x").over).toBe(120);
    expect(previewFor(long, channel([account("tiktok")]), "tiktok").over).toBe(0);
  });

  it("warns that a too-long caption will be cut, in plain words", () => {
    const p = previewFor(post({ caption: "x".repeat(300), hashtags: [] }), channel([account("x")]), "x");
    expect(p.warnings.some((w) => /too long for X post — it will be cut/.test(w))).toBe(true);
  });

  it("shows only what the reader sees before 'more'", () => {
    const p = previewFor(post({ caption: "word ".repeat(60), hashtags: [] }), channel([account("tiktok")]), "tiktok");
    expect(p.firstLine.length).toBeLessThanOrEqual(PLATFORM_SPECS.tiktok.firstLineChars + 1);
    expect(p.firstLine.endsWith("…")).toBe(true);
    expect(p.firstLine).not.toContain("  ");
  });

  it("does not add an ellipsis to a caption that already fits", () => {
    const p = previewFor(post({ caption: "Short one.", hashtags: [] }), channel([account("tiktok")]), "tiktok");
    expect(p.firstLine).toBe("Short one.");
  });

  it("is the only one of the five that asks for a title", () => {
    const withTitle = previewFor(post(), channel([account("youtube")]), "youtube");
    expect(withTitle.title).toBe("Three knots");
    expect(previewFor(post(), channel([account("tiktok")]), "tiktok").title).toBe(null);
  });

  it("warns when YouTube has no title and when the title is too long", () => {
    const none = previewFor(post({ title: "" }), channel([account("youtube")]), "youtube");
    expect(none.warnings.some((w) => w.includes("shows a title, and this post has none"))).toBe(true);
    const long = previewFor(post({ title: "t".repeat(130) }), channel([account("youtube")]), "youtube");
    expect(long.titleOver).toBe(30);
  });

  it("catches the silent-feed trap: a spoken hook nobody hears", () => {
    const spoken = post({ hook: "Most people tie this wrong", caption: "" });
    const fb = previewFor(spoken, channel([account("facebook")]), "facebook");
    expect(fb.warnings.some((w) => w.includes("plays silent"))).toBe(true);
    const tk = previewFor(spoken, channel([account("tiktok")]), "tiktok");
    expect(tk.warnings.some((w) => w.includes("plays silent"))).toBe(false);
  });

  it("notices there is nothing to post yet", () => {
    const empty = previewFor(newDraft({ title: "" }), channel([account("tiktok")]), "tiktok");
    expect(empty.warnings).toEqual(expect.arrayContaining(["There is no caption yet.", "No hashtags.", "No video or picture attached yet."]));
  });

  it("has nothing to warn about when a post is actually ready", () => {
    const ready = previewFor(post(), channel([account("tiktok", { connectionId: "c1" })]), "tiktok");
    expect(ready.warnings).toEqual([]);
  });
});

describe("the limits", () => {
  it("are the app's own, not a second copy that can go stale", () => {
    for (const platform of SOCIAL_PLATFORMS) expect(PLATFORM_SPECS[platform].captionMax).toBe(CAPTION_LIMIT[platform]);
  });
});

describe("platformsFor", () => {
  it("lists only the platforms the persona actually has, in one stable order", () => {
    const p = channel([account("facebook"), account("tiktok"), account("youtube")]);
    expect(platformsFor(p)).toEqual(["tiktok", "youtube", "facebook"]);
  });

  it("does not repeat a platform the persona has twice", () => {
    const p = channel([account("tiktok"), account("tiktok", { id: "a2", handle: "@second" })]);
    expect(platformsFor(p)).toEqual(["tiktok"]);
  });

  it("is empty for a brand-new persona", () => {
    expect(platformsFor(channel())).toEqual([]);
  });
});
