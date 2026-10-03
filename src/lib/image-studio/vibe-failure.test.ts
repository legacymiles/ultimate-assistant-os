import { describe, expect, it } from "vitest";
import { keepRetry, kindFromError, speakFailure } from "./vibe-failure";

describe("kindFromError", () => {
  it("reads the kind the provider named", () => {
    expect(kindFromError('429: {"error":{"message":"busy","kind":"rate-limit"}}')).toBe("rate-limit");
  });

  it("is not fooled by the router's own word for a multi-model failure", () => {
    // This is the string that made a rate limit read as a content refusal.
    const real = '429: {"error":{"message":"All 3 models the router tried refused.","kind":"rate-limit"}}';
    expect(kindFromError(real)).toBe("rate-limit");
  });

  it("falls back to the status when the body was truncated past the kind", () => {
    const truncated = `402: {"error":{"message":"${"x".repeat(400)}`;
    expect(kindFromError(truncated)).toBe("no-credit");
  });

  it("maps each status chat() can throw", () => {
    expect(kindFromError("401: nope")).toBe("credit-or-key");
    expect(kindFromError("403: nope")).toBe("credit-or-key");
    expect(kindFromError("413: too big")).toBe("too-big");
    expect(kindFromError("500: down")).toBe("provider-down");
    expect(kindFromError("503: down")).toBe("provider-down");
  });

  it("calls anything it cannot place unknown", () => {
    expect(kindFromError("400: bad request")).toBe("unknown");
    expect(kindFromError("the model returned an empty answer")).toBe("unknown");
    expect(kindFromError("")).toBe("unknown");
  });
});

describe("speakFailure", () => {
  it("names an empty balance as an empty balance, not as a refusal", () => {
    expect(speakFailure("no-credit")).toContain("out of credit");
    expect(speakFailure("no-credit")).not.toMatch(/refus|wouldn't read/i);
  });

  it("tells the owner to look at the key when the key was rejected", () => {
    expect(speakFailure("credit-or-key")).toContain("key");
  });

  it("has a generic line for a kind it does not know", () => {
    expect(speakFailure("unknown")).toBe("The model didn't answer. Try again in a moment.");
    expect(speakFailure("something-new")).toBe("The model didn't answer. Try again in a moment.");
  });
});

describe("keepRetry", () => {
  const p = (...fields: string[]) => ({ problems: fields.map((field) => ({ field, message: field })) });

  it("always takes a retry over a hard failure", () => {
    expect(keepRetry("didn't return all three rungs", p("ladder.vibe"))).toBe(true);
  });

  it("takes a retry that fixed the problem", () => {
    expect(keepRetry(p("ladder.vibe"), p())).toBe(true);
  });

  it("takes a retry that is no worse", () => {
    expect(keepRetry(p("ladder.vibe"), p("match.vibeId"))).toBe(true);
  });

  it("keeps the first read when the retry came back worse", () => {
    expect(keepRetry(p("ladder.vibe"), p("ladder.vibe", "match.vibeId"))).toBe(false);
  });

  it("keeps a clean first read against a retry that broke something", () => {
    expect(keepRetry(p(), p("match.vibeId"))).toBe(false);
  });
});
