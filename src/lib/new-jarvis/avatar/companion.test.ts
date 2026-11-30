import { describe, expect, it } from "vitest";
import { companionLine } from "./companion";

const idle = { busy: false, handsFree: false, supported: true };

describe("companionLine", () => {
  it("says what he is doing", () => {
    expect(companionLine("speaking", idle)).toMatch(/tap him to stop/);
    expect(companionLine("hearing", idle)).toMatch(/Listening/);
    expect(companionLine("thinking", idle)).toMatch(/Working/);
    // A typed request: he is working even with the voice off.
    expect(companionLine("off", { ...idle, busy: true })).toMatch(/Working/);
  });
  it("otherwise says how to start, honestly", () => {
    expect(companionLine("off", idle)).toBe("Tap the mic and talk");
    expect(companionLine("waiting", { ...idle, handsFree: true })).toMatch(/Jarvis/);
    expect(companionLine("off", { ...idle, supported: false })).toMatch(/can't listen/);
  });
});
