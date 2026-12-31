import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The shop's Worker is a second copy of the site. A setting changed in one
// config and not the other would only show on the live shop.
const read = (file: string) => JSON.parse(readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, ""));

describe("wrangler.shop.jsonc", () => {
  const main = read("wrangler.jsonc");
  const shop = read("wrangler.shop.jsonc");

  it("builds the same Worker as the main site", () => {
    for (const key of ["main", "compatibility_date", "compatibility_flags", "assets", "images", "observability", "upload_source_maps"]) {
      expect(shop[key], key).toEqual(main[key]);
    }
  });

  it("is its own Worker and calls only itself", () => {
    expect(shop.name).not.toBe(main.name);
    expect(shop.services).toEqual([{ binding: "WORKER_SELF_REFERENCE", service: shop.name }]);
  });

  it("never claims the main site's domains", () => {
    for (const r of shop.routes ?? []) expect(r.pattern).toMatch(/legacymileshop\.com$/);
  });
});
