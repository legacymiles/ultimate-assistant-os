import { describe, expect, it } from "vitest";
import { PRINT_SEEDS } from "@/lib/print-styles";
import { cleanSpec, MAX_FACET } from "./spec";
import { seedStyleprints } from "./seed";
import { PRODUCTION_SEEDS } from "./seedProductions";
import { FAMILY_FANTASY } from "./productions/family-fantasy";
import { FILM_POSTERS } from "./productions/film-posters";
import { MUSIC_FASHION } from "./productions/music-fashion";
import { PHOTO_RETRO } from "./productions/photo-retro";
import { SOCIAL_ADS } from "./productions/social-ads";
import { CATEGORIES, FACET_IDS } from "./types";

// Names that would tie a style to somebody else's property. The starter set is
// read-only and public, so it carries none.
const BRANDS = /\b(vogue|forbes|rolling stone|polaroid|kodak|fuji|nike|adidas|gucci|chanel|dior|louis vuitton|rolex|cartier|marvel|disney|pixar|dc comics|batman|spider-?man|star wars|harry potter|pok[eé]mon|mcdonald|burger king|white castle|coca-?cola|pepsi|netflix|hbo|mtv|instagram|tiktok|snapchat|myspace|tumblr|facebook|youtube|photoshop|lightroom|canon|nikon|sony|leica|hasselblad|gopro|iphone|blade runner|matrix|taylor swift|beyonc|kanye|drake|eminem)\b/i;

const FILES: [string, typeof SOCIAL_ADS, number][] = [
  ["social-ads", SOCIAL_ADS, 15],
  ["film-posters", FILM_POSTERS, 15],
  ["music-fashion", MUSIC_FASHION, 15],
  ["photo-retro", PHOTO_RETRO, 15],
  ["family-fantasy", FAMILY_FANTASY, 15],
  ["print-styles (shared with DTF Studio)", PRINT_SEEDS, 112],
];

describe("the productions starter set", () => {
  it("holds every file's full count", () => {
    for (const [name, list, n] of FILES) expect(list.length, name).toBe(n);
    expect(PRODUCTION_SEEDS.length).toBe(187);
  });

  it("has no repeated slug or name anywhere in the starter set", () => {
    const all = seedStyleprints();
    const slugs = all.map((s) => s.id);
    expect(new Set(slugs).size).toBe(slugs.length);
    const names = all.map((s) => s.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  for (const [file, list] of FILES) {
    describe(file, () => {
      it.each(list.map((s) => [s.slug, s] as const))("%s is a complete, subject-free, brand-free style", (_slug, s) => {
        expect(s.slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
        expect(s.name.length).toBeGreaterThan(2);
        expect(s.name.length).toBeLessThanOrEqual(48);
        expect((CATEGORIES as readonly string[]).includes(s.category)).toBe(true);
        expect(s.description.length).toBeGreaterThan(60);
        expect(s.description.length).toBeLessThanOrEqual(260);
        expect(s.age).toBeGreaterThanOrEqual(0);
        expect(s.uses).toBe(0);
        expect(s.favorites).toBe(0);
        expect(s.subject, "every production names what its card picture is of").toBeTruthy();

        const filled = FACET_IDS.filter((id) => (s.facets[id] ?? "").trim().length > 0);
        expect(filled.length, "at least 11 of the 14 facets").toBeGreaterThanOrEqual(11);
        for (const id of Object.keys(s.facets)) {
          expect((FACET_IDS as readonly string[]).includes(id), `unknown facet ${id}`).toBe(true);
          expect(s.facets[id].length, `${id} is over ${MAX_FACET}`).toBeLessThanOrEqual(MAX_FACET);
        }
        expect(s.positive.length).toBeGreaterThanOrEqual(4);
        expect(s.negative.length).toBeGreaterThanOrEqual(3);

        // Nothing the subject scrubber would have to cut: a style describes the LOOK.
        const { scrubbed } = cleanSpec({ facets: s.facets, positive: s.positive, negative: s.negative });
        expect(scrubbed, "subject phrasing in the facets").toEqual([]);

        const text = [s.name, s.description, s.subject ?? "", ...Object.values(s.facets), ...s.positive, ...s.negative].join(" \n ");
        expect(text.match(BRANDS)?.[0] ?? null, "a brand, franchise or person's name").toBeNull();
      });
    });
  }
});
