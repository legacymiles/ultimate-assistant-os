import { describe, expect, it } from "vitest";

import { aspectFor, attachClip, castTokenOf, markRenderFailed, markRendering, mediaState, personaBrief, productionFromBrief, renderLabel, storyOf } from "./handoff";
import { newPersona } from "./logic";
import { newDraft } from "./studio";
import type { Account, PersonaAsset, SocialPlatform } from "./types";

const account = (platform: SocialPlatform): Account => ({
  id: `a_${platform}`,
  platform,
  handle: `@barry_${platform}`,
  url: "",
  connectionId: "c1",
  canPost: true,
});

/**
 * The profile route hands assets out with a signed `url` alongside the stored
 * columns, so the test fixture has one too — that is the shape `asRef` reads.
 */
type AssetFromApi = PersonaAsset & { url?: string | null };

const asset = (over: Partial<AssetFromApi> = {}): AssetFromApi => ({
  id: "as_1",
  kind: "image",
  role: "character",
  use: "reference",
  storageKey: "uid/look/hero.jpg",
  name: "hero.jpg",
  mime: "image/jpeg",
  bytes: 1000,
  meta: {},
  addedAt: "2026-12-17T00:00:00.000Z",
  ...over,
});

const channel = (platforms: SocialPlatform[] = ["tiktok"]) => ({
  ...newPersona({ name: "Barry", niche: "knots", tone: "dry" }),
  accounts: platforms.map(account),
});

const post = (platforms: SocialPlatform[] = ["tiktok"]) =>
  newDraft({ title: "Three knots", hook: "Most people tie this wrong.", accountIds: platforms.map((p) => `a_${p}`) });

describe("personaBrief", () => {
  it("hands over the cast and the look book, not just the words", () => {
    const assets = [
      asset({ id: "a1", role: "character", name: "Barry face.jpg" }),
      asset({ id: "a2", role: "location", name: "workshop.jpg", storageKey: "uid/look/shop.jpg" }),
      asset({ id: "a3", kind: "colour", role: "style", storageKey: "", name: "ember" }),
    ];
    const brief = personaBrief({ persona: channel(), draft: post(), assets });

    expect(brief.refs.map((r) => r.name)).toEqual(["Barry face.jpg", "workshop.jpg"]);
    expect(brief.castTokens).toEqual(["Barry_face"]);
    expect(brief.vibe).toContain("Barry");
    expect(brief.personaId).toBeTruthy();
    expect(brief.draftId).toBeTruthy();
  });

  it("leaves out an asset with no file — a colour is not a picture", () => {
    const brief = personaBrief({ persona: channel(), draft: post(), assets: [asset({ kind: "colour", storageKey: "" })] });
    expect(brief.refs).toEqual([]);
  });

  it("passes the voice the channel actually speaks with", () => {
    const made = asset({ id: "v_model", kind: "voice", role: "character", use: "clone", name: "Barry voice" });
    const source = asset({ id: "v_note", kind: "voice", role: "character", use: "clone-source", name: "note.m4a" });
    expect(personaBrief({ persona: channel(), draft: post(), assets: [source, made] }).voiceId).toBe("v_model");
    // Permission given but no model yet: hand over the note rather than nothing.
    expect(personaBrief({ persona: channel(), draft: post(), assets: [source] }).voiceId).toBe("v_note");
    expect(personaBrief({ persona: channel(), draft: post(), assets: [] }).voiceId).toBeUndefined();
  });

  it("carries the workflow the post was already set to use", () => {
    const d = { ...post(), recipe: { workflow: "talking-head-recut", skills: [] } };
    expect(personaBrief({ persona: channel(), draft: d }).workflow).toBe("talking-head-recut");
  });

  it("never hands over an empty brief silently", () => {
    const brief = personaBrief({ persona: channel(), draft: newDraft({ title: "", accountIds: [] }) });
    expect(brief.story).toMatch(/No story written yet/);
    expect(brief.title).toBe("Untitled post");
  });
});

describe("storyOf", () => {
  it("is everything the owner has written, in reading order", () => {
    const d = newDraft({ title: "T", hook: "The hook.", outline: ["Beat one", "Beat two"], caption: "Caption." });
    expect(storyOf(d)).toBe("The hook.\n\nBeat one\nBeat two\n\nCaption.");
  });

  it("falls back to the title before it gives up", () => {
    expect(storyOf(newDraft({ title: "Three knots" }))).toBe("Three knots");
  });
});

describe("aspectFor", () => {
  it("shoots for the platforms this post is going to", () => {
    expect(aspectFor(channel(["tiktok"]), post(["tiktok"]))).toBe("9:16");
    expect(aspectFor(channel(["x"]), post(["x"]))).toBe("16:9");
  });

  it("goes tall when a post goes to both, because a crop loses the head the other way", () => {
    expect(aspectFor(channel(["tiktok", "x"]), post(["tiktok", "x"]))).toBe("9:16");
  });

  it("ignores accounts this post is NOT going to", () => {
    expect(aspectFor(channel(["tiktok", "x"]), post(["x"]))).toBe("16:9");
  });

  it("is tall when nothing is chosen yet", () => {
    expect(aspectFor(channel(), post([]))).toBe("9:16");
  });
});

