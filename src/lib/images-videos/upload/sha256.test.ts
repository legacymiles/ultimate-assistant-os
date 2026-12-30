import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashBlob, Sha256 } from "./sha256";

const real = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

describe("incremental SHA-256", () => {
  it("matches node's at every padding edge and across odd-sized pieces", async () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100_003]) {
      const data = new Uint8Array(randomBytes(n)), sha = new Sha256();
      for (let at = 0, step = 1; at < n; at += step, step = (step * 7) % 131 || 1) sha.update(data.subarray(at, at + step));
      expect(sha.hex(), `${n} bytes`).toBe(real(data));
    }
    const big = new Uint8Array(randomBytes(9 * 1024 * 1024 + 7));
    expect(await hashBlob(new Blob([big]))).toBe(real(big));
  });
});
