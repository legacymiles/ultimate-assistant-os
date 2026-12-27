// The shape of one starter style. Lives apart from seed.ts so the larger sets
// of starters can sit in their own files (seedProductions/*.ts) without a cycle.
import type { Category } from "./types";

export interface SeedDef {
  slug: string;
  name: string;
  /** The CSS swatch recipe its card is drawn with (styleprint.css `.sw[data-look]`). Optional: falls back to the category's. */
  look?: string;
  category: Category;
  description: string;
  /** Days before launch it was "published", so the shelves are not all one day. */
  age: number;
  uses: number;
  favorites: number;
  featured?: boolean;
  staff?: boolean;
  /**
   * What the card's own example picture is OF. Needed for a style whose finished
   * thing needs a particular kind of subject (a family for a family portrait, a
   * band for an album cover); otherwise the category's hero is used.
   */
  subject?: string;
  facets: Record<string, string>;
  positive: string[];
  negative: string[];
}

/** The swatch a production wears until its own picture is drawn. */
export const DEFAULT_LOOK: Record<Category, string> = {
  Photography: "street",
  Portrait: "editorial",
  Fashion: "luxury",
  Music: "underground",
  Film: "cinematic",
  Experimental: "experimental",
  Social: "paparazzi",
  Poster: "epic",
  Advertising: "campaign",
  Family: "dreamy",
  Retro: "disposable",
};
