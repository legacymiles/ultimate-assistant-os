// ---------------------------------------------------------------------------
// DTF Studio › Create — the T-shirt-first prompt engine.
//
// The ONE place a brief becomes the words an image model is given. Every mode
// (design, portrait, meme, a saved style) goes through `drawPrompt`, so the
// rules the owner wrote down are applied once, here, and tested:
//
//   * artwork for a SHIRT, not a picture, poster, photo or social graphic
//   * transparent by default — no square backgrounds, frames, borders, poster
//     layouts, mockups — unless they are deliberately part of the design
//   * a composition chosen by what KIND of graphic it is
//   * print-aware: bold shapes, few inks, nothing that vanishes when pressed,
//     contrast against the actual shirt colour
//   * the exact words, spelled exactly
//
// Why a key colour and not "transparent background": no drawer this app can
// reach (Nano Banana via Flow, Flux 2 Klein on WanGP) writes an alpha channel,
// and asked for "transparent" they paint a grey-and-white CHECKERBOARD into
// the pixels — the "white background disguised as transparent" the owner
// named. So the artwork is drawn on one flat, saturated key colour that is NOT
// in its palette, and alpha.ts cuts that colour out into a real alpha channel.
//
// Pure. No React, no fetch.
// ---------------------------------------------------------------------------

import { BACKDROP_RULE, backdropFor } from "./craft";
import { PLACEMENTS, PORTRAIT_STYLES, type ArtKind, type CreateMode, type DesignBrief, type Finish, type Placement, type ShirtStyle } from "./types";
import { cleanStyle, styleBlock } from "./styles";

/** The three key colours, tried in order; the first far from every ink wins. */
export const KEYS = [
  { name: "pure chroma green", hex: "#00ff00" },
  { name: "pure magenta", hex: "#ff00ff" },
  { name: "pure blue", hex: "#0000ff" },
] as const;

/** The flat colour around the art: a key to cut out, or the shirt's own colour to fade into. */
export type KeyColor = { name: string; hex: string };

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** Hue in degrees, saturation 0–1. Enough to say "this ink is green". */
function hueSat([r, g, b]: [number, number, number]): { hue: number; sat: number } {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const d = max - min;
  const sat = max === 0 ? 0 : d / max;
  if (d === 0) return { hue: 0, sat };
  let h: number;
  if (max === r / 255) h = ((g - b) / 255 / d) % 6;
  else if (max === g / 255) h = (b - r) / 255 / d + 2;
  else h = (r - g) / 255 / d + 4;
  return { hue: (h * 60 + 360) % 360, sat };
}

function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * The key colour for this palette: the first whose hue is at least 50° from
 * every saturated ink. A green design gets magenta; a design that is green AND
 * pink gets blue. Greys and near-blacks never collide with a key.
 */
export function keyFor(palette: string[]): KeyColor {
  const inks = palette.map(hexToRgb).filter((c): c is [number, number, number] => Boolean(c)).map(hueSat).filter((c) => c.sat > 0.35);
  for (const key of KEYS) {
    const k = hueSat(hexToRgb(key.hex)!);
    if (inks.every((ink) => hueGap(ink.hue, k.hue) >= 50)) return key;
  }
  return KEYS[0];
}

/**
 * How each kind of shirt graphic is composed. The owner: "A business logo,
 * funny quote, illustrated portrait, streetwear graphic, and vintage mascot
 * design all require different compositions."
 *
 * `aspect` is width ÷ height of the artwork itself.
 */
