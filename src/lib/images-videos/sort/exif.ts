// The few facts a photo or video carries about itself. Pure: bytes in.

export interface Exif {
  /** ISO time the shutter went, or null. */
  takenAt: string | null;
  /** A camera wrote this file (it names its maker or model). */
  camera: boolean;
}

/**
 * Finds the EXIF block by its marker rather than by walking the container, so
 * the same reader serves JPEG and HEIC (where the block sits among the image data).
 */
export function readExif(b: Uint8Array): Exif {
  for (let i = 0; i + 14 < b.length; i++) {
    if (b[i] !== 0x45 || b[i + 1] !== 0x78 || b[i + 2] !== 0x69 || b[i + 3] !== 0x66 || b[i + 4] || b[i + 5]) continue;
    const found = readTiff(b.subarray(i + 6));
    if (found) return found;
  }
  return { takenAt: null, camera: false };
}

function readTiff(t: Uint8Array): Exif | null {
  const little = t[0] === 0x49 && t[1] === 0x49;
  if (!little && !(t[0] === 0x4d && t[1] === 0x4d)) return null;
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const u16 = (o: number) => v.getUint16(o, little);
  const u32 = (o: number) => v.getUint32(o, little);
  const text = new Map<number, string>();
  let exifAt = 0;
  const readDir = (at: number) => {
    if (at < 8 || at + 2 > t.length) return;
    const n = u16(at);
    for (let k = 0; k < n; k++) {
      const e = at + 2 + k * 12;
      if (e + 12 > t.length) return;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      if (tag === 0x8769) exifAt = u32(e + 8);
      else if (type === 2 && count > 0 && count < 100) {
        const from = count <= 4 ? e + 8 : u32(e + 8);
        if (from + count <= t.length) text.set(tag, String.fromCharCode(...t.subarray(from, from + count)).replace(/\0+$/, "").trim());
      }
    }
  };
  try {
    readDir(u32(4));
    if (exifAt) readDir(exifAt);
  } catch {
    return null; // a cut-off block reads as no block
  }
  return {
    takenAt: exifDate(text.get(0x9003) ?? text.get(0x0132), text.get(0x9011)),
    camera: Boolean(text.get(0x010f) || text.get(0x0110)),
  };
}

/** "2026:12:25 09:30:00" (+ optional "-05:00") → ISO. No offset = this device's time. */
export function exifDate(raw: string | undefined, offset?: string): string | null {
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(raw ?? "");
  if (!m || m[1] === "0000") return null;
  const zone = /^[+-]\d\d:\d\d$/.test(offset ?? "") ? offset : "";
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${zone}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** When an MP4 / MOV was recorded, from its `mvhd` box. */
export function readMovieDate(b: Uint8Array): string | null {
  for (let i = 0; i + 16 < b.length; i++) {
    if (b[i] !== 0x6d || b[i + 1] !== 0x76 || b[i + 2] !== 0x68 || b[i + 3] !== 0x64) continue;
    const v = new DataView(b.buffer, b.byteOffset + i + 4, b.length - i - 4);
    const version = v.getUint8(0);
    if (version > 1) continue;
    const secs = version === 1 ? v.getUint32(4) * 2 ** 32 + v.getUint32(8) : v.getUint32(4);
    const ms = (secs - 2_082_844_800) * 1000; // MP4 counts from 1904
    return ms > 0 && ms < Date.now() + 86_400_000 ? new Date(ms).toISOString() : null;
  }
  return null;
}
