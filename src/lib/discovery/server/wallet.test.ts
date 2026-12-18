import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cleanMemberNumber,
  hintOf,
  looksLikePaymentCard,
  open,
  rejectSecrets,
  seal,
  walletConfigured,
} from "./wallet";

const KEY = "a-test-wallet-key-long-enough";

describe("walletConfigured", () => {
  const original = process.env.DISCOVERY_WALLET_KEY;
  afterEach(() => {
    if (original === undefined) delete process.env.DISCOVERY_WALLET_KEY;
    else process.env.DISCOVERY_WALLET_KEY = original;
  });

  it("is false with no key, and false with a short one", () => {
    delete process.env.DISCOVERY_WALLET_KEY;
    expect(walletConfigured()).toBe(false);
    process.env.DISCOVERY_WALLET_KEY = "short";
    expect(walletConfigured()).toBe(false);
  });

  it("is true with a long enough key", () => {
    process.env.DISCOVERY_WALLET_KEY = KEY;
    expect(walletConfigured()).toBe(true);
  });
});

describe("seal and open", () => {
  const original = process.env.DISCOVERY_WALLET_KEY;
  beforeEach(() => {
    process.env.DISCOVERY_WALLET_KEY = KEY;
  });
  afterEach(() => {
    if (original === undefined) delete process.env.DISCOVERY_WALLET_KEY;
    else process.env.DISCOVERY_WALLET_KEY = original;
  });

  it("round-trips a membership number", () => {
    const sealed = seal("7012345678901");
    expect(open(sealed)).toBe("7012345678901");
  });

  it("never stores the plaintext in the sealed object", () => {
    const sealed = seal("7012345678901");
    expect(JSON.stringify(sealed)).not.toContain("7012345678901");
  });

  it("produces different ciphertext for the same number twice", () => {
    // Per-record salt and IV: two members with the same card must not be
    // matchable against each other in the database.
    const a = seal("7012345678901");
    const b = seal("7012345678901");
    expect(a.data).not.toBe(b.data);
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
  });

  it("returns null for a tampered payload rather than throwing", () => {
    const sealed = seal("7012345678901");
    const tampered = { ...sealed, data: Buffer.from("not the data").toString("base64") };
    expect(open(tampered)).toBeNull();
  });

  it("returns null when the key has changed", () => {
    const sealed = seal("7012345678901");
    process.env.DISCOVERY_WALLET_KEY = "a-completely-different-key-here";
    expect(open(sealed)).toBeNull();
  });

  it("returns null for junk instead of crashing the wallet", () => {
    expect(open(null)).toBeNull();
    expect(open({})).toBeNull();
    expect(open("nope")).toBeNull();
    expect(open({ v: 2, salt: "a", iv: "b", tag: "c", data: "d" })).toBeNull();
  });

  it("refuses to seal at all without a key", () => {
    delete process.env.DISCOVERY_WALLET_KEY;
    expect(() => seal("7012345678901")).toThrow();
  });
});

describe("hintOf", () => {
  it("keeps only the last four", () => {
    expect(hintOf("7012 3456 7890 1")).toBe("••8901");
  });

  it("is empty for something too short to hint at", () => {
    expect(hintOf("12")).toBe("");
  });
});

describe("rejectSecrets", () => {
  it("refuses a password field by name, loudly", () => {
    const why = rejectSecrets({ label: "Sheetz", password: "hunter2" });
    expect(why).toMatch(/never stores a password/i);
  });

  it("catches the variants too", () => {
    expect(rejectSecrets({ pwd: "x" })).not.toBeNull();
    expect(rejectSecrets({ PIN: "1234" })).not.toBeNull();
    expect(rejectSecrets({ cvv: "123" })).not.toBeNull();
    expect(rejectSecrets({ ssn: "x" })).not.toBeNull();
    expect(rejectSecrets({ cardNumber: "x" })).not.toBeNull();
  });

  it("allows the fields the wallet is actually for", () => {
    expect(rejectSecrets({ label: "Sheetz", memberNumber: "70123", points: 420 })).toBeNull();
  });
});

describe("cleanMemberNumber", () => {
  it("keeps digits, letters and dashes only", () => {
    expect(cleanMemberNumber("7012-3456 ABC!@#")).toBe("7012-3456ABC");
  });

  it("caps the length", () => {
    expect(cleanMemberNumber("9".repeat(200)).length).toBe(64);
  });
});

describe("looksLikePaymentCard", () => {
  it("spots a bank card so the wallet can refuse it", () => {
    // A standard Visa test number.
    expect(looksLikePaymentCard("4111111111111111")).toBe(true);
  });

  it("does not flag a loyalty number", () => {
    expect(looksLikePaymentCard("7012345678901")).toBe(false);
    expect(looksLikePaymentCard("ABC123")).toBe(false);
    expect(looksLikePaymentCard("12345")).toBe(false);
  });
});