export const COMPOSITION: Record<ArtKind, { rule: string; aspect: number }> = {
  illustration: {
    rule: "one strong central illustration with an intentional, readable silhouette; overlapping layers for depth; the outline of the whole piece is interesting on its own",
    aspect: 0.85,
  },
  mascot: {
    rule: "a characterful mascot as the hero, posed with attitude and slightly overlapping its lettering; text arched above or set on a banner below, locked tightly to the figure",
    aspect: 0.9,
  },
  logo: {
    rule: "a compact, centred emblem built to read at 9 cm and at 28 cm; strict symmetry or a deliberate offset; a circle, shield or badge border ONLY because it is the logo's own shape",
    aspect: 1,
  },
  typography: {
    rule: "the lettering IS the artwork: words stacked and locked together with varied weights and sizes, the most important word biggest, small illustrated accents tucked into the gaps",
    aspect: 0.95,
  },
  meme: {
    rule: "the joke reads in two seconds from across a room: the punchline in the biggest type, the illustration acting the gag out, setup line smaller above",
    aspect: 0.9,
  },
  portrait: {
    rule: "head-and-shoulders of the real people, faces large and front-facing enough to recognise, set inside a designed backdrop that belongs to them (an airbrushed shield, a wreath, a collage, tattoo flash) and stops at a designed edge; heads may break past it — never a photo inside a rectangle",
    aspect: 0.82,
  },
  streetwear: {
    rule: "an asymmetric, editorial streetwear layout: oversized type cropped by the image, small spec text and marks, collage cut-outs, bold negative space inside the silhouette",
    aspect: 0.8,
  },
  "vintage-emblem": {
    rule: "a vintage badge built like a 1970s souvenir print: arched title, a central illustration, a ribbon with a date or place, distressed ink wear inside the shapes only",
    aspect: 0.95,
  },
};

/** The mode a kind belongs to, when nothing else says. */
export function kindForMode(mode: CreateMode): ArtKind {
  return mode === "portrait" ? "portrait" : mode === "meme" ? "meme" : "illustration";
}

const KIND_WORDS: [ArtKind, RegExp][] = [
  ["portrait", /\b(portrait|my (face|photo|wife|husband|son|daughter|kids?|dog|cat|family)|of (me|us|him|her)|our (family|photo))\b/i],
  ["logo", /\b(logo|brand|company|business|emblem|crest|monogram)\b/i],
  ["meme", /\b(meme|funny|joke|pun|sarcas\w*|lol|hilarious|dad joke)\b/i],
  ["typography", /\b(quote|saying|words?|lettering|typography|slogan|text only)\b/i],
  ["vintage-emblem", /\b(vintage|retro|70s|80s|souvenir|national park|badge|patch)\b/i],
  ["mascot", /\b(mascot|team|varsity|character)\b/i],
  ["streetwear", /\b(streetwear|hype|drip|street|urban|y2k)\b/i],
];

/** What kind of graphic the words ask for. */
export function kindFromWords(words: string, mode: CreateMode): ArtKind {
  if (mode === "portrait") return "portrait";
  for (const [kind, re] of KIND_WORDS) if (re.test(words)) return kind;
  return kindForMode(mode);
}

/** Words in quotes are printed exactly; that is how a person says "spell it like this". */
export function quotedText(words: string): string[] {
  const out: string[] = [];
  for (const m of words.matchAll(/["“”']([^"“”']{2,80})["“”']/g)) {
    const t = m[1].trim();
    // An apostrophe inside a word ("dad's") is not a quote.
    if (t && !/^s\b/i.test(t)) out.push(t);
  }
  return out.slice(0, 4);
}

const COLOR_WORDS: Record<string, string> = {
  black: "#111111", white: "#ffffff", red: "#d7263d", blue: "#1b4fd8", navy: "#1d2a4d", green: "#1f9d55", yellow: "#ffd23f",
  orange: "#ff7a1a", pink: "#ff5fa2", purple: "#7b3fe4", gold: "#d4a017", grey: "#8a8f98", gray: "#8a8f98", brown: "#7a4a2a",
  cream: "#f3e9d2", teal: "#13a3a3", sand: "#d9c8a4", maroon: "#6d1a2a", forest: "#22472f", heather: "#9aa0a8",
};

/** The shirt colour named in the words, if any ("for a black tee"). */
export function shirtFromWords(words: string): string | null {
  const m = /\b(black|white|red|blue|navy|green|yellow|orange|pink|purple|grey|gray|brown|cream|teal|sand|maroon|forest|heather)\s+(?:t-?shirt|tee|shirt|hoodie|sweatshirt|crewneck|tank)\b/i.exec(words);
  return m ? COLOR_WORDS[m[1].toLowerCase()] : null;
}

