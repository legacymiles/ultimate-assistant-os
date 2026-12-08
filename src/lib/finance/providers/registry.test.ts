import { describe, expect, it } from "vitest";
import { PROVIDERS, providerFor, providerStatuses } from "./registry";

describe("providerFor", () => {
  it("resolves every provider a connection can name", () => {
    expect(providerFor("plaid")?.id).toBe("plaid");
    expect(providerFor("simplefin")?.id).toBe("simplefin");
  });

  // The bug this guards: the sync loop used to test `provider !== "plaid"` and
  // walk past anything else, so a SimpleFIN connection looked linked in the UI
  // and never synced once. An unknown provider must be reportable, not silent.
  it("has no answer for a provider nobody wired up", () => {
    expect(providerFor("gocardless")).toBeNull();
    expect(providerFor("")).toBeNull();
    expect(providerFor("teller")).toBeNull();
  });

  it("keys every entry by the provider's own id", () => {
    for (const [key, provider] of Object.entries(PROVIDERS)) {
      expect(provider.id).toBe(key);
    }
  });
});

describe("providerStatuses", () => {
  it("reports each provider with a label and a reason it can or cannot run", () => {
    const statuses = providerStatuses();
    expect(statuses.map((s) => s.id).sort()).toEqual(["plaid", "simplefin"]);
    for (const s of statuses) {
      expect(s.label.length).toBeGreaterThan(0);
      // Unusable without a reason is the one combination the panel cannot show.
      if (!s.ok) expect(s.reason.length).toBeGreaterThan(0);
    }
  });
});
