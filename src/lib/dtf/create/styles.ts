// ---------------------------------------------------------------------------
// DTF Studio › Create — reusable shirt styles.
//
// A style is instructions, never a copy: the owner, *"Do not simply save a copy
// of the uploaded image. The objective is to extract the visual language and
// reproduce the style on NEW original T-shirt designs."* So every write goes
// through `cleanStyle`, which caps every field and scrubs words that describe
// the reference's SUBJECT out of the instructions (the same discipline as
// Styleprint's scrubSubject, with shirt-specific fields).
//
// Explore's filters, search and sort live here too, pure and tested, so the
// page only draws.
// ---------------------------------------------------------------------------

import { PRINT_SHIRT_STYLES } from "@/lib/print-styles";
import { copyName } from "./names";
import { STYLE_CATEGORIES, TRAIT_IDS, TRAIT_LABELS, type ShirtStyle, type StyleCategory, type TraitId } from "./types";

const clip = (s: unknown, max: number): string => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");

export const MAX_TRAIT = 260;
export const MAX_DESCRIPTION = 900;
export const MAX_PROMPT = 1400;

export function emptyTraits(): Record<TraitId, string> {
  return Object.fromEntries(TRAIT_IDS.map((id) => [id, ""])) as Record<TraitId, string>;
}

export function categoryOf(v: unknown): StyleCategory {
  const raw = String(v ?? "").toLowerCase();
  return STYLE_CATEGORIES.find((c) => c.toLowerCase() === raw) ?? "Streetwear";
}

/**
 * Phrases that describe a particular picture's contents rather than a way of
 * making pictures. They are what turns "reuse this style" into "redraw that
 * shirt", so they come out of every trait and of the prompt.
 */
const SUBJECT_WORDS = /\b(?:the|a|an)\s+(?:(?:man|woman|girl|boy|person|lady|guy|dog|cat|skull|tiger|lion|wolf|eagle|car|truck|logo of)\b[^.,;]*)/gi;

export function scrubSubject(text: string): string {
  return text.replace(SUBJECT_WORDS, "the subject").replace(/\s+/g, " ").trim();
}

/** How many traits say something. A style with fewer than six is not usable yet. */
export function filledTraits(s: Pick<ShirtStyle, "traits">): TraitId[] {
  return TRAIT_IDS.filter((id) => s.traits[id]?.trim());
}

export function styleUsable(s: Pick<ShirtStyle, "traits" | "name">): boolean {
  return filledTraits(s).length >= 6;
}