/** Relative luminance, for "does this ink show on that shirt". */
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.5;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Inks that would nearly vanish on this shirt — said on the card, before it is drawn. */
export function lowContrastInks(palette: string[], shirt: string): string[] {
  return palette.filter((ink) => contrast(ink, shirt) < 1.6);
}

/** A starting palette for a shirt: bold, few, and readable on it. */
export function defaultPalette(shirt: string): string[] {
  return luminance(shirt) < 0.25 ? ["#ffffff", "#ffd23f", "#ff5a36", "#5ee1ff"] : ["#111111", "#d7263d", "#ffd23f", "#1b4fd8"];
}

export function placementOf(id: string | undefined): (typeof PLACEMENTS)[number] {
  return PLACEMENTS.find((p) => p.id === id) ?? PLACEMENTS[0];
}

/** Print size for a kind in a placement: the placement's box, shaped to the art. */
export function printSize(kind: ArtKind, placement: Placement): { widthCm: number; heightCm: number } {
  const box = placementOf(placement);
  const aspect = COMPOSITION[kind].aspect;
  let w = box.widthCm;
  let h = w / aspect;
  if (h > box.heightCm) {
    h = box.heightCm;
    w = h * aspect;
  }
  return { widthCm: Math.round(w * 10) / 10, heightCm: Math.round(h * 10) / 10 };
}

/** Pixels needed for 300 DPI at the print size. */
export function printPixels(b: { widthCm: number; heightCm: number }, dpi = 300): { width: number; height: number } {
  return { width: Math.round((b.widthCm / 2.54) * dpi), height: Math.round((b.heightCm / 2.54) * dpi) };
}

/**
 * The size the drawer is asked for. The drawers top out near a megapixel, so
 * this keeps the artwork's aspect at ~1 MP in multiples of 64; the export
 * scales it to print size (and says so when that is an enlargement).
 */
export function drawSize(b: { widthCm: number; heightCm: number }): { width: number; height: number } {
  const aspect = b.widthCm / b.heightCm;
  // Print needs pixels: ~1.6 MP (1216x1344 for a full front) is what Flux 2 Klein
  // draws on the 6 GB card in well under a minute; its ceiling is 1536 a side.
  const area = 1280 * 1280;
  const w = Math.sqrt(area * aspect);
  const snap = (v: number) => Math.max(512, Math.min(1536, Math.round(v / 64) * 64));
  return { width: snap(w), height: snap(w / aspect) };
}

const clean = (s: unknown, max = 400): string => {
  if (typeof s !== "string") return "";
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  // Cut at a word, never mid-word: the card showed "… mid-strike, a b".
  const cut = t.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:—-]+$/, "") + "…";
};
const list = (v: unknown, max: number, each = 120): string[] =>
  Array.isArray(v) ? v.map((x) => clean(x, each)).filter(Boolean).slice(0, max) : [];

/**
 * Any brief — from a model, from the browser, from an old save — made safe.
 * Every write path goes through this, so a model answering with a 12-colour
 * palette, a placement that does not exist or 40 variations cannot reach the
 * drawer.
 */
