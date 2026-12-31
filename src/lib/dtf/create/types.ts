// ---------------------------------------------------------------------------
// DTF Studio › Create — the shapes.
//
// The owner, 29 Dec 2026: *"The AI must understand that it is creating ARTWORK
// FOR T-SHIRTS, NOT ordinary pictures, posters, photographs, or social media
// graphics."* and *"A DESIGN is the actual artwork. A STYLE is a reusable
// visual instruction profile that can be applied to future artwork. This
// distinction is important."*
//
// So there are exactly three nouns here, and they never borrow each other's
// fields:
//
//   DesignBrief  what the agent and the person agreed to draw — the confirm
//                card. Nothing is drawn until the person says yes to one.
//   ShirtStyle   a reusable look, reverse-engineered from a picture or talked
//                into being. It holds instructions, never the picture's subject.
//   Design       a finished piece of artwork with its versions, which is what
//                goes on to the existing garment editor and the print queue.
//
// Pure types. No React, no server.
// ---------------------------------------------------------------------------

/** The four ways in, as the Create page names them. */
export type CreateMode = "design" | "portrait" | "meme" | "style";

export const MODES: { id: CreateMode; label: string; line: string }[] = [
  { id: "design", label: "AI Design", line: "Describe it — the artist sketches original shirt artwork." },
  { id: "portrait", label: "Portrait", line: "Upload a photo — it becomes printable portrait art that still looks like them." },
  { id: "meme", label: "Meme & Quote", line: "Your joke, or ask for ideas — the lettering is part of the art." },
  { id: "style", label: "Style", line: "Show a design you love — its look becomes a style you can reuse." },
];

/**
 * What kind of shirt graphic this is. A business logo, a funny quote, a
 * portrait, a streetwear piece and a vintage mascot are composed differently
 * (owner: "The system should not blindly apply the same design formula to
 * everything"), so the kind picks the composition rules in brief.ts.
 */
export type ArtKind =
  | "illustration"
  | "mascot"
  | "logo"
  | "typography"
  | "meme"
  | "portrait"
  | "streetwear"
  | "vintage-emblem";

export const ART_KINDS: ArtKind[] = ["illustration", "mascot", "logo", "typography", "meme", "portrait", "streetwear", "vintage-emblem"];

/** Where on the shirt, with its real print size. Mirrors the garment editor's zones. */
export type Placement = "full-front" | "front-chest" | "left-chest" | "full-back" | "upper-back" | "sleeve";

export const PLACEMENTS: { id: Placement; label: string; widthCm: number; heightCm: number }[] = [
  { id: "full-front", label: "Full front", widthCm: 28, heightCm: 32 },
  { id: "front-chest", label: "Front chest", widthCm: 24, heightCm: 16 },
  { id: "left-chest", label: "Left chest", widthCm: 9, heightCm: 9 },
  { id: "full-back", label: "Full back", widthCm: 30, heightCm: 38 },
  { id: "upper-back", label: "Upper back", widthCm: 28, heightCm: 12 },
  { id: "sleeve", label: "Sleeve", widthCm: 8, heightCm: 10 },
];

/**
 * How the art meets the fabric. "fade": the scene stays and its edges dissolve
 * into the shirt colour, no frame (the owner's Due Date example, 31 Dec 2026:
 * "a cool t shirt without removing the background … no big border frame").
 * "cut": one contained subject with a clean outline.
 */
export type Finish = "fade" | "cut";

/** The portrait part of a brief: who, and what must stay recognisable. */
export interface PortraitBrief {
  /** How many people or animals are in the photo(s). */
  subjects: number;
  /** "her curls", "his glasses", "the scar over the eyebrow" — kept, always. */
  keep: string[];
  /** The artistic treatment, one of PORTRAIT_STYLES' ids or free words. */
  treatment: string;
}

/**
 * The confirm card. Everything the drawing will be made from, in shirt terms,
 * so the person can read it and say yes or "change the colours" before a
 * single GPU minute is spent.
 */
