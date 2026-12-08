import { describe, expect, it } from "vitest";

import { fromBase64, toBase64, toPcm16 } from "./pcm";

describe("toPcm16", () => {
  it("downsamples by the ratio of the two rates", () => {
    const input = new Float32Array(48_000).fill(0);
    expect(new Int16Array(toPcm16(input, 48_000, 16_000)).length).toBe(16_000);
  });

  it("leaves length alone when the rates match", () => {
    expect(new Int16Array(toPcm16(new Float32Array(100), 16_000, 16_000)).length).toBe(100);
  });

  it("scales full-scale samples to the 16-bit ends", () => {
    const out = new Int16Array(toPcm16(new Float32Array([1, -1, 0]), 16_000, 16_000));
    expect(out[0]).toBe(32_767);
    expect(out[1]).toBe(-32_768);
    expect(out[2]).toBe(0);
  });

  // Without the clamp these wrap around to the OPPOSITE sign, which is a loud
  // click in the middle of a word rather than a slightly hot sample.
  it("clamps samples over full scale instead of wrapping them", () => {
    const out = new Int16Array(toPcm16(new Float32Array([2.5, -2.5]), 16_000, 16_000));
    expect(out[0]).toBe(32_767);
    expect(out[1]).toBe(-32_768);
  });

  it("is little-endian, which is what Google's mime claims", () => {
    const buf = toPcm16(new Float32Array([1]), 16_000, 16_000);
    const bytes = new Uint8Array(buf);
    // 32767 = 0x7FFF -> FF 7F little-endian.
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0x7f);
  });

  it("survives an empty buffer rather than throwing mid-sentence", () => {
    expect(new Int16Array(toPcm16(new Float32Array(0), 48_000, 16_000)).length).toBe(0);
  });
});

describe("base64 both ways", () => {
  it("round-trips bytes unchanged", () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 255, 42]);
    expect([...fromBase64(toBase64(bytes.buffer))]).toEqual([...bytes]);
  });

  // The reason toBase64 is chunked at all: spreading a whole buffer into
  // String.fromCharCode blows the argument limit. A second of speech is
  // already past it, so an unchunked version works in a quick test and fails
  // the moment anyone says a sentence.
  it("handles a buffer far past the argument limit", () => {
    const big = new Uint8Array(200_000);
    for (let i = 0; i < big.length; i++) big[i] = i % 256;
    const round = fromBase64(toBase64(big.buffer));
    expect(round.length).toBe(big.length);
    expect(round[0]).toBe(0);
    expect(round[199_999]).toBe(big[199_999]);
  });

  it("gives empty for empty", () => {
    expect(toBase64(new Uint8Array(0).buffer)).toBe("");
    expect(fromBase64("").length).toBe(0);
  });
});