/** Any style — from a model, the browser, an old save — made safe to keep and to send. */
export function cleanStyle(input: unknown, now = new Date().toISOString()): ShirtStyle {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const rawTraits = (o.traits && typeof o.traits === "object" ? o.traits : {}) as Record<string, unknown>;
  const traits = emptyTraits();
  for (const id of TRAIT_IDS) traits[id] = scrubSubject(clip(rawTraits[id] ?? o[id], MAX_TRAIT));
  const colors = (Array.isArray(o.colors) ? o.colors : [])
    .map((c) => clip(c, 9).toLowerCase())
    .map((c) => (c.startsWith("#") ? c : `#${c}`))
    .filter((c) => /^#[0-9a-f]{6}$/.test(c))
    .slice(0, 8);
  const origin = ["starter", "read", "talked", "duplicate"].includes(String(o.origin)) ? (o.origin as ShirtStyle["origin"]) : "talked";
  return {
    id: clip(o.id, 80) || `sty_${Math.random().toString(36).slice(2, 10)}`,
    name: clip(o.name, 48).replace(/["“”]/g, "") || "Untitled style",
    category: categoryOf(o.category),
    description: scrubSubject(clip(o.description, MAX_DESCRIPTION)),
    traits,
    colors,
    printNotes: clip(o.printNotes, 400) || "Bold shapes, no hairlines under 0.5 mm, inks kept to six or fewer.",
    prompt: scrubSubject(clip(o.prompt, MAX_PROMPT)),
    referenceAssetId: clip(o.referenceAssetId, 80) || undefined,
    previewAssetId: clip(o.previewAssetId, 80) || undefined,
    finish: o.finish === "fade" || o.finish === "cut" ? o.finish : undefined,
    lastUsedAt: clip(o.lastUsedAt, 40) || undefined,
    origin,
    favorite: o.favorite === true ? true : undefined,
    uses: Math.max(0, Math.round(Number(o.uses) || 0)),
    createdAt: clip(o.createdAt, 40) || now,
    updatedAt: now,
  };
}

/**
 * The style, as the paragraph the drawer is handed. A written prompt wins;
 * otherwise the traits, labelled, so a drawer can weigh each one. The
 * background trait is left out on purpose — the background rule belongs to
 * brief.ts, which knows whether this design is transparent.
 */
export function styleBlock(s: ShirtStyle, opts: { noText?: boolean; scene?: boolean } = {}): string {
  // A design with no words must not inherit the style's lettering: its saved
  // prompt and typography trait made Flux paint gibberish titles on a "no words"
  // cat (29 Dec 2026). Then only the traits are used, typography left out.
  const prompt = opts.noText ? "" : s.prompt.trim();
  const traits = TRAIT_IDS.filter((id) => (id !== "background" || opts.scene) && !(opts.noText && id === "typography") && s.traits[id]?.trim())
    .map((id) => `${id === "background" ? "setting" : TRAIT_LABELS[id].toLowerCase()}: ${s.traits[id].replace(/[.\s]+$/, "")}`)
    .join("; ");
  const body = prompt || traits;
  return `Style "${s.name}" — apply this visual language to the new subject, do not copy any earlier design: ${body.replace(/[.\s]+$/, "")}.${s.colors.length ? ` Signature inks: ${s.colors.join(", ")}.` : ""}`;
}

/** The style a human reads on its page: description, then the recipe. */
export function styleSummary(s: ShirtStyle): string {
  return s.description || filledTraits(s).slice(0, 3).map((id) => s.traits[id]).join(" ");
}

// ----- Explore ---------------------------------------------------------------

export type ExploreSort = "featured" | "recent" | "popular" | "name";

export interface ExploreQuery {
  q?: string;
  category?: StyleCategory | "All" | "Favourites" | "Last used" | "Mine";
  sort?: ExploreSort;
}

export function searchText(s: ShirtStyle): string {
  return [s.name, s.category, s.description, s.prompt, ...Object.values(s.traits)].join(" ").toLowerCase();
}

/** Explore's list: filtered, searched (every word must match), sorted. */
export function exploreList(styles: ShirtStyle[], query: ExploreQuery): ShirtStyle[] {
  const words = (query.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const cat = query.category ?? "All";
  const out = styles.filter((s) => {
    if (cat === "Favourites" && !s.favorite) return false;
    if (cat === "Mine" && s.origin === "starter") return false;
    if (cat === "Last used" && !s.lastUsedAt) return false;
    if (cat !== "All" && cat !== "Favourites" && cat !== "Last used" && cat !== "Mine" && s.category !== cat) return false;
    if (!words.length) return true;
    const hay = searchText(s);
    return words.every((w) => hay.includes(w));
  });
  const sort = query.sort ?? "featured";
  return out.sort((a, b) => {
    if (cat === "Last used") return (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "");
    if (sort === "recent") return b.createdAt.localeCompare(a.createdAt);
    if (sort === "popular") return b.uses - a.uses || b.createdAt.localeCompare(a.createdAt);
    if (sort === "name") return a.name.localeCompare(b.name);
    // Featured: the person's own and favourites first, then starters by fame.
    const rank = (s: ShirtStyle) => (s.favorite ? 0 : s.origin === "starter" ? 2 : 1);
    return rank(a) - rank(b) || b.uses - a.uses || b.createdAt.localeCompare(a.createdAt);
  });
}

/** A copy that is the person's own, with a name that says it is a copy. */
export function duplicateStyle(s: ShirtStyle, now = new Date().toISOString(), taken: string[] = []): ShirtStyle {
  return cleanStyle({ ...s, id: undefined, name: copyName(s.name, taken, 48), origin: "duplicate", uses: 0, favorite: false, lastUsedAt: undefined, createdAt: now }, now);
}

/** Which categories actually have styles in them — Explore never shows an empty chip. */
export function categoriesWithStyles(styles: ShirtStyle[]): StyleCategory[] {
  const have = new Set(styles.map((s) => s.category));
  return STYLE_CATEGORIES.filter((c) => have.has(c));
}

// ----- starters ----------------------------------------------------------------
//
// Explore must not open empty on day one. These are real, complete style
// profiles written for shirts; their cards show a coded swatch until a design
// is drawn in them (then that drawing is the preview), and the card says so.

const T = (t: Partial<Record<TraitId, string>>): Record<TraitId, string> => ({ ...emptyTraits(), ...t });
const STARTED = "2026-12-29T00:00:00.000Z";

function starter(id: string, name: string, category: StyleCategory, description: string, colors: string[], traits: Partial<Record<TraitId, string>>, printNotes: string): ShirtStyle {
  return { id: `starter-${id}`, name, category, description, colors, traits: T(traits), printNotes, prompt: "", origin: "starter", uses: 0, createdAt: STARTED, updatedAt: STARTED };
}

export const STARTER_STYLES: ShirtStyle[] = [
  starter("vintage-mascot", "Vintage Mascot", "Mascots", "A 1970s college-mascot print: a cocky cartoon character mid-action, chunky outlines, arched varsity lettering and a ribbon banner, worn in like a shirt washed a hundred times.", ["#f3e9d2", "#d7263d", "#1d2a4d", "#ffd23f"], {
    technique: "Rubber-hose cartoon mascot with exaggerated attitude, confident pose, oversized hands and grin",
    medium: "Screen-print illustration in flat spot inks",
    typography: "Arched collegiate varsity serif above, script tail underline, ribbon banner with small caps below",
    palette: "Four inks: cream, varsity red, navy, mustard — no gradients",
    shading: "Two-tone shading with a single darker ink offset, halftone dots on the shadow side",
    texture: "Light distressed ink wear inside shapes only, edges stay crisp",
    linework: "Thick even black-navy outline, 2 mm at print size, rounded joins",
    composition: "Character centred and overlapping the lettering, badge-like lockup, tall silhouette",
    lighting: "Flat graphic, light from the top left implied by shading",
    depth: "Three layers: lettering behind, character middle, banner in front",
    effects: "Small motion lines and sparkles around the action",
    detail: "Medium detail, readable from across a room",
    aesthetic: "Nostalgic, cheeky, athletic",
    background: "Fully transparent, the silhouette is the edge of the design",
  }, "Four spot inks, 2 mm outlines, distress kept inside shapes so edges press cleanly."),
  starter("streetwear-collage", "Streetwear Collage", "Streetwear", "An editorial streetwear graphic: oversized condensed type cropped by a high-contrast cut-out image, small spec text, registration marks and a single acid accent.", ["#111111", "#ffffff", "#c6ff00", "#ff3b3b"], {
    technique: "Collage of duotone photo cut-outs and vector shapes",
    medium: "Digital collage with screen-print halftones",
    typography: "Huge condensed grotesk, tight tracking, rotated 90° text blocks, tiny mono spec text",
    palette: "Black, white and one acid lime accent, a dot of red",
    shading: "Hard duotone threshold, no soft gradients",
    texture: "Coarse halftone and photocopy grain",
    linework: "Minimal; shapes defined by solid fills",
    composition: "Asymmetric editorial layout, type cropped by the image, intentional negative space inside the silhouette",
    lighting: "High-contrast threshold light",
    depth: "Paper-layer stacking with offset cut edges",
    effects: "Registration marks, barcodes, small arrows",
    detail: "High, but every element at least 1 mm",
    aesthetic: "Hype, confident, fashion-week",
    background: "Transparent; the collage outline is the edge",
  }, "Halftone dots no finer than 25 lpi at print size so they survive the press."),
  starter("tattoo-flash", "Tattoo Flash", "Tattoo", "American traditional tattoo flash: bold black outlines, limited primary inks, banners, roses and daggers, every shape solid enough to read across a room.", ["#111111", "#d7263d", "#1f9d55", "#ffd23f"], {
    technique: "Traditional tattoo flash drawing",
    medium: "Ink line art with flat colour fills",
    typography: "Hand-lettered banner script and bold block caps inside ribbons",
    palette: "Black, red, green, yellow, skin tone — classic flash inks",
    shading: "Black whip shading and stippled gradients into the outline",
    texture: "Clean, slightly hand-made",
    linework: "Very bold black outline, uniform weight",
    composition: "Symmetric flash composition, central motif framed by roses or a dagger",
    lighting: "Flat, symbolic",
    depth: "Shallow; overlapping motifs",
    effects: "Small sparkles, dots and radiating lines",
    detail: "Medium, nothing thinner than the outline",
    aesthetic: "Old-school, tough, timeless",
    background: "Transparent",
  }, "Outline at least 1.5 mm; stippling dots at least 0.6 mm."),
  starter("retro-sunset", "Retro Sunset", "Retro", "A 1980s souvenir-shirt look: a striped sunset disc trimmed to the shape of the subject, chrome-edged script and a warm gradient built from banded inks.", ["#ff5a36", "#ffd23f", "#ff5fa2", "#7b3fe4", "#1d2a4d"], {
    technique: "Vector illustration with banded colour stripes",
    medium: "Screen-print style vector",
    typography: "Chrome-outlined brush script with a bold sans subtitle",
    palette: "Sunset orange, yellow, hot pink, purple, deep navy",
    shading: "Banded stripes instead of gradients",
    texture: "Smooth",
    linework: "Navy outline on the subject only",
    composition: "Subject silhouette in front of a sunset disc clipped to a rounded shape, script across the bottom",
    lighting: "Back-lit sunset glow suggested by stripes",
    depth: "Two planes: sun behind, subject in front",
    effects: "Horizontal speed lines through the sun",
    detail: "Low to medium",
    aesthetic: "Nostalgic, sunny, vacation",
    background: "Transparent outside the disc and subject",
  }, "Stripes at least 2 mm wide so they don't merge."),
  starter("comic-pop", "Comic Pop", "Comic book", "A comic-book splash panel without the panel: heavy blacks, Ben-Day dots, a dynamic angle and a sound-effect word bursting behind the figure.", ["#111111", "#ffd23f", "#d7263d", "#1b4fd8", "#ffffff"], {
    technique: "Inked comic illustration",
    medium: "Ink and flat colour with halftone",
    typography: "Explosive sound-effect lettering with a thick outline and drop shade",
    palette: "Process primaries plus black and white",
    shading: "Heavy spotted blacks, Ben-Day dot mid-tones",
    texture: "Halftone dots",
    linework: "Varied brush-ink line, thick to thin",
    composition: "Dynamic low angle, figure breaking out of a jagged burst shape",
    lighting: "Hard dramatic key light, strong shadows",
    depth: "Foreshortening toward the viewer",
    effects: "Speed lines, impact bursts",
    detail: "High energy, medium detail",
    aesthetic: "Loud, heroic, fun",
    background: "Transparent; the burst shape is the only backing",
  }, "Ben-Day dots at least 1 mm; thin brush tails thickened to 0.5 mm."),
  starter("airbrush-90s", "90s Airbrush", "Portraits", "The boardwalk airbrush shirt: glowing soft gradients, chrome lettering, sparkles and clouds, a portrait or name floating in a halo of colour.", ["#ff5fa2", "#5ee1ff", "#7b3fe4", "#ffffff", "#ffd23f"], {
    technique: "Airbrush painting",
    medium: "Airbrushed acrylic look",
    typography: "Chrome bubble script with star glints",
    palette: "Hot pink, cyan, purple, white highlights, gold",
    shading: "Very soft airbrushed gradients",
    texture: "Fine spray grain",
    linework: "Almost none; soft edges held by a crisp outer cut line",
    composition: "Central portrait or name, clouds and sparkles around, oval silhouette",
    lighting: "Glowing, haloed",
    depth: "Soft atmospheric layering",
    effects: "Sparkles, lens glints, clouds",
    detail: "Medium",
    aesthetic: "Nostalgic, sentimental, loud",
    background: "Transparent; the cloud halo fades to a solid edge, not a glow",
  }, "Soft fades must end in a solid edge — DTF can't print a glow fading into nothing."),
  starter("bold-type", "Stacked Type", "Typography", "A typography-only shirt: words stacked and locked like a puzzle, mixed weights and sizes, the punchline biggest, tiny illustrated accents in the gaps.", ["#111111", "#ff5a36", "#f3e9d2"], {
    technique: "Lettering lockup",
    medium: "Vector typography",
    typography: "Mixed condensed sans, slab and script, stacked to a justified block, key word set huge",
    palette: "Two or three inks maximum",
    shading: "Offset drop shade on the main word",
    texture: "Optional light distress",
    linework: "Inline strokes inside the big word",
    composition: "Justified rectangular or arched block of type, balanced weight",
    lighting: "Flat",
    depth: "Drop shade only",
    effects: "Small stars, arrows, underline swashes",
    detail: "Low; legibility first",
    aesthetic: "Witty, confident",
    background: "Transparent",
  }, "Counter shapes inside letters must be at least 1 mm or they fill in."),
  starter("graffiti-drip", "Graffiti Drip", "Graffiti", "Wildstyle spray-paint lettering with drips, glossy highlights and a 3D block shadow, tagged and bombed like a wall but cut free of the wall.", ["#5ee1ff", "#ff5fa2", "#ffd23f", "#111111", "#ffffff"], {
    technique: "Spray-paint wildstyle lettering",
    medium: "Aerosol on wall, isolated",
    typography: "Interlocking wildstyle letters with arrows, 3D block extrusion",
    palette: "Electric cyan, pink, yellow fill, black outline, white highlights",
    shading: "Fade fills inside letters, hard 3D shadow",
    texture: "Overspray speckle inside shapes",
    linework: "Thick black outline plus white second outline",
    composition: "Wide lettering piece with a character peeking from one side",
    lighting: "Glossy highlights top left",
    depth: "Strong 3D extrusion",
    effects: "Drips, stars, glints",
    detail: "High",
    aesthetic: "Urban, energetic",
    background: "Transparent — no wall, no bricks",
  }, "Drips at least 1.5 mm wide; overspray kept inside the outline."),
  starter("minimal-line", "Minimal Line", "Minimalist", "Single-weight continuous line art: one confident stroke draws the whole subject, a small serif word set beneath, lots of air inside the shape.", ["#111111"], {
    technique: "Continuous line drawing",
    medium: "Fine-liner ink",
    typography: "Small spaced serif caps beneath",
    palette: "One ink",
    shading: "None",
    texture: "None",
    linework: "Even 1 mm line at print size",
    composition: "Centred, compact, generous interior space",
    lighting: "None",
    depth: "Flat",
    effects: "None",
    detail: "Low",
    aesthetic: "Calm, refined",
    background: "Transparent",
  }, "The single line must be at least 1 mm at print size."),
  starter("psychedelic-melt", "Psychedelic Melt", "Psychedelic", "A 60s-poster melt adapted for a shirt: liquid lettering that bends around the subject, vibrating complementary inks, everything dripping and swirling inside one blob silhouette.", ["#ff7a1a", "#7b3fe4", "#1f9d55", "#ff5fa2", "#ffd23f"], {
    technique: "Liquid psychedelic illustration",
    medium: "Gouache poster art",
    typography: "Melting, stretched art-nouveau letters filling every gap",
    palette: "Vibrating complementary pairs: orange/purple, green/pink",
    shading: "Concentric outline ripples",
    texture: "Smooth",
    linework: "Flowing outlines that echo the shape",
    composition: "Everything packed into one organic blob silhouette",
    lighting: "Flat, optical vibration",
    depth: "Swirling, warped perspective",
    effects: "Ripples, drips, eyes, swirls",
    detail: "High density",
    aesthetic: "Trippy, festival",
    background: "Transparent outside the blob",
  }, "Ripple lines at least 1 mm apart."),
  starter("sports-crest", "Sports Crest", "Sports", "A pro-team crest: a shield, a fierce animal or ball, block numbers and a city name, outlined twice so it reads on any jersey colour.", ["#1d2a4d", "#d4a017", "#ffffff", "#d7263d"], {
    technique: "Vector sports identity",
    medium: "Flat vector",
    typography: "Athletic block slab with a double outline, numbers in jersey style",
    palette: "Team navy, gold, white, one red",
    shading: "Flat with single highlight cuts",
    texture: "None",
    linework: "Double outline: dark inner, light outer",
    composition: "Shield or circle crest — the border IS the logo shape",
    lighting: "Flat",
    depth: "Shallow bevel suggested by highlight cuts",
    effects: "Stars, year numbers",
    detail: "Medium",
    aesthetic: "Competitive, proud",
    background: "Transparent outside the crest",
  }, "Double outline keeps it readable on any shirt colour."),
  starter("luxury-mono", "Luxury Monogram", "Luxury", "Quiet luxury: a refined monogram or crest in one metallic ink with fine engraving lines, set small on the chest or huge and pale on the back.", ["#d4a017", "#111111"], {
    technique: "Engraved crest and monogram",
    medium: "Engraving / foil stamp look",
    typography: "High-contrast didone serif caps, wide letter-spacing",
    palette: "One gold ink, optional black",
    shading: "Engraved line shading",
    texture: "Subtle foil sheen suggested by line density",
    linework: "Fine but at least 0.4 mm",
    composition: "Symmetric crest, centred, generous spacing",
    lighting: "Implied metallic highlight",
    depth: "Low",
    effects: "Laurels, small stars",
    detail: "Medium-high, delicate",
    aesthetic: "Expensive, restrained",
    background: "Transparent",
  }, "Engraving lines at least 0.4 mm — DTF keeps more detail than screen print, but not hairlines."),
  // The list shared with Styleprint. One object there is a style in both apps.
  ...PRINT_SHIRT_STYLES,
];