export interface DesignBrief {
  mode: CreateMode;
  /** One line: what it is. "A raccoon in a bandit mask hugging a money bag". */
  subject: string;
  kind: ArtKind;
  /** How it sits as a shirt graphic: silhouette, hierarchy, what is on top. */
  composition: string;
  /** The exact words printed, in order. Never paraphrased by the drawer. */
  text: string[];
  /** How the lettering is made: arched varsity, distressed, 3D, hand-lettered… */
  typography: string;
  /** The inks, as hex. Few and bold beats many and muddy on fabric. */
  palette: string[];
  /** The shirt it is designed for, as hex — contrast is judged against it. */
  shirtColor: string;
  placement: Placement;
  widthCm: number;
  heightCm: number;
  /** Artistic direction in the person's words, when no saved style is picked. */
  direction: string;
  /** A saved style applied to this design. */
  styleId?: string;
  /** On a refine: what must not change. */
  keep: string[];
  /** Things the person said no to. */
  avoid: string[];
  /** Transparent background. True unless the person asked for a background. */
  transparent: boolean;
  /** Fade into the shirt, or a clean cut-out. Unset on designs made before 31 Dec 2026, which stay cut-outs. */
  finish?: Finish;
  /**
   * What the person's reference pictures are for. "copy": draw FROM the picture
   * (the same subject, changed). "inspire": a new subject in the picture's layout
   * and look — then the drawer never sees the picture, because Flux edits what it
   * is shown (a wolf asked for over a bear reference came back a bear).
   */
  refRole?: "copy" | "inspire";
  portrait?: PortraitBrief;
  /** How many versions to draw on "Draw it". 1–4. */
  variations: number;
}

/** The style profile categories Explore filters by — the owner's list. */
export const STYLE_CATEGORIES = [
  "Streetwear",
  "Vintage",
  "Retro",
  "Cartoon",
  "Realistic",
  "Graffiti",
  "Typography",
  "Luxury",
  "Comic book",
  "Tattoo",
  "Abstract",
  "Cinematic",
  "Funny",
  "Portraits",
  "Distressed",
  "3D",
  "Psychedelic",
  "Minimalist",
  "Sports",
  "Mascots",
  "Movie posters",
  "Collectibles",
  "Advertising",
  "Gaming",
  "Surreal",
  "Fantasy",
  "Family",
  "Emblems",
] as const;

export type StyleCategory = (typeof STYLE_CATEGORIES)[number];

/**
 * The visual characteristics a reference is read into. Each is one or two
 * sentences of instruction an artist could follow on a NEW subject.
 */
export const TRAIT_IDS = [
  "technique",
  "medium",
  "typography",
  "palette",
  "shading",
  "texture",
  "linework",
  "composition",
  "lighting",
  "depth",
  "effects",
  "detail",
  "aesthetic",
  "background",
] as const;

export type TraitId = (typeof TRAIT_IDS)[number];

export const TRAIT_LABELS: Record<TraitId, string> = {
  technique: "Illustration technique",
  medium: "Artistic medium",
  typography: "Typography",
  palette: "Colour palette",
  shading: "Shading",
  texture: "Texture",
  linework: "Linework",
  composition: "Composition",
  lighting: "Lighting",
  depth: "Depth",
  effects: "Visual effects",
  detail: "Detail density",
  aesthetic: "Overall aesthetic",
  background: "Background & transparency",
};

/** A reusable look. Never the reference's subject — only how it was made. */
export interface ShirtStyle {
  id: string;
  name: string;
  category: StyleCategory;
  /** 60–120 words: the look as an art director would describe it. */
  description: string;
  traits: Record<TraitId, string>;
  /** The inks this style leans on, as hex. */
  colors: string[];
  /** How this look survives a DTF press: min line, ink count, edges. */
  printNotes: string;
  /** The style, as the one paragraph a drawer is handed. Built from the traits when blank. */
  prompt: string;
  /** Asset id of the picture it was read from. Shown on the style page, never sent as a subject. */
  referenceAssetId?: string;
  /** Asset id of a design drawn in this style. */
  previewAssetId?: string;
  /** How art in this style meets the shirt. See Finish. */
  finish?: Finish;
  /** When this person last picked it. Drives "Last used". */
  lastUsedAt?: string;
  /** Built-in starter style (read-only) or the person's own. */
  origin: "starter" | "read" | "talked" | "duplicate";
  favorite?: boolean;
  /** Times it was used to draw. Drives "Popular". */
  uses: number;
  createdAt: string;
  updatedAt: string;
}

