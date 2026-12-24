import { describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { EXTENSION_FILES } from "./extensionBundle.generated";

// The download route reads the extension off disk when there IS a disk, and out
// of this bundle when there is not — which on Cloudflare is always. A bundle
// that has drifted would hand the owner a working-looking zip containing last
// month's extension, and nothing would say so. So: same names, same bytes.
//
// "Same bytes" means the canonical ones — LF for text. This checkout has
// core.autocrlf on, so the same file is CRLF here and LF on CI's Linux runner;
// comparing raw bytes would mean the test could only ever pass on one of them.
// Line endings are the one difference a checkout is allowed to introduce.

const SOURCE = path.resolve(process.cwd(), "extension/jarvis-record");
const SKIP = new Set(["README.md"]);

/** Mirrors `canonical` in scripts/extension-bundle.mjs: LF text, binary as-is. */
function canonical(raw: Buffer): Buffer {
  if (raw.includes(0)) return raw;
  return Buffer.from(raw.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
}

async function onDisk(): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>();
  for (const entry of await readdir(SOURCE, { withFileTypes: true })) {
    if (!entry.isFile() || SKIP.has(entry.name)) continue;
    out.set(entry.name, canonical(await readFile(path.join(SOURCE, entry.name))));
  }
  return out;
}

describe("the extension carried inside the build", () => {
  it("ships every file the folder ships", async () => {
    const disk = await onDisk();
    expect(Object.keys(EXTENSION_FILES).sort()).toEqual([...disk.keys()].sort());
    expect(EXTENSION_FILES["manifest.json"]).toBeTruthy();
  });

  it("carries the same bytes, icon included", async () => {
    const disk = await onDisk();
    for (const [name, body] of disk) {
      // Base64 because icon.png is binary; a text-only bundle would ship a
      // corrupted icon and Chrome would refuse the whole extension.
      expect(Buffer.from(EXTENSION_FILES[name], "base64").equals(body), `${name} differs`).toBe(true);
    }
  });

  it("holds a manifest that still parses", () => {
    const text = Buffer.from(EXTENSION_FILES["manifest.json"], "base64").toString("utf8");
    expect(() => JSON.parse(text)).not.toThrow();
  });
});
