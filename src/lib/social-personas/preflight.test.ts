import { describe, expect, it } from "vitest";

import { newPersona } from "./logic";
import { avoidHits, blockingReason, canQueue, preflight, preflightAll } from "./preflight";
import { newDraft } from "./studio";
import type { Account, Draft, Persona, SocialPlatform } from "./types";

const account = (platform: SocialPlatform, over: Partial<Account> = {}): Account => ({
  id: `a_${platform}`,
  platform,
  handle: `@barry_${platform}`,
  url: "",
  connectionId: "c1",
  canPost: true,
  ...over,
});

const media = { key: "k", name: "v.mp4", size: 1, type: "video/mp4" };

const channel = (accounts: Account[], over: Partial<Persona> = {}): Persona => ({
  ...newPersona({ name: "Barry" }),
  accounts,
  ...over,
});

const post = (over: Partial<Draft> = {}): Draft =>
  newDraft({ title: "Three knots", caption: "Most people tie this wrong.", media, accountIds: over.accountIds ?? ["a_tiktok"], ...over });

describe("preflight", () => {
  it("passes a post that is actually ready", () => {
    expect(preflight(channel([account("tiktok")]), post(), "a_tiktok")).toEqual([]);
    expect(canQueue(channel([account("tiktok")]), post())).toBe(true);
  });

  it("says when the account is gone", () => {
    const out = preflight(channel([account("tiktok")]), post(), "a_missing");
    expect(out).toHaveLength(1);
    expect(out[0].code).toBe("account-removed");
    expect(out[0].blocking).toBe(true);
  });

  it("treats a platform with no posting API as expected, not as an error", () => {
    const out = preflight(channel([account("youtube")]), post({ accountIds: ["a_youtube"] }), "a_youtube");
    const manual = out.find((p) => p.code === "manual-platform")!;
    expect(manual.kind).toBe("expected");
    expect(manual.blocking).toBe(true);
    expect(manual.short).toBe("reminder");
    expect(manual.message).toMatch(/ready to paste/);
  });

  it("asks for a connection before it asks for anything else", () => {
    const out = preflight(channel([account("tiktok", { connectionId: undefined })]), post(), "a_tiktok");
    expect(out[0].code).toBe("not-connected");
    expect(out[0].message).toContain("@barry_tiktok");
  });

  it("knows a connection that can no longer post", () => {
    const out = preflight(channel([account("tiktok", { canPost: false })]), post(), "a_tiktok");
    expect(out.some((p) => p.code === "reconnect")).toBe(true);
  });

  it("needs a video everywhere except Facebook", () => {
    const noMedia = post({ media: null });
    expect(preflight(channel([account("tiktok")]), noMedia, "a_tiktok").some((p) => p.code === "no-media")).toBe(true);
    expect(
      preflight(channel([account("facebook")]), { ...noMedia, accountIds: ["a_facebook"] }, "a_facebook").some((p) => p.code === "no-media"),
    ).toBe(false);
  });

  it("will not queue a 3,000-character caption to X, and says by how much", () => {
    // The spec's own done-when.
    const long = post({ caption: "x".repeat(3000), hashtags: [], accountIds: ["a_x"] });
    const out = preflight(channel([account("x")]), long, "a_x");
    const over = out.find((p) => p.code === "caption-too-long")!;
    expect(over.blocking).toBe(true);
    expect(over.message).toContain("X post");
    expect(over.message).toContain("2720");
    expect(canQueue(channel([account("x")]), long)).toBe(false);
  });

  it("counts the hashtags as part of the caption", () => {
    const tagged = post({ caption: "x".repeat(270), hashtags: ["averyverylonghashtag"], accountIds: ["a_x"] });
    expect(preflight(channel([account("x")]), tagged, "a_x").some((p) => p.code === "caption-too-long")).toBe(true);
  });

  it("mentions an empty caption without blocking on it", () => {
    const out = preflight(channel([account("tiktok")]), post({ caption: "", title: "", hashtags: [] }), "a_tiktok");
    const none = out.find((p) => p.code === "no-caption")!;
    expect(none.blocking).toBe(false);
  });

  it("flags a word off the never-list as something to read, not as a block", () => {
    const p = channel([account("tiktok")], { avoid: "no politics, nothing about the lawsuit" });
    const out = preflight(p, post({ caption: "A word about the lawsuit today." }), "a_tiktok");
    const hit = out.find((x) => x.code === "avoid-word")!;
    expect(hit.blocking).toBe(false);
    expect(hit.message).toContain("lawsuit");
    expect(canQueue(p, post({ caption: "A word about the lawsuit today." }))).toBe(true);
  });

  it("blocks an unapproved post where the channel requires approval", () => {
    const p = channel([account("tiktok")], { approvalMode: "required" });
    expect(preflight(p, post(), "a_tiktok").some((x) => x.code === "not-approved")).toBe(true);
    expect(canQueue(p, post())).toBe(false);
    expect(canQueue(p, post({ approvedAt: "2026-12-17T00:00:00.000Z" }))).toBe(true);
  });

  it("does not mention approval at all where the channel has no gate", () => {
    expect(preflight(channel([account("tiktok")]), post(), "a_tiktok").some((x) => x.code === "not-approved")).toBe(false);
  });

  it("gives every problem a fix, never a code", () => {
    const p = channel([account("tiktok", { connectionId: undefined })], { approvalMode: "required", avoid: "no politics" });
    for (const problem of preflight(p, post({ media: null, caption: "" }), "a_tiktok")) {
      expect(problem.message.length).toBeGreaterThan(15);
      expect(problem.message).not.toMatch(/undefined|null|\[object/);
      expect(problem.short.length).toBeLessThanOrEqual(24);
    }
  });
});

describe("blockingReason", () => {
  it("is the short label the chip shows, or null when fine", () => {
    expect(blockingReason(channel([account("tiktok")]), post(), "a_tiktok")).toBe(null);
    expect(blockingReason(channel([account("tiktok", { connectionId: undefined })]), post(), "a_tiktok")).toBe("connect to auto-post");
    expect(blockingReason(channel([account("youtube")]), post({ accountIds: ["a_youtube"] }), "a_youtube")).toBe("reminder");
  });
});

describe("preflightAll", () => {
  it("covers every account the post is going to", () => {
    const p = channel([account("tiktok"), account("x")]);
    const out = preflightAll(p, post({ caption: "x".repeat(500), hashtags: [], accountIds: ["a_tiktok", "a_x"] }));
    expect(out.some((x) => x.platform === "x" && x.code === "caption-too-long")).toBe(true);
    expect(out.some((x) => x.platform === "tiktok")).toBe(false);
  });

  it("is empty for a post with no accounts chosen", () => {
    expect(preflightAll(channel([account("tiktok")]), post({ accountIds: [] }))).toEqual([]);
  });
});

describe("avoidHits", () => {
  it("reads the owner's prose as terms, dropping the leading no / never / don't", () => {
    expect(avoidHits("no politics, never swearing", "a bit of politics")).toEqual(["politics"]);
    expect(avoidHits("don't mention the lawsuit", "about the lawsuit")).toEqual(["lawsuit"]);
    expect(avoidHits("nothing about the lawsuit", "a word about the lawsuit")).toEqual(["lawsuit"]);
  });

  it("ignores words too short to mean anything", () => {
    // "no" and "the" would otherwise match every post ever written.
    expect(avoidHits("no, the, up", "no the up")).toEqual([]);
  });

  it("does not report the same term twice", () => {
    expect(avoidHits("politics, politics", "politics")).toEqual(["politics"]);
  });

  it("is case-insensitive and safe on an empty list", () => {
    expect(avoidHits("Politics", "POLITICS today")).toEqual(["politics"]);
    expect(avoidHits("", "anything")).toEqual([]);
  });
});
