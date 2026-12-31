// ---------------------------------------------------------------------------
// Print styles — the owner's big list (31 Dec 2026), written ONCE.
//
// The owner: "u can add all of these styles to my styleprints website and my
// dtf studio." Two apps with two shapes (Styleprint's 14 facets, DTF Studio's 14
// shirt traits), so each style is written here in neither shape and turned into
// both by ./toStyleprint.ts and ./toShirt.ts. Add a style = add one object to a
// file in ./sets; it appears in both Explore pages by itself.
//
// Pure data. A style describes how a picture is MADE, never who is in it, and
// names no brand, team, franchise or real person (tested).
// ---------------------------------------------------------------------------
import type { StyleCategory } from "@/lib/dtf/create/types";
import type { Category } from "@/lib/image-studio/styleprint/types";

/** The camera and press facts styles of one kind share, so each style only writes what is its own. */
export type FamilyId = "toy" | "ad" | "game" | "surreal" | "craft" | "cinema" | "portrait" | "street" | "humor" | "emblem" | "fantasy" | "sports";

export interface PrintStyle {
  slug: string;
  name: string;
  family: FamilyId;
  /** The shelf in Styleprint's Explore, and the one in DTF Studio's. */
  shelf: Category;
  shirtShelf: StyleCategory;
  /**
   * How the art meets the shirt. "fade": a whole scene whose edges dissolve into
   * the fabric, no frame. "cut": one contained object with a clean outline.
   */
  finish: "fade" | "cut";
  description: string;
  technique: string;
  layout: string;
  light: string;
  color: string;
  texture: string;
  scene: string;
  mood: string;
  /** How whoever is in it is treated. Never who. */
  subject: string;
  /** The one thing that makes it this look. */
  signature: string;
  /** The lettering, when there is any. */
  type: string;
  also: string[];
  never: string[];
  /** Signature inks, as hex. */
  inks: string[];
  /** What the style's own example picture is of. */
  demo: string;
  /** Styleprint already ships this one under the same name; only DTF Studio takes it. */
  inStyleprint?: true;
}
