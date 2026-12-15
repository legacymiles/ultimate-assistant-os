import { describe, expect, it } from "vitest";

import { CHECK_SIDE, FIX_SIDE, MIN_SIDE, checkSize, hasWarnings, notesFor, parseRead, squareCrop } from "./photoCheck";
import { pcmToWav } from "./pcm";

const clean = {
  presents: "female" as const,
  faces: 1,
  smiling: false,
  mouthOpen: false,
  tightCrop: false,
  busyBackground: false,
  hands: false,
};

describe("reading the picture model's answer", () => {
  it("takes JSON, or JSON wrapped in words", () => {
    expect(parseRead(JSON.stringify(clean))).toEqual(clean);
    expect(parseRead(`Sure! ${JSON.stringify({ ...clean, smiling: true })} done`)?.smiling).toBe(true);
  });

  it("never turns a bad answer into a pass", () => {
    expect(parseRead("no idea")).toBeNull();
    expect(parseRead("{oops")).toBeNull();
    expect(parseRead({ presents: "robot" })?.presents).toBe("unsure");
  });
});

describe("what is said about a photo", () => {
  it("flags the smile that broke the owner's first face", () => {
    const notes = notesFor({ w: 1500, h: 1500 }, { ...clean, smiling: true });
    expect(notes[0].text).toMatch(/Smiling/);
    expect(notes[0].fix).toBe("new");
    expect(hasWarnings(notes)).toBe(true);
  });

  it("offers to fix a photo smaller than Anam's 1152", () => {
    const notes = notesFor({ w: 900, h: 900 }, clean);
    const size = notes.find((n) => n.id === "size");
    expect(size?.ok).toBe(false);
    expect(size?.fix).toBe("resize");
    expect(size?.text).toMatch(String(MIN_SIDE));
  });

  it("passes a good square photo with no warnings", () => {
    const notes = notesFor({ w: 1200, h: 1200 }, clean);
    expect(hasWarnings(notes)).toBe(false);
    expect(notes.every((n) => n.ok)).toBe(true);
  });

  it("says plainly when nothing could look at the smile", () => {
    const notes = notesFor({ w: 1200, h: 1200 }, null);
    expect(notes.some((n) => n.id === "unread" && !n.ok)).toBe(true);
    // ...and that line is not a warning with a button: the photo can still go.
    expect(hasWarnings(notes)).toBe(false);
  });

  it("puts problems before passes", () => {
    const notes = notesFor({ w: 2000, h: 2000 }, { ...clean, busyBackground: true });
    expect(notes[0].ok).toBe(false);
  });

  it("asks for one face", () => {
    expect(notesFor(null, { ...clean, faces: 2 })[0].text).toMatch(/2 faces/);
  });
});

describe("Fix it", () => {
  it("cuts a portrait from near the top, so the head keeps its forehead", () => {
    const c = squareCrop(1000, 1600);
    expect(c.side).toBe(1000);
    expect(c.sx).toBe(0);
    expect(c.sy).toBe(160);
    expect(c.out).toBe(FIX_SIDE);
    expect(c.enlarged).toBe(true);
  });

  it("never cuts past the bottom of the photo", () => {
    const c = squareCrop(1000, 1050);
    expect(c.sy + c.side).toBeLessThanOrEqual(1050);
  });

  it("centres a landscape", () => {
    expect(squareCrop(2000, 1200)).toMatchObject({ sx: 400, sy: 0, side: 1200, enlarged: false });
  });

  it("sends the picture model a small copy, never enlarged", () => {
    expect(checkSize(4000, 3000)).toEqual({ w: CHECK_SIDE, h: 384 });
    expect(checkSize(300, 200)).toEqual({ w: 300, h: 200 });
  });
});

describe("voice samples", () => {
  it("wraps Google's bare PCM in a playable WAV header", () => {
    const wav = pcmToWav(new Uint8Array([1, 2, 3, 4]), 24_000);
    const text = (a: number) => String.fromCharCode(...wav.slice(a, a + 4));
    const v = new DataView(wav.buffer);
    expect(wav.length).toBe(48);
    expect(text(0)).toBe("RIFF");
    expect(text(8)).toBe("WAVE");
    expect(v.getUint32(24, true)).toBe(24_000);
    expect(v.getUint32(40, true)).toBe(4);
  });
});