export function cleanBrief(input: unknown, fallbackMode: CreateMode = "design"): DesignBrief {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const mode: CreateMode = ["design", "portrait", "meme", "style"].includes(String(o.mode)) ? (o.mode as CreateMode) : fallbackMode;
  const kind: ArtKind = (Object.keys(COMPOSITION) as ArtKind[]).includes(o.kind as ArtKind) ? (o.kind as ArtKind) : kindForMode(mode);
  const placement = placementOf(clean(o.placement, 30)).id;
  const shirt = hexToRgb(clean(o.shirtColor, 9)) ? clean(o.shirtColor, 9).toLowerCase() : "#111111";
  const palette = list(o.palette, 6, 9).filter((c) => hexToRgb(c)).map((c) => (c.startsWith("#") ? c : `#${c}`).toLowerCase());
  const size = printSize(kind, placement);
  const widthCm = Number(o.widthCm);
  const heightCm = Number(o.heightCm);
  const box = placementOf(placement);
  // Faces are only kept for a portrait — a model that fills `portrait` in on a
  // bear blacksmith must not put "1 person, kept recognisable" on the card.
  const portrait =
    kind !== "portrait"
      ? undefined
      : o.portrait && typeof o.portrait === "object"
      ? {
          subjects: Math.max(1, Math.min(6, Math.round(Number((o.portrait as Record<string, unknown>).subjects) || 1))),
          keep: list((o.portrait as Record<string, unknown>).keep, 8, 80),
          treatment: clean((o.portrait as Record<string, unknown>).treatment, 160) || "photoreal",
        }
        : { subjects: 1, keep: [], treatment: "photoreal" };
  return {
    mode,
    subject: clean(o.subject, 240),
    kind,
    composition: clean(o.composition, 400) || COMPOSITION[kind].rule,
    text: list(o.text, 4, 80),
    typography: clean(o.typography, 240),
    palette: palette.length ? palette : defaultPalette(shirt),
    shirtColor: shirt,
    placement,
    widthCm: widthCm > 2 && widthCm <= box.widthCm + 0.01 ? Math.round(widthCm * 10) / 10 : size.widthCm,
    heightCm: heightCm > 2 && heightCm <= box.heightCm + 0.01 ? Math.round(heightCm * 10) / 10 : size.heightCm,
    direction: clean(o.direction, 300),
    styleId: clean(o.styleId, 80) || undefined,
    keep: list(o.keep, 8),
    avoid: list(o.avoid, 8),
    transparent: o.transparent !== false,
    finish: o.finish === "fade" || o.finish === "cut" ? o.finish : undefined,
    refRole: o.refRole === "copy" || o.refRole === "inspire" ? o.refRole : undefined,
    portrait,
    variations: Math.max(1, Math.min(4, Math.round(Number(o.variations) || 1))),
  };
}

/**
 * A brief from the words alone, with no model. This is what the confirm card
 * shows when no AI key is set or every free model is down — so the person is
 * never stuck, and can still correct it by talking.
 */
