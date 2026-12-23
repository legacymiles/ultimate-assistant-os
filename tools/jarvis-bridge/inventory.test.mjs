import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MIN_BYTES, walk } from "./inventory.mjs";

let dir = "";

/** A file of exactly `bytes`, so the size floor can be tested against the real one. */
function put(rel, bytes) {
  const full = join(dir, rel);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, Buffer.alloc(bytes));
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "jarvis-inventory-"));
  put("flux-2-klein-4b.safetensors", MIN_BYTES + 1);
  put("config.json", 400);
  put("tokenizer.safetensors", 1024); // a model extension, but far too small
  put("minimax_h3/minimax_h3_video_vae_int8.safetensors", MIN_BYTES + 2);
  put("venv/Lib/site-packages/torch/model.pt", MIN_BYTES * 2);
  put("__pycache__/cached.safetensors", MIN_BYTES * 2);
});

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
