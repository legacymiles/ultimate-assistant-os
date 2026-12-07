import { describe, expect, it } from "vitest";

import {
  AVATAR_MODEL,
  CLIENT_LLM,
  FREE_PLAN,
  MAX_SESSIONS,
  TOKEN_SECONDS,
  blockerText,
  firstChoice,
  planLine,
  tokenRequest,
} from "./anam";

describe("the free plan", () => {
  // This is the whole reason the rented GPU went: a pod charges for every
  // minute it is on, this charges nothing past the free minutes.
  it("cannot charge the owner", () => {
    expect(FREE_PLAN.overagePerMinute).toBe(0);
  });

  it("says so on the page, in plain words", () => {
    const line = planLine();
    expect(line).toContain("30 minutes a month");
    expect(line).toContain("never charges you");
  });
});

describe("what the hub asks Anam for", () => {
  const base = { avatarId: "av-1", voiceId: "vo-1", systemPrompt: "You are Alex." };

  it("keeps the thinking here, and only the speaking there", () => {
    expect(tokenRequest(base).personaConfig.llmId).toBe(CLIENT_LLM);
  });

  it("carries the avatar, the voice and the words he was given", () => {
    const r = tokenRequest(base);
    expect(r.personaConfig.avatarId).toBe("av-1");
    expect(r.personaConfig.voiceId).toBe("vo-1");
    expect(r.personaConfig.systemPrompt).toBe("You are Alex.");
    expect(r.personaConfig.avatarModel).toBe(AVATAR_MODEL);
    expect(r.maxSessions).toBe(MAX_SESSIONS);
    expect(r.expiresInSeconds).toBe(TOKEN_SECONDS);
  });

  it("does not open with a greeting nobody asked for", () => {
    expect(tokenRequest(base).personaConfig.skipGreeting).toBe(true);
  });

  // The belt the rented pod never had: Anam ends the session on its own side,
  // so a crashed page or a killed tab cannot leave one running.
  it("caps the session on Anam's side, never above the free plan", () => {
    expect(tokenRequest(base).personaConfig.maxSessionLengthSeconds).toBe(FREE_PLAN.maxConversationSeconds);
    expect(tokenRequest({ ...base, maxSessionSeconds: 9999 }).personaConfig.maxSessionLengthSeconds).toBe(
      FREE_PLAN.maxConversationSeconds,
    );
    expect(tokenRequest({ ...base, maxSessionSeconds: 60 }).personaConfig.maxSessionLengthSeconds).toBe(60);
    // Never zero or negative, however it is asked for.
    expect(tokenRequest({ ...base, maxSessionSeconds: 0 }).personaConfig.maxSessionLengthSeconds).toBe(30);
    expect(tokenRequest({ ...base, maxSessionSeconds: -5 }).personaConfig.maxSessionLengthSeconds).toBe(30);
  });

  it("falls back to his name when none is given", () => {
    expect(tokenRequest(base).personaConfig.name).toBe("Alex");
    expect(tokenRequest({ ...base, name: "   " }).personaConfig.name).toBe("Alex");
    expect(tokenRequest({ ...base, name: "Sam" }).personaConfig.name).toBe("Sam");
  });
});

describe("reading a gallery", () => {
  // An API key on its own should be enough to get him talking, so the galleries
  // are read for a first choice - and Anam may wrap them either way.
  it("takes the first entry from a bare list or a wrapped one", () => {
    expect(firstChoice([{ id: "a", name: "Cara" }])).toEqual({ id: "a", name: "Cara" });
    expect(firstChoice({ data: [{ id: "b", name: "Leo" }] })).toEqual({ id: "b", name: "Leo" });
  });

  it("uses displayName, then the id, when there is no name", () => {
    expect(firstChoice([{ id: "c", displayName: "Rae" }])).toEqual({ id: "c", name: "Rae" });
    expect(firstChoice([{ id: "d" }])).toEqual({ id: "d", name: "d" });
  });

  it("skips entries with no id rather than returning a broken one", () => {
    expect(firstChoice([{ name: "no id" }, { id: "e", name: "good" }])).toEqual({ id: "e", name: "good" });
  });

  it("says nothing rather than throwing on anything else", () => {
    for (const bad of [null, undefined, 7, "x", {}, [], { data: "no" }, [null]]) {
      expect(firstChoice(bad)).toBeNull();
    }
  });
});

describe("what is in the way", () => {
  it("tells the owner what to do, not what failed", () => {
    expect(blockerText("no-key")).toContain("Anam API key");
    expect(blockerText("no-key")).toContain("free");
    expect(blockerText("no-avatar")).toContain("Anam Lab");
    // A face with no voice is a refusal Anam makes at the moment of starting;
    // naming it here is what stops it arriving as "couldn't start a session".
    expect(blockerText("no-voice")).toContain("no voice");
    expect(blockerText(null)).toBe("");
  });
});