/** One drawn version of a design. */
export interface DesignVersion {
  id: string;
  /** Asset id of the transparent PNG. */
  assetId: string;
  width: number;
  height: number;
  /** What made this version: "drawn", "variation", "background removed", "recoloured", "cropped"… */
  note: string;
  /** Which engine REALLY drew it (pcDraw's label), never a guess. */
  drawnBy?: string;
  /** Share of pixels that are fully transparent, measured. */
  transparentShare: number;
  /** The picture as drawn, before its background was cut — kept so the cut can be undone. */
  rawAssetId?: string;
  createdAt: string;
}

/** A piece of artwork the person kept. */
export interface Design {
  id: string;
  name: string;
  mode: CreateMode;
  brief: DesignBrief;
  versions: DesignVersion[];
  /** Index into versions of the one being shown. Undo/redo move it. */
  current: number;
  favorite?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The portrait treatments the owner listed, each a one-line instruction. */
export const PORTRAIT_STYLES: { id: string; label: string; instruction: string }[] = [
  // First, and the default (owner, 29 Dec 2026: "it's very important … to create realistic looking images").
  { id: "photoreal", label: "Photoreal", instruction: "a PHOTOREALISTIC portrait that looks like a real photograph — true skin texture and pores, individual hair strands, real catchlights in the eyes, natural key light with a crisp rim light, 85 mm lens, tack sharp — set inside a bold designed streetwear backdrop; not a painting, not a cartoon, not airbrushed plastic skin" },
  { id: "hyper-real", label: "Hyper-real illustrated", instruction: "hyper-realistic illustrated portrait, painterly rendering, crisp detail on eyes and hair, smooth skin gradients" },
  { id: "cinematic", label: "Cinematic", instruction: "cinematic portrait, dramatic rim light, deep shadows, film-poster intensity, cut out cleanly" },
  { id: "airbrush", label: "Airbrush", instruction: "professional 90s airbrush t-shirt art, soft glowing gradients, sparkles and chrome highlights" },
  { id: "cartoon", label: "Cartoon", instruction: "bold cartoon portrait, exaggerated but recognisable features, flat colour with cel shading" },
  { id: "3d-character", label: "3D character", instruction: "3D animated-film character portrait, soft subsurface skin, big expressive eyes, keeps real features" },
  { id: "vintage", label: "Vintage illustrated", instruction: "vintage illustrated portrait, 1950s print illustration, limited muted inks, halftone shading" },
  { id: "comic", label: "Comic book", instruction: "comic-book portrait, heavy black inks, Ben-Day dots, dynamic angle, bold outlines" },
  { id: "graffiti", label: "Graffiti", instruction: "graffiti portrait, spray-paint gradients, drips, wildstyle accents around the head" },
  { id: "luxury", label: "Luxury fashion", instruction: "luxury fashion portrait, editorial pose, gold foil accents, monochrome with one metallic ink" },
  { id: "tattoo", label: "Tattoo", instruction: "traditional tattoo-flash portrait, bold black outline, limited red/green/yellow inks, banner and roses" },
  { id: "retro-poster", label: "Retro poster", instruction: "retro poster-style portrait adapted for a shirt, sunburst behind the head trimmed to the silhouette, no rectangle" },
  { id: "bold-outline", label: "Bold outline", instruction: "bold outlined vector portrait, thick even strokes, two or three flat inks, sticker-like cut silhouette" },
  { id: "pencil-ink", label: "Pencil & ink", instruction: "detailed pencil and ink portrait, cross-hatching, white paper areas become transparent, no paper edge" },
  { id: "watercolor", label: "Watercolour", instruction: "watercolour portrait with crisp ink lines holding the shapes, colour blooms that fade to transparent, no paper texture" },
  { id: "streetwear", label: "Streetwear graphic", instruction: "streetwear graphic portrait, high-contrast duotone, bold type lockup, collage cut-outs" },
];