describe("castTokenOf", () => {
  it("prefers the owner's own label", () => {
    expect(castTokenOf(asset({ meta: { token: "BARRY" } }))).toBe("BARRY");
    expect(castTokenOf(asset({ meta: { who: "Barry senior" } }))).toBe("Barry_senior");
  });

  it("falls back to the file name without its extension", () => {
    expect(castTokenOf(asset({ name: "barry face.jpg", meta: {} }))).toBe("barry_face");
  });

  it("never returns empty", () => {
    expect(castTokenOf(asset({ name: "", meta: {} }))).toBe("as_1");
  });
});

describe("the clip coming back", () => {
  it("reads the slot's state off the draft, with no second poller", () => {
    const d = post();
    expect(mediaState(d)).toBe("none");
    expect(mediaState(markRendering(d, "p1"))).toBe("rendering");
    expect(mediaState(markRenderFailed(d, "out of memory"))).toBe("failed");
    expect(mediaState(attachClip(d, { productionId: "p1", key: "uid/clip.mp4", name: "clip.mp4", bytes: 9, mime: "video/mp4" }))).toBe("ready");
  });

  it("says ready when there is a video, whatever the render log says", () => {
    // A clip uploaded by hand is still a clip; the slot should not claim it failed.
    const failed = markRenderFailed(post(), "gave up");
    expect(mediaState({ ...failed, media: { key: "k", name: "n", size: 1, type: "video/mp4" } })).toBe("ready");
  });

  it("keeps when the render started, so a failure can say how long it ran", () => {
    const started = markRendering(post(), "p1", new Date("2026-12-17T10:00:00.000Z"));
    const failed = markRenderFailed(started, "gave up", new Date("2026-12-17T10:09:00.000Z"));
    expect(failed.render?.startedAt).toBe("2026-12-17T10:00:00.000Z");
    expect(failed.render?.note).toBe("gave up");
    expect(failed.render?.productionId).toBe("p1");
  });

  it("puts the clip in the personas bucket's shape, where publishing looks", () => {
    const d = attachClip(post(), { productionId: "p1", key: "uid/clip.mp4", name: "clip.mp4", bytes: 120, mime: "video/mp4" });
    expect(d.media).toEqual({ key: "uid/clip.mp4", name: "clip.mp4", size: 120, type: "video/mp4" });
    expect(d.videoId).toBe("p1");
  });

  it("labels every state in words", () => {
    expect(renderLabel("none")).toBe("no video");
    expect(renderLabel("rendering")).toBe("rendering…");
    expect(renderLabel("ready")).toBe("video ready");
    expect(renderLabel("failed")).toBe("render failed");
  });
});

describe("productionFromBrief", () => {
  let n = 0;
  const ids = () => {
    n = 0;
    return (prefix: string) => `${prefix}${++n}`;
  };
  const briefOf = (assets: PersonaAsset[] = []) => personaBrief({ persona: channel(), draft: post(), assets });

  it("arrives with the cast and the look book, which is the whole point", () => {
    const assets = [
      asset({ id: "a1", role: "character", name: "Barry.jpg", url: "https://signed/barry" }),
      asset({ id: "a2", role: "location", name: "workshop.jpg", storageKey: "uid/look/shop.jpg" }),
    ];
    const p = productionFromBrief(briefOf(assets), "talking-head", ids());

    expect(p.cast.map((c) => c.token)).toEqual(["Barry"]);
    expect(p.cast[0].name).toBe("Barry");
    expect(p.refs.map((r) => r.role)).toEqual(["character", "location"]);
    expect(p.refs[0].key).toBe("uid/look/hero.jpg");
    // Director renders faces from thumb; the key is what survives the hour.
    expect(p.refs[0].thumb).toBe("https://signed/barry");
    expect(p.stage).toBe("cast");
  });

  it("carries the post it is for, so the clip can find its way back", () => {
    const brief = briefOf();
    const p = productionFromBrief(brief, "talking-head", ids());
    expect(p.sourceDraft).toEqual({ personaId: brief.personaId, draftId: brief.draftId, title: brief.title });
  });

  it("starts at concept when there is nobody in it yet", () => {
    expect(productionFromBrief(briefOf(), "talking-head", ids()).stage).toBe("concept");
  });

  it("puts the story and the channel’s voice into the intake Director reads", () => {
    const p = productionFromBrief(briefOf(), "talking-head", ids());
    expect(p.intake.story).toContain("Most people tie this wrong.");
    expect(p.intake.direction).toContain("Barry");
  });

  it("gives every ref its own id and never reuses the production’s", () => {
    const assets = [asset({ id: "a1" }), asset({ id: "a2", role: "object", storageKey: "uid/look/rope.jpg" })];
    const p = productionFromBrief(briefOf(assets), "talking-head", ids());
    expect(new Set(p.refs.map((r) => r.id)).size).toBe(2);
    expect(p.refs.some((r) => r.id === p.id)).toBe(false);
  });

  it("says the shape and the length in the notes a human reads", () => {
    const p = productionFromBrief(briefOf(), "talking-head", ids());
    expect(p.notes).toContain("9:16");
    expect(p.notes).toContain("20s");
  });
});
