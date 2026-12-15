// ---------------------------------------------------------------------------
// Turning the browser's audio into Google's, and Google's back into bytes.
//
// Lifted out of useGeminiLive.ts on 2026-12-08, when the combo agent needed
// exactly the same three conversions. They were worth one copy rather than
// two: every one of them fails SILENTLY when it is wrong. A missed clamp is a
// click, a wrong rate is a chipmunk, a mis-chunked base64 is a RangeError on
// a long sentence and nothing at all on a short one. One copy, with tests.
// ---------------------------------------------------------------------------

/**
 * 16-bit little-endian PCM from the browser's float samples, downsampled.
 *
 * The browser's AudioContext runs at 48 kHz and Google wants 16 kHz, so this
 * also decimates. Nearest-sample, which is enough for speech going into a
 * recogniser and costs nothing.
 */
export function toPcm16(input: Float32Array, from: number, to: number): ArrayBuffer {
  const ratio = from / to;
  const out = new Int16Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const s = input[Math.floor(i * ratio)] ?? 0;
    // Clamp before scaling: a sample over 1 wraps to a loud click otherwise.
    const c = Math.max(-1, Math.min(1, s));
    out[i] = c < 0 ? c * 0x8000 : c * 0x7fff;
  }
  return out.buffer;
}

/**
 * base64 for a buffer of any length.
 *
 * Chunked at 0x8000 because `String.fromCharCode(...bytes)` on a whole buffer
 * blows the argument limit — which only shows up once somebody talks for more
 * than a second, so it is not the kind of bug a quick try finds.
 */
/**
 * Raw mono 16-bit PCM wrapped in a 44-byte WAV header, so an <audio> element
 * can play it. Google's speech comes back as bare `audio/L16;rate=24000`
 * samples, which no browser plays on its own.
 */
export function pcmToWav(pcm: Uint8Array, rate: number): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const tag = (at: number, s: string) => {
    for (let i = 0; i < 4; i++) out[at + i] = s.charCodeAt(i);
  };
  tag(0, "RIFF");
  v.setUint32(4, 36 + pcm.length, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); // bytes a second
  v.setUint16(32, 2, true); // bytes a frame
  v.setUint16(34, 16, true); // bits a sample
  tag(36, "data");
  v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/** Bytes back from base64 — how Google's audio and video arrive. */
export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
