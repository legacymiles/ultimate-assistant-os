import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { HAS_PLAYWRIGHT, INSTALL_PLAYWRIGHT, loadPlaywright } from "./playwright.mjs";

const DIR = fileURLToPath(new URL("./", import.meta.url));

// A bare specifier walks UP the folder chain, past the repository, and takes
// whatever copy it finds first. That is how the verify gate came to run its
// crawls against a Playwright nobody declared — see playwright.mjs. The rule is
// cheap to keep and impossible to remember, so it is a test.
describe("every browser in the bridge comes from the bridge's own Playwright", () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith(".mjs") && f !== "playwright.mjs");

  it("has files to check (a glob that matches nothing passes for the wrong reason)", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  for (const file of files) {
    it(`${file} does not import "playwright" directly`, () => {
      const text = readFileSync(DIR + file, "utf8");
      const bare = [/import\(\s*["']playwright["']\s*\)/, /from\s+["']playwright["']/, /require\(\s*["']playwright["']\s*\)/];
      for (const re of bare) {
        expect(re.test(text), `${file} should call loadPlaywright() from ./playwright.mjs instead`).toBe(false);
      }
    });
  }
});

describe("when the bridge is not installed", () => {
  // Both halves are asserted against the SAME flag, so this reads as true on a
  // PC with the bridge installed and on one without, and neither is a false
  // green: the point is that the two agree.
  it("says so in words that name the fix, rather than opening a stranger's browser", async () => {
    if (HAS_PLAYWRIGHT) {
      await expect(loadPlaywright()).resolves.toBeTruthy();
      return;
    }
    await expect(loadPlaywright()).rejects.toThrow(INSTALL_PLAYWRIGHT);
    expect(INSTALL_PLAYWRIGHT).toContain("npm install");
    expect(INSTALL_PLAYWRIGHT).toContain("tools/jarvis-bridge");
  });
});
