import { describe, expect, it } from "vitest";
import { songFor } from "./songKeep";

describe("finding a project's song again", () => {
  const kept = [{ name: "b.mp3", sec: 80.2 }, { name: "a.mp3", sec: 80 }, { name: "a-long.mp3", sec: 200 }];
  it("takes the one with the same name first, then the same length", () => {
    expect(songFor(kept, { name: "a.mp3", sec: 80 })?.name).toBe("a.mp3");
    expect(songFor(kept, { sec: 80 })?.name).toBe("b.mp3");
  });
  it("never offers a song of another length", () => {
    expect(songFor(kept, { name: "a.mp3", sec: 140 })).toBeUndefined();
  });
});
