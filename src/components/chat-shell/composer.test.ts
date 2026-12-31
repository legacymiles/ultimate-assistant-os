import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/fonts", () => ({ njChat: { variable: "font-nj-chat" } }));

import { fileMatchesAccept } from "./ChatComposer";

// ---------------------------------------------------------------------------
// The accept list is the thing that silently drops a file. The composer's
// first version filtered `image/*` whatever `accept` said, so the Jarvis pane
// — which takes clips as well — showed the owner nothing at all when they
// attached one. No error, no chip: the file was simply gone. That is why this
// is a pure function with its own test rather than a line inside the handler.
// ---------------------------------------------------------------------------

function f(name: string, type: string): File {
  return new File([new Uint8Array([1])], name, { type });
}

describe("fileMatchesAccept", () => {
  it("takes pictures for a picture-only chat, and nothing else", () => {
    expect(fileMatchesAccept(f("a.png", "image/png"), "image/*")).toBe(true);
    expect(fileMatchesAccept(f("a.mp4", "video/mp4"), "image/*")).toBe(false);
    expect(fileMatchesAccept(f("a.pdf", "application/pdf"), "image/*")).toBe(false);
  });

  it("takes a clip where the chat asked for clips too", () => {
    expect(fileMatchesAccept(f("a.mp4", "video/mp4"), "image/*,video/*")).toBe(true);
    expect(fileMatchesAccept(f("a.png", "image/png"), "image/*,video/*")).toBe(true);
    expect(fileMatchesAccept(f("a.mp3", "audio/mpeg"), "image/*,video/*")).toBe(false);
  });

  it("honours an exact type, not just the family", () => {
    expect(fileMatchesAccept(f("a.png", "image/png"), "image/png,image/jpeg")).toBe(true);
    expect(fileMatchesAccept(f("a.webp", "image/webp"), "image/png,image/jpeg")).toBe(false);
  });

  it("falls back to the extension, because some browsers send no type at all", () => {
    expect(fileMatchesAccept(f("track.wav", ""), "audio/*,.wav")).toBe(true);
    expect(fileMatchesAccept(f("track.wav", ""), "audio/*")).toBe(false);
  });

  it("takes everything when the chat says so", () => {
    expect(fileMatchesAccept(f("a.zip", "application/zip"), "*/*")).toBe(true);
  });

  it("ignores the spaces a hand-written accept list always has", () => {
    expect(fileMatchesAccept(f("a.mp4", "video/mp4"), "image/*, video/*, audio/*")).toBe(true);
  });
});
