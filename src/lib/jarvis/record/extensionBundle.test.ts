import { describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { EXTENSION_FILES } from "./extensionBundle.generated";

// The download route reads the extension off disk when there IS a disk, and out
// of this bundle when there is not — which on Cloudflare is always. A bundle
// that has drifted would hand the owner a working-looking zip containing last
// month's extension, and nothing would say so. So: same names, same bytes.

const SOURCE = path.resolve(process.cwd(), "extension/jarvis-record");
const SKIP = new Set(["README.md"]);

async function onDisk(): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>();
  for (const entry of await readdir(SOURCE, { withFileTypes: true })) {
    if (!entry.isFile() || SKIP.has(entry.name)) continue;
    out.set(entry.name, await readFile(path.join(SOURCE, entry.name)));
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
