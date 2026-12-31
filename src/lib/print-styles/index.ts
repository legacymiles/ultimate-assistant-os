// The shared style list, and what each app makes of it. See ./types.ts.
import type { ShirtStyle, TraitId } from "@/lib/dtf/create/types";
import type { SeedDef } from "@/lib/image-studio/styleprint/seedDef";
import { FAMILIES } from "./families";
import { CAMPAIGNS } from "./sets/campaigns";
import { CINEMA } from "./sets/cinema";
import { COLLECTIBLES } from "./sets/collectibles";
import { EMBLEMS_FANTASY } from "./sets/emblems-fantasy";
import { FORMATS } from "./sets/formats";
import { GAMING } from "./sets/gaming";
import { SPORTS_FAMILY_FILM } from "./sets/sports-family-film";
import { STREET } from "./sets/street";
import { SURREAL } from "./sets/surreal";
import type { PrintStyle } from "./types";

export type { PrintStyle } from "./types";

export const PRINT_STYLES: PrintStyle[] = [
  ...CINEMA, ...SPORTS_FAMILY_FILM, ...COLLECTIBLES, ...CAMPAIGNS, ...GAMING, ...SURREAL, ...FORMATS, ...STREET, ...EMBLEMS_FANTASY,
];

const LAUNCHED = "2026-12-31T00:00:00.000Z";

/** The Styleprint starter this style becomes: its fourteen facets. */
export function toSeedDef(s: PrintStyle): SeedDef {
  const f = FAMILIES[s.family];
  return {
    slug: s.slug, name: s.name, look: f.look, category: s.shelf, description: s.description, age: 0, uses: 0, favorites: 0, subject: s.demo,
    facets: {
      lighting: s.light, color: s.color, camera: f.camera, lens: f.lens, composition: s.layout, texture: s.texture, motion: f.motion,
      technique: s.technique, mood: s.mood, contrast: f.contrast, background: s.scene, flaws: f.flaws, subject: s.subject, signature: `${s.signature} Lettering, when there is any: ${s.type}`,
    },
    positive: s.also,
    negative: s.never,
  };
}

/** The DTF Studio starter this style becomes: its fourteen shirt traits. */
export function toShirtStyle(s: PrintStyle): ShirtStyle {
  const f = FAMILIES[s.family];
  const traits: Record<TraitId, string> = {
    technique: s.technique, medium: f.medium, typography: s.type, palette: s.color, shading: f.shading, texture: s.texture, linework: f.linework,
    composition: s.layout, lighting: s.light, depth: f.depth, effects: s.signature, detail: f.detail, aesthetic: `${s.mood} ${s.subject}`, background: s.scene,
  };
  return {
    id: `starter-${s.slug}`, name: s.name, category: s.shirtShelf, description: s.description, traits, colors: s.inks, printNotes: f.print, prompt: "",
    finish: s.finish, origin: "starter", uses: 0, createdAt: LAUNCHED, updatedAt: LAUNCHED,
  };
}

/** Styleprint already ships a few of these under the same name; those stay as they are. */
export const PRINT_SEEDS: SeedDef[] = PRINT_STYLES.filter((s) => !s.inStyleprint).map(toSeedDef);
export const PRINT_SHIRT_STYLES: ShirtStyle[] = PRINT_STYLES.map(toShirtStyle);
