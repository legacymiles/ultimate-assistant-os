import { describe, expect, it } from "vitest";
import { Md5, md5Blob, md5Bytes } from "./md5";

const enc = (s: string) => new TextEncoder().encode(s);

describe("md5 — matches the number Google Drive keeps", () => {
  it("gives the RFC 1321 answers", () => {
    expect(md5Bytes(enc(""))).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(md5Bytes(enc("abc"))).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(md5Bytes(enc("The quick brown fox jumps over the lazy dog"))).toBe("9e107d9d372bb6826bd81d3542a419d6");
    expect(md5Bytes(enc("1234567890".repeat(8)))).toBe("57edf4a22be3c955ac49da2e2107b67a");
  });

  it("is the same whole or fed in uneven pieces", () => {
    const data = new Uint8Array(1000).map((_, i) => (i * 31) & 0xff);
    const whole = md5Bytes(data);
    const h = new Md5();
    for (const [a, b] of [[0, 1], [1, 63], [63, 64], [64, 200], [200, 1000]]) h.update(data.subarray(a, b));
    expect(h.digest()).toBe(whole);
  });

  it("reads a blob in slices and gets the same answer", async () => {
    const data = new Uint8Array(10_000).map((_, i) => (i * 7) & 0xff);
    expect(await md5Blob(new Blob([data]), 999)).toBe(md5Bytes(data));
  });
});
