import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { GALLERY } from "@/lib/image-studio/styleprint/gallery";
import { coverFor, coverForWords, NEAR_COVERS } from "./covers";
import { stockLooks } from "./interview";
import { draftBrief } from "./brief";
import { exploreList, STARTER_STYLES } from "./styles";

describe("style covers", () => {
  it("every stand-in names a real style and a real picture", () => {
    const ids = new Set(STARTER_STYLES.map((s) => s.id));
    for (const [slug, key] of Object.entries(NEAR_COVERS)) {
      expect(ids.has(`starter-${slug}`), slug).toBe(true);
      expect(GALLERY[key]?.[0]?.src, key).toBeTruthy();
      expect(existsSync(join(process.cwd(), "public", GALLERY[key][0].src)), key).toBe(true);
    }
  });
  it("more than half of the shop's styles show a picture today", () => {
    expect(STARTER_STYLES.filter((s) => coverFor(s)).length).toBeGreaterThan(STARTER_STYLES.length / 2);
  });
  it("a person's own style never borrows a picture", () => {
    expect(coverFor({ id: "starter-hollywood-blockbuster", origin: "duplicate" })).toBeNull();
  });
  it("the four stock answers for a photo each have a picture", () => {
    for (const c of stockLooks(draftBrief("design", "turn this into a shirt"), true)) {
      const s = STARTER_STYLES.find((x) => x.id === c.styleId);
      expect(s ? coverFor(s) : coverForWords(c.label), c.label).toBeTruthy();
    }
  });
  it("Last used is newest first and only what was used", () => {
    const l = STARTER_STYLES.slice(0, 3).map((s, i) => ({ ...s, lastUsedAt: i === 1 ? undefined : `2026-12-3${i}T00:00:00Z` }));
    expect(exploreList(l, { category: "Last used" }).map((s) => s.id)).toEqual([l[2].id, l[0].id]);
  });
});
