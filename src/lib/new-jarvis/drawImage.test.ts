import { describe, expect, it } from "vitest";

import type { ChatMedia } from "./chatMedia";
import { MAX_IMAGES, NO_DRAWER, countFor, planDraw, refsFrom, sayDrawn, sizeFor } from "./drawImage";

const PIC = "data:image/png;base64,AAAA";

function media(over: Partial<ChatMedia> = {}): ChatMedia {
  return { id: "1", kind: "image", name: "a.png", thumb: "data:image/png;base64,THUMB", parts: [], note: "", ...over };
}

describe("how big", () => {
  it("knows the frames by name", () => {
    expect(sizeFor("square")).toEqual({ width: 1024, height: 1024 });
    expect(sizeFor("portrait")).toEqual({ width: 768, height: 1024 });
    expect(sizeFor("landscape")).toEqual({ width: 1024, height: 768 });
    expect(sizeFor("wide")).toEqual({ width: 1024, height: 576 });
  });

  it("falls back to a square rather than throwing on a name a model invented", () => {
    expect(sizeFor("cinemascope")).toEqual({ width: 1024, height: 1024 });
    expect(sizeFor(undefined)).toEqual({ width: 1024, height: 1024 });
  });
});

describe("how many", () => {
  it("caps the count, so one slip cannot spend the day's Nano Banana quota", () => {
    expect(countFor(9)).toBe(MAX_IMAGES);
    expect(countFor(4)).toBe(4);
  });

  it("treats nonsense and nothing as one picture", () => {
    expect(countFor(undefined)).toBe(1);
    expect(countFor(0)).toBe(1);
    expect(countFor(-3)).toBe(1);
    expect(countFor("lots")).toBe(1);
    expect(countFor(2.4)).toBe(2);
  });
});

describe("planDraw", () => {
  it("reads one call", () => {
    expect(planDraw({ prompt: "  a red bicycle  ", count: 2, aspect: "portrait" })).toEqual({
      prompt: "a red bicycle",
      count: 2,
      width: 768,
      height: 1024,
    });
  });

  it("survives a call with nothing in it", () => {
    expect(planDraw({})).toEqual({ prompt: "", count: 1, width: 1024, height: 1024 });
  });
});

describe("references from the message", () => {
  it("uses the picture the owner attached, without being told to", async () => {
    expect(await refsFrom([media({ parts: [{ type: "image_url", image_url: { url: PIC } }] })])).toEqual([PIC]);
  });

  it("prefers the full-size picture over the composer's thumbnail", async () => {
    // The thumb is a preview. Drawing from it throws away the likeness that is
    // the whole reason a reference was attached.
    const refs = await refsFrom([media({ parts: [{ type: "image_url", image_url: { url: PIC } }] })]);
    expect(refs[0]).toBe(PIC);
    expect(refs[0]).not.toContain("THUMB");
  });

  it("ignores a video or a voice note — an image model cannot draw from either", async () => {
    const refs = await refsFrom([
      media({ kind: "video", parts: [{ type: "image_url", image_url: { url: PIC } }] }),
      media({ kind: "audio", parts: [] }),
    ]);
    expect(refs).toEqual([]);
  });

  it("stops at three, which is all the drawer takes", async () => {
    const five = Array.from({ length: 5 }, () => media({ parts: [{ type: "image_url", image_url: { url: PIC } }] }));
    expect(await refsFrom(five)).toHaveLength(3);
  });

  it("is empty when nothing was attached", async () => {
    expect(await refsFrom(undefined)).toEqual([]);
    expect(await refsFrom([])).toEqual([]);
  });

  it("drops an attachment it cannot turn into a picture", async () => {
    expect(await refsFrom([media({ thumb: "", parts: [] })])).toEqual([]);
  });
});

describe("what the owner is told", () => {
  it("never leaves a dead end without the way out of it", () => {
    expect(NO_DRAWER).toMatch(/flow-serve\.mjs/);
    expect(NO_DRAWER).toMatch(/WanGP/);
  });

  it("tells the model the picture is already on screen, so it does not paste a link", () => {
    const said = sayDrawn(1, "Nano Banana 3 (1K) via gflow");
    expect(said).toMatch(/ON SCREEN/);
    expect(said).toMatch(/Nano Banana 3/);
    expect(said).toMatch(/Do NOT paste a link/);
  });

  it("counts them, and carries a note when something stood in", () => {
    expect(sayDrawn(3, "Flux 2 Klein on your PC")).toMatch(/All 3 pictures are/);
    expect(sayDrawn(1, "Flux 2 Klein on your PC", "the photo went to Flux")).toMatch(/the photo went to Flux/);
  });
});
