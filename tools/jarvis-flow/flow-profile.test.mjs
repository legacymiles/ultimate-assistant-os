import { describe, expect, it } from "vitest";

import { readSession } from "./flow-profile.mjs";

// Both states were measured against the live site on 2026-12-18 with a real
// profile: signed out redirects to /about, signed in stays on / and renders
// "Hi <name>! What should we create?".
//
// These tests exist because the sign-in check was wrong TWICE, and was
// confident both times — once reporting "signed in: yes" on an empty profile,
// once reporting "Waiting" for as long as it was allowed to while the owner was
// already signed in. Both were selector guesses. The rule is a URL rule now,
// and a URL rule can be pinned down here.
describe("readSession", () => {
  it("reads the signed-in app as in", () => {
    expect(readSession("https://flow.google.com/")).toBe("in");
    expect(readSession("https://flow.google.com")).toBe("in");
    expect(readSession("https://flow.google.com/?hl=en")).toBe("in");
    expect(readSession("https://flow.google.com/project/abc123")).toBe("in");
    expect(readSession("https://flow.google.com/tools")).toBe("in");
  });

  it("reads the signed-out marketing page as out", () => {
    // The whole point: /about is served only to a visitor Flow does not know.
    expect(readSession("https://flow.google.com/about")).toBe("out");
    expect(readSession("https://flow.google.com/about#models")).toBe("out");
  });

  it("reads a Google login page as out", () => {
    expect(readSession("https://accounts.google.com/ServiceLogin?passive=1209600")).toBe("out");
    expect(readSession("https://accounts.google.com/v3/signin/identifier")).toBe("out");
  });

  it("does not mistake an unrelated page for either", () => {
    // "unknown" matters: it is what stops a URL nobody anticipated being
    // reported as signed out and sending the owner to sign in again.
    expect(readSession("https://example.com/")).toBe("unknown");
    expect(readSession("about:blank")).toBe("unknown");
    expect(readSession("")).toBe("unknown");
  });

  it("is not fooled by a lookalike host", () => {
    expect(readSession("https://flow.google.com.evil.test/")).toBe("unknown");
    expect(readSession("https://notflow.google.com/")).toBe("unknown");
  });
});
