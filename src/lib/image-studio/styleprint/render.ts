// ---------------------------------------------------------------------------
// Image Studio › Styleprint — turning a spec into instructions for ONE model.
//
// This file is the seam the whole architecture turns on. `StyleSpec` is the
// aesthetic and knows nothing about any model; `ImageModel` knows its dialect
// and its limits; this is the only place the two meet. Adding a model means
// adding an object to models.ts and, at most, a branch here — never touching a
// saved Styleprint, which is what lets a style from last month work with a
// model that shipped this week.
//
// Two rules it enforces, in both dialects:
//
//   1. THE SUBJECT LEADS. What the person asked for is stated first and
//      stated plainly. A style that buries "a man outside a luxury car" under
//      four hundred words of grain and falloff produces grain and falloff.
//   2. THE REFERENCE IS NOT THE TARGET. Every render carries the anti-copy
//      negatives, written into the prose when the model takes no negative
//      prompt of its own.
// ---------------------------------------------------------------------------

import type { ImageModel } from "./models";
import { ANTI_COPY, keywordLine, styleText } from "./spec";
import { FACETS, type FacetId, type StyleSpec } from "./types";

/** Facets in the order a photographer would describe a look out loud. */
const SPOKEN_ORDER: FacetId[] = [
  "technique",
  "lighting",
  "contrast",
  "color",
  "camera",
  "lens",
  "motion",
  "texture",
  "composition",
  "background",
  "subject",
  "flaws",
  "mood",
  "signature",
];

export interface RenderRequest {
  /** The person's own words. Never rewritten, never reordered. */
  prompt: string;
  spec: StyleSpec;
  model: ImageModel;
  /** Their own negative prompt, if the model takes one. */
  negative?: string;
  /** Set when a reference image is attached, so the style is told its job. */
  hasReference?: boolean;
}

export interface Rendered {
  /** What is sent to the model. */
  prompt: string;
  /** The negative prompt, or "" when this model takes none. */
  negative: string;
  /** The four blocks, so the workspace can show exactly what will be sent. */
  blocks: { label: string; text: string }[];
}

/** The filled facets, in spoken order, each with its label. */
function spoken(spec: StyleSpec): { id: FacetId; label: string; text: string }[] {
  return SPOKEN_ORDER.map((id) => ({
    id,
    label: FACETS.find((f) => f.id === id)!.label,
    text: (spec.facets[id] ?? "").trim().replace(/\s*[.;]+$/, ""),
  })).filter((f) => f.text);
}

function styleSentences(spec: StyleSpec): string[] {
  return spoken(spec).map((f) => f.text);
}

/**
 * The style as one paragraph, for a diffusion model.
 *
 * Capped, deliberately. Past roughly 150 words a diffusion model stops
 * weighting the tail at all, so an uncapped spec does not make the style
 * stronger — it makes the facets at the end of the list free-floating noise
 * while quietly crowding out the subject.
 */
function styleProse(spec: StyleSpec, maxWords = 150): string {
  const parts: string[] = [];
  let words = 0;
  // The signature traits lead: they are the few words that make the look
  // itself, and the 150-word cap below drops whatever comes LAST.
  for (const s of [...(spec.overview?.traits ?? []), ...styleSentences(spec), ...spec.positive]) {
    const n = s.split(/\s+/).length;
    if (words + n > maxWords) break;
    parts.push(s);
    words += n;
  }
  return parts.join(", ");
}

/**
 * The style as it is SAID to a model.
 *
 * The styleprint when the style has one — the owner's rule of 28 Dec 2026:
 * the deliverable is a reusable creative prompt, so that prompt is also what
 * gets sent. The facet list is the fallback for a style read before then,
 * which is the only thing those styles ever had.
 */
function styleBody(spec: StyleSpec): { text: string; from: "prompt" | "facets" } {
  const own = styleText(spec);
  if (own.from === "prompt") return own;
  return { text: styleProse(spec), from: "facets" };
}

export function render(req: RenderRequest): Rendered {
  const subject = req.prompt.replace(/\s+/g, " ").trim();
  const negatives = [...ANTI_COPY, ...req.spec.negative.filter((n) => !ANTI_COPY.includes(n)), ...(req.negative ? [req.negative] : [])];
  const refLine = req.hasReference
    ? "A reference image is attached: keep the subject's identity and the composition it shows, and apply the visual style described above to it."
    : "";

  const body = styleBody(req.spec);
  const keywords = keywordLine(req.spec);

  if (req.model.dialect === "layered") {
    const blocks = [
      { label: "Subject", text: subject },
      // The terms lead: one real term ("Trypophobia", "Chromatic Aberration")
      // moves a model further than the sentence that describes the same thing.
      { label: "Keywords", text: keywords },
      { label: "Visual style", text: body.text },
      // A style read before the styleprint existed has only its facets, so it
      // still gets them — and a style that has a styleprint does not, because
      // a heading list beside the prose is the report this replaced.
      { label: "Signature", text: body.from === "prompt" ? "" : (req.spec.overview?.traits ?? []).join(", ") },
      { label: "Also", text: req.spec.positive.join(", ") },
      { label: "Never", text: negatives.join(", ") },
    ].filter((b) => b.text.trim());

    const prompt = [
      `Make this picture: ${subject}.`,
      refLine,
      "",
      "Render it in this visual style. The style decides how the picture LOOKS; it never decides what the picture is OF, and it must not reproduce any photograph it was derived from.",
      "",
      ...blocks.slice(1).map((b) => `${b.label.toUpperCase()}: ${b.text}`),
    ]
      .filter((l) => l !== undefined && l !== null)
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    // This dialect is for models with no negative-prompt field: the "NEVER"
    // block above is already carrying them, so nothing is returned separately.
    return { prompt, negative: req.model.negative ? negatives.join(", ") : "", blocks };
  }

  // prose — one paragraph, subject first.
  const style = [keywords, body.text].filter(Boolean).join(". ");
  const prompt = [subject, style, refLine].filter(Boolean).join(". ").replace(/\.\s*\./g, ".").trim();
  const blocks = [
    { label: "Subject", text: subject },
    { label: "Visual style", text: style },
    { label: "Negative", text: req.model.negative ? negatives.join(", ") : "(folded into the style text — this model takes no negative prompt)" },
  ];
  return { prompt, negative: req.model.negative ? negatives.join(", ") : "", blocks };
}

/**
 * The prompt used to PROVE a style, on a subject the reference never had.
 *
 * Three fixed subjects, chosen to be ordinary and unrelated to each other: if
 * a style survives all three it is a style, and if it quietly redraws the
 * reference instead, one of these will show it.
 */
export const PROOF_SUBJECTS = [
  "a person walking along a city street at night",
  "a person getting into a car",
  "a close candid portrait of someone mid-laugh",
] as const;

/** What each proof slot is for, said to the person waiting on it. */
export const PROOF_LABELS = [
  "A night street — does the light hold?",
  "A car door — does it hold on a different shape?",
  "A close portrait — does it hold on a face?",
] as const;

/** A short, quiet subject for a style's own card picture. */
export const COVER_SUBJECT = "a single person standing still, seen from the chest up";
