import { describe, expect, it } from "vitest";
import { JARVIS_HOME, JARVIS_PLUGINS, homeFor } from "./nav";

describe("where a signed-in person lands when they ask for `/`", () => {
  const OWNERS = ["owner@example.com"];

  it("sends the owner to Jarvis Home and everybody else to the public home", () => {
    expect(homeFor("owner@example.com", OWNERS)).toBe("/apps/jarvis");
    expect(homeFor("OWNER@Example.com ", OWNERS)).toBe("/apps/jarvis");
    expect(homeFor("stranger@example.com", OWNERS)).toBe("/apps/friends-night-out");
  });

  it("never sends anybody back to `/`, which would be a loop", () => {
    // `/` sends a signed-in visitor away again, so naming it as a destination
    // would bounce them between the two forever.
    for (const email of ["owner@example.com", "stranger@example.com", undefined]) {
      expect(homeFor(email, OWNERS)).not.toBe("/");
    }
  });

  it("treats nobody as the owner when HUB_OWNER_EMAILS is unset", () => {
    expect(homeFor("owner@example.com", [])).toBe("/apps/friends-night-out");
  });
});

describe("the two destinations themselves", () => {
  it("are real paths, not the front page", () => {
    expect(JARVIS_HOME).toBe("/apps/jarvis");
    expect(JARVIS_PLUGINS.startsWith("/apps/jarvis")).toBe(true);
  });
});
