// Built from what is actually on the owner's laptop on 24 Dec 2026, so a change
// that breaks the real page breaks a test rather than only the page.
import { describe, expect, it } from "vitest";
import { families, type Scan } from "./inventory";
import { arcs, duplicates, foldTail, ringPath, share, storageView, type MediaScan, type Unpainted } from "./storage";

function file(over: Partial<Scan["files"][number]> = {}) {
  return {
    name: "x.safetensors",
    rel: "x.safetensors",
    path: "C:\\pinokio\\api\\wan\\app\\ckpts\\x.safetensors",
    bytes: 1024 ** 3,
    at: "2026-12-01T00:00:00.000Z",
    root: "wan:ckpts",
    app: "wan",
    ...over,
  };
}

function scanOf(files: Scan["files"]): Scan {
  return { scannedAt: "2026-12-24T12:00:00.000Z", machine: "HONEYSUITES", roots: [], files, apps: ["wan"] };
}

const REAL: Scan = scanOf([
  file({ name: "minimax_h3_t2v_int8.safetensors", rel: "minimax_h3/minimax_h3_t2v_int8.safetensors", bytes: 21 * 1024 ** 3 }),
  file({ name: "flux-2-klein-4b_quanto_bf16_int8.safetensors", rel: "flux-2-klein-4b_quanto_bf16_int8.safetensors", bytes: 4.4 * 1024 ** 3 }),
  file({ name: "wav2lip.pth", rel: "models/wav2lip.pth", bytes: 205 * 1024 ** 2, root: "livetalking", app: "livetalking" }),
  file({
    name: "model.q8.gguf",
    rel: "models--gradium--phonon-31m-en/snapshots/0a16/model.q8.gguf",
    path: "C:\\Users\\honey\\.cache\\huggingface\\hub\\models--gradium--phonon-31m-en\\snapshots\\0a16\\model.q8.gguf",
    bytes: 62 * 1024 ** 2,
    root: "huggingface",
    app: "huggingface",
  }),
  file({
    name: "model.q8.gguf",
    rel: "models--gradium--phonon-31m-en/snapshots/8f7a/model.q8.gguf",
    path: "C:\\Users\\honey\\.cache\\huggingface\\hub\\models--gradium--phonon-31m-en\\snapshots\\8f7a\\model.q8.gguf",
    bytes: 62 * 1024 ** 2,
    root: "huggingface",
    app: "huggingface",
  }),
  file({ name: "campplus_cn_common.bin", rel: "seedvc/campplus_cn_common.bin", bytes: 27 * 1024 ** 2, root: "wan:postprocessing" }),
]);

const MEDIA: MediaScan = {
  at: "2026-12-24T12:00:00.000Z",
  machine: "HONEYSUITES",
  places: [
    {
      id: "renders",
      label: "Renders from WanGP",
      what: "Every image and clip your own card has made.",
      path: "C:\\pinokio\\api\\wan\\app\\outputs",
      files: 629,
      bytes: Math.round(1.84 * 1024 ** 3),
      newestAt: "2026-12-23T19:00:00.000Z",
      kinds: { video: Math.round(1.7 * 1024 ** 3), image: Math.round(0.14 * 1024 ** 3), audio: 10 * 1024 ** 2, shape: 0 },
    },
    {
      id: "songs",
      label: "Music video workspaces",
      what: "Song folders: stems, scenes, clips and final cuts.",
      path: "C:\\dev\\music-video-studio",
      files: 149,
      bytes: Math.round(0.57 * 1024 ** 3),
      newestAt: "2026-12-20T19:00:00.000Z",
      kinds: { video: Math.round(0.19 * 1024 ** 3), image: Math.round(0.11 * 1024 ** 3), audio: Math.round(0.27 * 1024 ** 3), shape: 0 },
    },
  ],
};

describe("the voice lane the owner asked for", () => {
  const all = families(REAL);
  const of = (name: string) => all.find((f) => f.name === name);

  it("names the live-talking model", () => {
    expect(of("Wav2Lip")?.kind).toBe("voice");
    expect(of("Wav2Lip")?.what).toContain("Live talking");
  });

  it("names the text-to-speech model", () => {
    expect(of("Phonon")?.kind).toBe("voice");
    expect(of("Phonon")?.what).toContain("Text to speech");
  });

  it("names the speech-to-speech model, which is a .bin and was invisible before", () => {
    expect(of("Seed-VC")?.kind).toBe("voice");
    expect(of("Seed-VC")?.what).toContain("Speech to speech");
  });

  it("does not quietly file a voice model under the video engine", () => {
    expect(of("MiniMax H3")?.files).toHaveLength(1);
  });
});

