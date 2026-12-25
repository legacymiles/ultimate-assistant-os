import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MEDIA_KINDS, MIN_BYTES, WEIGHT_EXT, countMedia, roots, walk } from "./inventory.mjs";

let dir = "";
/** The temp root, and the media folder inside it. Set in beforeAll. */
let FIXTURE = "";
let FIXTURE_MEDIA = "";

/** A file of exactly `bytes`, so the size floor can be tested against the real one. */
function put(rel, bytes) {
  const full = join(dir, rel);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, Buffer.alloc(bytes));
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "jarvis-inventory-"));
  FIXTURE = dir;
  FIXTURE_MEDIA = join(dir, "made");
  put("flux-2-klein-4b.safetensors", MIN_BYTES + 1);
  put("config.json", 400);
  put("tokenizer.safetensors", 1024); // a model extension, but far too small
  put("minimax_h3/minimax_h3_video_vae_int8.safetensors", MIN_BYTES + 2);
  put("venv/Lib/site-packages/torch/model.pt", MIN_BYTES * 2);
  put("__pycache__/cached.safetensors", MIN_BYTES * 2);

  // And a media folder beside it: one clip, one song, one icon-sized picture.
  put("made/clip.mp4", BIG);
  put("made/deeper/song.wav", BIG);
  put("made/icon.png", 4 * 1024);
});

/** Comfortably over the media floor of 256 KB. */
const BIG = 400 * 1024;

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("walk", () => {
  it("finds weights and leaves configs and tiny files alone", () => {
    const names = walk(dir).map((f) => f.name);
    expect(names).toContain("flux-2-klein-4b.safetensors");
    expect(names).not.toContain("config.json");
    // The size floor is the whole defence against listing tokenizer blobs that
    // happen to carry a model extension.
    expect(names).not.toContain("tokenizer.safetensors");
  });

  it("keeps the folder in `rel`, because the folder is which family it is", () => {
    const vae = walk(dir).find((f) => f.name.startsWith("minimax_h3_video_vae"));
    expect(vae?.rel).toBe("minimax_h3/minimax_h3_video_vae_int8.safetensors");
  });

  it("never walks into a venv or a cache", () => {
    // These hold thousands of files that nobody downloaded on purpose. Listing
    // them turns a page about models into a page about disks.
    const rels = walk(dir).map((f) => f.rel);
    expect(rels.some((r) => r.startsWith("venv/"))).toBe(false);
    expect(rels.some((r) => r.startsWith("__pycache__/"))).toBe(false);
  });

  it("answers an empty list for a folder that is not there", () => {
    // A removed Pinokio app is the normal case, not an error: ComfyUI was
    // deleted in Dec 2026 and the scan simply stopped mentioning it.
    expect(walk(join(dir, "nothing-here"))).toEqual([]);
  });

  it("stops at the file budget instead of returning a disk", () => {
    const budget = { left: 1 };
    expect(walk(dir, 3, budget).length).toBe(1);
  });
});

// --- the lane the first version missed -------------------------------------

describe("the folders that were invisible", () => {
  it("looks inside post-processing, where the speech-to-speech weight lives", () => {
    const ids = roots().map((r) => r.id);
    // Only asserted when Pinokio is on this machine; on CI there is nothing to
    // look at and an empty list is the right answer, not a failure.
    if (ids.some((id) => id.endsWith(":ckpts"))) {
      expect(ids.some((id) => id.endsWith(":postprocessing"))).toBe(true);
    }
  });

  it("knows the two shared caches and the talking-face app by name", () => {
    const all = roots.toString();
    expect(all).toContain("huggingface");
    expect(all).toContain("livetalking");
    expect(all).toContain("torch");
  });

  it("reads .bin, because Seed-VC's speaker encoder is one", () => {
    expect(WEIGHT_EXT).toContain(".bin");
  });
});

describe("media", () => {
  it("sorts every extension it counts into exactly one kind", () => {
    const seen = new Set();
    for (const list of Object.values(MEDIA_KINDS)) {
      for (const ext of list) {
        expect(seen.has(ext)).toBe(false);
        seen.add(ext);
      }
    }
    expect(seen.size).toBeGreaterThan(20);
  });

  it("counts a folder without listing a single file in it", () => {
    const tally = countMedia(FIXTURE_MEDIA);
    expect(tally.files).toBe(2);
    expect(tally.bytes).toBe(2 * BIG);
    expect(tally.kinds.video).toBe(BIG);
    expect(tally.kinds.audio).toBe(BIG);
    expect(Object.keys(tally)).not.toContain("names");
  });

  it("ignores an icon-sized picture, so UI assets are not 'things you made'", () => {
    const tally = countMedia(FIXTURE_MEDIA);
    expect(tally.kinds.image).toBe(0);
  });

  it("answers with an empty tally for a folder that is not there", () => {
    const tally = countMedia(join(FIXTURE, "no-such-folder"));
    expect(tally).toEqual({ files: 0, bytes: 0, newestAt: "", kinds: { video: 0, image: 0, audio: 0, shape: 0 } });
  });
});
