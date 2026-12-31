// ---------------------------------------------------------------------------
// The "productions": starter styles that make a FINISHED thing — a poster, an
// album cover, an advertisement, a family portrait — rather than a filter.
// Seventy-five of them, written in five files by theme, plus the list shared
// with DTF Studio (src/lib/print-styles). Read-only, like the
// rest of the starter set; see seed.ts.
// ---------------------------------------------------------------------------
import { PRINT_SEEDS } from "@/lib/print-styles";
import type { SeedDef } from "./seedDef";
import { FAMILY_FANTASY } from "./productions/family-fantasy";
import { FILM_POSTERS } from "./productions/film-posters";
import { MUSIC_FASHION } from "./productions/music-fashion";
import { PHOTO_RETRO } from "./productions/photo-retro";
import { SOCIAL_ADS } from "./productions/social-ads";

export const PRODUCTION_SEEDS: SeedDef[] = [...SOCIAL_ADS, ...FILM_POSTERS, ...MUSIC_FASHION, ...PHOTO_RETRO, ...FAMILY_FANTASY, ...PRINT_SEEDS];

/** What a production's own card picture is of, where its category's default would be wrong for it. */
export function productionSubject(slug: string): string | undefined {
  return PRODUCTION_SEEDS.find((s) => s.slug === slug)?.subject;
}