export function draftBrief(mode: CreateMode, words: string, shirt?: string): DesignBrief {
  const kind = kindFromWords(words, mode);
  const text = quotedText(words);
  const shirtColor = shirt ?? shirtFromWords(words) ?? "#111111";
  const subject = words
    .replace(/["“”][^"“”]*["“”]/g, "")
    .replace(/\bfor (a|my|the)\s+\w+\s+(t-?shirt|tee|shirt|hoodie)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[,.;]+$/, "");
  const placement: Placement = kind === "logo" ? "front-chest" : "full-front";
  return cleanBrief(
    {
      mode,
      kind,
      subject: subject || (text[0] ? `the words “${text[0]}”` : "an original shirt graphic"),
      text,
      typography: text.length ? (kind === "meme" || kind === "typography" ? "chunky hand-drawn display lettering, the punchline biggest" : "bold display lettering locked to the artwork") : "",
      shirtColor,
      placement,
      transparent: !/\b(with|on) a (background|square|rectangle|scene)\b/i.test(words),
      portrait: kind === "portrait" ? { subjects: /\b(couple|us|both|two)\b/i.test(words) ? 2 : /\bfamily\b/i.test(words) ? 3 : 1, keep: [], treatment: "photoreal" } : undefined,
    },
    mode,
  );
}

/** The lines of the confirm card, in shirt terms — what a person reads before "Draw it". */
export function cardLines(b: DesignBrief, style?: Pick<ShirtStyle, "name"> | null): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [
    { label: "What", value: b.subject || "—" },
    { label: "Layout", value: b.composition },
  ];
  if (b.text.length) lines.push({ label: "Words", value: b.text.map((t) => `“${t}”`).join(" · ") + (b.typography ? ` — ${b.typography}` : "") });
  if (b.portrait) {
    const treatment = PORTRAIT_STYLES.find((p) => p.id === b.portrait!.treatment)?.label ?? b.portrait.treatment;
    lines.push({ label: "Faces", value: `${b.portrait.subjects} ${b.portrait.subjects === 1 ? "person" : "people"}, kept recognisable${b.portrait.keep.length ? ` — ${b.portrait.keep.join(", ")}` : ""} · ${treatment}` });
  }
  lines.push({ label: "Style", value: style?.name ?? (b.direction || "The artist's call") });
  lines.push({ label: "Inks", value: `${b.palette.length} colours for a ${shirtName(b.shirtColor)} shirt` });
  lines.push({ label: "Print", value: `${placementOf(b.placement).label} · ${b.widthCm} × ${b.heightCm} cm · 300 DPI · ${!b.transparent ? "with a background" : b.finish === "fade" ? "fades into the shirt, no border" : "transparent background"}` });
  if (b.keep.length) lines.push({ label: "Keep", value: b.keep.join(", ") });
  if (b.avoid.length) lines.push({ label: "Avoid", value: b.avoid.join(", ") });
  return lines;
}

export function shirtName(hex: string): string {
  const exact = Object.entries(COLOR_WORDS).find(([, v]) => v === hex.toLowerCase());
  if (exact) return exact[0];
  return luminance(hex) < 0.2 ? "dark" : luminance(hex) > 0.7 ? "light" : "mid-tone";
}

/** The shirt as a tone for the drawer — "black", "light", never "a black shirt". */
export function garmentTone(hex: string): string {
  return shirtName(hex);
}

/** Everything a drawer must NEVER do on a shirt graphic. */
export const SHIRT_NEGATIVE = [
  "t-shirt",
  "t-shirt mockup",
  "garment",
  "clothing",
  "shirt collar and sleeves",
  "person wearing a shirt",
  "fabric texture",
  "photograph",
  "poster",
  "rectangular frame",
  "square background panel",
  "picture border",
  "drop shadow on the background",
  "checkerboard transparency pattern",
  "gradient background",
  "full-frame scenery background",
  "watermark",
  "signature",
  "misspelled text",
  "extra words",
  "blurry edges",
  "tiny unreadable details",
];

/** The same list for art that keeps its scene: a photograph is welcome, an edge around it is not. */
const FADE_NEGATIVE = [
  ...SHIRT_NEGATIVE.filter((n) => !["photograph", "poster", "gradient background", "full-frame scenery background", "blurry edges"].includes(n)),
  "border",
  "outline around the design",
  "hard rectangular edge",
  "badge or shield shape",
  "torn paper edge",
  "white halo",
  "airbrushed plastic skin",
];

/** Neon and glow come from being asked for, never by default (the owner's shirt prompt). */
const NEON = /\b(neon|glow\w*|led)\b/i;

export interface FinishHints {
  /** What the person said this turn. */
  message?: string;
  style?: ShirtStyle | null;
}

/**
 * Fade or cut-out, for a design that has not been drawn yet. What the person
 * says wins, then the look they picked, then the kind: a realistic scene keeps
 * its scene and melts into the shirt; a badge or lettering is lifted off clean.
 */
export function finishFor(b: DesignBrief, hints: FinishHints = {}): Finish {
  const said = hints.message ?? "";
  if (/\b(cut ?out|no background|(remove|without|lose|drop|delete|take out) (the |a |any )?background|just the (person|people|subject|character))\b/i.test(said)) return "cut";
  if (/\b(keep|leave|with) (the |my |its )?(background|scene|setting)\b|\bfade\b/i.test(said)) return "fade";
  if (hints.style?.finish) return hints.style.finish;
  if (b.finish) return b.finish;
  if (["logo", "typography", "mascot", "vintage-emblem"].includes(b.kind)) return "cut";
  return wantsRealism(b, hints.style) ? "fade" : "cut";
}

export interface DrawPrompt {
  prompt: string;
  negative: string;
  key: KeyColor;
  /** How the surround is taken off after drawing. */
  finish: Finish;
  width: number;
  height: number;
}

/**
 * The words the drawer gets. One paragraph, flattened (Flow submits on Enter),
 * in the order the drawers weigh most: format first, subject, words, style,
 * print rules, then the background instruction LAST, said plainly twice,
 * because it is the instruction they most like to ignore.
 *
 * `variant` nudges the composition so four variations are four ideas, not
 * four near-copies.
 */
export function drawPrompt(b: DesignBrief, style?: ShirtStyle | null, variant = 0, opts: { refs?: number } = {}): DrawPrompt {
  const fade = b.transparent && b.finish === "fade";
  const key: KeyColor = fade ? { name: `${garmentTone(b.shirtColor)} fabric colour`, hex: b.shirtColor } : keyFor([...b.palette, ...(style?.colors ?? [])]);
  // The reference IS the picture: the same people in the same place, made into art.
  const fromPhoto = Boolean(opts.refs) && (b.kind === "portrait" || b.refRole === "copy");
  const size = drawSize(b);
  const parts: string[] = [];
  parts.push(
    // Never name the garment as the canvas: "artwork on a black shirt" makes
    // drawers paint the SHIRT (measured 29 Dec 2026 — 2 of 5 Flux draws came
    // back as a tee mockup on the key colour). The garment only sets contrast.
    `T-shirt print artwork for DTF printing, made for ${garmentTone(b.shirtColor)} fabric — only the artwork itself: no T-shirt, no garment, no clothing, no mockup, no model wearing it, not a rectangular poster.`,
  );
  if (fromPhoto && b.kind !== "portrait") {
    parts.push("Build it from the reference photo: keep the same people or objects, the same faces, pose, clothes and setting, all clearly recognisable, and raise the drama with light, colour and depth.");
  }
  if (b.kind === "portrait" && b.portrait) {
    const written = PORTRAIT_STYLES.find((p) => p.id === b.portrait!.treatment)?.instruction ?? b.portrait.treatment;
    // Photoreal's own words ask for a backdrop, which would frame a picture that is meant to fade.
    const treatment = fade ? written.replace(" — set inside a bold designed streetwear backdrop", "") : written;
    parts.push(
      `Portrait of the ${b.portrait.subjects === 1 ? "person" : `${b.portrait.subjects} people`} in the reference photo${b.portrait.subjects === 1 ? "" : "s"}, ${treatment}.`,
      `Keep every face recognisable: the same face shape, eyes, nose, mouth, hairline, skin tone and age${b.portrait.keep.length ? `, and keep ${b.portrait.keep.join(", ")}` : ""}.`,
    );
    if (b.subject) parts.push(b.subject + ".");
  } else {
    parts.push(`Subject: ${b.subject || "an original shirt graphic"}.`);
  }
  if (opts.refs && b.kind !== "portrait" && b.refRole !== "copy") {
    // Flux copies a reference's subject unless told otherwise: "a wolf instead of
    // the bear" came back as a bear in a wolf's apron (29 Dec 2026).
    parts.push(
      `The reference picture${opts.refs > 1 ? "s show" : " shows"} only the layout, style and finish to follow — draw the subject described here, not the character or object in the reference.`,
    );
  }
  // The portrait rule asks for a designed backdrop with an edge, which is a frame by another name.
  parts.push(`Composition: ${fade && b.composition === COMPOSITION[b.kind].rule ? FADE_LAYOUT : b.composition}.`);
  // Real first (owner, 29 Dec 2026): unless a drawn look was asked for, the
  // people and things in it look photographed, inside a designed backdrop.
  if (wantsRealism(b, style)) parts.push(REALISM);
  const backdrop = b.transparent && !fade && !style?.finish ? backdropFor(`${b.composition} ${b.direction}`, variant) : null;
  if (backdrop) parts.push(`Behind the subject, ${backdrop}.`);
  if (variant > 0) parts.push(VARIANTS[(variant - 1) % VARIANTS.length]);
  if (b.text.length) {
    parts.push(
      `Lettering, spelled exactly and nothing else: ${b.text.map((t) => `"${t}"`).join(", then ")}.${b.typography ? ` ${b.typography}.` : ""} Typography is part of the artwork, integrated with the illustration, never a plain sentence floating in the middle.`,
    );
  }
  if (style) parts.push(styleBlock(style, { noText: !b.text.length, scene: fade && !fromPhoto }));
  else if (b.direction) parts.push(`Art direction: ${b.direction}.`);
  // After the style, so a style built around lettering can't talk the drawer back into it.
  if (!b.text.length) parts.push("No text, no letters, no words, no title anywhere in the artwork.");
  parts.push(
    `Colours: ${b.palette.join(", ")}${b.palette.length ? "" : "a rich palette"} — strong contrast against ${garmentTone(b.shirtColor)} fabric, rich layered detail with real highlights and shadows, no hairlines.`,
  );
  if (b.keep.length) parts.push(`Keep exactly: ${b.keep.join(", ")}.`);
  if (b.avoid.length) parts.push(`Do not include: ${b.avoid.join(", ")}.`);
  if (!NEON.test(`${b.subject} ${b.direction} ${b.composition} ${b.typography} ${style?.name ?? ""} ${style?.traits.technique ?? ""} ${style?.traits.lighting ?? ""}`)) {
    parts.push("No neon outlines and no glow around the people: clean, natural photographic light.");
  }
  if (fade) {
    parts.push(FADE_RULE);
    parts.push(`The outermost margin on all four sides is one flat, solid ${key.name} (${key.hex}), and the scene dissolves gradually into exactly that colour.`);
  } else if (b.transparent) {
    parts.push(BACKDROP_RULE);
    parts.push(
      `Everything outside the design is one perfectly flat, solid ${key.name} (${key.hex}) from edge to edge — no shadow, no texture, no gradient, no floor, no vignette, no checkerboard. Never use ${key.name} inside the artwork.`,
    );
  } else {
    parts.push("The background is part of the design, shaped deliberately — not a square photo backdrop.");
  }
  return {
    prompt: parts.join(" ").replace(/\s+/g, " ").trim(),
    negative: [...(fade ? FADE_NEGATIVE : SHIRT_NEGATIVE), ...b.avoid].join(", "),
    key,
    finish: fade ? "fade" : "cut",
    width: size.width,
    height: size.height,
  };
}

/** Drawn looks the person can ask for; anything else is drawn real. */
const DRAWN_LOOK = /\b(cartoon|anime|vector|flat|comic|illustrat|sketch|pencil|ink drawing|watercolou?r|pixel|chibi|kawaii|line art|doodle|3d character|pixar|clip ?art|stencil|minimal|icon|logo|emblem)\b/i;

/** Real first: the photoreal block applies unless the brief, the style or the kind asks for a drawn look. */
export function wantsRealism(b: DesignBrief, style?: ShirtStyle | null): boolean {
  if (b.kind === "logo" || b.kind === "typography") return false;
  // A catalogue look says for itself whether it is a photograph.
  if (style?.finish && b.kind !== "portrait") {
    return !DRAWN_LOOK.test(`${b.subject} ${b.direction}`) && (style.finish === "fade" || /photo/i.test(style.traits?.technique ?? ""));
  }
  if (b.kind === "portrait") return !b.portrait || b.portrait.treatment === "photoreal";
  const said = `${b.subject} ${b.direction} ${b.composition} ${style ? `${style.name} ${style.traits?.technique ?? ""}` : ""}`;
  return !DRAWN_LOOK.test(said);
}

const REALISM =
  "Render it PHOTOREALISTIC — it should look like a real photograph: real skin texture and pores, individual hair strands, real catchlights in the eyes, real fabric, chrome and fur, natural key light with a crisp rim light, 85 mm lens, tack sharp. Not a painting, not a cartoon, not airbrushed plastic skin.";

const FADE_LAYOUT = "the main subject large and centred, faces clear, the setting around it kept but quieter, the title directly under or across the lower third, open space all round";

/** Handed to the drawer on every fading design. */
const FADE_RULE =
  "Keep the scene behind the subject. No frame, no border, no outline, no badge, no box: the picture has no visible edge, its outer parts break up softly into smoke, light, dust or loose fragments and disappear. The subject and the lettering stay solid and sharp and never touch the edge of the image.";

const VARIANTS = [
  "Variation: push the silhouette — a bolder, more dynamic pose and a tighter lockup.",
  "Variation: a different arrangement — move the lettering and change the camera angle on the subject.",
  "Variation: a more graphic, simplified take with fewer, bigger shapes.",
  "Variation: a more detailed, layered take with extra illustrated accents.",
];

/**
 * A refine: the brief changes ONLY where the person said, and what they want
 * kept is added to `keep` so the next drawing preserves it. The model fills
 * `patch`; this applies it, so a refine can never silently reset the size,
 * the shirt or the words.
 */
export function applyPatch(b: DesignBrief, patch: Partial<DesignBrief> | null | undefined): DesignBrief {
  if (!patch) return b;
  const merged: Record<string, unknown> = { ...b };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v) && !v.length && k !== "text" && k !== "avoid") continue;
    if (typeof v === "string" && !v.trim()) continue;
    merged[k] = v;
  }
  if (patch.keep) merged.keep = [...new Set([...b.keep, ...patch.keep])].slice(0, 8);
  // A new kind or placement reshapes the print box unless a size came with it.
  if ((patch.kind && patch.kind !== b.kind) || (patch.placement && patch.placement !== b.placement)) {
    if (!patch.widthCm) delete merged.widthCm;
    if (!patch.heightCm) delete merged.heightCm;
  }
  return cleanBrief(merged, b.mode);
}

