import { describe, expect, it } from "vitest";
import { gameRequestBody, projectUrl, referenceImages } from "./fromChat";
import type { ChatMedia } from "@/lib/new-jarvis/chatMedia";

const img = (id: string, kind: ChatMedia["kind"], urls: string[]): ChatMedia =>
  ({ id, kind, name: id, thumb: "", note: "", parts: urls.map((url) => ({ type: "image_url", image_url: { url } })) }) as unknown as ChatMedia;

describe("Jarvis chat → Game Studio", () => {
  it("keeps pictures first, then video frames, data URLs only, at most eight", () => {
    const media = [
      img("clip", "video", Array.from({ length: 10 }, (_, i) => `data:image/jpeg;base64,F${i}`)),
      img("shot", "image", ["data:image/png;base64,P", "https://example.com/x.png"]),
    ];
    const out = referenceImages(media);
    expect(out[0]).toBe("data:image/png;base64,P");
    expect(out).toHaveLength(8);
    expect(out.every((u) => u.startsWith("data:image/"))).toBe(true);
  });

  it("builds the same request op Claude Code's game_request sends", () => {
    const body = gameRequestBody({ request: "make God's Army look better", mode: "faithful", title: "God's Army" });
    expect(body).toMatchObject({ op: "request", text: "make God's Army look better", mode: "faithful", title: "God's Army", images: [] });
  });

  it("drops an unknown mode and refuses an empty request", () => {
    expect(gameRequestBody({ request: "a racing game", mode: "wild" }).mode).toBeUndefined();
    expect(() => gameRequestBody({ request: " " })).toThrow();
  });

  it("links to the project inside Game Studio", () => {
    expect(projectUrl("gods-army")).toBe("/apps/game-studio?section=projects&p=gods-army");
  });
});
