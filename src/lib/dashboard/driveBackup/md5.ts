// ---------------------------------------------------------------------------
// MD5, the same fingerprint Google Drive keeps for every file it stores
// (`md5Checksum`). Hashing the bytes HERE, before an upload, is what lets a
// backup see that a photo is already sitting in another Google account and
// leave it alone, instead of paying for it twice.
//
// MD5 is used only to match Drive's own number. It is not a security check:
// nothing here trusts it to prove a file is safe or unaltered.
//
// Incremental, so a long video is read in slices rather than loaded whole.
// Pure TypeScript (WebCrypto has no MD5).
// ---------------------------------------------------------------------------

const S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11,
  16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

export class Md5 {
  private h = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]);
  private buf = new Uint8Array(64);
  private bufLen = 0;
  private total = 0;
  private w = new Uint32Array(16);

  update(data: Uint8Array): this {
    let i = 0;
    this.total += data.length;
    if (this.bufLen) {
      const take = Math.min(64 - this.bufLen, data.length);
      this.buf.set(data.subarray(0, take), this.bufLen);
      this.bufLen += take;
      i = take;
      if (this.bufLen === 64) {
        this.block(this.buf, 0);
        this.bufLen = 0;
      }
    }
    for (; i + 64 <= data.length; i += 64) this.block(data, i);
    if (i < data.length) {
      this.buf.set(data.subarray(i), 0);
      this.bufLen = data.length - i;
    }
    return this;
  }

  /** Lower-case hex, exactly as Drive prints `md5Checksum`. */
  digest(): string {
    const bits = this.total * 8;
    const pad = new Uint8Array(((this.bufLen < 56 ? 56 : 120) - this.bufLen) + 8);
    pad[0] = 0x80;
    const lo = bits >>> 0;
    const hi = Math.floor(bits / 2 ** 32) >>> 0;
    const n = pad.length;
    for (let b = 0; b < 4; b++) {
      pad[n - 8 + b] = (lo >>> (8 * b)) & 0xff;
      pad[n - 4 + b] = (hi >>> (8 * b)) & 0xff;
    }
    const total = this.total;
    this.update(pad);
    this.total = total;
    let out = "";
    for (const v of this.h) for (let b = 0; b < 4; b++) out += ((v >>> (8 * b)) & 0xff).toString(16).padStart(2, "0");
    return out;
  }

  private block(d: Uint8Array, o: number) {
    const w = this.w;
    for (let j = 0; j < 16; j++) w[j] = d[o + j * 4] | (d[o + j * 4 + 1] << 8) | (d[o + j * 4 + 2] << 16) | (d[o + j * 4 + 3] << 24);
    let [a, b, c, e] = this.h;
    for (let j = 0; j < 64; j++) {
      let f: number;
      let g: number;
      if (j < 16) {
        f = (b & c) | (~b & e);
        g = j;
      } else if (j < 32) {
        f = (e & b) | (~e & c);
        g = (5 * j + 1) % 16;
      } else if (j < 48) {
        f = b ^ c ^ e;
        g = (3 * j + 5) % 16;
      } else {
        f = c ^ (b | ~e);
        g = (7 * j) % 16;
      }
      const t = e;
      e = c;
      c = b;
      const x = (a + f + K[j] + w[g]) >>> 0;
      b = (b + ((x << S[j]) | (x >>> (32 - S[j])))) >>> 0;
      a = t;
    }
    this.h[0] = (this.h[0] + a) >>> 0;
    this.h[1] = (this.h[1] + b) >>> 0;
    this.h[2] = (this.h[2] + c) >>> 0;
    this.h[3] = (this.h[3] + e) >>> 0;
  }
}

export function md5Bytes(data: Uint8Array): string {
  return new Md5().update(data).digest();
}

/** A blob's MD5, read 4 MB at a time so a long video never sits in memory twice. */
export async function md5Blob(blob: Blob, slice = 4 * 1024 * 1024): Promise<string> {
  const h = new Md5();
  for (let at = 0; at < blob.size; at += slice) h.update(new Uint8Array(await blob.slice(at, at + slice).arrayBuffer()));
  return h.digest();
}
