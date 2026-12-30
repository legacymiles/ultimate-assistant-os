import { describe, expect, it } from "vitest";

import { classifyRefusal, isVideo, readCreditsFrom, videoKey } from "./video-draw.mjs";

describe("what Flow's messages mean for the account", () => {
  it("out of credits → move to the next account", () => {
    expect(classifyRefusal("You don't have enough credits to generate this video.")).toBe("credits");
    expect(classifyRefusal("You've run out of AI credits")).toBe("credits");
    expect(classifyRefusal("You have reached your daily limit")).toBe("credits");
    // An upsell button is NOT a refusal: reading it as one would mark a full
    // account spent and skip it for a day.
    expect(classifyRefusal("Get more credits")).toBeNull();
  });

  it("peak hours → no account change helps", () => {
    expect(classifyRefusal("Video generation is unavailable during peak hours. Try again later.")).toBe("peak");
    expect(classifyRefusal("We're experiencing high demand")).toBe("peak");
  });

  it("a blocked prompt → no account change helps either", () => {
    expect(classifyRefusal("This prompt may violate our policies")).toBe("safety");
    expect(classifyRefusal("We couldn't generate this video")).toBe("safety");
  });

  it("ordinary screen text is not a refusal", () => {
    expect(classifyRefusal("Veo 3.1 Lite · 8s · 16:9")).toBeNull();
    expect(classifyRefusal("")).toBeNull();
  });
});

describe("reading the credit balance off the screen", () => {
  it("finds the number either side of the word", () => {
    expect(readCreditsFrom("40 credits")).toBe(40);
    expect(readCreditsFrom("Credits: 1,250")).toBe(1250);
    expect(readCreditsFrom("12 AI credits left")).toBe(12);
  });
  it("no number → null, never 0", () => {
    expect(readCreditsFrom("Buy credits")).toBeNull();
  });
});

describe("a saved clip is really a video", () => {
  it("accepts mp4 and webm, refuses an HTML page", () => {
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypmp42"), Buffer.alloc(8)]);
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(isVideo(mp4)).toBe(true);
    expect(isVideo(webm)).toBe(true);
    expect(isVideo(Buffer.from("<!doctype html><html>sign in</html>"))).toBe(false);
    expect(isVideo(null)).toBe(false);
  });

  it("a video URL's identity ignores its query string", () => {
    expect(videoKey("https://x/v.mp4?tok=1")).toBe(videoKey("https://x/v.mp4?tok=2"));
  });
});

describe("videoPrompt", () => {
  it("puts length and resolution in the sentence, flattened to one line", async () => {
    const { videoPrompt } = await import("./video-draw.mjs");
    const p = videoPrompt({ prompt: "a fox\n  in snow", seconds: 8, res: 720 });
    expect(p).toMatch(/^Make one short video \(8 seconds, 720p\): a fox in snow/);
    expect(p).toMatch(/without asking\.$/);
    expect(p).not.toMatch(/\n/);
  });
  it("names the frames and references it was given", async () => {
    const { videoPrompt } = await import("./video-draw.mjs");
    expect(videoPrompt({ prompt: "x", startFrame: true, endFrame: true })).toMatch(/first attached picture as the first frame and the second as the last/);
    expect(videoPrompt({ prompt: "x", endFrame: true })).toMatch(/as the last frame/);
    expect(videoPrompt({ prompt: "x", refs: 2 })).toMatch(/reference pictures/);
  });
});

describe("oneOutput", () => {
  it("accepts one output and refuses two or an unread setting", async () => {
    const { oneOutput } = await import("./video-draw.mjs");
    expect(oneOutput("Video defaults Veo 3.1 - Lite, 16:9, 1 output")).toBe(true);
    expect(oneOutput("Video defaults Omni 1.2 Flash, 16:9, 2 outputs")).toBe(false);
    expect(oneOutput("Video defaults Omni 1.2 Flash, 16:9, 11 outputs")).toBe(false);
    expect(oneOutput("")).toBe(false);
  });
});