/**
 * "Save style to Explore" when the AI reader can't be reached (the free models'
 * daily cap, 30 Dec 2026): the design's own confirmed plan already says how it
 * was made. Only HOW — never the subject or the words — so the style can dress
 * anything. The person can fine-tune it in Style mode.
 */
export function styleFromBrief(b: DesignBrief, previewAssetId?: string): ShirtStyle {
  const real = wantsRealism(b);
  const KIND: Record<ArtKind, string> = {
    illustration: "Illustrated", mascot: "Mascot", logo: "Emblem", typography: "Type-led", meme: "Punchline", portrait: "Portrait", streetwear: "Streetwear", "vintage-emblem": "Vintage badge",
  };
  const name = `${real ? "Photoreal" : KIND[b.kind]} ${b.transparent ? "cut-out" : "panel"} look`;
  const category = real ? "Realistic" : b.kind === "portrait" ? "Portraits" : b.kind === "typography" ? "Typography" : b.kind === "meme" ? "Funny" : b.kind === "streetwear" ? "Streetwear" : b.kind === "vintage-emblem" ? "Vintage" : b.kind === "mascot" ? "Mascots" : "Cinematic";
  const traits = {
    technique: real ? "photorealistic people and objects — real skin, hair, fabric and chrome — set inside a designed graphic backdrop" : `${KIND[b.kind].toLowerCase()} shirt artwork with confident, readable shapes`,
    medium: real ? "photograph composited with airbrushed and printed graphic elements" : "digital illustration built for DTF print",
    typography: b.text.length ? b.typography || "big display lettering locked into the art, overlapping the scene" : "no lettering — the picture carries it",
    palette: b.palette.length ? `${b.palette.length} inks: ${b.palette.join(", ")}, chosen for a ${b.shirtColor} shirt` : "a rich palette with strong contrast against the shirt",
    shading: real ? "natural photographic shading with real highlights and shadows" : "bold shading in a few tones",
    texture: real ? "true photographic texture inside, clean print graphics outside" : "clean flat ink with light print grain",
    linework: real ? "no outlines on the photograph; crisp designed edges on the backdrop" : "confident even outlines",
    composition: COMPOSITION[b.kind].rule,
    lighting: real ? "one cinematic key light with a crisp rim light, shared by the subject and the backdrop" : "flat graphic light",
    depth: "the subject in front, the designed backdrop behind, heads or props breaking past its edge",
    effects: "glow, smoke or spray kept inside the design's own edge",
    detail: "rich in the focal point, simpler towards the edges; nothing finer than about 1.5 mm at print size",
    aesthetic: real ? "photoreal streetwear graphic, like a premium bootleg tee" : `${KIND[b.kind].toLowerCase()} streetwear graphic`,
    background: b.transparent ? "one contained shape with a designed edge and a wide margin; transparent outside" : "a full designed panel",
  };
  return cleanStyle({
    name,
    category,
    description: `${traits.technique}. ${traits.composition}. ${traits.lighting}.`,
    traits,
    colors: b.palette,
    origin: "read",
    referenceAssetId: previewAssetId,
    previewAssetId,
  });
}

