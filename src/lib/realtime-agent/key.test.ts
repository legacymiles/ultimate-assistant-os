import { describe, expect, it } from "vitest";

import { checkKey, cleanKey, keyLine, keyTail } from "./key";

const GOOD = "sk-anam-0123456789abcdef0123456789abcdef";

describe("cleanKey", () => {
  it("takes a plain paste as it is", () => {
    expect(cleanKey(GOOD)).toBe(GOOD);
  });

  it("trims the whitespace a dashboard copy brings with it", () => {
    expect(cleanKey(`  ${GOOD}\n`)).toBe(GOOD);
  });

  // People paste the line they were looking at, not the value inside it. Each
  // of these is a real shape of that mistake, and each one is a key.
  it("reads a whole env line", () => {
    expect(cleanKey(`ANAM_API_KEY=${GOOD}`)).toBe(GOOD);
    expect(cleanKey(`export ANAM_API_KEY="${GOOD}"`)).toBe(GOOD);
    expect(cleanKey(`anam_api_key: ${GOOD}`)).toBe(GOOD);
  });

  it("strips the smart quotes a notes app adds", () => {
    expect(cleanKey(`“${GOOD}”`)).toBe(GOOD);
  });

  it("is safe on nothing at all", () => {
    expect(cleanKey("")).toBe("");
    expect(cleanKey(undefined as unknown as string)).toBe("");
  });
});

describe("checkKey", () => {
  it("accepts a key", () => {
    expect(checkKey(GOOD)).toBeNull();
    expect(checkKey(`ANAM_API_KEY=${GOOD}`)).toBeNull();
  });

  it("asks for something when nothing was pasted", () => {
    expect(checkKey("   ")).toContain("Paste the key");
  });

  // The commonest wrong paste: the page the key is on, instead of the key.
  it("names the mistake when a URL was pasted", () => {
    expect(checkKey("https://lab.anam.ai/api-keys")).toContain("web address");
  });

  it("refuses a key with a space inside it", () => {
    expect(checkKey("abcd efgh ijkl mnop qrst uvwx")).toContain("no spaces");
  });

  it("refuses something far too short", () => {
    expect(checkKey("sk-anam-123")).toContain("too short");
  });

  it("refuses a whole file", () => {
    expect(checkKey("x".repeat(500))).toContain("more than one thing");
  });
});

describe("keyTail", () => {
  it("is the last four characters and nothing else", () => {
    expect(keyTail(GOOD)).toBe("cdef");
  });

  // A short string is all tail, which would be the key itself. Say nothing.
  it("says nothing rather than most of a short key", () => {
    expect(keyTail("abcd")).toBe("");
    expect(keyTail("")).toBe("");
  });
});

describe("keyLine", () => {
  it("says there is nothing to do when the host has the key", () => {
    expect(keyLine("env", "")).toContain("nothing to paste");
  });

  it("names which key is saved", () => {
    expect(keyLine("saved", "cdef")).toContain("cdef");
  });

  it("says there is none when there is none", () => {
    expect(keyLine(null, "")).toBe("No key yet.");
  });
});