describe("storageView", () => {
  const view = storageView(families(REAL), MEDIA);

  it("counts both halves of the disk, models and things made", () => {
    expect(view.mediaBytes).toBe(MEDIA.places[0].bytes + MEDIA.places[1].bytes);
    expect(view.modelBytes).toBeGreaterThan(view.mediaBytes);
    expect(view.total).toBe(view.modelBytes + view.mediaBytes);
  });

  it("adds up to exactly one circle", () => {
    const sum = view.slices.reduce((s, x) => s + x.share, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it("puts the biggest slice first and gives it the first hue", () => {
    expect(view.slices[0].label).toBe("Video");
    expect(view.slices[0].color).toBe("#338ced");
  });

  it("groups models by what they are for, not one slice per checkpoint", () => {
    const voice = view.slices.find((s) => s.id === "kind:voice");
    expect(voice?.parts.map((p) => p.label).sort()).toEqual(["Phonon", "Seed-VC", "Wav2Lip"]);
  });

  it("empties to nothing rather than throwing when the PC is off", () => {
    const empty = storageView([], null);
    expect(empty.slices).toEqual([]);
    expect(empty.total).toBe(0);
    expect(empty.mediaFiles).toBe(0);
  });

  it("drops a model from the chart as soon as it leaves the disk", () => {
    const before = storageView(families(REAL), MEDIA);
    const after = storageView(
      families(scanOf(REAL.files.filter((f) => !f.rel.includes("wav2lip")))),
      MEDIA,
    );
    expect(before.slices.find((s) => s.id === "kind:voice")?.parts.some((p) => p.label === "Wav2Lip")).toBe(true);
    expect(after.slices.find((s) => s.id === "kind:voice")?.parts.some((p) => p.label === "Wav2Lip")).toBe(false);
    expect(after.total).toBeLessThan(before.total);
  });

  it("never shows more hues than a person can tell apart", () => {
    // Twelve unrecognised models are still only "Tools" — they are grouped by
    // what they are FOR, which is the whole reason the chart stays readable.
    const many = Array.from({ length: 12 }, (_, i) =>
      file({ name: `m${i}.safetensors`, rel: `thing${i}/m${i}.safetensors`, bytes: (20 - i) * 1024 ** 2 }),
    );
    const view2 = storageView(families(scanOf(many)), null);
    expect(view2.slices).toHaveLength(1);
    expect(view2.slices[0].label).toBe("Tools");
    expect(view2.slices[0].parts).toHaveLength(12);
  });
});

describe("the ring itself", () => {
  it("draws one whole slice as a real ring, not an empty path", () => {
    const solo = storageView(families(scanOf([file({ rel: "flux/one.safetensors" })])), null);
    const [arc] = arcs(solo.slices, 100, 34);
    expect(arc.d).toContain("A 100 100");
    expect(arc.d).toContain("A 66 66");
    expect(arc.d.length).toBeGreaterThan(40);
  });

  it("starts at twelve o'clock and runs clockwise", () => {
    const view = storageView(families(REAL), MEDIA);
    const [first] = arcs(view.slices, 100, 34);
    // Not exactly 0,-100: half the gap between neighbours sits at the top.
    const [, x, y] = first.d.match(/^M (-?[\d.]+) (-?[\d.]+)/) ?? [];
    expect(Number(x)).toBeGreaterThanOrEqual(0);
    expect(Number(x)).toBeLessThan(2);
    expect(Number(y)).toBeLessThan(-99.9);
    expect(first.mid.x).toBeGreaterThan(0);
  });

  it("leaves a gap between neighbours without eating a thin slice", () => {
    const thin = ringPath(0, 0.4, 100, 66);
    expect(thin).toContain("M");
    const wide = arcs(
      [
        { id: "a", label: "a", what: "", bytes: 1, share: 0.999, color: "#1", group: "model", parts: [] },
        { id: "b", label: "b", what: "", bytes: 1, share: 0.001, color: "#2", group: "model", parts: [] },
      ],
      100,
      34,
    );
    expect(wide).toHaveLength(2);
    expect(wide[1].d).toContain("M");
  });
});

describe("foldTail", () => {
  const of = (id: string, bytes: number): Unpainted => ({ id, label: id, what: "", bytes, group: "model", parts: [] });

  it("leaves a chart alone when folding would buy nothing", () => {
    const raw = [of("a", 3), of("b", 2), of("c", 1)];
    expect(foldTail(raw, 2)).toHaveLength(3);
  });

  it("folds a real tail into one grey slice that keeps every byte", () => {
    const raw = [of("a", 10), of("b", 8), of("c", 3), of("d", 2), of("e", 1)];
    const out = foldTail(raw, 2);
    expect(out).toHaveLength(3);
    expect(out[2].rest).toBe(true);
    expect(out[2].bytes).toBe(6);
    expect(out[2].parts.map((p) => p.id)).toEqual(["c", "d", "e"]);
    expect(out.reduce((s, x) => s + x.bytes, 0)).toBe(24);
  });
});

describe("share", () => {
  it("never rounds a real slice away to 0%", () => {
    expect(share(0.0004)).toBe("under 1%");
    expect(share(0)).toBe("0%");
    expect(share(0.414)).toBe("41%");
  });
});

describe("duplicates", () => {
  it("finds the same download kept more than once", () => {
    const dupes = duplicates(families(REAL));
    const phonon = dupes.find((d) => d.family === "Phonon");
    expect(phonon?.copies).toBe(2);
    expect(phonon?.wasted).toBe(62 * 1024 ** 2);
  });

  it("does not call a model's own VAE a duplicate of its checkpoint", () => {
    const dupes = duplicates(
      families(
        scanOf([
          file({ name: "flux2_dev.safetensors", rel: "flux2_dev.safetensors", bytes: 100 }),
          file({ name: "flux2_vae.safetensors", rel: "flux2_vae.safetensors", bytes: 100 }),
        ]),
      ),
    );
    expect(dupes).toEqual([]);
  });
});
