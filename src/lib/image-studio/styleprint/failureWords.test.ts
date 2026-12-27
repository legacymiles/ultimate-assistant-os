import { describe, expect, it } from "vitest";
import { failureLine, isPlainReason, wordsForStatus } from "./failureWords";

describe("failure words", () => {
  it("never answers a 5xx with a bare code", () => {
    for (const s of [500, 502, 503, 504, 524]) {
      const w = wordsForStatus(s);
      expect(w).toMatch(/try again/i);
      expect(w).not.toMatch(/\b5\d\d\b/);
    }
  });

  it("says a picture is too big, and what to do", () => {
    expect(wordsForStatus(413)).toMatch(/too big/);
  });

  it("keeps a sign-in problem apart from a server one", () => {
    expect(wordsForStatus(401)).toMatch(/sign/i);
  });

  it("says what is still safe, by what was being done", () => {
    expect(failureLine("The server ran out of room.", "read")).toMatch(/Nothing changed/);
    expect(failureLine("The server ran out of room.", "change")).toMatch(/exactly as it was/);
    expect(failureLine("It failed.", "save")).toMatch(/nothing is lost/);
  });

  it("falls back to a sentence when there is no reason at all", () => {
    expect(failureLine("", "read")).toMatch(/didn't go through/);
  });

  it("tells a sentence from a code or a page", () => {
    expect(isPlainReason("Add a reference picture first.")).toBe(true);
    expect(isPlainReason("503")).toBe(false);
    expect(isPlainReason("<!DOCTYPE html><html>")).toBe(false);
  });
});
