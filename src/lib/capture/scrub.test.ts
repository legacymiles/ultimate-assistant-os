import { describe, expect, it } from "vitest";
import { hadSecrets, scrub, scrubTurns } from "./scrub";

describe("scrub — credentials never leave the machine", () => {
  const cases: [string, string][] = [
    ["DB_PASSWORD=hunter2 is set", "DB_PASSWORD"],
    ["my password: correct horse battery", "password"],
    ["use api_key = sk-abcdefghijklmnopqrstuvwx", "api_key"],
    ["token: ghp_abcdefghijklmnopqrstuvwxyz1234", "token"],
    ["Authorization: Bearer abcdefghijklmnopqrst", "Bearer"],
    ["card 4111 1111 1111 1111 on file", "card"],
    ["SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdef", "SERVICE_ROLE_KEY"],
  ];

  for (const [input, keep] of cases) {
    it(`removes the value in: ${input.slice(0, 40)}`, () => {
      const out = scrub(input);
      expect(out).toContain("[removed]");
      // The shape survives, so the model still knows a credential was named.
      expect(out.toLowerCase()).toContain(keep.toLowerCase().split("=")[0].slice(0, 6));
      expect(out).not.toContain("hunter2");
      expect(out).not.toContain("sk-abcdefghijklmnopqrstuvwx");
      expect(out).not.toContain("4111 1111 1111 1111");
    });
  }

  it("leaves ordinary facts completely alone", () => {
    const text = "i paid for a subscription on https://beta-bridge.simplefin.org/, $15 a year";
    expect(scrub(text)).toBe(text);
  });

  it("does not eat a date or a price", () => {
    const text = "renews 2027-12-08 and costs $15.00";
    expect(scrub(text)).toBe(text);
  });

  it("reports whether it had to remove anything", () => {
    expect(hadSecrets(["password: abc123xyz"])).toBe(true);
    expect(hadSecrets(["I cancelled Adobe"])).toBe(false);
  });

  it("scrubs every turn", () => {
    const out = scrubTurns(["fine", "pin: 4821"]);
    expect(out[0]).toBe("fine");
    expect(out[1]).toContain("[removed]");
  });
});
