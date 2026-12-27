// tools/styleprint-gallery/render.ts
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// src/lib/image-studio/styleprint/models.ts
var MODELS = [
  {
    id: "flux2-klein",
    name: "Flux 2 Klein",
    lane: "local",
    dialect: "prose",
    cost: "Free \u2014 drawn on your own card",
    ratios: ["3:4", "1:1", "4:3", "16:9", "9:16"],
    maxSide: 1536,
    maxCount: 4,
    negative: true,
    // True because the BROWSER carries them to WanGP. See the lane note above.
    references: true,
    speed: "about a minute each",
    ready: true
  },
  {
    id: "gemini-image",
    name: "Gemini 3.1 Flash Image",
    remote: "google/gemini-3.1-flash-image",
    lane: "paid",
    dialect: "layered",
    cost: "2 of today's AI actions per image",
    ratios: ["3:4", "1:1", "4:3", "16:9", "9:16", "21:9"],
    maxSide: 2048,
    maxCount: 4,
    negative: false,
    references: true,
    speed: "a few seconds each",
    ready: true
  }
];

// src/lib/image-studio/styleprint/types.ts
var FACET_IDS = [
  "lighting",
  "color",
  "camera",
  "lens",
  "composition",
  "texture",
  "motion",
  "technique",
  "mood",
  "contrast",
  "background",
  "flaws",
  "subject",
  "signature"
];
var FACETS = [
  { id: "lighting", label: "Lighting", profile: "lighting", hard: true, prompt: "light direction, quality (hard/soft), source size and distance, falloff, how many sources" },
  { id: "color", label: "Colour grade", profile: "color", prompt: "palette, grade, cast, saturation, where colour sits in highlights, mids and shadows" },
  { id: "camera", label: "Camera", profile: "camera", prompt: "camera type and era, height, angle, how deliberately it was held" },
  { id: "lens", label: "Lens & depth", profile: "camera", prompt: "focal length, aperture feel, depth of field, where focus lands, distortion" },
  { id: "composition", label: "Composition", profile: "composition", hard: true, prompt: "framing, where the subject sits, crop, negative space, horizon, how composed it is" },
  { id: "texture", label: "Texture & grain", profile: "texture", prompt: "grain structure and size, noise, sharpening, surface detail, any medium texture" },
  { id: "motion", label: "Sharpness & motion", profile: "texture", prompt: "overall sharpness, motion blur, shutter feel, what is frozen and what is smeared" },
  { id: "technique", label: "Technique", profile: "camera", hard: true, prompt: "the photographic or artistic technique and medium \u2014 how this image was physically made" },
  { id: "mood", label: "Atmosphere", profile: "mood", prompt: "mood, emotional register, what the picture feels like to look at" },
  { id: "contrast", label: "Contrast & exposure", profile: "lighting", prompt: "contrast curve, exposure, highlight and shadow behaviour, dynamic range" },
  { id: "background", label: "Background", profile: "composition", prompt: "how the background is treated \u2014 separation, falloff, blur, legibility" },
  { id: "flaws", label: "Imperfections", profile: "texture", prompt: "artefacts and flaws kept on purpose: flare, fringing, leaks, stamps, vignetting, banding" },
  { id: "subject", label: "Subject treatment", profile: "composition", prompt: "how subjects are treated in general \u2014 posed or caught, where they look, how they are lit. NEVER who the subject is" },
  { id: "signature", label: "What makes it distinctive", profile: "mood", hard: true, prompt: "the one thing that makes this look itself and not a neighbouring look" }
];
var FACET_BY_ID = Object.fromEntries(FACETS.map((f) => [f.id, f]));

// src/lib/image-studio/styleprint/spec.ts
var MAX_FACET = 420;
var MAX_PHRASE = 90;
var MAX_PHRASES = 14;
var ANTI_COPY = [
  "a recreation of any reference photograph",
  "the specific person, place, garment or event from the reference",
  "copying a source image rather than applying its look"
];
function emptySpec() {
  return {
    facets: Object.fromEntries(FACET_IDS.map((f) => [f, ""])),
    positive: [],
    negative: [...ANTI_COPY]
  };
}
function text(v, max) {
  if (typeof v !== "string") return "";
  return v.replace(/\u0000/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}
function phrases(v, max = MAX_PHRASES) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const item of v) {
    const t = text(item, MAX_PHRASE).replace(/^[-•*\s]+/, "");
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= max) break;
  }
  return out;
}
var SUBJECT_PATTERNS = [
  { re: /\b(?:wearing|dressed in|in a|in an)\s+[a-z-]*\s*(?:dress|suit|gown|jacket|hoodie|t-?shirt|coat|uniform|jersey|bikini|lingerie)\b/gi, why: "wardrobe" },
  { re: /\b(?:at|on|in)\s+the\s+(?:red carpet|premiere|afterparty|wedding|concert|stadium|beach|airport|gala|awards?)\b/gi, why: "a particular place" },
  { re: /\b(?:a|the)\s+(?:man|woman|girl|boy|child|model|singer|rapper|actor|actress|celebrity)\s+(?:called|named)\s+\p{Lu}[\p{L}'-]*/gu, why: "a named person" },
  { re: /\b(?:holding|carrying|riding|driving)\s+(?:a|an|the)\s+[a-z-]+/gi, why: "a particular prop" }
];
function scrubSubject(value) {
  let out = value;
  const removed = [];
  for (const { re } of SUBJECT_PATTERNS) {
    out = out.replace(new RegExp(re.source, re.flags), (m) => {
      removed.push(m.trim());
      return "";
    });
  }
  out = out.replace(/\s*,\s*(?=[,.;])/g, "").replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1").replace(/^[\s,;.]+/, "").replace(/[\s,;]+$/, "").trim();
  return { text: out, removed };
}
function cleanSpec(input) {
  const raw = input ?? {};
  const rawFacets = raw.facets ?? {};
  const spec = emptySpec();
  const scrubbed = [];
  for (const id of FACET_IDS) {
    const { text: clean, removed } = scrubSubject(text(rawFacets[id], MAX_FACET));
    spec.facets[id] = clean;
    scrubbed.push(...removed);
  }
  spec.positive = phrases(raw.positive);
  const theirs = phrases(raw.negative).filter((n) => !ANTI_COPY.some((a) => a.toLowerCase() === n.toLowerCase()));
  spec.negative = [...ANTI_COPY, ...theirs].slice(0, MAX_PHRASES + ANTI_COPY.length);
  const overview = cleanOverview(raw.overview);
  if (overview) {
    spec.overview = overview.overview;
    scrubbed.push(...overview.removed);
  }
  return { spec, scrubbed: [...new Set(scrubbed)] };
}
var MAX_SUBTITLE = 40;
var MAX_TRAIT = 60;
var MAX_TRAITS = 7;
var OVERVIEW_MAX_WORDS = 130;
function capWords(text2, max) {
  const words = text2.split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(" ");
  const cut = words.slice(0, max).join(" ");
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.endsWith(".") ? cut.length - 1 : -1);
  return end > cut.length * 0.5 ? cut.slice(0, end + 1) : `${cut.replace(/[,;:\s]+$/, "")}.`;
}
function cleanOverview(input) {
  if (!input || typeof input !== "object") return null;
  const raw = input;
  const removed = [];
  const scrub = (v) => {
    const r = scrubSubject(v);
    removed.push(...r.removed);
    return r.text;
  };
  const description = capWords(scrub(text(raw.description, 1400)), OVERVIEW_MAX_WORDS);
  const traits = phrases(raw.traits, MAX_TRAITS).map((t) => scrub(clip(t.replace(/\.$/, ""), MAX_TRAIT))).filter((t) => t.length > 2);
  if (!description && !traits.length) return null;
  return {
    overview: { subtitle: text(raw.subtitle, MAX_SUBTITLE).replace(/["']/g, ""), description, traits },
    removed
  };
}
function clip(text2, max) {
  if (text2.length <= max) return text2;
  const cut = text2.slice(0, max);
  const space = cut.lastIndexOf(" ");
  const kept = space > max * 0.5 ? cut.slice(0, space) : cut;
  return `${kept.replace(/[,;:\s]+$/, "")}\u2026`;
}

// src/lib/image-studio/styleprint/render.ts
var SPOKEN_ORDER = [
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
  "signature"
];
function spoken(spec) {
  return SPOKEN_ORDER.map((id) => ({
    id,
    label: FACETS.find((f) => f.id === id).label,
    text: (spec.facets[id] ?? "").trim().replace(/\s*[.;]+$/, "")
  })).filter((f) => f.text);
}
function styleSentences(spec) {
  return spoken(spec).map((f) => f.text);
}
function styleProse(spec, maxWords = 150) {
  const parts = [];
  let words = 0;
  for (const s of [...spec.overview?.traits ?? [], ...styleSentences(spec), ...spec.positive]) {
    const n = s.split(/\s+/).length;
    if (words + n > maxWords) break;
    parts.push(s);
    words += n;
  }
  return parts.join(", ");
}
function render(req) {
  const subject = req.prompt.replace(/\s+/g, " ").trim();
  const negatives = [...ANTI_COPY, ...req.spec.negative.filter((n) => !ANTI_COPY.includes(n)), ...req.negative ? [req.negative] : []];
  const refLine = req.hasReference ? "A reference image is attached: keep the subject's identity and the composition it shows, and apply the visual style described above to it." : "";
  if (req.model.dialect === "layered") {
    const blocks2 = [
      { label: "Subject", text: subject },
      // What makes the look recognisable, before the recipe that produces it.
      { label: "Signature", text: (req.spec.overview?.traits ?? []).join(", ") },
      { label: "Visual style", text: spoken(req.spec).map((f) => `${f.label}: ${f.text}.`).join(" ") },
      { label: "Also", text: req.spec.positive.join(", ") },
      { label: "Never", text: negatives.join(", ") }
    ].filter((b) => b.text.trim());
    const prompt2 = [
      `Make this picture: ${subject}.`,
      refLine,
      "",
      "Render it in this visual style. The style decides how the picture LOOKS; it never decides what the picture is OF, and it must not reproduce any photograph it was derived from.",
      "",
      ...blocks2.slice(1).map((b) => `${b.label.toUpperCase()}: ${b.text}`)
    ].filter((l) => l !== void 0 && l !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    return { prompt: prompt2, negative: req.model.negative ? negatives.join(", ") : "", blocks: blocks2 };
  }
  const style = styleProse(req.spec);
  const prompt = [subject, style, refLine].filter(Boolean).join(". ").replace(/\.\s*\./g, ".").trim();
  const blocks = [
    { label: "Subject", text: subject },
    { label: "Visual style", text: style },
    { label: "Negative", text: req.model.negative ? negatives.join(", ") : "(folded into the style text \u2014 this model takes no negative prompt)" }
  ];
  return { prompt, negative: req.model.negative ? negatives.join(", ") : "", blocks };
}

// src/lib/image-studio/styleprint/gallery.ts
var GALLERY = {
  "aerochrome-false": [
    { subject: "a single wooden chair in the middle of an empty room", src: "/styleprint/aerochrome-false-1.webp", tint: "rgb(248 232 152)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/aerochrome-false-2.webp", tint: "rgb(24 152 200)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/aerochrome-false-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "bleach-bypass-field": [
    { subject: "a person sitting alone in a parked car, seen through the windscreen", src: "/styleprint/bleach-bypass-field-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/bleach-bypass-field-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/bleach-bypass-field-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "catalog-plate": [
    { subject: "one model standing full length against a plain wall, weight on one hip", src: "/styleprint/catalog-plate-1.webp", tint: "rgb(248 248 248)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/catalog-plate-2.webp", tint: "rgb(248 248 248)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/catalog-plate-3.webp", tint: "rgb(248 248 248)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "cel-dusk": [
    { subject: "a person sitting alone in a parked car, seen through the windscreen", src: "/styleprint/cel-dusk-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/cel-dusk-2.webp", tint: "rgb(248 248 232)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/cel-dusk-3.webp", tint: "rgb(232 232 216)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "cibachrome-gloss": [
    { subject: "one model standing full length against a plain wall, weight on one hip", src: "/styleprint/cibachrome-gloss-1.webp", tint: "rgb(168 200 216)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/cibachrome-gloss-2.webp", tint: "rgb(8 24 24)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/cibachrome-gloss-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "cold-luxury": [
    { subject: "one model standing full length against a plain wall, weight on one hip", src: "/styleprint/cold-luxury-1.webp", tint: "rgb(88 88 88)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/cold-luxury-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/cold-luxury-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "corner-camera": [
    { subject: "a single wooden chair in the middle of an empty room", src: "/styleprint/corner-camera-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/corner-camera-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/corner-camera-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "cross-process-club": [
    { subject: "a singer at a microphone on a small stage, caught mid-phrase", src: "/styleprint/cross-process-club-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/cross-process-club-2.webp", tint: "rgb(8 24 24)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/cross-process-club-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "crt-rephotograph": [
    { subject: "a single wooden chair in the middle of an empty room", src: "/styleprint/crt-rephotograph-1.webp", tint: "rgb(24 24 24)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/crt-rephotograph-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/crt-rephotograph-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "direct-flash": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/direct-flash-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/direct-flash-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/direct-flash-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "disposable-summer": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/disposable-summer-1.webp", tint: "rgb(40 40 24)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/disposable-summer-2.webp", tint: "rgb(24 40 24)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/disposable-summer-3.webp", tint: "rgb(72 72 56)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "dreamy-diffusion": [
    { subject: "a close portrait of one person looking just past the camera, head and shoulders", src: "/styleprint/dreamy-diffusion-1.webp", tint: "rgb(248 248 248)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/dreamy-diffusion-2.webp", tint: "rgb(248 248 248)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/dreamy-diffusion-3.webp", tint: "rgb(248 248 248)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "dye-transfer-plate": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/dye-transfer-plate-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/dye-transfer-plate-2.webp", tint: "rgb(8 24 24)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/dye-transfer-plate-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "flat-lay-grid": [
    { subject: "one model standing full length against a plain wall, weight on one hip", src: "/styleprint/flat-lay-grid-1.webp", tint: "rgb(216 216 200)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/flat-lay-grid-2.webp", tint: "rgb(232 232 232)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/flat-lay-grid-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "flatbed-scanograph": [
    { subject: "a single wooden chair in the middle of an empty room", src: "/styleprint/flatbed-scanograph-1.webp", tint: "rgb(104 152 152)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/flatbed-scanograph-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/flatbed-scanograph-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "fog-fable": [
    { subject: "a person sitting alone in a parked car, seen through the windscreen", src: "/styleprint/fog-fable-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/fog-fable-2.webp", tint: "rgb(8 24 24)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/fog-fable-3.webp", tint: "rgb(200 216 216)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "followspot-haze": [
    { subject: "a singer at a microphone on a small stage, caught mid-phrase", src: "/styleprint/followspot-haze-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/followspot-haze-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/followspot-haze-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "gatefold-rock": [
    { subject: "a singer at a microphone on a small stage, caught mid-phrase", src: "/styleprint/gatefold-rock-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/gatefold-rock-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/gatefold-rock-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "gel-split-studio": [
    { subject: "a close portrait of one person looking just past the camera, head and shoulders", src: "/styleprint/gel-split-studio-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/gel-split-studio-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/gel-split-studio-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "glass-render": [
    { subject: "a single wooden chair in the middle of an empty room", src: "/styleprint/glass-render-1.webp", tint: "rgb(24 24 24)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/glass-render-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/glass-render-3.webp", tint: "rgb(24 24 24)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "grindhouse-print": [
    { subject: "a person sitting alone in a parked car, seen through the windscreen", src: "/styleprint/grindhouse-print-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/grindhouse-print-2.webp", tint: "rgb(24 24 24)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/grindhouse-print-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "lace-light": [
    { subject: "a close portrait of one person looking just past the camera, head and shoulders", src: "/styleprint/lace-light-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/lace-light-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/lace-light-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "mixtape-xerox": [
    { subject: "a singer at a microphone on a small stage, caught mid-phrase", src: "/styleprint/mixtape-xerox-1.webp", tint: "rgb(248 248 248)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/mixtape-xerox-2.webp", tint: "rgb(232 232 232)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/mixtape-xerox-3.webp", tint: "rgb(248 248 232)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "neon-underground": [
    { subject: "a singer at a microphone on a small stage, caught mid-phrase", src: "/styleprint/neon-underground-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/neon-underground-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/neon-underground-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "newsprint-halftone": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/newsprint-halftone-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/newsprint-halftone-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/newsprint-halftone-3.webp", tint: "rgb(232 216 200)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "overcast-document": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/overcast-document-1.webp", tint: "rgb(232 248 248)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/overcast-document-2.webp", tint: "rgb(232 248 248)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/overcast-document-3.webp", tint: "rgb(248 248 248)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "paparazzi": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/paparazzi-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/paparazzi-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/paparazzi-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "peel-apart": [
    { subject: "a close portrait of one person looking just past the camera, head and shoulders", src: "/styleprint/peel-apart-1.webp", tint: "rgb(248 248 248)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/peel-apart-2.webp", tint: "rgb(232 232 232)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/peel-apart-3.webp", tint: "rgb(248 248 232)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "ring-flash-gloss": [
    { subject: "one model standing full length against a plain wall, weight on one hip", src: "/styleprint/ring-flash-gloss-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/ring-flash-gloss-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/ring-flash-gloss-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "riso-two-colour": [
    { subject: "a single wooden chair in the middle of an empty room", src: "/styleprint/riso-two-colour-1.webp", tint: "rgb(248 232 232)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/riso-two-colour-2.webp", tint: "rgb(88 56 120)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/riso-two-colour-3.webp", tint: "rgb(248 232 216)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "shift-lens-facade": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/shift-lens-facade-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/shift-lens-facade-2.webp", tint: "rgb(200 216 232)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/shift-lens-facade-3.webp", tint: "rgb(232 232 248)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "sodium-hour": [
    { subject: "a person sitting alone in a parked car, seen through the windscreen", src: "/styleprint/sodium-hour-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/sodium-hour-2.webp", tint: "rgb(8 24 24)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/sodium-hour-3.webp", tint: "rgb(8 24 24)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "stadium-strobe": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/stadium-strobe-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/stadium-strobe-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/stadium-strobe-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "street-grain": [
    { subject: "a person walking alone along a wet city street at night, seen from across the road", src: "/styleprint/street-grain-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/street-grain-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/street-grain-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "studio-beauty": [
    { subject: "a close portrait of one person looking just past the camera, head and shoulders", src: "/styleprint/studio-beauty-1.webp", tint: "rgb(152 168 184)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/studio-beauty-2.webp", tint: "rgb(136 152 152)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/studio-beauty-3.webp", tint: "rgb(104 136 152)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "three-strip": [
    { subject: "a person sitting alone in a parked car, seen through the windscreen", src: "/styleprint/three-strip-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/three-strip-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/three-strip-3.webp", tint: "rgb(248 248 248)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "venetian-noir": [
    { subject: "a person sitting alone in a parked car, seen through the windscreen", src: "/styleprint/venetian-noir-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/venetian-noir-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/venetian-noir-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "wet-plate": [
    { subject: "a close portrait of one person looking just past the camera, head and shoulders", src: "/styleprint/wet-plate-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/wet-plate-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/wet-plate-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "window-film": [
    { subject: "a close portrait of one person looking just past the camera, head and shoulders", src: "/styleprint/window-film-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/window-film-2.webp", tint: "rgb(8 24 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/window-film-3.webp", tint: "rgb(152 152 136)", width: 768, height: 960, model: "flux2-klein" }
  ],
  "y2k-camcorder": [
    { subject: "a single wooden chair in the middle of an empty room", src: "/styleprint/y2k-camcorder-1.webp", tint: "rgb(8 8 8)", width: 1024, height: 1280, model: "flux2-klein" },
    { subject: "two people talking on a doorstep, one half-turned away", src: "/styleprint/y2k-camcorder-2.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" },
    { subject: "a person getting out of a car, one foot already on the kerb", src: "/styleprint/y2k-camcorder-3.webp", tint: "rgb(8 8 8)", width: 768, height: 960, model: "flux2-klein" }
  ]
};

// src/lib/image-studio/styleprint/seedDef.ts
var DEFAULT_LOOK = {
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
  Retro: "disposable"
};

// src/lib/image-studio/styleprint/productions/family-fantasy.ts
var FAMILY_FANTASY = [
  {
    slug: "million-dollar-birthday",
    name: "The Million Dollar Birthday",
    category: "Family",
    description: "A luxury birthday shoot: a custom-built decor wall, a towering cake, gold details and editorial light, so a party becomes a magazine-grade set of keepsake portraits.",
    age: 4,
    uses: 0,
    favorites: 0,
    subject: "a birthday child with a mother and a father leaning in close behind a tall layered cake",
    facets: {
      lighting: "Large soft strip lights camera-left and a gold-bounced fill from below, with a thin warm rim light from behind that makes every balloon and sequin glow. No harsh shadows anywhere.",
      color: "Champagne gold, blush pink and ivory, with one deep accent colour repeated three times across the set so it feels designed.",
      camera: "Full-frame studio camera on a tripod at chest height, shot slightly low so the cake and decor feel monumental.",
      lens: "85mm at f/2.8 for the group portraits, a 35mm for the wide reveal showing the whole decor wall.",
      composition: "Symmetrical hero frame: the cake centred on a styled table, a sculpted balloon arch and an oversized backdrop framing the group, generous clear space above for a name.",
      texture: "Real gloss and sparkle: metallic foil, satin ribbon, sugar-work, glitter dust on the table, and clean retouched skin with natural pores intact.",
      motion: "One frozen burst of confetti or sparkle hanging in the air, everything else perfectly still.",
      technique: "A fully custom-built party set photographed like an editorial campaign, with a hand-lettered oversized number sculpted in foil and flowers as the hero prop.",
      mood: "Celebratory, generous, a little extravagant, the best day of the year.",
      contrast: "Medium and glowing; whites stay creamy, golds stay rich, blacks lifted slightly.",
      background: "A bespoke floor-to-ceiling decor wall of layered balloons, florals, mirrored panels and warm string lights, with a soft shimmering curtain at the edges.",
      flaws: "None on purpose; at most a single loose ribbon curl that feels alive.",
      subject: "Everyone close, leaning toward the centre, the guest of honour slightly forward and lit brightest, eyes to the lens with real laughing expressions.",
      signature: "The monumental cake-and-number centrepiece lit with a gold rim, like a product launch for a birthday."
    },
    positive: ["luxury birthday set", "custom decor wall", "towering cake", "gold rim light", "editorial party portrait", "confetti burst", "oversized foil number"],
    negative: ["cheap party store look", "flat flash", "cluttered table", "plastic skin", "dim room", "crooked decor"]
  },
  {
    slug: "frontier-family-western",
    name: "The Cowboy Family",
    category: "Family",
    description: "A cinematic frontier portrait of a whole family cast as one coordinated Western crew, shot on a dusty ranch set at golden hour like a classic widescreen movie still.",
    age: 9,
    uses: 0,
    favorites: 0,
    subject: "a family of four standing side by side in a dusty open yard facing the camera",
    facets: {
      lighting: "Low late-afternoon sun from behind-left, golden and long, with a warm reflector bouncing fill back onto faces and dust glowing in the beams.",
      color: "Burnt orange, saddle brown, faded denim blue and bone white, with a gently desaturated sky of pale teal.",
      camera: "Cinema camera on a low tripod, shot from knee height looking slightly up to make the group heroic.",
      lens: "Anamorphic 40mm with horizontal flares, oval bokeh and a slight softness at the edges.",
      composition: "Wide 2.39:1 frame, the family spread in a staggered line like a Western ensemble with the tallest in the centre, a weathered barn and fence receding behind them, big sky above.",
      texture: "Worn leather, dust, rope, cracked wood and woven cotton, with a fine filmic grain over everything.",
      motion: "Dust drifting across the ground and a slight breeze lifting hats and scarves, caught mid-sway.",
      technique: "A staged ranch set with hay bales, a wagon wheel and a hitching rail, graded like a classic frontier feature with warm shadows and a gentle bleach edge.",
      mood: "Proud, wry, quietly heroic, like a family that has ridden into town together.",
      contrast: "Strong but warm; deep brown shadows, glowing highlights, a slightly crushed black point.",
      background: "Open prairie, a rust-red barn, a wooden fence line and a faint far mesa under a hazy golden sky.",
      flaws: "Anamorphic lens flare streaks across one side, a few specks of dust on the lens.",
      subject: "Stances wide and confident, chins level, some with a half-smile and squint, each person angled slightly differently while their outfits read as one coordinated crew.",
      signature: "The low, wide, sun-flared widescreen frame that makes an ordinary family look like the cast of a frontier film."
    },
    positive: ["frontier ranch set", "golden hour", "anamorphic widescreen", "dust in the light", "coordinated western crew", "cinematic still", "weathered wood"],
    negative: ["modern buildings", "flat midday light", "cartoon", "clean studio backdrop", "plastic costume look", "oversaturated"]
  },
  {
    slug: "origin-story-heroes",
    name: "The Superhero Family",
    category: "Family",
    description: "Every family member becomes an original hero with a made-up identity, matching colour-coded gear and a power effect, shown in a dynamic team pose on a stylised city rooftop.",
    age: 6,
    uses: 0,
    favorites: 0,
    subject: "two adults and two children striking a team pose together on a rooftop",
    facets: {
      lighting: "Dramatic backlight from a huge low sun or moon behind the group, hard rim light on every edge, and coloured gels (one per hero) splashing onto the nearest surfaces.",
      color: "A saturated team palette: each member owns one bold colour, all unified by a deep indigo night sky and warm orange horizon.",
      camera: "Low camera on the rooftop floor shooting upward, wide and slightly tilted for a dynamic angle.",
      lens: "Ultra-wide 18mm with strong perspective stretch, making the group tower over the city.",
      composition: "A pyramid team formation with the smallest hero in the most daring forward pose, capes and scarves streaming in one direction, a glowing skyline and one searchlight beam behind them.",
      texture: "Sleek stitched fabric panels, metallic emblems, glowing seams, and stylised comic-grain halftone speckle in the sky.",
      motion: "Capes whipping hard, hair streaming, one frozen glowing power effect (energy ring, sparks or light trail) coming from each hero's hands.",
      technique: "A composite built from a posed studio shoot, a painted city skyline and added light-effect layers, finished with a slightly illustrated poster grade.",
      mood: "Bold, playful, triumphant, ready to save the day.",
      contrast: "High; inky shadows against bright rim light and glowing effects.",
      background: "A stylised night city with towers lit in teal and amber, a huge moon, drifting clouds and a distant searchlight.",
      flaws: "None, except a few intentional sparks and floating debris that feel kinetic.",
      subject: "Heroic stances with fists, feet planted wide, chins up, all facing the camera or just past it, with the child posed boldest and nearest the lens.",
      signature: "Each family member glowing in their own signature colour and power effect, unified into one team silhouette against the skyline."
    },
    positive: ["original hero identities", "team pose rooftop", "colour-coded gear", "streaming capes", "glowing power effects", "low-angle wide shot", "stylised city night"],
    negative: ["existing hero logos", "gore", "weapons", "flat lighting", "plain street clothes", "sad mood"]
  },
  {
    slug: "star-voyage-family",
    name: "The Space Explorer Family",
    category: "Family",
    description: "A whole family as a deep-space expedition crew on the bridge of their own ship, lit by instrument glow and a huge ringed planet in the window.",
    age: 12,
    uses: 0,
    favorites: 0,
    subject: "a family of five gathered close inside a small spacecraft cabin",
    facets: {
      lighting: "Cool instrument-panel glow from the front, a huge warm planet light streaming through the viewport as a strong back-light, and soft rim highlights on every shoulder.",
      color: "Deep navy and graphite with electric cyan panels, a single warm amber planet glow, and crisp white suit panels.",
      camera: "Cinema camera at eye level inside a built cabin set, locked off on sticks.",
      lens: "Wide 24mm with a slight vignette, deep focus so the console and the planet outside both read.",
      composition: "The crew gathered in a loose V behind the pilot console, a huge circular viewport behind them framing a ringed planet like a halo, floating dust and small objects drifting in the air.",
      texture: "Matte padded panels, brushed metal, rubber switches, glowing readouts of illegible small symbols, fine film grain.",
      motion: "Loose items (a pencil, a glove, crumbs of light) drifting weightless through the air, hair floating slightly.",
      technique: "A practical spaceship cabin set with sculpted control panels, with a painted planet and star field composited into the window, finished with soft glow.",
      mood: "Wondering, adventurous, close-knit, a family that is far from home and perfectly fine.",
      contrast: "Medium-high with inky black space balanced by glowing panels.",
      background: "A cramped, detailed bridge of switches and screens leading to a giant window onto a ringed planet and a field of stars.",
      flaws: "Soft lens halation around bright lights and faint dust in the beams.",
      subject: "Gathered tightly in the tight cabin, a mix of eyes to lens and looking out the window, everyone touching or leaning on someone.",
      signature: "The giant ringed planet framed in the viewport behind the whole family like a glowing halo."
    },
    positive: ["spaceship bridge set", "ringed planet window", "instrument glow", "weightless floating objects", "close-knit crew", "retro-future gear", "star field"],
    negative: ["existing space franchises", "empty cabin", "flat lighting", "fake sci-fi logos", "scary aliens", "messy cables everywhere"]
  },
  {
    slug: "palace-oil-portrait",
    name: "The Royal Family Portrait",
    category: "Family",
    description: "An ornate, painting-like palace portrait of a whole family: velvet, gilded frames, heavy drapes and Old Master window light, made to hang in a hallway.",
    age: 15,
    uses: 0,
    favorites: 0,
    subject: "a mother, a father and three children seated and standing in a formal arrangement",
    facets: {
      lighting: "One tall window to the left casting soft directional light, warm candle glow filling the shadows, a slight chiaroscuro falloff to the right.",
      color: "Deep oxblood red, bottle green, antique gold and cream, glazed with a warm amber varnish tone.",
      camera: "A large-format camera locked on a tripod, straight on at the eye level of the seated figures.",
      lens: "Long portrait lens at f/8 for painterly clarity, with a very slight softening toward the edges.",
      composition: "Classic formal group: seated figures forming a stable triangle with the others standing behind, a draped curtain one side and a column or tall window the other, a small dog or object at the base.",
      texture: "Visible oil-paint brushwork and craquelure over the photograph, plush velvet pile, gold embroidery and polished marble.",
      motion: "None; everything is still and posed, held for a long exposure.",
      technique: "A staged palace-hall set composited and then painted over with digital oil glazes, finished with an aged varnish and cracked canvas texture.",
      mood: "Dignified, ceremonial, tender underneath, like a portrait meant to outlive them.",
      contrast: "Medium-high with deep mellow shadows and glowing skin highlights.",
      background: "A grand hall with marble columns, heavy tasselled drapes, a gilded mirror and a faint painted landscape through a tall window.",
      flaws: "Subtle cracks in the varnish, soft vignette darkness at the corners, a little uneven glazing.",
      subject: "Upright, formal postures, hands resting and in grouped placement, calm gazes to the viewer, children included with composed faces.",
      signature: "A real photograph that reads as a museum oil painting, complete with craquelure and gilded frame edge."
    },
    positive: ["oil painting portrait", "palace hall", "velvet drapery", "chiaroscuro window light", "gilded details", "craquelure varnish", "formal group pose"],
    negative: ["modern clothing look", "flat digital sharpness", "casual selfie pose", "plastic sheen", "cartoon", "bare white wall"]
  },
  {
    slug: "snowglobe-feature-poster",
    name: "The Family Christmas Movie",
    category: "Family",
    description: "A theatrical holiday-film poster starring the whole family: snowy village, glowing windows, a hero tree and a few large short words, like a feel-good feature that never was.",
    age: 3,
    uses: 0,
    favorites: 0,
    subject: "a family of four bundled up together in front of a large decorated Christmas tree",
    facets: {
      lighting: "Warm tungsten glow from windows and string lights against a cold blue twilight, with soft key light on faces and sparkling snow in the air.",
      color: "Cranberry red, pine green and cream against a cold teal-blue night, with tiny gold lights as the accent.",
      camera: "Cinema camera on a crane, a slight low angle looking up at the group for a poster feel.",
      lens: "50mm at f/2 with shimmering bokeh circles from the lights behind.",
      composition: "Classic one-sheet layout: the family gathered tightly in the lower two thirds, a glowing tree and village behind, a big sky above with room for a few large short words at the top and small illegible credit text across the bottom.",
      texture: "Chunky knit wool, frosted glass, glittering snow and soft flocked tree needles, with a light film grain.",
      motion: "Snowflakes falling in layers, some blurred near the lens and some sharp, a puff of warm breath in the cold air.",
      technique: "A staged snowy village backlot with practical lights, composited snowfall and a lettered title block, graded like a cosy holiday feature.",
      mood: "Cosy, funny, big-hearted, a movie you would watch on Christmas Eve.",
      contrast: "Medium; deep blue shadows with luminous warm lights.",
      background: "A small snowy main street with glowing shop windows, a huge decorated tree, a gingerbread-trim roofline and a twilight sky.",
      flaws: "A few snowflakes land on the lens as soft discs, one string light flares.",
      subject: "Gathered close, laughing and leaning in, one with a mischievous expression, everyone angled toward the camera like a movie cast.",
      signature: "The cast huddled in the snow with a giant glowing tree, framed like a one-sheet with a bold festive title block."
    },
    positive: ["holiday film poster", "snowy village", "string light bokeh", "falling snow", "cosy knitwear", "big glowing tree", "title block space"],
    negative: ["real movie titles", "summer light", "dull flat lighting", "bare room", "sad mood", "cluttered text"]
  },
  {
    slug: "holiday-card-set",
    name: "The Holiday Card Production",
    category: "Family",
    description: "A coordinated, art-directed holiday card scene with matching palettes, a styled set and deliberately open space for a greeting, ready to print and mail.",
    age: 2,
    uses: 0,
    favorites: 0,
    subject: "a couple and two small children sitting close together on a rug in a decorated room",
    facets: {
      lighting: "A big soft window light from the side, a warm bounce card opposite, and fairy-light glints in the background.",
      color: "A strict three-colour palette (a deep forest green, a warm cream, and one berry red) repeated in decor and styling, with gold as a spark.",
      camera: "Full-frame camera on a tripod, high angle slightly above eye level, shot square-ish for card crops.",
      lens: "50mm at f/4 so the group is sharp edge to edge with a gently soft background.",
      composition: "The family gathered in the lower third in a tight cluster, an empty calm area above and to one side designed for a greeting and a short signature line, a garland swag framing the top edge.",
      texture: "Textured knitted throws, pine boughs, linen, paper stars and a woven rug, sharp and tactile.",
      motion: "Perfectly still, with one flutter of falling tinsel or flour-dust snow.",
      technique: "A fully styled room set photographed as a catalogue shoot, with the card layout (a thin border, a corner flourish and a few large short words) laid over the clean negative space.",
      mood: "Warm, tidy and joyful, the card everyone pins to the fridge.",
      contrast: "Gentle and clean; bright creams, rich greens, no crushed shadows.",
      background: "A styled corner with a garland-draped mantle, a small tree and soft out-of-focus fairy lights, with a clean wall area left open.",
      flaws: "None; one sprig of greenery slightly out of place to feel real.",
      subject: "Close in a cluster, matching in palette, looking at the camera and at each other, children relaxed and laughing.",
      signature: "The deliberately empty greeting space balanced against a tight, colour-matched family cluster."
    },
    positive: ["holiday card layout", "three-colour palette", "styled room set", "open greeting space", "fairy lights", "cosy textiles", "print-ready"],
    negative: ["busy background", "mismatched colours", "no empty space", "harsh flash", "random clutter", "dim lighting"]
  },
  {
    slug: "generations-porch-light",
    name: "Generations on the Porch",
    category: "Family",
    description: "A tender multi-generation portrait on an old porch at dusk, grandparents to grandchildren in one frame, lit like a treasured film still made to be framed.",
    age: 21,
    uses: 0,
    favorites: 0,
    subject: "a grandmother, a grandfather, two parents and a small child sitting close on a wooden porch step",
    facets: {
      lighting: "Low amber sun skimming the porch from camera-right, a porch lantern just turning on, and soft sky fill from the open side.",
      color: "Honey amber, faded sage green and warm cream, with soft dusty blue in the far shadows.",
      camera: "Medium-format film camera on a tripod at seated eye level.",
      lens: "80mm at f/4 for a calm, slightly shallow depth.",
      composition: "Staggered rows by age: the eldest seated centre, the others leaning in around them, the youngest in a lap, a screen door and porch rail lines leading into the frame.",
      texture: "Weathered paint, wood grain, wicker, cotton quilts and gentle visible film grain.",
      motion: "A soft breeze moving a curtain or hair, otherwise still and unhurried.",
      technique: "Medium-format colour film with a slight cross-process warmth, scanned and printed as a matte fine-art print with a thin white border.",
      mood: "Gentle, grateful, nostalgic, a quiet pause at the end of a long day.",
      contrast: "Low-medium with a long tonal roll-off and open shadows.",
      background: "A weathered porch with a screen door, hanging plants, a rail and a green yard fading into soft blue dusk.",
      flaws: "Light leak glow at one edge, mild dust specks on the print.",
      subject: "Close and touching, unposed smiles, some eyes to the camera and some on each other, the oldest and youngest the visual anchors.",
      signature: "A staircase of ages leaning together in amber light, framed with a thin white border like a family heirloom print."
    },
    positive: ["multi-generation portrait", "porch at dusk", "amber sun", "medium-format film", "matte fine-art print", "unposed warmth", "heirloom frame"],
    negative: ["flash", "studio backdrop", "stiff poses", "digital oversharpening", "neon colour", "crowded clutter"]
  },
  {
    slug: "giant-over-miniature-city",
    name: "Giant Among Us",
    category: "Experimental",
    description: "A tilt-shift miniature photograph where the subject becomes a colossal giant stepping carefully through a lovingly handmade tiny city.",
    age: 7,
    uses: 0,
    favorites: 0,
    subject: "a person crouching and leaning over, looking down with curiosity",
    facets: {
      lighting: "A bright overhead key like a model-maker's lamp from above-left with soft fill, plus tiny warm window lights across the little city.",
      color: "Saturated toy-like pastels (mint, butter yellow, coral) and slightly muted giant skin tones to separate scale.",
      camera: "A tilt-shift camera on a high stand looking down at roughly forty degrees.",
      lens: "Tilt-shift 90mm at f/2.8 so only a thin band is sharp and the rest melts away.",
      composition: "The giant towering across the top and one side of the frame, a tiny winding street grid with a plaza, a bridge and trees below, miniature crowds looking up, a toy car on a road in the foreground.",
      texture: "Handmade scale-model detail: painted balsa, flocked grass, tiny lit windows, glued railings, with huge foreground skin texture and visible hair for contrast.",
      motion: "Frozen: a tiny crowd gesturing upward, a small plume of cotton smoke, the giant's shadow sweeping across the buildings.",
      technique: "A real handmade miniature city photographed in-camera, with the giant's pose shot separately and composited, matched by a shadow cast over the model.",
      mood: "Whimsical, gentle, wonder, a gentle giant who is careful where they step.",
      contrast: "Medium with crisp shadows that sell the scale.",
      background: "A tiny tabletop city fading out of focus into a soft pastel horizon.",
      flaws: "A tiny speck of model glue and slight dust on a rooftop, which keeps it real.",
      subject: "A single oversized figure peering down with a curious expression, hands and face partly cut by the frame to push the scale.",
      signature: "The razor-thin tilt-shift focus band that makes the whole city look hand-built, beneath one enormous careful gaze."
    },
    positive: ["miniature city model", "tilt-shift", "giant scale", "tiny crowds", "handmade detail", "cast shadow over city", "top-down angle"],
    negative: ["real city photo", "uniform sharpness", "monster destruction", "gore", "cartoon flat", "empty model"]
  },
  {
    slug: "dream-world-drift",
    name: "The Dream World",
    category: "Experimental",
    description: "A coherent impossible environment where gravity has quietly left: furniture, trees and clouds float in a hushed pastel room-sized dream.",
    age: 5,
    uses: 0,
    favorites: 0,
    subject: "a person standing calmly in the centre of an empty room",
    facets: {
      lighting: "Diffuse luminous light from everywhere at once with no hard shadows, a faint glow around every floating object.",
      color: "Powder lilac, peach, sea-glass green and cloud white, with a single deep indigo accent to ground it.",
      camera: "Locked-off tripod at waist height, perfectly level, like a still from a surreal film.",
      lens: "35mm at f/8 for clarity across the whole room.",
      composition: "A calm central figure with objects in a slow upward spiral around them, a floor reflecting everything, a door open to sky, strict symmetry and generous empty space.",
      texture: "Smooth matte surfaces, soft cotton-like clouds, glossy floor reflections, fine dust motes catching the light.",
      motion: "Everything suspended mid-drift: chairs, books, petals and a tilted tea set held in a gentle spiral, hair and cloth lifting slowly.",
      technique: "A real room photographed with practical wire-suspended props, then cleaned and extended with composited floating elements and a sky-filled doorway.",
      mood: "Hushed, curious, serene, a lucid dream that makes sense.",
      contrast: "Low and dreamy, with luminous whites and no crushed blacks.",
      background: "A softly painted room with tall windows, a door opening onto a cloud-filled sky, and a floor like still water.",
      flaws: "Faint light bloom around the brightest objects.",
      subject: "Perfectly calm and centred, face relaxed, eyes either closed or gazing up, untouched by the weightlessness around them.",
      signature: "A completely believable room that has simply lost its gravity, with a mirror-still floor doubling every floating object."
    },
    positive: ["floating furniture", "pastel dream room", "mirror floor", "weightless objects", "surreal calm", "symmetrical framing", "soft glow"],
    negative: ["nightmare", "chaotic mess", "dark horror", "hard flash", "busy clutter", "cartoon"]
  },
  {
    slug: "sunken-kingdom-fabric",
    name: "The Underwater Kingdom",
    category: "Experimental",
    description: "A royal tableau drifting beneath the waves: yards of flowing fabric, rays of aquatic light, bubbles and coral architecture, photographed like a fine-art water portrait.",
    age: 10,
    uses: 0,
    favorites: 0,
    subject: "a person floating upright with arms slightly out, eyes open",
    facets: {
      lighting: "Shafts of sunlight slanting down from the surface, rippling caustic patterns across skin and fabric, a cool blue fill from the water itself.",
      color: "Deep teal, sapphire and aquamarine with warm coral and gold accents glowing in the highlights.",
      camera: "Housed full-frame camera in a pool or tank, shooting from slightly below the subject.",
      lens: "Wide 24mm in a dome port for clean, rounded water clarity.",
      composition: "A central floating figure with enormous trains of fabric spiralling in two long ribbons, coral columns and arches as a palace gate, rays fanning from the upper corner, bubbles rising in a column.",
      texture: "Silky chiffon and satin streams, glittering scales, soft particle haze and sharp bubbles.",
      motion: "Fabric caught in a long slow billow, hair floating like smoke, a trail of bubbles rising.",
      technique: "Shot in a real water tank with weighted fabric and sculpted coral set pieces, then colour-graded and given a painted coral palace in the far distance.",
      mood: "Regal, weightless, magical, a quiet underwater court.",
      contrast: "Medium with glowing highlights against deep blue shadows.",
      background: "A blue-green abyss of drifting light shafts, towering coral arches and a faint palace silhouette far below.",
      flaws: "Floating particles, soft focus falling off at the corners, and gentle caustic flare.",
      subject: "Floating, relaxed and poised, face calm, limbs extended naturally as if weightless.",
      signature: "The long ribbons of fabric curling through rays of light like water made visible."
    },
    positive: ["underwater portrait", "flowing fabric", "caustic light", "coral palace", "rising bubbles", "weightless hair", "teal and gold"],
    negative: ["murky water", "dangerous creatures", "flat surface light", "dry background", "cartoon", "harsh flash"]
  },
  {
    slug: "monumental-portal-traveler",
    name: "The Portal Traveler",
    category: "Experimental",
    description: "A monumental glowing doorway torn into the real world, with another world blazing through it and a small figure stepping toward the light.",
    age: 8,
    uses: 0,
    favorites: 0,
    subject: "a person seen from behind standing before a tall archway",
    facets: {
      lighting: "The portal is the main light source, casting a vivid coloured glow on the ground and the figure, with a dim ambient blue on everything else.",
      color: "A cold desaturated foreground (slate, concrete grey) against an impossibly vivid world inside the portal in gold, magenta and emerald.",
      camera: "Low wide-angle camera on the ground looking toward the portal, with the figure small in the frame.",
      lens: "Ultra-wide 16mm to stretch the portal into a monumental arch.",
      composition: "A huge circular or arched portal filling the upper two thirds, the tiny figure in the lower centre on a path of glowing reflections, strong leading lines running into the opening, light spilling forward.",
      texture: "Rough stone or wet pavement in front, a hazy crackling edge of light around the opening, tiny drifting sparks.",
      motion: "Sparks and loose leaves pulled toward the opening, coats and hair blown gently forward.",
      technique: "A real location photographed at blue hour, with a painted-and-composited alternate world inside the arch and a matched light spill on the ground.",
      mood: "Awe, anticipation, a threshold between ordinary life and something wonderful.",
      contrast: "High; a dark foreground against a luminous opening.",
      background: "An ordinary quiet street or ruin at dusk outside the arch, and a glowing landscape of floating islands and golden fields beyond it.",
      flaws: "Soft glow bleeding around the edges and a few lens streaks from the bright core.",
      subject: "Seen small and from behind in the lower centre, mid-step toward the light, one hand slightly raised.",
      signature: "The immense ring of light with a wildly different world inside, and a tiny silhouette dwarfed beneath it."
    },
    positive: ["monumental portal", "glowing archway", "another world inside", "light spill on ground", "tiny silhouette", "blue hour", "leading lines"],
    negative: ["scary mood", "monsters", "cluttered street", "flat daylight", "small doorway", "text overlay"]
  },
  {
    slug: "floating-city-atlas",
    name: "The Floating City",
    category: "Experimental",
    description: "A sky-borne city on stacked islands, with waterfalls pouring off the edges, airships and lantern light, painted like a travel poster to a place that does not exist.",
    age: 14,
    uses: 0,
    favorites: 0,
    subject: "a small group of travelers standing on a cliff edge looking out",
    facets: {
      lighting: "A low golden sun grazing the rooftops from one side, long cool shadows into the sea of clouds below, and warm lantern points scattered through the streets.",
      color: "Peach and gold sky fading to teal clouds, terracotta rooftops, lush green island tops and white stone.",
      camera: "A high painterly viewpoint, as if from a distant balcony, centred and slightly looking up.",
      lens: "Wide 28mm equivalent with deep focus and atmospheric haze for depth.",
      composition: "A tall stack of islands rising in the centre with a spiral road, waterfalls falling off the edges into cloud, small airships on the diagonal, and tiny foreground figures at the cliff for scale.",
      texture: "Gouache-like painted brushwork with crisp architectural linework, soft cloud fluff and fine ink hatching in the shadows.",
      motion: "Waterfalls streaming, banners fluttering, clouds sliding past the islands and airships drifting.",
      technique: "A matte-painting-style illustration built from layered cloud, island and architecture planes with warm lantern glows, printed like a vintage travel poster.",
      mood: "Wonder, wanderlust, hopeful, a place you want to move to.",
      contrast: "Medium with a gentle atmospheric fade into the distance.",
      background: "An endless ocean of clouds under a glowing peach sky, with more islands as pale silhouettes far away.",
      flaws: "Slight paper texture and gentle ink bleed along the edges.",
      subject: "Small, in the foreground, backs mostly to the camera, pointing and leaning toward the city.",
      signature: "Waterfalls pouring off a stack of floating islands into a golden cloud sea, lit by lanterns."
    },
    positive: ["floating islands", "sky city", "waterfalls into clouds", "airships", "gouache travel poster", "lantern glow", "atmospheric haze"],
    negative: ["ground-level street scene", "dull grey sky", "photographic noise", "modern skyscrapers", "dark mood", "crowded text"]
  },
  {
    slug: "living-statue-marble",
    name: "The Living Statue",
    category: "Experimental",
    description: "A sculptural artwork where a person becomes a monument: carved marble and bronze surfaces with every recognisable feature kept sharp, lit like a museum piece.",
    age: 11,
    uses: 0,
    favorites: 0,
    subject: "a person posed upright and still with a calm expression",
    facets: {
      lighting: "A single warm spotlight from above-front-left like a gallery plinth light, with deep controlled falloff and a faint cool rim from behind.",
      color: "Warm white marble, aged bronze green and charcoal, with a hint of living warm skin tone under the stone at the lips and eyes.",
      camera: "Medium-format camera on a tripod at chest height, shooting straight on at the sculpture.",
      lens: "100mm at f/8 for crisp carved detail with a clean falloff behind.",
      composition: "A single figure on a tall plinth, carved pose and flowing carved drapery, centred and symmetrical with a dark gallery room around them and a small museum plaque shape below.",
      texture: "Fine marble veining, chisel marks, polished highlights, flaking patina and delicate cracks, with the real facial features preserved in crisp relief.",
      motion: "None; frozen stone, with a few real strands of hair or fabric breaking free from the carving as the only life.",
      technique: "A digital sculpture workflow: the likeness is carved into stone and bronze surfaces with physical-material shading, then photographed as a real gallery installation.",
      mood: "Timeless, solemn and proud, an eternal monument that still seems about to breathe.",
      contrast: "High and sculptural, with deep shadow in the folds and bright polished edges.",
      background: "A dark, quiet museum gallery with a faint polished floor reflection and one distant archway.",
      flaws: "Small chips, hairline cracks and a faint patina stain, so it feels centuries old.",
      subject: "Posed like a classical monument, upright and composed, features faithfully kept and recognisable, gaze fixed on a point past the viewer.",
      signature: "Cold carved stone that still carries a warm human flush in the eyes and lips."
    },
    positive: ["marble sculpture", "bronze patina", "gallery spotlight", "chisel marks", "recognisable features", "classical pose", "plinth display"],
    negative: ["painted face", "plastic sheen", "cartoon", "flat lighting", "blurry face", "gore"]
  },
  {
    slug: "time-traveler-collage",
    name: "The Time Traveler",
    category: "Experimental",
    description: "A composite of several historical eras in one frame, each slice with its own light, film stock and costume style, joined by a swirl of clock gears.",
    age: 13,
    uses: 0,
    favorites: 0,
    subject: "a person standing in the centre with a bright pocket-watch-like dial of light behind them",
    facets: {
      lighting: "Each era keeps its own light: candlelight amber on one side, hard noir window on another, flat 1970s daylight, neon glow, all stitched with a bright central halo.",
      color: "A patchwork of era-correct palettes: sepia, black and white, faded orange, and neon cyan, linked by one warm gold thread.",
      camera: "A centred locked tripod with a shared eye level so the eras feel like one continuous space.",
      lens: "A mix: soft vintage glass in the old slices and crisp modern glass in the newest.",
      composition: "A circular dial layout: the figure at the centre, five or six wedge-shaped eras fanning out like clock hours, each filled with period set design, floating clock gears and paper scraps bridging the seams.",
      texture: "Different grain for every wedge: albumen cracks, film halation, halftone, newsprint folds and clean digital pixels.",
      motion: "Gears and pocket-watch chains spiralling outward, loose papers and petals caught between the eras.",
      technique: "A multi-exposure composite of separately lit era sets, each rendered in its own historical photographic process and blended along torn paper edges.",
      mood: "Adventurous, curious and a little melancholy, the whole of history in one second.",
      contrast: "Varied per wedge, balanced overall by a bright centre.",
      background: "Six wedge-shaped period backdrops (a castle hall, a dim saloon, a 1920s dance hall, a diner, a neon street, a far-future dome) separated by brass gear rings.",
      flaws: "Torn paper edges, scratches, faded corners and dust specks in the older wedges.",
      subject: "Centred, still and front-facing like an anchor point while everything around the figure shifts across centuries.",
      signature: "Radial era wedges, each in its own photographic process, meeting at one still figure and one glowing clock face."
    },
    positive: ["multi-era composite", "clock gear swirl", "period photographic processes", "radial wedge layout", "torn paper edges", "centred anchor figure", "different grain per era"],
    negative: ["single era", "flat uniform grade", "modern clutter", "text clutter", "cartoon", "gore"]
  }
];

// src/lib/image-studio/styleprint/productions/film-posters.ts
var FILM_POSTERS = [
  {
    slug: "summer-blockbuster-one-sheet",
    name: "Summer Blockbuster One-Sheet",
    category: "Poster",
    description: "A tall theatrical action one-sheet: one hero at scale, a supporting cast stacked behind, a city mid-detonation, a heavy title block and billing print at the foot.",
    age: 3,
    uses: 0,
    favorites: 0,
    subject: "one person standing square to camera on a wrecked street, with a burning city and two smaller figures behind",
    facets: {
      lighting: "Orange fireball backlight from the whole skyline, with a cold cyan fill raking in from the opposite side so every edge has a hot rim and a cool one.",
      color: "Teal and orange doctrine: shadows pushed to deep teal, fire and skin pushed to amber, nothing else allowed to compete. A single red flare in the sky.",
      camera: "Heroic low angle from knee height, as if shot for a ninety-foot cinema screen, then retouched into a printed one-sheet.",
      lens: "Wide 24mm foreground with real perspective stretch, hero's boots and hands large, distant buildings compressed by a long-lens background plate.",
      composition: "Tall 27x40 one-sheet. Hero fills the centre third and is cropped at the thigh; two or three supporting figures stacked smaller on a diagonal behind; environment fills the rest. Title block of a few large bold short words across the lower fifth, billing print illegible below.",
      texture: "Sandy grit and drifting ash over everything, light lens dirt, slightly crunchy micro-contrast.",
      motion: "Debris and sparks frozen mid-flight, hair and fabric blown hard in one direction by a blast out of frame.",
      technique: "Composited from three plates: hero studio shot, supporting cast, matte-painted destroyed city, finished with heavy dodge-and-burn and a glow pass.",
      mood: "Loud, confident, the night before the weekend box office.",
      contrast: "Punchy S-curve, crushed teal blacks, fire highlights allowed to clip.",
      background: "A layered street canyon collapsing toward a vanishing point, smoke columns, a hovering craft far off.",
      subject: "Hero posed square and planted, chin down, looking straight into camera; supporting cast angled in, looking off at the threat.",
      signature: "The tiered cast pyramid: one giant figure, smaller figures stepping back in rows, all lit by the same fire.",
      flaws: "Slightly over-sharpened halos where cutouts meet the glow, as in a rushed theatrical campaign."
    },
    positive: ["theatrical one-sheet", "teal and orange", "low-angle hero", "explosion backlight", "tiered cast pyramid", "title block at foot", "ash and sparks", "cinema campaign art"],
    negative: ["flat lighting", "square crop", "readable text", "cartoon", "empty background", "pastel palette"]
  },
  {
    slug: "last-light-dread-poster",
    name: "Last Light Dread Poster",
    category: "Poster",
    description: "A quiet, unnerving horror one-sheet built on negative space: a tiny figure at the end of an enormous dark corridor and a single wrong detail waiting in the dark.",
    age: 7,
    uses: 0,
    favorites: 0,
    subject: "one small person standing at the far end of a very long dark corridor with one door slightly open",
    facets: {
      lighting: "A single failing practical bulb at the far end of the space; everything else lost. A thin cold spill from an open door that does not match the bulb.",
      color: "Near-monochrome sick green-grey with one small accent of dried-blood red held for the title and nothing else.",
      camera: "Locked-off tripod shot at chest height, perfectly symmetrical, like a surveillance frame that has just seen something.",
      lens: "Wide 21mm held deep in focus so the far end is as crisp as the near wall, with slight stretch at the frame corners.",
      composition: "Tall one-sheet with about two-thirds empty dark space. A tiny central figure at the vanishing point, the title as a few small, widely spaced letters in red at the foot. Billing as tiny illegible print.",
      texture: "Peeling paint, damp stains, dust in the one beam of light, fine film grain that thickens toward the corners.",
      motion: "None. Total stillness, with one faint haze of breath or smoke hanging in the air.",
      technique: "Photographed on a real practical set, then graded to near black, with a barely visible second shape added in the dark that most people see only on the second look.",
      mood: "Dread that arrives slowly, the held breath before a sound.",
      contrast: "Extreme: more than half the frame sits in true black, the lit area held tight and small.",
      background: "A long institutional corridor, doors on both sides, floor wet enough to hold a faint reflection.",
      subject: "Seen small and from behind or front-on at distance, still, facing the camera or the open door, face never lit.",
      signature: "The second shape: a pale, almost invisible form in the dark that the eye finds late.",
      flaws: "Subtle fog in the lens, dust specks on the print, a slight green colour bleed in the shadows."
    },
    positive: ["horror one-sheet", "negative space", "symmetrical corridor", "single bulb", "hidden second figure", "sick green grade", "slow dread", "small red title"],
    negative: ["gore", "jump-scare face", "bright lighting", "busy collage", "readable text", "cartoon", "warm palette"]
  },
  {
    slug: "twin-suns-saga-key-art",
    name: "Twin Suns Saga Key Art",
    category: "Poster",
    description: "Painted space-opera key art in the airbrushed paperback tradition: a hero in the foreground, a ringed planet with two suns, a fleet and a title swooping in perspective.",
    age: 10,
    uses: 0,
    favorites: 0,
    subject: "one person in the foreground looking up at a huge ringed planet and two suns, with small spaceships in the sky",
    facets: {
      lighting: "Two suns, one gold and one pale blue, throwing a double shadow and a double rim on the hero; the planet's ring catches a third, softer glow.",
      color: "Airbrushed jewel palette: deep violet space, amber and turquoise suns, magenta nebula smoke, white-hot star points.",
      camera: "Painter's idealised view: a low horizon, an eye-level hero, with the heavens opened up above them as in classic cover paintings.",
      lens: "Wide, theatrical perspective with exaggerated scale; hero slightly oversized against distant ships and a planet that fills a third of the sky.",
      composition: "Tall one-sheet, hero in the lower left foreground at three-quarter height, planet and suns balanced top right, a fleet descending in a curve toward them. Title as a few huge chrome-edged words in forced perspective at the foot.",
      texture: "Smooth airbrush gradients with fine gouache stipple, scattered hand-flicked stars, a faint printed halftone over everything.",
      motion: "Ships streaking in curved trails, a cape or scarf blown by an alien wind, a slow spiral of nebula dust.",
      technique: "Hand-painted illustration in airbrush and gouache, scanned and given a slight offset-print misregistration.",
      mood: "Wondrous, operatic, an invitation to leave home.",
      contrast: "Dark space with glowing mid-tones; rim light does most of the shaping.",
      background: "A layered sky: nebula, a ringed planet, two suns, a distant fleet and a station glinting in the haze.",
      subject: "Hero in profile or three-quarter, gaze lifted to the sky, posture open and ready.",
      signature: "The double shadow: every figure and ship is lit by two coloured suns from opposite sides.",
      flaws: "Slight yellowed paper tone and a faint crease, as in a vintage printing."
    },
    positive: ["space opera key art", "airbrush painting", "two suns", "ringed planet", "double rim light", "forced perspective title", "fleet in the sky", "gouache stars"],
    negative: ["photographic realism", "flat vector", "readable text", "dull grey palette", "modern CGI render", "empty sky"]
  },
  {
    slug: "rain-city-crime-series-poster",
    name: "Rain City Crime Series Poster",
    category: "Poster",
    description: "A prestige crime-drama series poster: one face double-exposed into a rain-soaked city, the skyline layered inside the figure, a cold title strip and season line.",
    age: 5,
    uses: 0,
    favorites: 0,
    subject: "one person's head and shoulders in profile with a rainy night city skyline layered inside their silhouette",
    facets: {
      lighting: "Sodium streetlight amber from camera left, a cold blue neon bounce on the wet side; rain streaks catching both.",
      color: "Desaturated bruised blue-black with a single amber channel; skin kept a pale, tired cast, signage reds muted to brick.",
      camera: "Long-lens portrait from across the street, shot through rain on glass, shallow and observational.",
      lens: "Telephoto 135mm compression with creamy bokeh discs from distant traffic and window lights.",
      composition: "Tall series poster. A large profile head fills the upper two-thirds and is double-exposed with the city skyline inside it; secondary faces appear small in the lower skyline floors. Title as a few narrow bold letters on a strip at the foot with a tiny illegible season line.",
      texture: "Fine film grain, water droplets on a glass layer in front, a faint scratch and dust overlay.",
      motion: "Rain falling in diagonal streaks, steam drifting off a grate in the lower right.",
      technique: "True double exposure composited in layers: portrait multiplied into a cityscape, with window lights keyed to read as thoughts, graded in a muted streaming-drama palette.",
      mood: "Weary, watchful, moral grey.",
      contrast: "Moderate with deep, velvety shadows; highlights held at the wet reflections only.",
      background: "A dense night skyline with a bridge and tower blocks, reflected twice in wet streets.",
      subject: "Face in profile or three-quarter, eyes cast away from camera, jaw set, expression hard to read.",
      signature: "The skyline inside the silhouette: each lit window reads as a small piece of the story.",
      flaws: "Watermark-like smears of rain on the foreground glass, slight vignette in the corners."
    },
    positive: ["prestige crime series", "double exposure city", "rain on glass", "amber and blue", "profile silhouette", "season poster", "narrow title strip", "telephoto bokeh"],
    negative: ["bright colours", "cartoon", "readable text", "centered smile", "daylight", "gore", "flat lighting"]
  },
  {
    slug: "origin-night-hero-poster",
    name: "Origin Night Hero Poster",
    category: "Poster",
    description: "An original superhero origin one-sheet: a freshly powered figure in a made-up costume rising over a night city, with energy tracing the body and a crater below.",
    age: 2,
    uses: 0,
    favorites: 0,
    subject: "one person standing on a rooftop with glowing energy swirling around their hands, a night city below",
    facets: {
      lighting: "Energy from the hero's own body is the key light, casting coloured rim and underlight across the nearby rooftops; moonlight as a thin cool backlight.",
      color: "Night navy and charcoal with one signature power colour, an electric cyan and a hot gold secondary, repeated in the costume trim.",
      camera: "Dramatic low angle looking up the body, with the skyline falling away below like a map.",
      lens: "Ultra-wide 16mm with strong foreshortening: nearest hand and shoulder very large, city shrinking to a toy-scale grid.",
      composition: "Tall one-sheet, the figure launching from the crater at lower centre and rising toward the top, cape or trailing energy forming a long diagonal; title as a few big hard-edged letters over a glowing flare at the foot.",
      texture: "Armoured costume panels with raised seams and scuffs, glowing cracks of energy, rain-slick rooftops and floating embers.",
      motion: "Rising, with debris peeling upward around the hero and energy trails following the arms.",
      technique: "Hybrid of photographed hero and painted environment, with energy hand-painted over glow layers and a final comic-book-style rim sharpening.",
      mood: "A beginning: awe, power, a little fear of it.",
      contrast: "High, dark city with glowing power as the brightest thing on the page.",
      background: "A night city of towers and bridges, a cracked impact crater and a rooftop water tank in the foreground.",
      subject: "Posed mid-rise or mid-landing, fists clenched, eyes lit, face turned upward to the light.",
      signature: "The glow trace: energy outlines the silhouette like a drawn line from the hands to the horizon.",
      flaws: "Bloom bleeding slightly past the edges of the figure, as in a quick campaign composite."
    },
    positive: ["superhero origin", "energy rim light", "low-angle foreshortening", "night city", "glowing cracks", "launching pose", "original costume design", "diagonal composition"],
    negative: ["existing costume", "logo", "readable text", "daylight", "flat colours", "static pose", "gore"]
  },
  {
    slug: "the-antagonist-reveal-poster",
    name: "The Antagonist Reveal Poster",
    category: "Poster",
    description: "A villain-introduction one-sheet: a face split between light and shadow in a tight symmetrical crop, red and gold, a tiny city burning at the base.",
    age: 8,
    uses: 0,
    favorites: 0,
    subject: "one person's face in a tight symmetrical crop, half lit and half in shadow, with a tiny burning city below the chin",
    facets: {
      lighting: "Hard split light down the exact centre of the face, one half in warm gold and the other in near-black with a dim red eye-light.",
      color: "Blood red and old-gold on near-black, with a sliver of ash grey. No blues, no greens.",
      camera: "Dead-centre frontal portrait, shot slightly from below so the subject looks down at the viewer, as a monument would.",
      lens: "85mm portrait glass at f/2.8: face crisply rendered, edges falling to dark.",
      composition: "Tall one-sheet. A giant, near-symmetrical face fills three-quarters of the frame and is cropped at brow and chin; a tiny city and smoke occupy the foot below the chin; the title is a few bold sharp-serif letters in gold along the very bottom.",
      texture: "Pores, scars and sweat rendered in extreme detail, a faint cracked-leather surface in the shadow half, ash on the skin.",
      motion: "Still, with smoke slowly rising from the city below, a single drifting ember.",
      technique: "Studio portrait retouched to a mask-like finish, shadow half reconstructed digitally, relit with a painted red glow and composited over a tiny matte painting.",
      mood: "Calm menace; power that has never needed to raise its voice.",
      contrast: "Extreme split: lit half bright, dark half unreadable except for the red eye-light.",
      background: "A black void with a drifting red haze, the small burning city only at the very base.",
      subject: "Gaze locked on camera, face still, neutral lips with the faintest trace of a smile.",
      signature: "The exact vertical split of light and dark through the nose, like a coin held up.",
      flaws: "A faint bruise-purple ring at the mid-tones where the two halves are blended."
    },
    positive: ["villain reveal", "split lighting", "red and gold", "symmetrical face crop", "monumental low angle", "tiny burning city", "sharp serif title", "calm menace"],
    negative: ["smiling hero", "bright background", "readable text", "cartoon", "multiple characters", "soft light", "blue palette"]
  },
  {
    slug: "storybook-3d-feature-poster",
    name: "Storybook 3D Feature Poster",
    category: "Poster",
    description: "A character poster for an original animated feature: the subject re-drawn in a glossy 3D-animated look with big eyes, candy colours, a lush storybook world and a bubbly title.",
    age: 4,
    uses: 0,
    favorites: 0,
    subject: "one friendly character with oversized eyes mid-leap, with a bright toy-like village and rolling hills behind",
    facets: {
      lighting: "Soft golden-hour key with a big warm bounce, plus a bright back-rim; subsurface glow on ears, nose and fingertips.",
      color: "Saturated candy palette: warm peach skin, minty greens, sky blue and a pop of raspberry, shadows tinted violet rather than grey.",
      camera: "Slightly low, friendly angle on a virtual camera, with a miniature-world feel and playful dutch tilt.",
      lens: "Virtual 35mm with gentle depth of field; foreground leaves and flowers blurred into soft shapes.",
      composition: "Tall poster. The character is huge and leaps from lower-left to centre, supporting creatures peeking in from the edges, a winding path to a village on a hill. Title as a few chunky rounded 3D letters across the top with a ribbon of confetti.",
      texture: "Soft stylised surfaces: knitted cloth, fuzzy hair with strands, glossy eyes with a double highlight, painterly grass.",
      motion: "Mid-jump with squash-and-stretch limbs, trailing sparkles, petals and floating dandelion seeds.",
      technique: "Stylised 3D-animation rendering of the subject: simplified, rounded proportions, enlarged head and eyes, hand-sculpted facial expression, painterly background plates.",
      mood: "Joyful, curious, family-night excitement.",
      contrast: "Gentle and bright, shadows lifted, highlights creamy.",
      background: "A tiny storybook village on rolling hills, a rainbow in the far sky, hot-air balloons and drifting clouds.",
      subject: "Cartoon-like version of the subject in a big wide-eyed grin, arms flung open, eyes locked on camera.",
      signature: "The double-highlight eyes and the glow behind the ears, which sell the animated feature look instantly.",
      flaws: "Occasional soft rendering noise in the shadows, as in a fast render."
    },
    positive: ["3D animated feature", "stylised character", "big expressive eyes", "candy colours", "golden hour glow", "storybook village", "bubbly title", "squash and stretch"],
    negative: ["photorealism", "dark mood", "existing cartoon character", "readable text", "flat 2D", "horror", "muted palette"]
  },
  {
    slug: "high-noon-dust-showdown",
    name: "High Noon Dust Showdown",
    category: "Poster",
    description: "A widescreen western showdown poster, hand-painted in the spaghetti era: two small figures on a dusty main street, a huge sun, and torn type at the foot.",
    age: 11,
    uses: 0,
    favorites: 0,
    subject: "one figure standing alone in the middle of a dusty empty main street under a huge pale sun",
    facets: {
      lighting: "Overhead noon sun with brutal, short, black shadows, a bleached sky and heat shimmer rising off the dirt.",
      color: "Bleached sepia: dusty ochre, sun-faded brick red, a bone-white sky, one muted turquoise sign as accent.",
      camera: "Wide anamorphic frame from a low crouch in the dirt, the figure a small upright mark against buildings.",
      lens: "Long-lens compression on the sun and street, and an extreme close-up inset of squinting eyes as a second panel.",
      composition: "Tall poster divided in two: a big wide street scene with a tiny figure at its centre, and an extreme-close-up band of two eyes across the top third. A title of a few big weathered slab letters in red at the foot, illegible billing below.",
      texture: "Gritty dust, cracked paint on weatherboards, hand-painted brush texture and a faint printed halftone over a yellowed paper tone.",
      motion: "A tumbleweed mid-roll, dust curling at the boots, a dark banner flapping on the shopfront.",
      technique: "Hand-painted gouache poster art with visible brush flicks, as in a vintage theatre lobby print, with a slight offset-print misregistration.",
      mood: "A held breath before the first move.",
      contrast: "High: blown sky, sharp black shadows, mid-tones restricted to dirt.",
      background: "A single wide street of false-front buildings, a water trough, a distant church and a mountain on the horizon.",
      subject: "Figure frozen square-on, hands relaxed by the sides, brim shading the eyes, still as a post.",
      signature: "The two-eye close-up band: a narrow strip of squinting eyes sits above the vast empty street.",
      flaws: "Creased fold lines through the paper, ink scuffs, a coffee-ring stain at one corner."
    },
    positive: ["western showdown", "spaghetti-era painted poster", "noon sun", "short harsh shadows", "extreme eye close-up band", "dust and tumbleweed", "bleached sepia", "offset misregistration"],
    negative: ["modern city", "bright saturated colours", "readable text", "neon", "smooth digital render", "cartoon", "night scene"]
  },
  {
    slug: "after-the-fall-survivor-poster",
    name: "After the Fall Survivor Poster",
    category: "Poster",
    description: "A zombie-apocalypse survivor one-sheet: a lone weary figure on an overgrown highway, ash haze overhead, a dead city beyond and a hand-scrawled title.",
    age: 6,
    uses: 0,
    favorites: 0,
    subject: "one person standing alone on an overgrown empty highway with a hazy dead city and abandoned cars behind",
    facets: {
      lighting: "Low flat overcast light diffused by ash, with a thin dirty-orange glow at the horizon line and cold fill on the face.",
      color: "Desaturated olive, rust and dirty grey; foliage greens allowed only where nature has taken the road back; one blood-orange smoke streak.",
      camera: "Static mid-distance frame, eye level, as in a survivor's own field photograph.",
      lens: "Normal 40mm with a deep field so a far-off horde silhouette is faintly visible but unmistakable.",
      composition: "Tall one-sheet. Survivor at the centre-left on the cracked road, vanishing lines leading to a dead skyline; faint human silhouettes in the far haze; title as a few big rough hand-scrawled letters across the sky with a tiny illegible tagline.",
      texture: "Ash, dust and rust everywhere; cracked asphalt with weeds; torn, scuffed paper print with grime in the corners.",
      motion: "Ash flakes drifting in a slow, steady wind, a crow lifting from a car roof.",
      technique: "Photographic plate with matte-painted skyline, desaturated and dirtied with texture overlays, title brushed in a fast dry-brush stroke.",
      mood: "Exhausted survival, quiet and watchful.",
      contrast: "Flat and muddy with a punch of dark in the shadow cars; a hazy, low-contrast sky.",
      background: "An overgrown multi-lane highway full of stopped cars, with a dead skyline swallowed by greenery and smoke.",
      subject: "Standing still and looking over the shoulder at something off-frame, shoulders low, wary and tired.",
      signature: "Nature reclaiming the road: grass and trees through every crack, with the far horde just a smudge in the haze.",
      flaws: "Scratches and creases, dirt-stained corners, a faintly out-of-register print."
    },
    positive: ["zombie apocalypse survivor", "overgrown highway", "ash haze", "desaturated olive and rust", "scrawled title", "lone figure", "dead skyline", "reclaimed by nature"],
    negative: ["gore", "bright colours", "clean studio look", "readable text", "cartoon", "crowd of close zombies", "glamour lighting"]
  },
  {
    slug: "realm-of-ash-and-banner-poster",
    name: "Realm of Ash and Banner Poster",
    category: "Poster",
    description: "A fantasy-kingdom character poster, painted in oils: an armoured ruler before a great castle, heraldic borders, storm light and banners streaming.",
    age: 9,
    uses: 0,
    favorites: 0,
    subject: "one person in medieval fantasy clothing standing before a huge stone castle on a cliff under a stormy sky",
    facets: {
      lighting: "A break in a storm: one shaft of gold light from the left across the face and shoulders, with cold blue storm shadow on the right.",
      color: "Oil-painting earth palette of iron grey, deep forest green, burnt gold and a single banner crimson; the sky is slate with a tear of amber.",
      camera: "Classical portrait height, three-quarter view, painted as if from a monarch's commissioned portrait.",
      lens: "Painter's long view: figure rendered with portrait fidelity, castle and banners in aerial perspective, softer and bluer with distance.",
      composition: "Tall poster with a carved heraldic border on three sides. The figure stands slightly left of centre, the castle rising behind on a cliff, banners streaming from the top of the frame; the title as a few large engraved capitals on a stone plaque at the foot.",
      texture: "Visible oil brushwork, glazed metal highlights on armour, rough woven fabric, craquelure in the sky varnish.",
      motion: "Banners and a cloak lashed in storm wind, ravens wheeling, sparks off a distant beacon fire.",
      technique: "Digital painting in the manner of a classical oil, built in glazes, with a gold-leaf-style ornamented frame and engraved lettering.",
      mood: "Weight of the crown; solemn and epic.",
      contrast: "Moderate to high, a dramatic chiaroscuro on the face against a darker sky.",
      background: "A vast castle on a sea cliff, a village below in smoke, a battlefield haze on the horizon, a broken sky.",
      subject: "Standing tall, chin slightly raised, gaze past the viewer toward a distant threat or horizon.",
      signature: "The ornamented heraldic frame, with a banner motif repeated in the corners like an illuminated manuscript.",
      flaws: "Craquelure cracks and a faint amber varnish tone, as on an aged painted canvas."
    },
    positive: ["fantasy kingdom poster", "oil painting glazes", "heraldic border", "storm light", "castle on a cliff", "chiaroscuro", "streaming banners", "engraved title plaque"],
    negative: ["photographic", "modern clothes", "readable text", "flat vector", "bright pastel", "cartoon", "futuristic elements"]
  },
  {
    slug: "twelfth-round-fight-poster",
    name: "Twelfth Round Fight Poster",
    category: "Poster",
    description: "A gritty boxing sports-drama poster: spotlight cone, sweat and smoke, black and white with a single red, and a heavy title stamped across the ring ropes.",
    age: 12,
    uses: 0,
    favorites: 0,
    subject: "one person with taped fists in a boxing ring under a single spotlight, ropes and smoke around them",
    facets: {
      lighting: "One hard overhead spotlight cone through cigarette smoke, leaving the crowd as dark silhouettes and the face half-shadowed under the brow.",
      color: "High-contrast black and white with one spot colour: a blood-red on the gloves or ring ropes, repeated in the title.",
      camera: "Ringside, low at canvas level, looking up, the corner post and ropes in the foreground, as if the photographer is sitting on the apron.",
      lens: "Fast 50mm wide open: sharp on the nearest cheekbone, the rest falling to a smoky bokeh.",
      composition: "Tall one-sheet. A powerful central figure cropped at the waist, ropes forming strong diagonals across the frame, the smoke and a dim crowd above; a heavy title in a few thick condensed letters stamped across the ropes, tiny illegible fight-card print under.",
      texture: "Coarse silver grain pushed on a fast film stock, splashes of sweat and water, tape fibres, a canvas floor stained and scuffed.",
      motion: "Sweat flying off the head frozen in the light, a glove blurred by a punch just thrown.",
      technique: "Black-and-white press photograph at high speed film, printed hot on newsprint with a single red ink layer added.",
      mood: "Bruised pride, the second before a bell.",
      contrast: "Very high; whites burn at the spotlight, blacks block up.",
      background: "A packed dark arena fading into smoke, with a hanging light and a half-seen bell.",
      subject: "Fixed on a point past the camera, jaw tight, shoulders loose, breathing hard.",
      signature: "The single spot of red against a black-and-white world: gloves, ropes and title the only colour.",
      flaws: "Newsprint halftone dots, a dark ink smudge, creases from being folded in a bag."
    },
    positive: ["boxing sports drama", "spotlight cone", "black and white", "single red accent", "smoke and sweat", "ringside low angle", "newsprint grain", "stamped title"],
    negative: ["bright colour", "clean studio", "readable text", "cartoon", "gore", "soft lighting", "daylight"]
  },
  {
    slug: "friday-night-sitcom-cast-photo",
    name: "Friday Night Sitcom Cast Photo",
    category: "Poster",
    description: "A 90s-sitcom group promo photo: staggered, laughing cast on a bold coloured backdrop, glossy and glowing, with a bubbly show logo and a tagline line.",
    age: 1,
    uses: 0,
    favorites: 0,
    subject: "six friends posed close together and laughing against a bright solid coloured backdrop",
    facets: {
      lighting: "Huge soft studio lighting from front and above, almost shadowless, with a gentle warm hair light and a flat even fill.",
      color: "Bold primary-and-teal backdrop, bright warm skin, saturated costume colours in a 90s mix of mustard, cobalt and brick, a little pastel haze.",
      camera: "Medium-format studio camera, straight on at group eye level, as in a network publicity shoot.",
      lens: "Normal-to-short 75mm, everyone in the same plane of focus with a slight diffusion filter glow.",
      composition: "Square-leaning portrait one-sheet. A tight group staggered in two or three rows, leaning in at different heights with overlapping shoulders; a big rounded show logo of a few playful letters overhead; a small tagline strip below.",
      texture: "Glossy magazine finish, soft diffusion bloom, a hint of film grain, lightly airbrushed skin with visible hair flyaways.",
      motion: "Caught mid-laugh with heads thrown back, arms around each other, hair slightly bouncing.",
      technique: "Studio publicity photograph on 120 film, diffusion filter, with an airbrushed backdrop gradient and a bubbly logo overlay.",
      mood: "Friendly, warm, you know them already.",
      contrast: "Low-to-moderate, a bright open image with creamy highlights.",
      background: "A seamless colour backdrop with a diagonal confetti or squiggle pattern, a faint sofa corner at the bottom edge.",
      subject: "Everyone squeezed together, smiling to camera, with a different pose and a different tilt of the head for each.",
      signature: "The overlapping staggered group, as if one still from the opening credits.",
      flaws: "A slightly overexposed bloom around the hair and a few flyaway strands."
    },
    positive: ["90s sitcom cast photo", "bold colour backdrop", "staggered group pose", "diffusion bloom", "bubbly logo", "laughing", "glossy publicity still", "tagline strip"],
    negative: ["moody lighting", "dark palette", "single person", "readable text", "cinematic grade", "horror", "gritty"]
  },
  {
    slug: "reunion-special-promo-blast",
    name: "Reunion Special Promo Blast",
    category: "Poster",
    description: "An over-the-top reality-TV reunion promo: split screens, neon gradients, glitter, confetti and shouting lower-thirds, all trying to hold the drama at once.",
    age: 3,
    uses: 0,
    favorites: 0,
    subject: "three people posed in a split-screen reunion lineup, each in their own neon panel with confetti around them",
    facets: {
      lighting: "Glossy beauty lighting with a ring-light catchlight, a hot magenta rim from one side and cyan from the other.",
      color: "Hyper-saturated hot pink, electric cyan, glittering gold and white, with chrome-edged gradients behind every panel.",
      camera: "Straight-to-camera studio portraits, slight tilt, shot tight on each face, as in a promotional broadcast.",
      lens: "Short portrait glass with beauty-retouched skin, bright bokeh sparkles in the back.",
      composition: "Tall promo card split into three diagonal panels, one face in each; overlapping jagged-edge lower-third bars, a starburst badge in the corner, a huge title of a few bold glossy words across the middle, tiny illegible schedule print at the foot.",
      texture: "Glitter, lens sparkle, glossy plastic highlights, subtle scan lines and a candy-coated gloss pass.",
      motion: "Confetti, flying glitter and a dramatic wipe streak frozen mid-cut between the panels.",
      technique: "Broadcast-graphics composite: three retouched portraits, animated-style wipes, drop-shadowed lower-third bars, starburst and sparkle overlays.",
      mood: "Shouting drama, guilty pleasure, you cannot look away.",
      contrast: "Bright and glossy, with outlines and drop shadows forcing separation.",
      background: "A neon gradient with a diagonal burst of light rays, city lights as bokeh, a faint studio couch in one panel.",
      subject: "Each person's eyes locked on camera with a pointed look, a raised eyebrow, a smirk or a dramatic stare.",
      signature: "The jagged lower-third bars and starburst badge, which make it read as a promo at first glance.",
      flaws: "Overstacked graphics that crowd each other, slightly clipped saturation."
    },
    positive: ["reality TV reunion promo", "split screen panels", "neon gradients", "glitter and confetti", "lower-third bars", "starburst badge", "glossy retouching", "dramatic stares"],
    negative: ["muted palette", "natural light", "minimal layout", "readable text", "vintage film", "documentary", "single image"]
  },
  {
    slug: "boxed-hero-game-cover",
    name: "Boxed Hero Game Cover",
    category: "Poster",
    description: "A video-game box cover: the lead playable character striding at the camera, a battle-torn world behind, a logo up top, a rating badge and a feature strip below.",
    age: 5,
    uses: 0,
    favorites: 0,
    subject: "one person striding toward the camera with a ruined sci-fi city and a glowing sky behind them",
    facets: {
      lighting: "Cinematic key from a glowing sky behind, with a cool bounce from the ground and a sharp hot rim on the shoulders and head.",
      color: "Polished game-art palette: deep slate and steel with a vivid orange-teal split, a pulse of one signature colour for the logo and interface-style accents.",
      camera: "A hero-shot angle just below the chest, as if it were a render from the in-game photo mode, subject a half-step from lens.",
      lens: "Virtual 35mm with a hint of motion blur on the nearest arm, and depth haze in the ruined city.",
      composition: "Portrait box-cover with a slim black spine band on one side. A huge logo of a few chunky letters at top, a large hero filling the middle, tiny feature icons and a small age-rating badge in the bottom-left, a thin bar of interface-style markers across the foot.",
      texture: "Glossy hard-surface gear with scratch wear, dust and fine grime, cloth with micro-weave, a light scanline across the sky.",
      motion: "Mid-stride with a trailing cape of dust and sparks, debris drifting in a shaft of light.",
      technique: "Real-time engine-quality render with painted concept-art backdrop and a clean, vector-sharp logo, finished with a slight chromatic aberration and sharpening.",
      mood: "Take control: bold, heroic, ready to play.",
      contrast: "Strong and crisp, highlights at the rim, readable silhouette against the bright sky.",
      background: "A destroyed futuristic city with flying craft and a huge glowing structure on the horizon.",
      subject: "Stepping forward and slightly twisted, one shoulder toward camera, eyes on the viewer with a defiant look.",
      signature: "The slim spine strip and corner rating badge, which turn the poster into a physical box.",
      flaws: "Barely visible compression banding in the glow of the sky."
    },
    positive: ["video game box cover", "playable hero stride", "logo at top", "rating badge corner", "spine strip", "orange teal glow", "engine render look", "feature icon strip"],
    negative: ["real console branding", "photograph", "readable text", "flat vector", "pastel", "empty background", "gore"]
  },
  {
    slug: "dead-or-alive-wanted-sheet",
    name: "Dead or Alive Wanted Sheet",
    category: "Poster",
    description: "A stylised outlaw wanted poster: a woodcut-halftone portrait on aged tan paper, nail holes, a bold slab headline and a reward line, ready to frame.",
    age: 8,
    uses: 0,
    favorites: 0,
    subject: "one person's head and shoulders portrait, front-facing, on an old tan paper sheet nailed to a wooden wall",
    facets: {
      lighting: "Flat ambient daylight on the paper itself, with a soft raking shadow from the nail and a warm edge-burn from age.",
      color: "Tea-stained tan paper, iron-black ink and one dull rust-red for the headline; nothing else.",
      camera: "Flat top-down copy of a printed sheet, straight on, a slight tilt as if hung by a single nail.",
      lens: "Neutral reproduction lens with no distortion; a slight vignette as in a scanned aged sheet.",
      composition: "Tall sheet. Bold slab headline of a few huge condensed letters across the top, a big framed portrait filling the middle, a smaller reward line below, a block of tiny illegible description print, and a plain ornamental rule at the foot.",
      texture: "Fibrous aged paper, letterpress ink spread with uneven impression, a woodcut-style line engraving of the portrait with halftone dots, tack holes and tears.",
      motion: "None. A single curl at the lower corner as if lifted by a breeze.",
      technique: "Letterpress printing look: wood-type headline, engraved halftone portrait, spot ink in two colours, then aged with stains and folds.",
      mood: "Hard-bitten, mythic, a legend pinned to a wall.",
      contrast: "Heavy black ink on mid-light paper; little between ink and paper.",
      background: "Weathered wooden boards visible around the sheet, with a rusted nail and a faint second sheet half-torn behind.",
      subject: "Portrait rendered front-facing and unsmiling, drawn in cross-hatched engraving lines, eyes slightly off-register.",
      signature: "The woodcut-halftone portrait with the rust-red slab headline and nail holes at the corners.",
      flaws: "Foxing spots, torn corners, a coffee ring, ink that has pooled and gone uneven in places."
    },
    positive: ["wanted poster", "letterpress slab headline", "woodcut halftone portrait", "tea-stained paper", "nail holes", "rust red ink", "torn corners", "reward line"],
    negative: ["modern photo", "bright colours", "readable text", "glossy finish", "digital clean", "multiple portraits", "gore"]
  }
];

// src/lib/image-studio/styleprint/productions/music-fashion.ts
var MUSIC_FASHION = [
  {
    slug: "street-cinema-sleeve",
    name: "Street Cinema Sleeve",
    category: "Music",
    description: "A square rap album cover shot like one frame of a night-city film: a built scene, sodium and neon light, and a bold title block ready for a streaming thumbnail.",
    age: 3,
    uses: 0,
    favorites: 0,
    subject: "one rapper-style figure sitting on a car bonnet under a streetlight on an empty wet street at night",
    facets: {
      lighting: "Practical sources only: one sodium streetlight overhead, a pink neon shop sign camera-left, car headlights flaring from behind. A faint cool rim separates the figure from the dark.",
      color: "Teal-black shadows against amber and magenta highlights, one saturated accent colour reserved for the title. Skin stays warm against the cold street.",
      camera: "Medium-format-style frame shot from slightly below eye height on a tripod, locked off like a film still, long exposure feel.",
      lens: "Anamorphic-flavoured 40mm look: horizontal flares on every light, oval bokeh balls, soft edge falloff.",
      composition: "Perfect square sleeve. Subject sits on the lower-left power point, a deep empty sky zone above holds a few large bold short words as the title, and a thin artist-line strip runs along the bottom edge.",
      texture: "Wet asphalt sheen, light mist in the air, fine film grain across the shadows.",
      technique: "Staged night scene with a real built set, then a graded cinema still, finished with a clean typographic overlay like a movie one-sheet crop.",
      mood: "Confident, nocturnal, the opening shot of a story about to start.",
      contrast: "Deep and rich: crushed blacks with luminous highlights, but detail kept in the wet ground reflections.",
      background: "A layered street: parked cars, hazy shopfronts, steam from a grate, buildings dissolving into glowing windows.",
      flaws: "A little lens dirt bloom around the brightest lamp, slightly uneven neon colour.",
      subject: "Treated as the lead of a film still: lit, posed with intent, and given room to breathe against a large environment.",
      signature: "A wide cinema frame cropped to a square, with a big empty night sky reserved for the title lettering."
    },
    positive: ["square album cover", "cinematic night street", "anamorphic flare", "teal and amber grade", "large bold title zone", "wet asphalt reflections"],
    negative: ["flat daylight", "stock photo smile", "cluttered text", "cartoon style", "readable fine print"]
  },
  {
    slug: "impossible-sleeve-universe",
    name: "The Impossible Sleeve",
    category: "Music",
    description: "A surreal album universe: the cover is a whole dream world with a scale-bending set, floating objects and a hand-lettered title, made to be framed as a poster.",
    age: 6,
    uses: 0,
    favorites: 0,
    subject: "one figure standing calm on a tiny island of sand while a giant moon, floating doors and drifting staircases fill the sky",
    facets: {
      lighting: "A single enormous low sun behind the horizon throws long gold rim light, with a second cool violet light from an impossible moon fills the shadows. Light bounces off every floating object.",
      color: "Dusty peach sky into deep indigo, with turquoise water and one hot coral accent. Slightly airbrushed, never neon.",
      camera: "High-resolution medium-format look, tripod-level and perfectly level, as if every element was lit in one real place.",
      lens: "Moderate wide 35mm look with huge depth: sharp foreground, crisp hazy distance, no blur gimmicks.",
      composition: "Square sleeve with a strong central axis: the figure small at the bottom third, impossible architecture stacked upward in tiers, and a few large hand-lettered words floating in the upper sky.",
      texture: "Smooth airbrushed gradients with fine grain, tiny sand and cloud detail so nothing feels like a render.",
      motion: "Everything suspended mid-drift: doors turning, sand lifting, cloth hanging in still air.",
      technique: "Composited surreal scene built from separately lit layers matched to one sun direction, finished with a gentle print grain and subtle edge vignette.",
      mood: "Wondrous, quiet, dreamlike with a touch of loneliness.",
      contrast: "Medium-high: glowing sky, deep silhouetted shadows with open detail.",
      background: "A vast layered sky and a mirror-flat sea reflecting everything upside down.",
      flaws: "A faint seam glow where layers meet, kept deliberately slight.",
      subject: "Always tiny and still against the scale of the world, treated as the one human anchor.",
      signature: "Scale that does not make sense: a huge moon, floating doors and one very small calm figure on a patch of sand."
    },
    positive: ["surreal album universe", "impossible scale", "airbrushed sky gradient", "floating objects", "hand-lettered title", "poster-ready square"],
    negative: ["plain portrait", "cluttered cartoon", "photo-bash seams", "dark horror mood", "small readable text"]
  },
  {
    slug: "platinum-pressing-portrait",
    name: "Platinum Pressing",
    category: "Music",
    description: "A premium album portrait on a luxury set: chrome, jewellery glints, glossy black, and polished metallic lettering. Built to look like a record that already went platinum.",
    age: 2,
    uses: 0,
    favorites: 0,
    subject: "one figure seated in a black leather armchair on a mirrored set covered in sparkling jewellery and chrome objects",
    facets: {
      lighting: "Large softbox key above-left, a strip light on each side to carve chrome edges, and tiny hard spotlights aimed to ignite every gem. Floor reflects the key.",
      color: "Black, silver and cool white with a single warm gold accent in the lettering. Skin kept rich and neutral so jewellery pops.",
      camera: "Studio medium-format camera on a tripod at chest height, tethered, locked focus.",
      lens: "85mm portrait look, tight and flattering, shallow focus falling off at the gem-covered set behind.",
      composition: "Square sleeve with the figure centred and slightly low in frame, a metallic embossed title band across the top third in a few large bold words, and a platinum-disc motif ring behind the head.",
      texture: "Mirror-polished chrome, patent leather, faceted stones with star sparkles, crisp zero-grain surfaces.",
      technique: "High-end studio retouch with razor sharp specular control, plus a foil-stamped silver type effect and a faint embossed edge.",
      mood: "Earned, glossy, quietly triumphant.",
      contrast: "High and clean: pure blacks, bright specular pinpoints, no muddy mid-greys.",
      background: "A seamless black mirrored set receding into reflections of its own lights.",
      flaws: "Almost none: a single deliberate starburst flare off the brightest stone.",
      subject: "Posed as a monument: still, upright, jewellery and skin both fully lit.",
      signature: "A silver foil-stamped title band over a black mirror set, with a platinum-disc halo behind the head."
    },
    positive: ["platinum edition", "chrome and gem sparkle", "mirror black set", "foil-stamped silver lettering", "premium studio portrait", "square sleeve"],
    negative: ["matte flat lighting", "casual snapshot", "muddy shadows", "cheap plastic look", "tiny unreadable credits"]
  },
  {
    slug: "sticker-bomb-demo-tape",
    name: "Sticker-Bomb Demo Tape",
    category: "Music",
    description: "A DIY underground demo cover: cut-and-paste photocopy collage, ripped paper edges, slapped-on stickers and distressed marker type. Looks like it was made in a bedroom overnight.",
    age: 8,
    uses: 0,
    favorites: 0,
    subject: "one hooded-silhouette figure cut out of a high-contrast photocopy, pasted onto a scrap of cardboard covered in stickers",
    facets: {
      lighting: "Whatever the source photo had, flattened by copier toner to harsh and flat, plus a desk-lamp glare across glossy sticker surfaces.",
      color: "Black toner on grey-white paper, with fluorescent highlighter yellow and one cheap red marker, plus a few mismatched faded sticker colours.",
      camera: "Flatbed scan of the finished physical collage, slightly crooked, with the lid shadow crossing one corner.",
      lens: "No lens character: flat scanner focus, edges fall softly out where paper curls up.",
      composition: "Square collage in layers: a big photocopied figure, torn strips of paper, tape pieces at the corners, stickers overlapping the edges, and a distressed title scrawled in a few large uneven marker words.",
      texture: "Toner speckle, halftone grit, creased and ripped paper edges, peeling sticker corners, tape residue.",
      technique: "Physically assembled: photocopy of a photo copied again, torn by hand, glued, stickered and scrawled on with markers, then scanned.",
      mood: "Raw, defiant, handmade and loud.",
      contrast: "Extreme two-tone with no greys in the photocopied parts, soft real shadows under pasted pieces.",
      background: "A cracked grey cardboard sheet with old tape ghosts and a coffee-ring stain.",
      flaws: "Misaligned pieces, smudged toner, a crease line, a missing chunk at one corner.",
      subject: "Reduced to a photocopied cut-out silhouette so the identity feels anonymous and the energy feels local.",
      signature: "Overlapping stickers and torn photocopy strips, with title scrawl that bleeds off the edge."
    },
    positive: ["photocopy collage", "ripped paper edges", "sticker-bomb layers", "distressed marker lettering", "scanned DIY cover", "highlighter yellow accent"],
    negative: ["clean vector type", "glossy polish", "gradient sky", "studio lighting", "tidy alignment"]
  },
  {
    slug: "split-identity-sleeve",
    name: "Split Identity Sleeve",
    category: "Music",
    description: "The Double Life cover: two sides of one identity share a single composition, one lit gold and warm, one cold and shadowed, divided by a sharp seam. Instantly a talking point.",
    age: 5,
    uses: 0,
    favorites: 0,
    subject: "one face shown twice: the left half calm in warm gold light and the right half stern in cold blue shadow, meeting along a vertical seam",
    facets: {
      lighting: "Left half: soft warm window-style key with a gold rim. Right half: a hard cold side-light from the opposite direction with deep shadow. The two lights meet exactly at the seam.",
      color: "Strict split palette: honey gold and cream on one side, steel blue and charcoal on the other, with the title in a colour that belongs to neither.",
      camera: "Medium-format studio camera on a tripod, one locked position photographed twice and joined.",
      lens: "100mm portrait look, flat perspective so the two halves mirror each other cleanly.",
      composition: "Square sleeve cut by a hard vertical seam through the centre. The face sits on that seam, the two worlds behind it differ, and a few large bold title words straddle the line.",
      texture: "Soft skin and fine film grain on the warm side, a harder grainier digital crunch on the cold side.",
      technique: "Two exposures of the same pose blended along a razor edge, with matched edges and a thin white seam line printed on top.",
      mood: "Tension between public face and private self.",
      contrast: "Low and gentle on the warm side, high and dramatic on the cold side.",
      background: "Warm side: a sunlit plaster wall. Cold side: a dark wet concrete wall, joined by one shared floor line.",
      flaws: "A hair-thin misregistration glow along the seam.",
      subject: "One identity treated twice, same pose and position, two moods; never two different people.",
      signature: "A hard vertical seam where warm daylight and cold shadow meet on one face and one background."
    },
    positive: ["split composition", "double life", "warm versus cold light", "vertical seam", "mirrored pose", "square album cover"],
    negative: ["blended mush", "two unrelated halves", "uniform lighting", "busy background", "small text"]
  },
  {
    slug: "money-room-set",
    name: "The Money Room",
    category: "Music",
    description: "An absurdly extravagant set: walls of banknote-style paper bundles, gold fixtures and a velvet throne. Entirely generic and fictional, built for an over-the-top cover.",
    age: 4,
    uses: 0,
    favorites: 0,
    subject: "one figure lounging on a gold velvet throne in a room stacked floor to ceiling with generic green paper cash bundles",
    facets: {
      lighting: "Warm tungsten chandelier overhead, with a gold-gelled spotlight on the subject and green-tinted bounce from the paper walls. Highlights glint off gold trim.",
      color: "Saturated emerald and antique gold with deep burgundy velvet, sunlit warm skin tones. No readable currency design on any note.",
      camera: "Medium-format camera, low angle, tripod, slightly wide so the whole room is felt.",
      lens: "Wide 28mm look with strong perspective pulling the stacks toward the centre.",
      composition: "Square sleeve, symmetrical one-point perspective: stacks forming a tunnel of walls, the throne dead centre, and a bold few-word gold title across the top above the stacks.",
      texture: "Crisp paper edges in neat bundles, gold leaf shimmer, velvet pile and polished marble floor.",
      technique: "A fully built set shot in-camera with a sharp commercial finish, generic printed bundles with blank unreadable faces, and metallic foil title.",
      mood: "Excessive, theatrical, tongue-in-cheek.",
      contrast: "Rich and medium-high, glossy highlights with warm deep shadows.",
      background: "A tunnel of stacked bundles climbing to the ceiling, scattered loose sheets drifting in the air.",
      flaws: "A few loose sheets caught mid-fall and a slightly bent stack.",
      subject: "Treated like royalty in an oversized fantasy: centred, still and small against the volume of the set.",
      signature: "One-point perspective tunnel of generic paper bundles with a gold throne at the vanishing point."
    },
    positive: ["extravagant set", "stacked paper bundles", "gold and emerald palette", "symmetrical one-point perspective", "metallic foil title", "glossy commercial finish"],
    negative: ["real currency design", "readable serial numbers", "real brand logos", "dingy lighting", "messy random clutter"]
  },
  {
    slug: "height-chart-mixtape",
    name: "Height Chart Mixtape",
    category: "Music",
    description: "A playful, entirely fictional booking-photo look turned into a designed cover: height-chart wall, placard board of illegible digits, harsh frontal flash and a stamped title.",
    age: 7,
    uses: 0,
    favorites: 0,
    subject: "one figure facing the camera in front of a pale grid wall with black height lines, holding a blank placard board",
    facets: {
      lighting: "Flat institutional fluorescent from above plus a frontal on-camera flash, giving a washed look and a tight shadow under the chin.",
      color: "Desaturated pale green-grey wall, warm flash skin, black height ticks, and one stamped red or amber title block.",
      camera: "Fixed wall-mount camera feel, dead-on at chest height, perfectly square to the wall.",
      lens: "Plain 35mm look with slight corner softness and a mild wide-angle stretch.",
      composition: "Square cover with the figure centred, the height-ruler lines running horizontal behind, a placard strip at chest level with a few meaningless digits, and a large stamped title overlapping the top corner.",
      texture: "Matte painted block wall, slight scanner noise, fingerprint-style smudges on the paper, rubber-stamp ink bleed.",
      technique: "A fictional booking photo staged on a grid backdrop, then framed as a designed cover with a rubber-stamp title, a ticket-style barcode of illegible lines and a folded paper edge.",
      mood: "Deadpan, mock-serious and tongue-in-cheek.",
      contrast: "Medium: flat and washed with a few hard shadow edges.",
      background: "A pale wall with printed horizontal height measurements and no other detail.",
      flaws: "Red flash highlight on the forehead, a tilted placard, a corner slightly out of focus.",
      subject: "Treated with straight-faced neutrality, directly facing the lens, with no performance.",
      signature: "A washed fluorescent grid wall with height ticks and a rubber-stamped title slapped over the corner."
    },
    positive: ["height chart wall", "frontal flash", "rubber-stamp title", "placard strip", "deadpan mixtape cover", "fictional booking look"],
    negative: ["real police insignia", "readable names or numbers", "violent imagery", "cinematic glamour", "soft dreamy light"]
  },
  {
    slug: "velvet-soul-sleeve",
    name: "Velvet Soul Sleeve",
    category: "Music",
    description: "A 1970s soul-record sleeve: warm saturated portrait, round-cornered photo frame, chunky groovy lettering zone and the smell of aged cardboard. Instantly collectable.",
    age: 9,
    uses: 0,
    favorites: 0,
    subject: "one smiling figure seated on a velvet couch with a wood-panel wall and a standing lamp behind",
    facets: {
      lighting: "Warm tungsten lamp key from one side, a soft fill bounced off a cream card, and a gentle halo of backlight from a practical lamp behind.",
      color: "Burnt orange, mustard, chocolate brown and olive with warm cream paper tones. Slightly faded as if left in the sun.",
      camera: "Large-format studio camera on a tripod, a classic seated portrait distance.",
      lens: "Soft 90mm look with a slight dreamy glow wide open, gentle vignetting.",
      composition: "Square sleeve with a rounded-corner photo window set in a cream border, big chunky rounded title lettering in a few short words at the lower left, and a small round label circle in a corner.",
      texture: "Warm film grain, lightly crackled gloss lamination, cardboard corner wear and a faint ring-wear circle where a disc sits inside.",
      technique: "Colour transparency portrait printed as a four-colour offset sleeve with slightly shifted plates and a laminated gloss coat.",
      mood: "Warm, easy, smooth and golden.",
      contrast: "Gentle and creamy with lifted blacks.",
      background: "Dark walnut panelling, a shag rug edge and a tall standing lamp glowing amber.",
      flaws: "Soft focus on the edges, scuffed corners, subtle ring wear.",
      subject: "Relaxed and at ease, framed seated and gently lit with warmth.",
      signature: "A cream border with a round-cornered photo window, chunky rounded title lettering, and a faint disc ring-wear circle."
    },
    positive: ["1970s soul sleeve", "warm tungsten portrait", "cream border photo window", "chunky rounded lettering", "ring wear on cardboard", "offset print fade"],
    negative: ["modern digital sharpness", "cold blue light", "neon", "glossy chrome", "tiny credits"]
  },
  {
    slug: "newsstand-takeover-cover",
    name: "Newsstand Takeover Cover",
    category: "Fashion",
    description: "A custom glossy magazine cover for a made-up title: oversized masthead zone, cover-line columns, barcode corner and a razor-sharp fashion portrait that owns the page.",
    age: 1,
    uses: 0,
    favorites: 0,
    subject: "one figure in a confident editorial pose against a seamless pastel backdrop, shot from the waist up with space above the head",
    facets: {
      lighting: "A large beauty dish above the lens with a white fill card below, creating a clean sculpted face with a soft crisp shadow under the chin and bright catchlights.",
      color: "A single flat saturated backdrop colour with matched accents, pure whites and rich blacks, skin lit natural and clean.",
      camera: "High-resolution studio camera on a tripod, eye-level, tethered, exposure locked for print.",
      lens: "A flattering 85mm look with a clean sharp plane and fast fall-off on the shoulders.",
      composition: "Portrait page ratio. The head overlaps the bottom of a large invented masthead zone of oversized slab letters, with narrow cover-line columns left and right in tiny illegible print, a barcode box at the lower corner and a date strip.",
      texture: "Gloss paper sheen, fine halftone in the small print, crisp clean skin retouching that keeps pores.",
      technique: "Studio fashion portrait, cleanly cut out and layered in front of the masthead, then laid out as a print cover with real spacing and bleeds.",
      mood: "Powerful, polished, newsstand-stopping.",
      contrast: "High and clean with strong separation from the flat backdrop.",
      background: "Seamless flat saturated paper backdrop, nothing else, with a soft floor shadow.",
      flaws: "A faint print misregistration along the masthead edge for realism.",
      subject: "Posed as the cover star: direct gaze, strong shoulders, the head allowed to break in front of the masthead.",
      signature: "The head overlapping an enormous invented masthead, with cover lines packed into tiny columns on both sides."
    },
    positive: ["glossy magazine cover", "invented masthead zone", "head overlaps title", "cover line columns", "flat saturated backdrop", "barcode corner"],
    negative: ["real magazine name", "readable cover lines", "casual snapshot", "busy background", "low resolution"]
  },
  {
    slug: "concrete-couture-campaign",
    name: "Concrete Couture Campaign",
    category: "Fashion",
    description: "A luxury streetwear ad: oversized silhouettes, harsh concrete architecture and a bold two-word logo-free caption. Billboard-ready, never a lookbook.",
    age: 10,
    uses: 0,
    favorites: 0,
    subject: "one figure in oversized layered streetwear standing on concrete steps of a brutalist stairwell, looking down at the camera",
    facets: {
      lighting: "Hard overcast skylight from above with long soft shadows, a sharp white reflector bounce under the chin, cool graphite tones with no warmth.",
      color: "Concrete grey, bone white and black, with a single acid-green or signal-orange accent on one garment panel and the caption.",
      camera: "Full-frame camera on a low tripod, shooting up from knee height for a monumental stance.",
      lens: "Ultra-wide 20mm look with slight stretch for oversized proportions and steep converging concrete lines.",
      composition: "Tall billboard format. The figure fills a diagonal of stepped concrete, with a huge empty wall space for a short bold caption of two words and a small logo-free corner mark.",
      texture: "Raw board-marked concrete, crisp fabric folds, matte nylon with technical stitching, fine high-detail grain.",
      motion: "A small fabric lift in the wind frozen with a fast shutter.",
      technique: "Campaign-grade editorial retouch, desaturated except one accent, with a flat heavy sans-serif caption set at billboard scale.",
      mood: "Cold, aloof, expensive.",
      contrast: "High with a hard dark-to-light staircase rhythm.",
      background: "Brutalist concrete stairwell and a slab of grey sky with repeating diagonal edges.",
      flaws: "Slight dust in the air, a scuffed step edge.",
      subject: "Treated as architecture: stretched, monumental, expression neutral, garments given room.",
      signature: "Ultra-wide low-angle monumental figure on concrete steps with one acid accent colour and an oversized caption wall."
    },
    positive: ["luxury streetwear campaign", "brutalist concrete", "low wide angle", "single acid accent colour", "billboard caption space", "oversized layered silhouette"],
    negative: ["warm sunset", "real brand logo", "cluttered street", "smiling snapshot", "beauty filter"]
  },
  {
    slug: "sole-hero-poster",
    name: "Sole Hero Poster",
    category: "Fashion",
    description: "A generic sneaker campaign poster: the shoe frozen mid-air in an explosion of colour powder and one huge number-free word. Made to hang on a bedroom wall.",
    age: 11,
    uses: 0,
    favorites: 0,
    subject: "one chunky running sneaker floating in mid-air above a coloured powder burst against a plain dark court floor",
    facets: {
      lighting: "Two big strip lights for crisp edge rims, a hard top spot to carve the sole texture, and a coloured gel splash on the powder.",
      color: "A bold two-hue split such as electric blue and hot orange powder against near-black, with white highlights on the shoe.",
      camera: "Studio camera on a tripod, slightly below the product, high-speed flash freezing every particle.",
      lens: "Tight macro-capable 100mm look with razor sharp stitching and a quick blur-off on the far powder.",
      composition: "Tall poster ratio. The shoe at a dramatic tilt in the upper centre, powder trailing diagonally downward, a huge cropped one-word title running behind the shoe and a small pair of blank sizes in the lower corner.",
      texture: "Individual powder grains, stitched mesh, rubber tread lines, a glossy floor reflection.",
      motion: "Every grain and thread frozen at a thousandth of a second, an obvious sense of a jump.",
      technique: "High-speed flash product photography composited from several frames, with a large cropped background lettering layer behind the object.",
      mood: "Explosive, athletic, desirable.",
      contrast: "Very high: near-black field with luminous edges.",
      background: "Dark gym-floor black with a faint court line curving through it.",
      flaws: "A few stray grains in front of the lens.",
      subject: "The product only is the hero, always generic and unbranded, shown from its best three-quarter angle.",
      signature: "A frozen shoe with a diagonal powder burst and a giant cropped one-word title running behind it."
    },
    positive: ["generic sneaker campaign", "frozen colour powder burst", "giant cropped title behind object", "tall poster", "rim lit product", "high-speed flash"],
    negative: ["real brand logo", "swoosh or stripes", "flat catalogue lighting", "white background", "clutter"]
  },
  {
    slug: "backstage-half-light",
    name: "Backstage Half-Light",
    category: "Fashion",
    description: "Candid high-fashion backstage: a mirror-lined prep room, hair spray haze and a moment caught between looks. Feels like the best unposed picture of the whole show.",
    age: 12,
    uses: 0,
    favorites: 0,
    subject: "one figure in a half-finished look sitting at a bulb-lit mirror while hands adjust the hair, with garment racks behind",
    facets: {
      lighting: "Bare vanity bulbs around a mirror making a hot frontal glow, with cool daylight from a high window, and spray haze scattering the light.",
      color: "Warm peach skin, cool grey-blue ambient, saturated pops from garment racks, slightly green fluorescent in the corners.",
      camera: "Handheld full-frame camera, quick and unplanned, shot between moments.",
      lens: "A fast 35mm look wide open: shallow depth, bulbs turning into soft discs, edge distortion in the mirror.",
      composition: "Crowded and layered: the subject partly in a mirror reflection, hands and tools crossing the frame, a rack of garments cutting the edge, and a tilted horizon.",
      texture: "Fine grain, spray mist droplets, fabric fuzz, glitter dust and powder on surfaces.",
      motion: "Hands and brushes motion-blurred while the face stays still.",
      technique: "Documentary shooting with no retouching, minimal colour grading, printed with a slightly pushed film look.",
      mood: "Intimate, rushed, behind-the-curtain.",
      contrast: "Medium-high with blown bulbs and open shadow areas.",
      background: "A dense prep room: mirrors, garment racks, boxes and a hazy bright window.",
      flaws: "Blown bulb highlights, a blurred hand crossing the lens, an off-balance crop.",
      subject: "Caught between poses, looking away or inward, never performing for the lens.",
      signature: "A ring of bare vanity bulbs flaring in a mirror, with a hand blurred crossing the foreground."
    },
    positive: ["candid backstage", "vanity bulb glow", "spray haze", "handheld documentary", "mirror reflection", "pushed film grain"],
    negative: ["posed studio shot", "perfect symmetry", "clean retouched skin", "empty room", "stage lighting"]
  },
  {
    slug: "contact-sheet-lookbook",
    name: "Contact Sheet Lookbook",
    category: "Fashion",
    description: "A designer lookbook laid out as a coordinated grid of frames: one consistent outfit story, matching crops and small numbered tabs. Ready for a printed folio spread.",
    age: 9,
    uses: 0,
    favorites: 0,
    subject: "one figure shown in six matching frames on a pale seamless studio, front, side, back and detail crops of the same layered outfit",
    facets: {
      lighting: "One huge softbox directly in front with a soft fill from the floor, giving the same even, shadowless-looking light in every frame.",
      color: "A restrained palette of oat, stone and black, accented by one rust tone, with the paper white in between frames.",
      camera: "Full-frame camera on a tripod locked at the same position for every frame, repeated.",
      lens: "A neutral 70mm look with zero distortion so every frame matches in perspective.",
      composition: "Landscape spread. A six-frame grid of equal rectangles with thin white gutters, two frames cropped tight on fabric detail, and tiny numbered tabs and a short title in a lower corner.",
      texture: "Precise fabric weave, stitching and drape, a faint paper tooth and film border on each frame.",
      technique: "Locked-off consistent studio series arranged as a printed contact-sheet spread with film-rebate edges and grease-pencil circles on one favourite frame.",
      mood: "Calm, ordered, considered.",
      contrast: "Gentle and even with controlled highlights.",
      background: "A pale seamless paper sweep in every frame, one frame with a paper-roll edge.",
      flaws: "A single frame slightly out of register with a thin grease-pencil mark.",
      subject: "Treated as a repeatable model: same pose family and expression through the set, with focus on how garments sit and move.",
      signature: "A six-frame grid with consistent framing, film-rebate borders and one frame circled in red grease pencil."
    },
    positive: ["designer lookbook", "grid of matched frames", "film rebate borders", "grease pencil circle", "consistent studio light", "fabric detail crops"],
    negative: ["single hero shot", "dramatic shadows", "busy locations", "mismatched crops", "heavy filter"]
  },
  {
    slug: "movement-macro-campaign",
    name: "Movement Macro Campaign",
    category: "Fashion",
    description: "A luxury watch campaign, generic and unbranded: a macro of gears and polished steel beside a calm wrist portrait, split across one tall editorial page.",
    age: 6,
    uses: 0,
    favorites: 0,
    subject: "one steel wristwatch with a dark dial, shown large in macro above a quiet portrait of a wrist resting on a stone slab",
    facets: {
      lighting: "A long softbox grazing across the case to draw a single bright line down each bevel, a tiny hard point light for the dial, and a black flag to keep reflections dark.",
      color: "Cold steel, ink black and a muted deep navy dial with one warm gold detail, skin neutral and quiet.",
      camera: "Macro studio rail with focus stacking for the product, a locked tripod portrait for the lower panel.",
      lens: "100mm macro look, shooting at a small aperture then stacked for edge-to-edge sharpness in the top panel.",
      composition: "Tall editorial page split into two stacked panels: a huge macro of the dial and bevels above, a calm wrist portrait below, separated by a thin line, with a single short tagline and ample black space.",
      texture: "Brushed and polished steel grain, sapphire glass sheen, tiny gear teeth and engraved tick marks, with skin pores kept real.",
      technique: "Focus-stacked macro product photography with hand-controlled reflection flags, composited into a two-panel print layout.",
      mood: "Precise, timeless, serious.",
      contrast: "High with glowing metallic edges against black.",
      background: "Deep black fading to charcoal, one slab of dark stone beneath the wrist.",
      flaws: "A single faint dust speck on the glass, deliberately left.",
      subject: "The object is hero, the wrist treated as quiet support: still, cropped at the forearm, no face.",
      signature: "A razor-bright bevel line down polished steel in a huge macro above a calm wrist panel."
    },
    positive: ["luxury watch campaign", "macro dial and bevels", "focus stacked sharpness", "two panel editorial layout", "polished steel highlights", "black negative space"],
    negative: ["real watch brand", "readable dial text", "fingerprints", "flat catalogue light", "cheap plastic look"]
  },
  {
    slug: "light-catch-jewel-campaign",
    name: "Light-Catch Jewel Campaign",
    category: "Fashion",
    description: "A jewellery campaign made of sparkle: stones that throw coloured starbursts, skin lit like silk, and a soft pastel field. Delicate, expensive and made to be printed large.",
    age: 8,
    uses: 0,
    favorites: 0,
    subject: "one hand and neck close-up adorned with a delicate necklace and several gem rings on a soft blush pink backdrop",
    facets: {
      lighting: "A big soft overhead source for skin, plus several tiny hard point lights placed to fire starbursts and coloured fire off each stone, with a white card to keep metal bright.",
      color: "Blush pink, pearl white and champagne gold, with prismatic flashes of blue and magenta inside the stones.",
      camera: "Studio camera on a macro rail, locked tripod, focus-stacked for stone edges.",
      lens: "A 105mm macro look with a shallow plane that melts the far skin into a glow.",
      composition: "Portrait format with generous clean space on one side for a short tagline in thin elegant lettering, the jewellery on a diagonal and one stone dead on a power point.",
      texture: "Faceted crystal edges, satin metal, glowing skin with fine peach fuzz, a fine milky halation around highlights.",
      technique: "Macro jewellery photography with a cross-star filter effect on the brightest points, careful reflection control and a subtle soft-glow pass.",
      mood: "Delicate, radiant and dreamy.",
      contrast: "Soft overall with bright sparkling peaks.",
      background: "A smooth pastel gradient with a few out-of-focus sparkle discs.",
      flaws: "A faint rainbow fringe on the brightest stone.",
      subject: "Fragments only: a hand, a collarbone, a neck, never the whole figure, with calm still posing.",
      signature: "Coloured starbursts firing off every facet over glowing blush skin."
    },
    positive: ["jewellery campaign", "starburst sparkle", "blush pink backdrop", "macro focus stack", "elegant tagline space", "prismatic stone fire"],
    negative: ["real brand mark", "dull stones", "harsh flash shine on skin", "cluttered props", "cheap costume look"]
  }
];

// src/lib/image-studio/styleprint/productions/photo-retro.ts
var PHOTO_RETRO = [
  // ------------------------------------------------------------------ Photography
  {
    slug: "caught-mid-laugh",
    name: "Caught Mid-Laugh",
    category: "Photography",
    description: "The unposed photograph: someone half-turned, mid-sentence, not yet aware of the lens. Imperfect timing, honest faces, the frame everybody asks to be sent.",
    age: 9,
    uses: 0,
    favorites: 0,
    subject: "Two friends at a kitchen table, one mid-laugh and looking away from the camera",
    facets: {
      lighting: "Whatever the room already had: a window to one side and a warm lamp deeper in, mixed and uneven. Nobody adjusted anything for the picture.",
      color: "Natural, slightly warm indoor colour with a faint green-yellow lamp cast in the shadows. Skin looks like skin, not graded.",
      camera: "A small mirrorless body at waist or chest height, shot quickly between moments without raising it to the eye.",
      lens: "Fast 35mm prime at f/2, focus catching the nearest eye and letting the rest drift soft.",
      composition: "Slightly late and slightly crooked. The subject sits off to one side with a hand or shoulder cutting into the frame edge, and space in front of where they are looking.",
      texture: "Fine natural grain at moderate ISO, skin pores and flyaway hair kept in, nothing smoothed.",
      motion: "A hand or a head turn carries a touch of blur while the eyes are sharp. The moment is mid-gesture, never held.",
      technique: "Burst of candid frames on a digital body, the one with the best accidental expression picked, lightly corrected and nothing else.",
      mood: "Warm, unguarded, a little funny. The kind of picture people say is the real one.",
      contrast: "Moderate and soft. Shadows stay open, highlights near the window roll off gently.",
      background: "A lived-in room kept readable but out of focus: shelves, a mug, a coat on a chair.",
      flaws: "A half-blink, a stray finger at the frame edge, focus a hair behind the eyes on one frame in three.",
      subject: "Caught between expressions, looking at someone or something off-frame, never at the lens. Body language is loose: slouched, mid-gesture, weight shifting.",
      signature: "The eyes are looking anywhere but the camera, and the expression is one nobody would have posed."
    },
    positive: ["candid", "unposed", "looking away", "mid-gesture", "natural light", "genuine laugh", "shallow focus", "imperfect timing"],
    negative: ["posing to camera", "staged smile", "studio lighting", "retouched skin", "symmetry", "stock photo look"]
  },
  {
    slug: "long-lens-stranger",
    name: "Long-Lens Stranger",
    category: "Photography",
    description: "A candid taken from a distance through a long telephoto: compressed layers, foreground blur, a subject who has no idea they are being photographed.",
    age: 14,
    uses: 0,
    favorites: 0,
    subject: "A person crossing a busy plaza at dusk, seen from far away through blurred foreground objects",
    facets: {
      lighting: "Available late-afternoon sun, low and slanting, catching the subject's profile while the surroundings sit in cool shade.",
      color: "Honest daylight colour pulled slightly cool, with warm skin tones isolated by the backlit edge. Muted greens and sandy neutrals.",
      camera: "A full-frame body on a monopod or resting on a railing, shot from forty metres away at a quick crouch.",
      lens: "Long 200mm to 400mm telephoto wide open, flattening depth so near and far stack into one plane with strong compression.",
      composition: "Subject small to medium in frame, seen through a soft foreground wash of leaves, railings or passing people. Off-centre with room to walk into.",
      texture: "Slight atmospheric haze softens the distance. Fine grain, crisp micro-detail only on the single plane in focus.",
      motion: "The walking stride caught mid-step, sharp at fast shutter, with the foreground elements smeared into colour.",
      technique: "Surveillance-style telephoto candid on a digital body, shot in bursts, cropped in slightly afterwards, no retouching.",
      mood: "Observational, quiet tension, the pleasure of watching without being seen.",
      contrast: "Medium-high. The rim of light separates the figure; shaded areas stay moody but not crushed.",
      background: "Layers of the city flattened and melted into soft shapes of colour.",
      flaws: "A leaf edge or out-of-focus shoulder cuts the frame, heat shimmer softens fine detail, and one eyeline is lost behind an obstruction.",
      subject: "Unaware of the camera, absorbed in their own errand, eyes never meeting the lens.",
      signature: "A sharp subject behind a soft, smeared veil of foreground, with long-lens compression stacking the scene."
    },
    positive: ["telephoto compression", "foreground blur", "candid from a distance", "rim light", "unaware subject", "shallow depth", "layered planes", "street observation"],
    negative: ["wide angle", "posing", "eye contact", "flash", "studio backdrop", "close-up portrait"]
  },
  {
    slug: "the-editorial-set",
    name: "The Editorial Set",
    category: "Photography",
    description: "A full magazine fashion shoot built as a set: designed backdrop, sculpted light, deliberate poses, one coordinated palette, ready for a spread or a wall.",
    age: 6,
    uses: 0,
    favorites: 0,
    subject: "A stylish model posed on a built set of curved plaster walls and a single sculptural chair",
    facets: {
      lighting: "A large soft box high and to the left for a clean key, a strip light behind for a crisp edge, and a white card bouncing gentle fill into the shadows.",
      color: "A tight designed palette: three colours repeated across set, styling and light, with clean skin tones and slightly desaturated mid-tones.",
      camera: "Medium-format digital body on a studio stand, tethered, shot at base ISO with every frame deliberate.",
      lens: "Medium-format 80mm at f/8 for crisp edge-to-edge sharpness without distortion.",
      composition: "Strict and graphic. Strong diagonals through the pose, negative space for a headline, the figure anchored by one built architectural shape.",
      texture: "Fine and clean, skin retouched to editorial level but with fabric weave and hair strands left razor sharp.",
      technique: "Constructed studio set with hand-painted backdrop and sculpted props, lit with strobes, retouched like a magazine spread.",
      mood: "Poised, expensive, confident, slightly theatrical.",
      contrast: "Controlled medium contrast with luminous highlights and deep but detailed shadows.",
      background: "Built set pieces in matte plaster, painted paper and a single bold floor colour; nothing incidental.",
      flaws: "Almost none by design; a single soft shadow edge or crease in the backdrop paper keeps it physical.",
      subject: "Posed with intent: angular limbs, a chin line held, eyes either through the lens or fixed on a precise off-camera point. Every pose reads as one frame of a longer sequence.",
      signature: "A coordinated three-colour palette running through the set, the styling and the light at once."
    },
    positive: ["magazine editorial", "sculpted light", "built set", "coordinated palette", "graphic composition", "medium format sharpness", "deliberate pose", "negative space"],
    negative: ["candid snapshot", "messy background", "flat lighting", "film grain", "motion blur", "phone selfie"]
  },
  {
    slug: "two-in-the-afterglow",
    name: "Two in the Afterglow",
    category: "Photography",
    description: "A cinematic couple's shoot: warm backlight, close natural interaction, a shared look or touch. Made to be framed in a hallway or posted on an anniversary.",
    age: 18,
    uses: 0,
    favorites: 0,
    subject: "A couple leaning close and laughing together on a quiet stretch of coastal path at sunset",
    facets: {
      lighting: "Low sun behind and to the side, wrapping the two figures in a glowing rim, with a soft warm reflector fill keeping faces readable.",
      color: "Honey and rose highlights, teal-grey shadows, skin kept warm and luminous. A gentle split tone between the sky and the shade.",
      camera: "Digital cinema-style body handheld at a few steps' distance, shooting a rolling series so the interaction never freezes.",
      lens: "85mm prime at f/1.8, faces separated from a creamy background, light flare blooming at the edges.",
      composition: "Two figures overlapping in one frame, heads close, one leading the eye and the other responding. Room in the frame for horizon and sky.",
      texture: "Soft diffusion over the highlights, light grain, smooth natural skin with true detail.",
      motion: "Hair moved by wind, a mid-step or mid-embrace caught with a hint of drift.",
      technique: "Natural-light cinematic stills, directed with prompts rather than poses so touch and glance feel earned, graded warm.",
      mood: "Tender, easy, lived-in intimacy.",
      contrast: "Gentle. Backlit highlights glow, shadows stay lifted and coloured.",
      background: "Dissolved sun-streaked greens and sky, with a few warm bokeh orbs.",
      flaws: "Lens flare that veils a corner, a strand of hair across a face, a slightly early or late smile.",
      subject: "Two people actually reacting to each other: foreheads touching, a shared laugh, a hand at a collar. Eyes are on each other far more than on the camera.",
      signature: "A warm backlit rim wrapping both figures with a streak of flare, and genuine contact between them."
    },
    positive: ["golden backlight", "natural interaction", "romantic", "rim light", "lens flare", "close embrace", "warm grade", "cinematic stills"],
    negative: ["stiff posing", "harsh midday sun", "flash", "cold tones", "stock couple", "overexposed sky"]
  },
  {
    slug: "the-sly-glance",
    name: "The Sly Glance",
    category: "Photography",
    description: "A confident, playful editorial: knowing eye contact, a half-smile, a styled but fully clothed look. Alluring through attitude and light, never explicit.",
    age: 22,
    uses: 0,
    favorites: 0,
    subject: "A confident adult in a chic styled outfit leaning against a pastel wall with a sideways smile and direct stare",
    facets: {
      lighting: "Hard-ish beauty light from the front and above with a small shadow under the chin and cheekbones, plus a coloured gel kicker from behind.",
      color: "Saturated and playful: one bold lip or garment tone against a creamy pastel wall, clean skin with a slight glow.",
      camera: "Digital body on a tripod at eye level, shooting a tethered series with the subject moving between frames.",
      lens: "Sharp 105mm portrait lens at f/4 for gentle compression and a crisp eyeline.",
      composition: "Tight three-quarter crop, off-centre, body angled one way and the gaze the other. The eyes land on the upper third.",
      texture: "Glossy but real: visible skin sheen, crisp lashes, fabric and hair shining under the strobe.",
      technique: "Studio beauty-editorial with a single colour gel and a clean paper or painted wall, retouched but still human.",
      mood: "Confident, teasing, in on the joke. Attitude does all the flirting.",
      contrast: "Punchy, with a bright face and deepened but colour-rich shadows.",
      background: "A smooth pastel wall or backdrop paper with a soft gradient and one crisp shadow of the subject on it.",
      flaws: "A hair out of place on purpose, a slightly uneven smile, a speck of gloss on the lip.",
      subject: "Direct eye contact held a beat too long, a lifted brow or crooked smile, shoulders turned away. Playful and posed, always dressed and tasteful.",
      signature: "The held, knowing eye contact with a colour-gelled rim on one side."
    },
    positive: ["playful editorial", "direct eye contact", "half smile", "colour gel", "glossy beauty light", "pastel wall", "confident attitude", "tight crop"],
    negative: ["explicit", "nudity", "vulgar", "flat expression", "dull colours", "snapshot flash", "harsh grain"]
  },
  {
    slug: "last-light-session",
    name: "Last Light Session",
    category: "Photography",
    description: "The golden hour session: the final forty minutes of sun, long shadows, glowing edges and warm skin, shot like a one-evening portfolio.",
    age: 3,
    uses: 0,
    favorites: 0,
    subject: "A person standing in tall dry grass facing a low orange sun, hair lit like a halo",
    facets: {
      lighting: "Low direct sun just above the horizon, flaring through the hair from behind. A pale reflector at hip height lifts the shadowed face.",
      color: "Amber, apricot and soft magenta in the highlights, cool blue-green shade, a long smooth gradient from warm to cool across the frame.",
      camera: "Full-frame digital body at chest height, shooting into the sun with the hood off for glow.",
      lens: "Fast 85mm at f/1.4 with creamy rendering and gentle veiling glare.",
      composition: "Subject placed low in the frame, a wide band of glowing sky above, a diagonal line of grass leading in.",
      texture: "Soft glow over highlights, fine natural grain, individual hair strands lit like fibre optics.",
      motion: "Hair and grass drifting in a light breeze, the subject mid-turn.",
      technique: "Natural-light shoot timed to a ten-minute window of sun, no strobes, warm grade applied to match the evening.",
      mood: "Dreamy, hopeful, glowing, a day ending beautifully.",
      contrast: "Low-medium. Highlights bloom, shadows stay lifted and warm-blue.",
      background: "Golden grass, haze and sun-warmed distance, melting into soft light.",
      flaws: "Flare veils one corner, a blown sun-edge on the hair, a faint colour fringe.",
      subject: "Eyes closed or looking toward the sun, one hand brushing hair or grass. Calm and unrushed.",
      signature: "A glowing rim of backlit hair with flare washing across one corner."
    },
    positive: ["golden hour", "backlit hair", "sun flare", "warm gradient", "creamy bokeh", "low sun", "dreamy glow", "evening light"],
    negative: ["midday sun", "flash", "cold tones", "studio backdrop", "harsh shadows", "overprocessed HDR"]
  },
  {
    slug: "neon-after-rain",
    name: "Neon After Rain",
    category: "Photography",
    description: "A midnight city shoot on wet pavement: coloured signs doubled in puddles, steam and rain haze, a lone figure lit in pink and cyan.",
    age: 11,
    uses: 0,
    favorites: 0,
    subject: "A lone person standing on a rain-slicked street corner under glowing pink and cyan signs",
    facets: {
      lighting: "Mixed neon from signs on both sides, pink on one cheek and cyan on the other, plus a warm street lamp far behind. No flash.",
      color: "Saturated magenta, cyan and amber over near-black, with skin carrying both colours. Wet surfaces double every hue.",
      camera: "Full-frame body at high ISO, handheld low to the ground to catch reflections in the puddles.",
      lens: "Fast 35mm at f/1.4 with soft halos around every light source.",
      composition: "Symmetry broken by the figure on one third, mirrored in the wet road below, leading lines of tram wires and kerb converging.",
      texture: "Visible grain in the blacks, rain streaks in the highlights, halation glowing around every lamp.",
      motion: "Passing traffic leaves light trails at 1/15s while the figure stays crisp, drops of rain falling as small streaks.",
      technique: "Available-light night street photography after a downpour, high ISO, minimal grading beyond deepening the blacks.",
      mood: "Electric, lonely, romantic, slightly dangerous.",
      contrast: "High. Glowing signs against crushed shadows, wet reflections giving extra sparkle.",
      background: "Layered storefronts, steam from a grate, out-of-focus signs doubled underfoot.",
      flaws: "Lens droplets, noise in the darkest corner, a sign blooming slightly out of control.",
      subject: "Half-lit, looking away along the street, collar up, caught in a stride or a pause.",
      signature: "Every neon sign doubled in a mirror of wet pavement, colouring both sides of the face."
    },
    positive: ["neon reflections", "wet pavement", "rain haze", "pink and cyan", "night street", "light trails", "halation glow", "high ISO grain"],
    negative: ["daylight", "dry street", "flat lighting", "pastel colours", "clean studio", "sharp noise-free"]
  },
  {
    slug: "chrome-and-shadow",
    name: "Chrome and Shadow",
    category: "Photography",
    description: "A black-and-white sculptural studio icon: one hard light carving the body into planes, silver tones, rich blacks, made to be printed large and framed.",
    age: 25,
    uses: 0,
    favorites: 0,
    subject: "a fully clothed person in a dark roll-neck and trousers, striking a bold sculptural pose against a seamless dark studio background",
    facets: {
      lighting: "A single hard spotlight with a snoot from high on one side, a tiny kicker for the opposite edge, the rest of the room black.",
      color: "Pure black and white with a faintly cool silver tonal range, no colour at all. Whites slightly creamy on the print only.",
      camera: "Medium-format body on a tripod, shot on a deliberate count with the subject frozen in position.",
      lens: "100mm at f/11 with exact sharpness through the whole body and a long tonal scale.",
      composition: "Monumental and centred. Body forming one clean shape, hands and limbs placed like sculpture, with generous empty black around.",
      texture: "Fine silver grain, glossy fibre-print contrast, skin carved with every pore and muscle line.",
      technique: "Black-and-white film developed and printed on glossy fibre paper, dodged and burned by hand like a classic studio master.",
      mood: "Timeless, monumental, quiet, powerful.",
      contrast: "Very high. Deep blacks, hard-edged specular highlights, a precise mid-grey in between.",
      background: "A seamless black void with a soft vignette of light falling off at the edges.",
      flaws: "A hairline scratch, dust on the negative, a slightly uneven burn along one border.",
      subject: "Held still in a deliberate shape, gaze fixed on one precise point, nothing casual.",
      signature: "One hard side light turning the body into carved planes against pure black."
    },
    positive: ["black and white", "hard side light", "sculptural pose", "silver gelatin", "high contrast", "seamless black", "fine grain", "fibre print"],
    negative: ["colour", "soft light", "busy background", "flash", "digital smoothness", "casual snapshot"]
  },
  // ------------------------------------------------------------------ Retro
  {
    slug: "pause-on-channel-nine",
    name: "Pause on Channel Nine",
    category: "Retro",
    description: "A paused frame from a forgotten 1990s music video as it aired on cable: tracking bars, scan lines, a corner station logo and a small illegible timestamp.",
    age: 15,
    uses: 0,
    favorites: 0,
    subject: "A paused 1990s music video frame of a singer on a smoky stage with tracking lines across the bottom",
    facets: {
      lighting: "Theatrical stage light: saturated back lights, a hard front spot, haze catching beams. Heavy broadcast gain on top.",
      color: "Over-saturated reds and blues bleeding past their edges, chroma smeared sideways, blacks lifted to dark teal-grey.",
      camera: "Studio broadcast video camera on a crane and Steadicam, recorded to tape, then played back on a worn deck and captured from the screen.",
      lens: "Soft broadcast zoom lens, slightly over-sharpened in the edges, with bright smears behind light sources.",
      composition: "Medium shot framed for a 4:3 television, performer centred, headroom generous, lower-third area left empty.",
      texture: "Interlace comb lines, a band of tracking noise at the bottom, dropout flecks, soft analog bloom over highlights.",
      motion: "A paused frame with ghosted double-image on movement, horizontal jitter at the top.",
      technique: "Tape-to-tape copy of a broadcast music video with a tiny station bug in a corner and a small illegible timestamp burned in.",
      mood: "Nostalgic, glamorous, slightly eerie, like a half-remembered channel.",
      contrast: "Medium-high but crushed in the lower blacks, whites bloom softly.",
      background: "A theatrical stage set with smoke, painted lights and a cheap neon motif.",
      flaws: "Rolling tracking bar, edge wobble, dropout streaks, colour bleed and head-switching noise at the bottom.",
      subject: "A performer caught mid-lip-sync or mid-gesture, eyes into the lens as if the camera belonged to the audience.",
      signature: "A band of tracking noise and bleeding colour across the bottom with a paused-playback look."
    },
    positive: ["VHS tracking lines", "scan lines", "chroma bleed", "paused frame", "broadcast bloom", "stage haze", "station bug", "small illegible timestamp"],
    negative: ["clean digital", "4K sharpness", "modern grade", "flat lighting", "readable text", "film look"]
  },
  {
    slug: "tape-twelve-living-room",
    name: "Tape Twelve: Living Room",
    category: "Retro",
    description: "A still from an old family camcorder tape: handheld wobble, a lamp-lit living room, washed colour, and the tender boredom of an ordinary afternoon.",
    age: 20,
    uses: 0,
    favorites: 0,
    subject: "A family room with a sofa and a lamp where a person mid-motion turns toward the camcorder",
    facets: {
      lighting: "Single warm ceiling lamp and window daylight mixing badly, the autoexposure hunting so faces dip and flare.",
      color: "Washed, slightly magenta cast, yellowed whites, tapes' green in the shadows, weak saturation overall.",
      camera: "Consumer shoulder or palm camcorder on a hand-held lens at about chest height, recording to a small tape cassette.",
      lens: "Cheap fixed zoom lens, soft focus that pulses, sometimes a smudge of finger on the edge.",
      composition: "Casual, tilted, subject cut at the elbow, the camera operator breathing and wobbling. The zoom is pushed in a little too far.",
      texture: "Low-resolution video softness, heavy noise in the dark corners, a faint horizontal ripple.",
      motion: "Whole-frame handheld shake, a late autofocus hunt, subjects blurred by shutter lag.",
      technique: "Home camcorder tape digitised from an old player, small illegible timestamp glowing in the lower corner.",
      mood: "Tender, ordinary, a time that has already gone.",
      contrast: "Low. Highlights clip near the lamp while shadows haze.",
      background: "A cluttered living room: bookshelf, plant, a wall of framed photos, a television corner.",
      flaws: "Dropout lines, a date stamp glow, a sudden zoom, audio-hiss flicker, a thumb over the lens corner.",
      subject: "People moving through the room unposed, waving at the lens or ignoring it, someone half out of frame.",
      signature: "Autoexposure pulsing and a smudge of lens softness over a washed magenta image."
    },
    positive: ["home video still", "camcorder wobble", "washed magenta cast", "autoexposure hunting", "tape noise", "small illegible timestamp", "living room", "handheld"],
    negative: ["tripod steady", "sharp digital", "cinematic grade", "studio light", "broadcast polish", "film grain"]
  },
  {
    slug: "glamour-lab-1985",
    name: "Glamour Lab, 1985",
    category: "Retro",
    description: "A 1980s studio glamour portrait: soft-focus filter, big teased hair, hot pink and teal sweep backdrop, a starburst catchlight, and a sheen on everything.",
    age: 27,
    uses: 0,
    favorites: 0,
    subject: "A smiling adult posed against a mottled teal and pink studio backdrop with a soft glowing halo",
    facets: {
      lighting: "Large butterfly light overhead with a hard kicker behind, a white card below the chin, a small star catchlight in each eye.",
      color: "Hot magenta, teal and peach pastels, warm creamy highlights, a slight cyan edge in the blacks.",
      camera: "Medium-format studio camera on a heavy stand, shot on colour transparency film and printed on lustre paper.",
      lens: "Portrait lens with a soft-focus diffusion filter, a haze of glow around the brightest edges.",
      composition: "Head-and-shoulders tilted slightly, the face angled to the light, a classic sweep backdrop with a pooled spotlight behind.",
      texture: "Soft glow, fine grain, glossy skin with a glamour sheen, a faint veil of haze across the whole frame.",
      technique: "Mall-glamour studio session on film with diffusion filter, hand-painted mottled canvas and a fog of hairspray.",
      mood: "Bold, glossy, optimistic, a bit over the top.",
      contrast: "Lowered by the filter: bright glowing highlights with softened darks.",
      background: "A painted mottled canvas in teal and pink with a pooled halo of light behind the head.",
      flaws: "Slightly yellowed print edges, a soft corner, and a pin-point scratch on the emulsion.",
      subject: "Chin tilted, a bright smile or a smoulder, eyes straight to the lens, shoulders turned one way and head the other.",
      signature: "A soft-focus glow with starburst catchlights over a mottled pink and teal backdrop."
    },
    positive: ["1980s glamour", "soft focus filter", "mottled backdrop", "starburst catchlight", "teased hair", "magenta and teal", "glossy print", "butterfly light"],
    negative: ["modern digital", "natural candid", "muted tones", "harsh shadows", "flat light", "grunge"]
  },
  {
    slug: "flash-and-sticky-floor",
    name: "Flash and Sticky Floor",
    category: "Retro",
    description: "A 2003 party snapshot: direct flash on a tiny digital camera, glowing red eyes, a washed-out face against a dark room and an orange date in the corner.",
    age: 8,
    uses: 0,
    favorites: 0,
    subject: "Friends crowded together at a house party, faces flash-bright against a dark room",
    facets: {
      lighting: "Pop-up flash at arm's length: blown-out foreground faces, a hard shadow behind, and the room beyond falling to dim tungsten orange.",
      color: "Over-bright skin, orange-yellow room, a blue-magenta tint in the shadows, a harsh white clipping in the flash highlights.",
      camera: "A 3-megapixel compact digital camera held at arm's length, aimed by guess, shot over a crowd.",
      lens: "Tiny plastic zoom, soft corners, purple fringes on high-contrast edges.",
      composition: "Faces crammed to the edge, someone cropped at the forehead, the horizon slanted, an arm reaching in.",
      texture: "Heavy JPEG blocks, noise in dark areas, over-sharpened outlines, a low-resolution digital haze.",
      technique: "Early-2000s compact digital snapshot, resized small and compressed, small illegible orange timestamp in the corner.",
      mood: "Loud, chaotic, young, a night nobody remembers in order.",
      contrast: "Extreme. Flash-clipped faces against murky room.",
      background: "A dark crowded room with string lights, plastic cups and a poster, blurred by flash falloff.",
      flaws: "Red-eye, shutter-lag blur, a streak of flash reflecting off a glass, a thumb in the corner, JPEG banding.",
      subject: "Mid-laugh, mid-shout, arms around shoulders, some people mugging and others caught turning away.",
      signature: "A flash-blasted face against a dim orange room, finished with a tiny orange date stamp."
    },
    positive: ["direct flash", "red-eye", "2000s digital compact", "JPEG compression", "party snapshot", "small illegible timestamp", "blown highlights", "crowded frame"],
    negative: ["soft light", "film grain", "cinematic", "retouched", "sharp detail", "studio"]
  },
  {
    slug: "the-album-that-smells-like-lilacs",
    name: "The Album That Smells Like Lilacs",
    category: "Retro",
    description: "A believable old family print from a photo album: faded period colour, a deckled white border, a corner mount mark and a fingerprint of age.",
    age: 31,
    uses: 0,
    favorites: 0,
    subject: "An old print of a family picnic in a garden, slightly faded, with a curling corner",
    facets: {
      lighting: "Flat bright afternoon sun with a weak fill flash, giving mild squint shadows beneath the brows and a soft pale sky.",
      color: "A faded 1970s palette: yellowed whites, orange-brown reds, olive greens, skies gone aqua. Dyes shifted unevenly with age.",
      camera: "A simple fixed-focus box camera, held at waist height, shot by a relative with no thought for composition.",
      lens: "Plain single-element lens with soft corners and a gentle vignette.",
      composition: "Everyone lined in a shallow row, centred, a little too far away, tops of heads touching the frame edge.",
      texture: "Fine film grain beneath a soft emulsion crackle, tiny silver mirroring in the shadows, creases across the print.",
      technique: "Colour print from a drugstore lab, glued into an album page, then photographed flat. A hint of tape marks around the corners.",
      mood: "Warm, quiet, affectionate, faintly bittersweet.",
      contrast: "Low and faded, shadows lifted into brown and highlights softened.",
      background: "A home garden with a hedge, a clothesline and the corner of a house.",
      flaws: "Fold crease, scuffed corners, a thumb-smudge, a white deckled border and album glue stain.",
      subject: "Squinting into the sun, standing stiffly in a row, a child wriggling, a parent half turned away.",
      signature: "A deckled white border and unevenly shifted dyes that make the print look like it has lived in a drawer."
    },
    positive: ["old family print", "faded 1970s colour", "deckled border", "creased corner", "fixed-focus snapshot", "yellowed whites", "album page", "squinting sun"],
    negative: ["sharp modern", "high contrast", "clean colour", "studio light", "digital noise", "neon"]
  },
  {
    slug: "department-store-sky-backdrop",
    name: "Department Store Sky Backdrop",
    category: "Retro",
    description: "A 1990s mall portrait studio: laser-grid or cloud backdrop, a stool, a stiff head tilt, the flat flash of a fixed light, and a glossy print border.",
    age: 12,
    uses: 0,
    favorites: 0,
    subject: "A person seated on a stool against a bright airbrushed cloud backdrop with a head tilt",
    facets: {
      lighting: "Large umbrella flash from the front and a hair light from above, flat and bright with a small shadow behind the head on the backdrop.",
      color: "Saturated sky-blue and violet backdrop, rich red and green accents, creamy skin, a slightly warm print cast.",
      camera: "A fixed studio film camera on a tripod, framed in a tidy square-ish crop, a flash sync and a ring of white seamless paper.",
      lens: "Standard portrait lens at f/8, sharp centre, slight softness in the corners.",
      composition: "Centred seated pose, shoulders angled, head tilted into one hand, a prop or fake column at the edge, headroom exact.",
      texture: "Fine fresh grain, glossy print sheen, slightly oversaturated colour layers.",
      technique: "Department-store studio session on colour film, an airbrushed backdrop, glossy matte-bordered print with a cardboard frame.",
      mood: "Earnest, sweet, a little awkward, deeply 1990s.",
      contrast: "Medium and even, a bright face with tidy shadows.",
      background: "A painted cloud or laser-grid canvas with a visible seam and a slightly ruffled floor drape.",
      flaws: "A stiff smile, a bright reflection on glasses, a crease in the backdrop, a slightly crooked tilt.",
      subject: "Posed hands under the chin, head tilted, smile held a beat too long, eyes to the lens.",
      signature: "An airbrushed sky backdrop with the stiff, hand-under-chin tilt of a mall studio portrait."
    },
    positive: ["mall portrait studio", "airbrushed backdrop", "head tilt", "glossy print", "umbrella flash", "1990s colour", "cloud backdrop", "stool pose"],
    negative: ["candid", "natural light", "dark moody", "film noir", "modern minimal", "motion blur"]
  },
  {
    slug: "the-shake-and-wait-set",
    name: "The Shake-and-Wait Set",
    category: "Retro",
    description: "A set of instant-film memories laid on a table: thick white borders, soft colour, tiny flaws, each frame a different moment from one summer.",
    age: 5,
    uses: 0,
    favorites: 0,
    subject: "Four instant-film prints scattered on a wooden table, each showing a different small summer moment",
    facets: {
      lighting: "Soft overhead daylight on the prints, a gentle window glow, and the on-camera flash look inside each picture: bright foreground and dim background.",
      color: "Creamy, slightly desaturated, with dreamy cyan shadows, warm peach skin and a milky lift in the blacks.",
      camera: "A small plastic instant camera held at arm's length, shot in quick succession, the prints photographed flat afterwards.",
      lens: "Fixed plastic lens with soft focus, vignette and a hint of blue-green corner shift.",
      composition: "Four prints arranged loosely, overlapping, slightly rotated, with their own thick white borders and wide bottom margins in the frame.",
      texture: "Smooth chemical gradient with fine blotchy grain, a velvety surface and subtle edge variations.",
      technique: "Instant film exposures developed in the open, with each print's chemical quirks left in, arranged and photographed as a flat-lay.",
      mood: "Sunny, sentimental, a bundle of private moments.",
      contrast: "Low. Highlights dip, shadows float in dreamy colour.",
      background: "A worn wood table or linen cloth beneath the loose prints with a pencil and a ribbon.",
      flaws: "Chemical streaks near the edge, uneven development, a thumbprint, a faint light leak on one frame.",
      subject: "Each frame holds a different unposed moment: a laugh, a turned head, an out-of-focus hand, a view.",
      signature: "Thick white-bordered instant prints, each with its own chemical quirks, scattered like a handful of memories."
    },
    positive: ["instant film", "white border", "soft colour", "light leak", "flat-lay", "chemical streak", "dreamy cyan", "scattered prints"],
    negative: ["sharp digital", "single image", "high contrast", "studio flash", "black and white", "frame-less"]
  }
];

// src/lib/image-studio/styleprint/productions/social-ads.ts
var SOCIAL_ADS = [
  // ------------------------------------------------------------------ Social
  {
    slug: "long-lens-ambush",
    name: "Long Lens Ambush",
    category: "Social",
    description: "An unplanned-looking night frame shot from across the street: telephoto compression, a flash that caught only the nearest edge, and strangers' heads blocking the corner. Looks leaked, not posed.",
    age: 3,
    uses: 0,
    favorites: 0,
    subject: "one person stepping out of a parked car onto a pavement at night while a crowd of photographers crowds the edge of the frame",
    facets: {
      lighting: "A single distant on-camera flash that reaches only the nearest figures, hard white on the front of them, while the rest of the scene is lit by warm shopfront glow and a cold streetlamp. Nothing is balanced.",
      color: "Orange-amber street light against a sickly blue-green shadow, slightly over-saturated skin tones where the flash hits, black crushed to a muddy brown.",
      camera: "Shot from far across the road, braced against a pillar, a little late: the subject has already half turned away and the shutter caught the awkward in-between moment.",
      lens: "Very long telephoto that flattens depth: parked cars, doorway and crowd all stack into one shallow slab, with strong compression and softly smeared foreground.",
      composition: "Subject slightly off-centre and clipped by a heavy dark foreground shape in one corner, a stranger's raised arm or camera intruding at the frame edge, a lot of dead space above.",
      texture: "Heavy high-ISO colour noise in the shadows, crunchy over-sharpened edges, tiny compression artefacts as if the file was forwarded many times.",
      technique: "Crop of an enlarged long-lens snapshot, sharpened and contrast-bumped like a rushed press-wire image, with a small illegible wire-service style watermark in one corner.",
      mood: "Furtive, urgent and gossipy: the viewer feels they are not meant to be seeing this.",
      contrast: "High and uneven; flash-lit faces near clipping, everything else sinking into murk.",
      background: "A luxury doorway with a glowing glass entrance, a velvet rope stanchion and blurred glittering windows, compressed into a bright smear behind the subject.",
      flaws: "A blurred stranger's head cutting the corner, one blown highlight on glass, slight motion smear on the hands, a tilted horizon.",
      subject: "Caught mid-movement rather than posed, eyes not looking at the lens, one half-turn or hand raised against the flash, unaware or pretending to be.",
      signature: "The shallow compressed slab of telephoto depth with a blurred stranger's silhouette cutting into the near corner, as if the photographer had to shoot over someone."
    },
    positive: ["long telephoto compression", "caught mid-step", "night street flash", "foreground silhouette intruding", "grainy press-wire crop", "luxury doorway glow"],
    negative: ["posed portrait", "studio lighting", "clean sharp detail", "centred symmetrical framing", "looking at camera"]
  },
  {
    slug: "photo-dump-contact-sheet",
    name: "The Photo Dump Grid",
    category: "Social",
    description: "One image that reads as a whole photo-dump: nine candid, mismatched frames laid out like a camera roll, each from a different angle and moment, one of them gloriously blurry.",
    age: 5,
    uses: 0,
    favorites: 0,
    subject: "the same person across nine different casual moments: laughing, mid-bite, looking away, a mirror shot, a blurry action shot",
    facets: {
      lighting: "Each tile has its own accidental light: a hard flash, a window-lit afternoon, a dim restaurant glow, a harsh overhead bulb. No two frames match.",
      color: "Deliberately inconsistent per tile: one warm and faded, one cool and over-sharp, one oversaturated, tied together only by a clean light off-white gutter.",
      camera: "A mix of vantage points inside one grid: arm's-length selfie angle, a crouched low angle, a shot from across a table, a mirror reflection, a blurry pocket-shot.",
      lens: "Wide-angle phone-style optics on most tiles with edge stretching, one tile in tight portrait mode with fake blur, one zoomed far past usable quality.",
      composition: "A three-by-three grid of unequal-feeling tiles with thin even gutters, one tile slightly rotated or misaligned, one tall tile spanning two rows, small rounded corners like a phone gallery.",
      texture: "Mixed digital grit: smooth sharpened phone detail in some tiles, noisy low-light mush in others, a soft smudge of a thumb in one corner.",
      technique: "A composite layout assembled like a social-media carousel contact sheet, with tiny interface-free numeric corner badges and a few illegible handwritten-style scribbles.",
      mood: "Effortless, funny and a little chaotic, like the best week of someone's life documented without trying.",
      contrast: "Medium on average but wildly different tile to tile, which is the point.",
      background: "Each tile has its own everyday setting: table tops, car interiors, street corners, a kitchen, a bright sky; the gutters between them stay plain off-white.",
      flaws: "One tile gloriously out of focus, one with a finger over the lens edge, one with a thumbnail-sized crop of an extremely zoomed detail, one tilted horizon.",
      subject: "Always caught, never posed: laughing mid-sentence, eyes closed, looking away, mid-bite, a half-hidden face behind a hand.",
      signature: "The single deliberately terrible tile among the good ones, plus the off-white grid gutters that make the whole thing read as one scrolled camera roll."
    },
    positive: ["three by three candid grid", "off-white gutters", "mixed camera angles", "one blurry tile", "phone gallery crop", "effortless candid energy"],
    negative: ["single posed portrait", "matching colour grade", "perfect alignment", "studio backdrop", "watermark logo"]
  },
  {
    slug: "impossible-flex",
    name: "The Impossible Flex",
    category: "Social",
    description: "A ridiculously extravagant lifestyle photo shot with a perfectly straight face, as if it was the most normal Tuesday: absurd scale, absurd gleam, one tiny detail that gives it away.",
    age: 7,
    uses: 0,
    favorites: 0,
    subject: "one person lounging with total calm in an absurdly oversized gold-trimmed private cabin full of gleaming cream leather and a ridiculous amount of flowers",
    facets: {
      lighting: "Bright, flattering, warm window light bouncing off glossy cream surfaces and gold trim, with a soft glow like a luxury travel brochure. Every surface has a polished sparkle.",
      color: "Champagne gold, ivory, polished chrome and a single saturated accent in deep emerald or oxblood; no muddy tones anywhere.",
      camera: "Shot casually at eye level from a slight distance, tilted a hair, like a friend took it between sips of something sparkling.",
      lens: "Moderate wide angle that exaggerates the size of the space, with a gentle fall-off at the corners and shallow focus only far behind.",
      composition: "Subject small and relaxed in the lower third, the extravagant environment taking up most of the frame, a leading line of gleaming trim drawing the eye in. A ridiculous detail sits at the very edge.",
      texture: "Glassy reflections, creamy leather grain, polished metal, soft sparkle on liquid and glassware; slight phone-snapshot crispness.",
      technique: "Lifestyle snapshot treated with a crisp influencer-style edit: lifted shadows, boosted warmth, subtle glow on highlights, clean phone-camera sharpness.",
      mood: "Smug, serene and absurd: deadpan wealth treated like a shrug.",
      contrast: "Medium-high with lifted blacks, bright gleaming highlights, no deep shadows.",
      background: "An enormous opulent interior or open setting far larger than any real one, filled with flowers, brass, mirrored surfaces and one totally unnecessary oversized object.",
      flaws: "A tiny believable mundane detail at the edge, like a crumpled receipt or a phone charger cable, that betrays the whole illusion.",
      subject: "Totally relaxed, unbothered, glancing at the lens or just past it as if this is no big deal.",
      signature: "The deadpan scale gag: a setting that is far too large and shiny to be real, photographed with casual-snapshot tilt."
    },
    positive: ["deadpan luxury", "oversized opulent space", "champagne gold and ivory", "glossy reflections", "casual tilted snapshot", "one mundane detail at the edge"],
    negative: ["modest room", "moody dark shadows", "dull colours", "formal studio portrait", "frowning"]
  },
  {
    slug: "breaking-news-me",
    name: "Breaking News: It's Me",
    category: "Social",
    description: "A fake TV-news graphic: the subject becomes the urgent top story, framed by a lower-third banner, a red alert tag and a ticker, built like a screenshot from a live broadcast.",
    age: 2,
    uses: 0,
    favorites: 0,
    subject: "one person standing in front of a blurred city street with a camera crew's lights behind them, looking startled at the camera",
    facets: {
      lighting: "Bright even broadcast key light on the subject, hard rim light from a camera crew's lamp behind, screen glow on the edges of the frame.",
      color: "Saturated broadcast blues and signal reds with white lettering bands, a slightly over-clean video-grade skin tone.",
      camera: "Locked-off television camera on a tripod at chest height, framed like a live field report, with a faint scan-line shimmer.",
      lens: "Standard broadcast zoom, flat and clean, with a touch of edge softness and slight over-sharpening typical of video.",
      composition: "Subject on one side with a large lower-third banner across the bottom, a red alert tag at the left, a scrolling ticker strip along the base, a small corner clock-style bug and a small map inset in the corner.",
      texture: "Fine video interlacing lines, soft compression blockiness around flat colours, crisp vector-flat graphic overlays.",
      technique: "Screen-grab of a live news broadcast with flat vector graphic overlays; lettering is a few large bold short words and illegible small ticker text, in a generic channel-agnostic style.",
      mood: "Urgent, serious and absurd at once: a world-shaking headline about something completely trivial.",
      contrast: "Medium-high, crisp edge between the banner colours and the live image.",
      background: "A softly blurred live location with out-of-focus emergency-style lights, a few unclear bystanders and sky glow.",
      flaws: "Slight scanline shimmer, a banding gradient in the sky, a ticker with illegible tiny text, a tiny out-of-sync mouth look.",
      subject: "Addressed to the viewer like a reporter's guest, startled or deeply serious, caught mid-statement.",
      signature: "The red alert tag and the dense three-layer graphic stack: banner, ticker and corner bug, all fighting for attention."
    },
    positive: ["live broadcast screenshot", "lower-third banner", "red alert tag", "scrolling ticker strip", "scan lines", "saturated broadcast blue"],
    negative: ["real network logo", "legible small text", "film grain", "painterly style", "calm editorial layout"]
  },
  {
    slug: "before-after-reveal",
    name: "The Reveal Split",
    category: "Social",
    description: "A matched before-and-after in one frame: the exact same pose and camera on both halves, a hard vertical split with a glowing seam, and the 'after' side lit like a movie.",
    age: 4,
    uses: 0,
    favorites: 0,
    subject: "the same person standing in the same pose on both halves, plain and tired on the left, polished and glowing on the right",
    facets: {
      lighting: "Left half is flat, dull overhead light like a bathroom or office; right half has deliberate cinematic key and rim light with a visible glow along the seam.",
      color: "Left side desaturated, slightly green-grey and flat; right side rich, warm, graded with teal shadows and golden highlights.",
      camera: "One locked-off camera at the same height, angle and distance for both halves so the two sides align precisely.",
      lens: "Matched medium-telephoto on both halves, but the right side has gentle shallow focus and subtle lens bloom.",
      composition: "A perfectly aligned vertical split down the centre, subject mirrored in pose on both sides, with a thin glowing seam line and tiny corner tags in a few large bold short words.",
      texture: "Left half is raw and a little noisy; right half is smooth, polished and finely detailed with a faint glowing haze at the seam.",
      technique: "Two matched exposures stitched into one split-screen with a bright luminous divider, as if mid-wipe, like a social media transformation clip's final frame.",
      mood: "Hopeful, triumphant and satisfying, a visible payoff.",
      contrast: "Low on the left, high and dramatic on the right.",
      background: "Left: a plain unremarkable beige wall or ordinary room. Right: the same space reimagined with dramatic lighting, atmospheric haze and rich colour.",
      flaws: "Slight glow bleeding across the seam, a faint ghost of the wipe edge.",
      subject: "Identical pose and eyeline on both sides, but a slumped, flat energy on the left against a confident, lifted posture on the right.",
      signature: "The glowing seam: a single bright vertical line where dull and cinematic worlds meet, with every other element perfectly matched."
    },
    positive: ["perfect vertical split", "glowing seam", "matched pose and camera", "flat versus cinematic light", "teal and gold grade", "satisfying contrast"],
    negative: ["different poses", "mismatched framing", "no divider", "same lighting both sides", "collage clutter"]
  },
  {
    slug: "velvet-rope-barrage",
    name: "Velvet Rope Barrage",
    category: "Social",
    description: "The arrival moment: a wall of flashbulbs, a velvet rope, blurred photographers at the edge, and a subject lit like the only person who matters. Built to look like a wire-photo from a big night.",
    age: 6,
    uses: 0,
    favorites: 0,
    subject: "one person walking toward the camera along a long carpeted entrance lined with velvet ropes and photographers shooting from both sides",
    facets: {
      lighting: "A barrage of flashes from every direction, strong frontal flash on the subject, pops of white light flaring in the lens, warm tungsten glow from the entrance far behind.",
      color: "Deep crimson carpet, black and gold accents, creamy skin under flash, rich jewel-tone bokeh, white flare streaks.",
      camera: "Low-ish press position at the rope line, shooting slightly up at the subject mid-stride, centred on them.",
      lens: "Fast 85mm wide open that melts the rope line and photographers into blurred silhouettes in the foreground and sides.",
      composition: "Strong central leading lines from the rope and carpet toward the subject, blurred silhouettes of photographers and raised cameras framing both edges, bright flare stars scattered across the frame.",
      texture: "Crisp flash-lit skin and fabric, fine glitter highlights, silky blurred bokeh orbs, a little luminous haze from flare.",
      technique: "Press-wire event photograph, flash-bounced, flare-heavy, with high-gloss clean editing and no retouching haze.",
      mood: "Electric, glamorous and a little overwhelming, the exact second everyone looks at one person.",
      contrast: "High, with bright flash-lit subject against the deep crimson and black surroundings.",
      background: "A grand lit entrance far behind, rows of gold stanchions, velvet ropes, blurred photographers and a backdrop wall of repeated illegible logos.",
      flaws: "Blown flash highlights, a few flare streaks crossing the face, a stray camera lens poking into the frame edge.",
      subject: "Mid-stride, pausing for the shot, eyes caught between the lens and the next flash, a confident half-smile.",
      signature: "The ring of blurred cameras and raised arms around the edges, with a spray of flash flares like stars across the frame."
    },
    positive: ["wall of flashes", "velvet rope line", "blurred photographers framing", "crimson carpet leading lines", "flare stars", "press-wire gloss"],
    negative: ["empty entrance", "quiet candid", "flat lighting", "muted colours", "no crowd"]
  },
  {
    slug: "yearbook-hall-of-fame",
    name: "Yearbook Hall of Fame",
    category: "Social",
    description: "A full yearbook feature page with beautiful, serious design and a ridiculous superlative: a big portrait, a pull-quote, tiny captioned inset photos and a hand-signed margin note.",
    age: 8,
    uses: 0,
    favorites: 0,
    subject: "one person in a big portrait with small inset photos of them laughing, dramatically thinking, and posing with friends",
    facets: {
      lighting: "Soft-box portrait lighting for the main photo with a clean even fill, tiny insets with assorted harsh on-camera flash and school-hall fluorescent.",
      color: "Warm cream paper, one bold school-colour accent plus black, with slightly faded print colour and a gentle photographic saturation.",
      camera: "A formal studio portrait on a plain backdrop at eye level for the hero image; the insets look like snapshots from different eras.",
      lens: "Classic 85mm portrait look for the hero photo with flat clean perspective; snapshot insets have simple wide compact optics.",
      composition: "A designed full-page spread: a large hero portrait on one side, a bold headline-style superlative in a few large words, a pull-quote block, three or four small captioned inset photos with tape corners, and a margin of handwritten signatures.",
      texture: "Matte printed paper grain with halftone dots visible in the insets and slightly uneven ink registration.",
      technique: "Layout as a professionally typeset school yearbook feature page, with lettering as a few large bold short words and illegible small captions and body text.",
      mood: "Affectionate, nostalgic and deadpan funny, treating a ridiculous achievement with total ceremony.",
      contrast: "Medium, print-like, with solid black type against cream.",
      background: "Cream page with a subtle patterned border, a bold coloured sidebar strip and a plain studio-blue portrait backdrop in the hero image.",
      flaws: "A coffee-ring smudge, tape stuck at an angle, a slightly crooked inset, ink-bleed in the handwritten notes.",
      subject: "Posed with stiff formal confidence in the hero portrait, while the insets show caught-off-guard laughter and silly poses.",
      signature: "The handwritten margin note and taped inset snapshots layered on top of an otherwise perfectly serious page design."
    },
    positive: ["yearbook feature page", "cream paper", "hand-signed margin note", "taped inset photos", "halftone print", "deadpan superlative headline"],
    negative: ["modern website layout", "dark mode", "glossy digital sheen", "real school name", "crowded unreadable text"]
  },
  {
    slug: "die-cut-reaction-stickers",
    name: "Die-Cut Reaction Stickers",
    category: "Social",
    description: "A full sheet of twelve die-cut stickers of the same face reacting to everything: shock, smug, tears, thumbs-up, each with a thick white outline and a bold tiny caption. A pack made to be sent.",
    age: 1,
    uses: 0,
    favorites: 0,
    subject: "the same person's face and shoulders across twelve exaggerated expressions: shock, joy, side-eye, crying with laughter, smug",
    facets: {
      lighting: "Every sticker has the same even bright studio-style light so the sheet feels unified, with a tiny punchy highlight on the nose and cheeks.",
      color: "Hyper-saturated, candy-bright and flat: every face pops against a clean solid sheet background, with a tight palette of three or four accent colours.",
      camera: "Each head-and-shoulders crop shot straight on at the same distance, then slightly rotated, so all twelve are uniformly sized.",
      lens: "A flat, clean 70mm portrait look with no perspective distortion so every expression reads clearly at tiny size.",
      composition: "A tidy four-by-three sheet of die-cut shapes, each tilted a few degrees with a thick white border and a soft drop shadow, a bold one-or-two-word caption block under a few of them, a few small star or sparkle accents.",
      texture: "Glossy vinyl sticker finish with a slight peel-corner highlight, crisp vector-clean outline and smooth saturated skin.",
      technique: "Printed sticker sheet: a thick offset white die-cut border around each cutout, a faint kiss-cut gutter line, and lettering as a few large bold short words with small illegible text.",
      mood: "Playful, loud and extremely sendable: every sticker is a mood.",
      contrast: "High and punchy, with bold outlines and saturated flat fills.",
      background: "A plain pale-grey or pastel sticker sheet with subtle faint grid lines and a tiny curled corner at one edge.",
      flaws: "A peeled corner on one sticker, a slightly off-register print shadow, uneven sticker rotation.",
      subject: "Extreme expressions held at full volume, eyes wide or squeezed shut, hands thrown up or covering the mouth.",
      signature: "The thick white die-cut outline with a tiny peel-corner highlight on one sticker."
    },
    positive: ["die-cut sticker sheet", "thick white outline", "twelve exaggerated reactions", "glossy vinyl highlight", "candy-bright flat colour", "bold short captions"],
    negative: ["single portrait", "realistic photo background", "muted tones", "tiny unreadable faces", "no outline"]
  },
  // ------------------------------------------------------------- Advertising
  {
    slug: "unreasonable-fragrance-ad",
    name: "The Unreasonable Fragrance Ad",
    category: "Advertising",
    description: "A perfume advertisement played with a completely straight face at wildly excessive scale: fog, marble, one impossibly dramatic glance and a bottle that looks like it costs a house.",
    age: 9,
    uses: 0,
    favorites: 0,
    subject: "one person gazing past the camera with intense seriousness beside a giant faceted glass bottle on a black marble plinth",
    facets: {
      lighting: "Dramatic low-key lighting with one cold blue rim light from behind and a warm gold kicker from the side, a glossy glint tracing every edge of the bottle.",
      color: "Midnight blue, black marble, liquid gold, silver highlights; a single saturated amber glow inside the glass.",
      camera: "Low, slightly heroic angle looking up at the subject and the bottle together, locked and symmetrical.",
      lens: "Cinematic 50mm wide open with creamy depth falloff and a soft halation bloom around the bright glass.",
      composition: "Portrait-format campaign layout: subject large in the upper two-thirds, the huge bottle in the lower foreground, empty room at the top for a short wordmark and a tiny illegible tagline at the foot of the page.",
      texture: "Polished black marble, faceted glass refractions, drifting fog and fine glitter dust catching the rim light.",
      technique: "High-end print advertisement composited in the manner of a luxury campaign, with perfectly clean retouching, a large short wordmark and tiny illegible fine print.",
      mood: "Ridiculously solemn, as if the perfume were a matter of national importance.",
      contrast: "Deep and glossy, with luminous edge highlights over near-black.",
      background: "A void of black marble and rolling low fog with distant gold sparks and a faint architectural column.",
      flaws: "None on purpose except a single overlong glint streak across the bottle that goes just a little too far.",
      subject: "A fixed gaze past the lens, jaw set, absolute seriousness, a tiny breeze lifting the hair for no reason.",
      signature: "The over-the-top glowing amber bottle, grander than the person, in a sea of fog and marble."
    },
    positive: ["luxury fragrance campaign", "black marble plinth", "amber glowing bottle", "rolling fog", "gold rim light", "deadpan solemnity"],
    negative: ["casual snapshot", "daylight outdoors", "cluttered layout", "real perfume brand", "smiling"]
  },
  {
    slug: "drive-thru-royalty",
    name: "Drive-Thru Royalty",
    category: "Advertising",
    description: "A fast-food billboard ad shot like a coronation: a towering burger tray, gleaming steam, a paper crown, a backlit menu board and swooping sauce streaks. Hungry and ridiculous in one image.",
    age: 4,
    uses: 0,
    favorites: 0,
    subject: "one person wearing a paper crown seated before an enormous tray of burgers and fries with steam rising around them",
    facets: {
      lighting: "Bright commercial food lighting: a big soft-box from above-left, a hot backlight that makes steam glow, with sparkling highlights on glaze and sauce.",
      color: "Ketchup red, mustard yellow, toasted bun gold and a clean cream white, all hyper-saturated and appetising against a cool teal shadow.",
      camera: "Low, centred hero angle, level with the tray, shot like a billboard photograph with deliberate symmetry.",
      lens: "Macro-ish 100mm for crisp food detail, a gentle shallow focus falling off to a glowing backdrop.",
      composition: "Landscape billboard layout: subject centred behind a heaped tray, big bold two-word headline and a small round badge in the corners, flying ingredients arranged in a perfect orbit.",
      texture: "Dripping glaze, glistening grease, sesame seed detail, rising steam wisps and bright wet-looking sauce.",
      technique: "Staged commercial food photography with stylist tricks, airbrushed colour, floating-ingredient composite and bold flat graphic type and badges, a crown made of folded paper.",
      mood: "Triumphant, greedy and proudly absurd, a feast declared a national holiday.",
      contrast: "Glossy and punchy, with deep teal shadows setting off glowing warm food.",
      background: "A saturated backlit menu board of illegible tiny items, a red-and-yellow gradient wall with radiating sunburst rays.",
      flaws: "A single stray fry placed on the tray edge and one deliberate drip running over the lettering.",
      subject: "Posed with royal ceremony, chin up, a paper crown slightly askew, eyes on the tray.",
      signature: "The gravity-defying ring of floating ingredients orbiting the subject under radiating sunburst rays."
    },
    positive: ["billboard food hero shot", "paper crown", "floating ingredient orbit", "steam backlight", "ketchup red and mustard yellow", "sunburst rays"],
    negative: ["real chain logo", "dim dark room", "unappetising colours", "empty tray", "muted film look"]
  },
  {
    slug: "billion-dollar-tissue",
    name: "Billion Dollar Tissue",
    category: "Advertising",
    description: "A luxury product campaign for something nobody should be this serious about: a single roll lit like a diamond, a satin ribbon, a velvet pedestal and one very small drop of understated gold type.",
    age: 10,
    uses: 0,
    favorites: 0,
    subject: "a single roll of white tissue paper standing on a velvet pedestal with a gold ribbon, with a hand reaching in from the edge of the frame",
    facets: {
      lighting: "Jewellery-style lighting: two long strip lights as clean white reflections on either side, a pinpoint spotlight from above, soft shadows falling cleanly onto velvet.",
      color: "Pure white, deep burgundy velvet, brushed champagne gold, nearly no other colour.",
      camera: "Perfectly level studio product camera, exactly centred, shot straight on with immaculate symmetry.",
      lens: "Tight 100mm macro-style lens with crisp focus along the roll and a very controlled shallow falloff.",
      composition: "Tall portrait campaign page: the product small and monumental in the middle, a wide expanse of empty dark space around it, a thin gold wordmark and a single tiny illegible tagline line at the bottom.",
      texture: "Whisper-fine paper fibre, pressed embossed pattern, soft velvet nap, satin ribbon sheen and a few gold dust specks.",
      technique: "Retouched high-end product photograph with composited clean reflections, as if a jewellery campaign were applied to an everyday object.",
      mood: "Hushed, reverent and secretly hilarious: ceremony without an ounce of irony.",
      contrast: "Controlled and elegant, with clean white highlights against deep burgundy.",
      background: "A seamless dark burgundy void with a faint gradient falloff and a polished reflective floor.",
      flaws: "No flaws on purpose; the only imperfection is one single, perfect drop of gold dust that looks like it was placed with tweezers.",
      subject: "If a person appears they are treated as a jewellery model: a gloved, elegant hand or a calm profile, presented with extreme reverence.",
      signature: "A mundane object lit and staged exactly like a diamond, on a velvet plinth in a sea of empty space."
    },
    positive: ["jewellery-style product lighting", "velvet pedestal", "satin ribbon", "burgundy and gold", "vast empty negative space", "reverent symmetry"],
    negative: ["cluttered shelf", "bathroom setting", "casual snapshot", "real brand logo", "bright cheerful colours"]
  },
  {
    slug: "mascot-cereal-box",
    name: "Mascot Cereal Box",
    category: "Advertising",
    description: "A full breakfast-cereal box design in flat packaging view: a grinning mascot burst, a rainbow logo splash, prize flashes, a nutrition panel and a back-of-box maze. Cheerfully overstuffed.",
    age: 6,
    uses: 0,
    favorites: 0,
    subject: "a cardboard cereal box front and side panels showing a grinning cartoon-style mascot version of one person bursting out of a bowl of cereal",
    facets: {
      lighting: "Flat, bright, even packaging-photo lighting with a soft top-left key and a tiny cast shadow under the box; the artwork itself is flat-lit and cheerful.",
      color: "Primary-colour pop: electric yellow, cherry red, sky blue and hot orange, with thick black outlines and a loud rainbow burst behind the logo.",
      camera: "Straight-on packaging shot of the front panel, the side panel visible in a slight three-quarter turn, with a small bowl and spoon at the foot.",
      lens: "Neutral product lens, minimal distortion, with the box edges kept perfectly straight.",
      composition: "A designed box: huge mascot on the front with a starburst, an oversized splashy logo block across the top, a 'new' flash and prize badge in the corners, a cereal-bowl photo at the bottom and a nutrition panel and maze on the side panel.",
      texture: "Slick glossy cardboard sheen with a faint print dot pattern, small crease highlights at the fold edges and crisp vector-flat illustration.",
      technique: "Packaging design with a vector mascot illustration, bold sticker-like flashes and a physical box mock-up, small illegible nutrition-panel text and a few large bold short words.",
      mood: "Sugar-rush cheerful, loud and a little unhinged.",
      contrast: "High and flat with thick black outlines and saturated fills.",
      background: "A soft pastel kitchen counter or a plain pale studio background with a faint spilled-cereal scatter.",
      flaws: "A little scuff on the box corner, a few stray cereal pieces, a slightly oversized wobbly logo.",
      subject: "Rendered as a mascot with an over-wide grin, huge eyes and one exaggerated pose like mid-leap or mid-cheer.",
      signature: "The starburst-and-rainbow logo flash and the maze-and-prize-offer panel that make it unmistakably breakfast packaging."
    },
    positive: ["cereal box packaging", "mascot burst", "rainbow starburst logo", "prize flash badge", "nutrition panel", "thick black outlines"],
    negative: ["real cereal brand", "dark moody", "photorealistic only", "plain blank box", "muted palette"]
  },
  {
    slug: "grand-touring-lawn-mower",
    name: "Grand Touring Lawn Mower",
    category: "Advertising",
    description: "A premium car-style ad for a lawn mower: sweeping coastal-road drama, a wet-asphalt reflection, chrome detail shots and a single dramatic tagline, delivered with total commitment.",
    age: 11,
    uses: 0,
    favorites: 0,
    subject: "a sleek riding lawn mower parked on a wet mountain road at dusk with one person standing proudly beside it",
    facets: {
      lighting: "Golden-hour side light raking across the bodywork, a cool blue sky fill, wet road reflecting a stretched copy of the machine and a bright highlight on the chrome.",
      color: "Deep metallic racing-green and silver against a peach-and-steel-blue dusk, wet black asphalt and a single brushed-copper accent.",
      camera: "Low front three-quarter hero angle just above the ground, with a slight dutch tilt for drama, shot like an automotive press image.",
      lens: "Cinematic 35mm with a dramatic low perspective, a long reflection streak and subtle anamorphic flare.",
      composition: "Landscape ad layout: machine large in the foreground, a sweeping curved road leading to the horizon, a thin tagline across the lower third, a small circular detail inset of the chrome and a tiny wordmark in one corner.",
      texture: "Wet asphalt sheen, speckled raindrops on the bodywork, polished chrome, fine mist and tiny glinting grass blades.",
      technique: "High-end automotive advertising retouch with a composited reflection pass and a rolling-shot style speed blur on the background, lettering as a few large bold short words.",
      mood: "Heroic and thunderously serious, treating the weekend chore as the drive of a lifetime.",
      contrast: "Deep, dramatic and glossy, with bright specular edges on a dark road.",
      background: "A winding coastal mountain road at dusk with a dramatic cloud bank and a freshly mown, perfectly striped lawn at its edge.",
      flaws: "Mist-speckled droplets and a faint streak of cut grass on the wheel, deliberately glamorous.",
      subject: "Standing tall beside the machine, relaxed and powerful, looking out at the road rather than the camera.",
      signature: "The mower treated as a grand tourer: wet-road reflection, rolling-shot blur, chrome detail inset and a perfectly striped lawn."
    },
    positive: ["automotive hero shot", "wet road reflection", "racing green and chrome", "golden hour dusk", "striped lawn", "rolling-shot blur"],
    negative: ["suburban backyard snapshot", "flat midday light", "cartoon style", "real car brand", "cluttered garage"]
  },
  {
    slug: "landslide-campaign-poster",
    name: "The Landslide Campaign Poster",
    category: "Advertising",
    description: "A fake election poster for an imaginary candidate: stars-and-stripes-free patriotic blocks, a heroic low-angle portrait, a huge slogan and a ridiculous promise. Funny and perfectly designed.",
    age: 3,
    uses: 0,
    favorites: 0,
    subject: "one person in a heroic low-angle pose pointing toward the horizon in front of a giant flag-like colour block and waving crowd silhouettes",
    facets: {
      lighting: "Warm rally-stage light from the front-left, a bright rim light from behind and a glowing sunrise gradient behind the figure.",
      color: "A three-colour political palette of navy, cream and a punchy red-orange, with gold stars and thick off-white borders; no real party colours or symbols.",
      camera: "Dramatic low angle looking up at the subject with a slight upward tilt, like a statue of the person.",
      lens: "Moderate wide lens that makes the subject loom against the sky, with crisp clean edges.",
      composition: "A tall poster with the portrait filling the centre, a huge bold slogan block across the bottom, a smaller banner for a made-up promise, stars arranged in an arc and a faint sunburst of radiating lines behind.",
      texture: "Slightly halftoned printed-poster grain, sharp ink edges and a faint paper creasing.",
      technique: "Screen-printed campaign poster layout with flat colour blocking over a posterised portrait; lettering as a few large bold short words with tiny illegible disclaimer text.",
      mood: "Grandiose, earnest and ridiculous, a landslide victory over absolutely nothing.",
      contrast: "High and graphic with bold blocks of flat colour.",
      background: "A blazing sunrise sky with radiating stripes, a faint crowd silhouette along the bottom edge and a giant waving banner of abstract stripes.",
      flaws: "A slightly misregistered red layer and a faint fold crease through the middle.",
      subject: "A confident chin-up stare past the lens, one arm pointing toward a bright future, jaw set.",
      signature: "The statue-like low-angle portrait set against radiating sunburst stripes and an over-sized slogan block."
    },
    positive: ["campaign poster", "low-angle heroic portrait", "navy cream and red-orange", "radiating sunburst", "oversized slogan block", "screen-print halftone"],
    negative: ["real party logo", "real politician", "subtle understated", "photo-realistic only", "pastel colours"]
  },
  {
    slug: "bodyguard-for-hire-trailer",
    name: "Bodyguard For Hire Blockbuster Ad",
    category: "Advertising",
    description: "The action-movie poster for a very real-looking business that does not exist: stern stances, a convoy of black cars, orange explosion glow and a hotline-style call to action. Funny, tough and well designed.",
    age: 12,
    uses: 0,
    favorites: 0,
    subject: "one stern person in dark sunglasses standing in front of a convoy of black cars with an orange fireball glowing behind them",
    facets: {
      lighting: "Teal-and-orange blockbuster lighting: cold blue key from one side, hot orange fire glow from behind, a hard rim light carving the silhouette.",
      color: "Steel teal shadows, burning orange highlights, jet black cars and a single clean white accent for the lettering.",
      camera: "Low, wide hero angle with the subject planted dead centre and the convoy receding behind in forced perspective.",
      lens: "Wide 28mm with dramatic perspective, slight anamorphic flare streaks and a gentle vignette.",
      composition: "Tall one-sheet movie poster layout: the subject large in the centre, a huge chiseled title block at the bottom, a smaller call-to-action band with a telephone-style strip and a few small tough-looking team silhouettes on both sides.",
      texture: "Gritty film grain, drifting smoke, embers and glass shards with a metallic sheen, crisp chrome on the car grilles.",
      technique: "Retouched action-movie one-sheet composite with a dramatic colour grade and heavy chrome-textured title lettering; a few large bold short words and tiny illegible credit-block text.",
      mood: "Tough, deadpan and ridiculously heroic: danger for hire, with a business card.",
      contrast: "High and punchy with deep teal blacks and glowing orange highlights.",
      background: "A night city street with a line of black cars, burning flares, rolling smoke and a glowing orange blast behind.",
      flaws: "Flying embers and a few glints of broken glass across the foreground, a faint lens-flare streak.",
      subject: "Planted in a wide protective stance, a stone-faced look straight to the viewer, shoulders squared, one hand at the ear as if listening.",
      signature: "The teal-orange explosion glow with a chrome title block and a ridiculously businesslike call-to-action strip."
    },
    positive: ["action movie one-sheet", "teal and orange grade", "black car convoy", "explosion glow", "chrome title lettering", "call-to-action strip"],
    negative: ["real film franchise", "bright cheerful colours", "cartoon style", "calm daylight", "weapon close-up"]
  }
];

// src/lib/image-studio/styleprint/seedProductions.ts
var PRODUCTION_SEEDS = [...SOCIAL_ADS, ...FILM_POSTERS, ...MUSIC_FASHION, ...PHOTO_RETRO, ...FAMILY_FANTASY];
function productionSubject(slug) {
  return PRODUCTION_SEEDS.find((s) => s.slug === slug)?.subject;
}

// src/lib/image-studio/styleprint/seed.ts
var SEED_PREFIX = "sp-seed-";
var SEEDS = [
  {
    slug: "direct-flash",
    name: "Direct Flash Night",
    look: "flash",
    category: "Photography",
    description: "On-camera flash at night: blown highlights, a hard shadow on the wall behind, everything beyond two metres falling into black.",
    age: 34,
    uses: 2140,
    favorites: 318,
    featured: true,
    staff: true,
    facets: {
      lighting: "Single hard on-camera flash fired straight down the lens axis, nothing filling it. Specular highlights blow to pure white on skin and any wet surface.",
      contrast: "Very hard. Highlights clip, shadows crush to black within two metres of the subject.",
      color: "Cool blue-grey base with a green cast from street sodium and shopfront fluorescents creeping into the mid-tones.",
      camera: "Compact point-and-shoot held at chest height, slightly tilted, shot from close in.",
      lens: "Wide 28mm equivalent with noticeable barrel distortion at the edges and mild corner falloff.",
      composition: "Close, slightly off-centre, horizon tilted a few degrees. Dead space above the head.",
      texture: "Fine high-ISO chroma noise in the shadows, a little sensor smear in the darkest corners.",
      technique: "Straight digital compact snapshot, no retouching, sharpened in camera.",
      background: "Falls off to near black a short distance behind the subject, with one hard flash shadow cast against whatever is nearest.",
      flaws: "Red-eye, a bright reflection on glass, motion blur in the hands.",
      mood: "Immediate, unposed, a little too close.",
      signature: "The hard shadow outline on the wall directly behind, and the two-metre falloff into darkness."
    },
    positive: ["direct flash", "harsh shadow behind", "night exterior", "high ISO grain"],
    negative: ["soft diffused light", "studio lighting", "bokeh background", "retouched skin"]
  },
  {
    slug: "window-film",
    name: "Window Light Film",
    look: "editorial",
    category: "Portrait",
    description: "One north-facing window and nothing else. Long tonal roll-off, visible film grain, colour that sits slightly warm of neutral.",
    age: 41,
    uses: 1875,
    favorites: 402,
    featured: true,
    facets: {
      lighting: "Single large north window a step to one side, light wrapping around the face and dying gently on the shadow cheek. No fill, no reflector.",
      contrast: "Gentle. Shadows stay open and detailed; highlights roll off long before clipping.",
      color: "Slightly warm of neutral, soft yellows and dusty reds, greens pulled a little grey.",
      camera: "35mm film body on a tripod at eye height, shot a step back.",
      lens: "Fast 50mm wide open: shallow focus on the near eye, the far ear already soft.",
      composition: "Centred and still, head high in the frame, room visible either side.",
      texture: "Real silver grain, heaviest in the mid-tones, slightly softening fine detail.",
      technique: "Colour negative film, scanned flat, minimal correction.",
      background: "Plain painted wall going smoothly to shadow, a sliver of window frame at the edge.",
      flaws: "A faint halation bloom where the window meets the wall.",
      mood: "Quiet, patient, nothing performed for the camera.",
      signature: "The long unbroken gradient across the face from lit cheek to shadow."
    },
    positive: ["single window light", "35mm film grain", "shallow depth of field", "natural skin"],
    negative: ["flash", "hard shadows", "digital clarity", "HDR"]
  },
  {
    slug: "disposable-summer",
    name: "Disposable Summer",
    look: "disposable",
    category: "Photography",
    description: "A single-use camera at the end of a hot day \u2014 milky shadows, a date stamp, colours running warm and slightly wrong.",
    age: 28,
    uses: 1610,
    favorites: 288,
    staff: true,
    facets: {
      lighting: "Late afternoon sun straight on, with a weak flash fired into it so nothing is quite in shadow and nothing is quite lit.",
      contrast: "Low and milky \u2014 blacks lift to grey, highlights go soft rather than clipping.",
      color: "Over-warm. Skin goes pink-orange, skies go cyan, greens turn yellow.",
      camera: "Single-use plastic camera held at arm's length, roughly aimed.",
      lens: "Cheap fixed plastic lens: soft corners, low contrast, visible vignette.",
      composition: "Casually framed, subject off-centre, heads sometimes cropped.",
      texture: "Coarse grain and visible scan dust, slight colour fringing on edges.",
      technique: "Expired consumer colour negative, lab-scanned without correction.",
      flaws: "Light leak along one edge, an orange date stamp in the corner, a thumb at the frame edge.",
      mood: "Warm, careless, already a memory while it is happening.",
      signature: "Lifted milky blacks with the orange date stamp burned into the corner."
    },
    positive: ["disposable camera", "light leak", "date stamp", "faded colour"],
    negative: ["sharp detail", "clean colour", "studio light", "modern digital look"]
  },
  {
    slug: "cold-luxury",
    name: "Cold Luxury",
    look: "luxury",
    category: "Fashion",
    description: "Campaign polish with the warmth taken out: controlled soft light, deep neutral palette, every surface reading expensive.",
    age: 22,
    uses: 1402,
    favorites: 511,
    featured: true,
    facets: {
      lighting: "Large soft source high and square to the subject with a deep black negative fill one side, carving a clean edge down the cheek.",
      contrast: "Controlled and deep: rich blacks, no clipping, a narrow bright band on the highlight side.",
      color: "Desaturated neutrals \u2014 slate, bone, charcoal \u2014 with one cold accent allowed and nothing warm.",
      camera: "Medium format on a stand, dead level, shot from slightly below eye height.",
      lens: "Short telephoto, stopped down, everything from the front of the subject to just behind it sharp.",
      composition: "Centred and symmetrical, generous space above, subject small in a large empty frame.",
      texture: "Clean and fine-grained, fabric weave and skin texture both fully resolved.",
      technique: "Digital capture, careful retouching that keeps pores and removes nothing structural.",
      background: "Seamless mid-grey falling evenly to darker at the edges.",
      mood: "Composed, expensive, slightly cold.",
      signature: "The black negative fill edge down one side of the subject against an even grey field."
    },
    positive: ["soft key light", "negative fill", "desaturated neutrals", "medium format detail"],
    negative: ["warm tones", "lens flare", "busy background", "heavy grain"]
  },
  {
    slug: "street-grain",
    name: "Street Grain",
    look: "street",
    category: "Photography",
    description: "Pushed black-and-white reportage: deep shadow, blown sky, grain you could count.",
    age: 47,
    uses: 1288,
    favorites: 240,
    facets: {
      lighting: "Hard overhead daylight between buildings, with one bright shaft cutting across the frame and the rest in deep shade.",
      contrast: "Extreme. Shadows go to pure black, the sky goes to paper white.",
      color: "Black and white, printed cool, with a slight blue in the deepest blacks.",
      camera: "Rangefinder at hip height, grabbed while walking.",
      lens: "35mm, zone focused, deep depth of field \u2014 foreground and background both legible.",
      composition: "Layered and crowded: something cropped in the foreground, the subject mid-frame, the street carrying on behind.",
      texture: "Heavy pushed grain, clumping in the mid-greys.",
      technique: "Black-and-white film pushed two stops, printed hard.",
      motion: "A hand or a passing figure smeared by a slow shutter.",
      mood: "Urgent, observed rather than arranged.",
      signature: "A single hard shaft of light across an otherwise black frame, grain visible everywhere."
    },
    positive: ["pushed black and white", "hard light shaft", "heavy grain", "deep shadow"],
    negative: ["colour", "soft light", "shallow focus", "clean grain-free image"]
  },
  {
    slug: "sodium-hour",
    name: "Sodium Hour",
    look: "cinematic",
    category: "Film",
    description: "The orange-and-teal of a wet street under old streetlights, shot anamorphic and graded for the cut.",
    age: 19,
    uses: 1150,
    favorites: 366,
    staff: true,
    facets: {
      lighting: "Practical sodium streetlights overhead as the key, a cool bounce from a shop window as the only fill, everything else falling away.",
      contrast: "Cinematic: deep but detailed shadows, highlights held just under clipping.",
      color: "Hard split \u2014 warm orange practicals against teal shadow, nothing neutral left in the frame.",
      camera: "Cinema camera on a dolly, low and moving slowly with the subject.",
      lens: "Anamorphic, wide open: oval bokeh, horizontal blue flare across the frame, soft corners.",
      composition: "Wide, the subject small against the street, strong leading lines down the pavement.",
      texture: "Fine digital grain added in the grade, slight halation around the practicals.",
      technique: "Digital cinema capture graded with a film print emulation.",
      motion: "Slow lateral drift, the background sliding past at a different rate.",
      mood: "Late, lonely, somewhere between scenes.",
      signature: "Horizontal blue anamorphic flare crossing warm practicals over wet ground."
    },
    positive: ["anamorphic flare", "sodium practicals", "wet pavement reflections", "film print grade"],
    negative: ["daylight", "flat grade", "square bokeh", "clean sterile look"]
  },
  {
    slug: "y2k-camcorder",
    name: "Y2K Camcorder",
    look: "y2k",
    category: "Experimental",
    description: "Tape, not film: interlaced lines, smeared colour, a hot auto-exposure that hunts for the right level and never finds it.",
    age: 15,
    uses: 980,
    favorites: 214,
    facets: {
      lighting: "Built-in camera light up close, hot in the middle and gone at the edges, with whatever room light there is losing the argument.",
      contrast: "Harsh and clipped by the tape, with detail lost in both ends.",
      color: "Oversaturated reds that bleed sideways, greens pulled toward yellow, whites tinted blue.",
      camera: "Handheld consumer camcorder, zooming and refocusing mid-shot.",
      lens: "Small sensor zoom, soft, with a visible breathing wobble while it hunts focus.",
      composition: "Shaky and reactive, the subject drifting out of frame and being chased back.",
      texture: "Interlaced comb lines on movement, tape dropout speckles, chroma smear on edges.",
      technique: "MiniDV tape captured over FireWire, no cleanup.",
      motion: "Every move leaves a trail; fast pans tear.",
      flaws: "Timecode in the corner, auto-exposure pumping as the frame changes.",
      mood: "Home video, unplanned, slightly too long.",
      signature: "Chroma smear and comb lines on any movement, with timecode burned in."
    },
    positive: ["MiniDV tape", "interlacing artifacts", "chroma bleed", "handheld zoom"],
    negative: ["4K sharpness", "stabilised footage", "clean colour", "film grain"]
  },
  {
    slug: "studio-beauty",
    name: "Clean Beauty Light",
    look: "beauty",
    category: "Portrait",
    description: "Beauty-dish light straight on with a bright floor bounce: even skin, a round catchlight, and a shadow directly beneath the nose.",
    age: 26,
    uses: 1320,
    favorites: 297,
    facets: {
      lighting: "Beauty dish high and dead centre above the lens with a white bounce at chest level, producing a small shadow under the nose and a bright rim along the jaw.",
      contrast: "Even and bright; shadows exist only under the nose and chin.",
      color: "Clean and true, skin tones accurate, background a single flat colour.",
      camera: "Studio digital on a stand at exactly eye height.",
      lens: "85mm at f/8, the whole face evenly sharp.",
      composition: "Dead centre, tight on the face, symmetrical, cropped at the shoulders.",
      texture: "Smooth and fully resolved; pores visible but even.",
      technique: "Studio strobe capture, retouched for evenness but not for structure.",
      background: "Flat seamless colour with no gradient at all.",
      mood: "Open, direct, nothing hidden.",
      signature: "The round catchlight at the top of each eye with the small butterfly shadow under the nose."
    },
    positive: ["beauty dish", "butterfly shadow", "even skin", "flat colour backdrop"],
    negative: ["hard side light", "deep shadows", "environmental background", "moody grade"]
  },
  {
    slug: "paparazzi",
    name: "Paparazzi Long Lens",
    look: "paparazzi",
    category: "Photography",
    description: "Shot from across the street with a long lens and a flash that barely reaches: compressed, grabbed, and slightly out of focus.",
    age: 12,
    uses: 760,
    favorites: 143,
    facets: {
      lighting: "Weak flash from too far away, with ambient night light doing most of the work, leaving the subject underexposed and the foreground dark.",
      contrast: "Muddy \u2014 nothing fully black, nothing fully lit.",
      color: "Mixed and uncorrected: tungsten orange, fluorescent green and flash blue all in one frame.",
      camera: "Long lens on a monopod from across the road, shooting through a gap in traffic.",
      lens: "300mm, compressed depth, the background stacked flat behind the subject and thrown soft.",
      composition: "Tight crop made tighter later, subject off-centre, things cutting across the foreground.",
      texture: "Noisy at high ISO, with mild motion smear.",
      technique: "Digital, shot fast and cropped hard, no correction.",
      flaws: "Slight focus miss on the eyes, a blurred foreground obstruction.",
      mood: "Caught, not given.",
      signature: "Long-lens compression with a weak flash falling off before it reaches the background."
    },
    positive: ["300mm compression", "weak distant flash", "mixed colour temperature", "hard crop"],
    negative: ["posed subject", "even lighting", "clean colour", "wide angle"]
  },
  {
    slug: "mixtape-xerox",
    name: "Mixtape Xerox",
    look: "mixtape",
    category: "Music",
    description: "Photocopied until it falls apart: pure black, pure white, halftone dots and a torn edge.",
    age: 31,
    uses: 890,
    favorites: 256,
    staff: true,
    facets: {
      lighting: "Whatever the original had, flattened by reproduction into two tones with no middle.",
      contrast: "Absolute \u2014 there are no greys, only black ink and bare paper.",
      color: "Monochrome ink on off-white stock, with one flat spot colour misregistered a few millimetres off.",
      camera: "Flatbed scan of a photocopy of a photograph.",
      composition: "Posterlike: the subject big and centred, type-sized empty space around it.",
      texture: "Coarse halftone dot pattern, toner speckle, paper fibre visible.",
      technique: "Repeated photocopying, then scanned at an angle.",
      flaws: "Torn edge, tape marks, a fold line across the middle.",
      mood: "Cheap, loud, handmade.",
      signature: "Halftone dots big enough to count, with one spot colour out of register."
    },
    positive: ["photocopy texture", "halftone dots", "misregistered spot colour", "torn paper edge"],
    negative: ["smooth gradients", "photographic grey tones", "clean edges", "full colour"]
  },
  {
    slug: "overcast-document",
    name: "Overcast Document",
    look: "magazine",
    category: "Photography",
    description: "Flat white-sky daylight, dead-level framing, nothing dramatised \u2014 the look of a record rather than a picture.",
    age: 38,
    uses: 640,
    favorites: 132,
    facets: {
      lighting: "Heavy overcast acting as one enormous soft source directly above: no visible shadow direction at all, faint shadow only under the chin.",
      contrast: "Flat and even, the whole frame in a narrow band of mid-tones.",
      color: "Cool and accurate, greens and greys dominant, nothing pushed.",
      camera: "Tripod, dead level, at standing eye height, square to the subject.",
      lens: "Normal lens stopped well down, corner-to-corner sharp, no distortion.",
      composition: "Frontal and centred, horizon exactly level, the subject's full context included.",
      texture: "Fine and even, high resolution, no added grain.",
      technique: "Large-format-style digital capture, corrected for perspective.",
      background: "The actual setting, fully legible, given equal weight to the subject.",
      mood: "Neutral, patient, unemotional.",
      signature: "A perfectly level horizon under a blank white sky with no shadow direction."
    },
    positive: ["overcast soft light", "level tripod framing", "full depth of field", "neutral colour"],
    negative: ["golden hour", "dramatic shadows", "tilted camera", "shallow focus"]
  },
  {
    slug: "neon-underground",
    name: "Neon Underground",
    look: "underground",
    category: "Music",
    description: "A basement lit by two colours fighting each other, smoke in the air and a shutter too slow for the room.",
    age: 9,
    uses: 1040,
    favorites: 309,
    featured: true,
    facets: {
      lighting: "Two coloured sources from opposite sides \u2014 magenta one way, cyan the other \u2014 with nothing lighting the middle and haze catching both beams.",
      contrast: "Deep, with saturated colour where the light lands and near-black everywhere else.",
      color: "Magenta and cyan pushed to the edge of clipping, with skin reading as neither.",
      camera: "Handheld in the crowd, held high, tilted.",
      lens: "Fast wide lens wide open, soft wide-open corners, flaring whenever a source enters frame.",
      composition: "Crowded and diagonal, heads and arms cropping into the frame.",
      texture: "High-ISO noise and visible haze, light beams drawn in the smoke.",
      technique: "Digital at a slow shutter with a dragged ambient exposure.",
      motion: "Everything moving leaves a coloured streak; the one still thing is sharp.",
      mood: "Loud, hot, close.",
      signature: "Magenta and cyan beams crossing in haze with coloured motion streaks."
    },
    positive: ["magenta and cyan light", "atmospheric haze", "slow shutter streaks", "handheld crowd view"],
    negative: ["white light", "clean air", "static subject", "studio setting"]
  },
  {
    slug: "dreamy-diffusion",
    name: "Dreamy Diffusion",
    look: "dreamy",
    category: "Portrait",
    description: "A soft filter on the lens and the sun behind: blooming highlights, lifted blacks, a halo around everything bright.",
    age: 24,
    uses: 1190,
    favorites: 428,
    facets: {
      lighting: "Low sun directly behind the subject, flaring into the lens, with only a weak bounce returning to the face.",
      contrast: "Very low. Blacks lift until the shadows are milky; highlights bloom outward past their edges.",
      color: "Warm and pale \u2014 peach, cream, dusty gold \u2014 with the shadows tinted the same warm hue.",
      camera: "Handheld, shot from slightly below, pointed near the sun.",
      lens: "Fast prime wide open with a diffusion filter: long veiling flare, halation around every highlight.",
      composition: "Loose and breathing, the subject drifting off centre, a lot of empty bright space.",
      texture: "Soft overall, fine grain hidden in the bloom.",
      technique: "Shot into the light with a physical diffusion filter, not added afterwards.",
      flaws: "Veiling flare washing one corner, slight focus softness.",
      mood: "Nostalgic, warm, half-remembered.",
      signature: "Halation blooming around every highlight with the whole frame lifted and warm."
    },
    positive: ["backlit sun", "diffusion filter", "halation bloom", "lifted warm blacks"],
    negative: ["deep blacks", "hard contrast", "cool colour", "clinical sharpness"]
  },
  {
    slug: "catalog-plate",
    name: "Catalogue Plate",
    look: "campaign",
    category: "Fashion",
    description: "The e-commerce standard, done properly: even light, true colour, pure white, the garment legible to the stitch.",
    age: 44,
    uses: 520,
    favorites: 88,
    facets: {
      lighting: "Two large sources at forty-five degrees either side plus a background light, so the subject is evenly lit and the white behind is clean without spilling.",
      contrast: "Low and even; shadow only where a form genuinely turns away.",
      color: "Colour-accurate against a measured white, no grade at all.",
      camera: "Tethered studio camera on a stand, fixed height, repeatable.",
      lens: "85mm at f/9, flat field, no distortion, sharp corner to corner.",
      composition: "Centred, full subject in frame, consistent margin all round.",
      texture: "Maximum detail: fabric weave, stitching and hardware all resolved.",
      technique: "Studio strobe, tethered capture, white balance from a grey card.",
      background: "Pure white, lit separately, no gradient and no shadow.",
      mood: "Plain, informative, nothing added.",
      signature: "Evenly lit subject on a shadowless pure white field with every stitch legible."
    },
    positive: ["45 degree key lights", "pure white background", "colour accurate", "full detail"],
    negative: ["coloured grade", "dramatic shadows", "environmental setting", "soft focus"]
  },
  {
    slug: "glass-render",
    name: "Glass Render",
    look: "cyber",
    category: "Experimental",
    description: "Not a photograph at all: ray-traced glass and chrome on a dark field, lit by a studio HDRI that shows up in every reflection.",
    age: 7,
    uses: 430,
    favorites: 177,
    facets: {
      lighting: "A studio HDRI environment doing all the work: large soft reflections on every curve, with two bright rectangular sources visible in the glass.",
      contrast: "High but clean, with bright specular hits against a deep even field.",
      color: "Near-monochrome dark base with saturated dispersion colour splitting through the glass edges.",
      camera: "Virtual camera, long lens, orbited slightly off axis.",
      lens: "Long virtual focal length with a shallow focus plane and perfectly circular bokeh.",
      composition: "Centred, floating, generous empty space, strong symmetry.",
      texture: "Flawless surfaces \u2014 no grain, no dust, no imperfection anywhere.",
      technique: "Path-traced 3D render with refraction, dispersion and soft shadows.",
      background: "A dark even gradient field with a soft contact shadow and a faint reflection beneath.",
      mood: "Precise, synthetic, weightless.",
      signature: "Rectangular studio reflections in the glass with rainbow dispersion at the edges."
    },
    positive: ["ray traced glass", "studio HDRI reflections", "chromatic dispersion", "dark gradient field"],
    negative: ["photographic grain", "lens dirt", "natural daylight", "handheld framing"]
  },
  {
    slug: "fog-fable",
    name: "Fog Fable",
    look: "fantasy",
    category: "Film",
    description: "Dawn fog doing the lighting: depth drawn in layers of grey, colour almost gone, a single warm point far away.",
    age: 17,
    uses: 710,
    favorites: 263,
    staff: true,
    facets: {
      lighting: "Flat dawn light inside thick fog, with one small warm source deep in the frame reading as the only point of heat.",
      contrast: "Very low and layered: each plane of depth a slightly lighter grey than the one in front.",
      color: "Almost monochrome blue-grey, with the single warm source the only saturated thing in frame.",
      camera: "Tripod, low, looking into depth down a long line.",
      lens: "Normal lens, stopped down, everything technically sharp but softened by the air itself.",
      composition: "Deep and recessive, the subject small and far off, layers of silhouette between.",
      texture: "Soft and grainless, detail eaten by the air with distance.",
      technique: "Natural-light digital capture, barely graded.",
      background: "Dissolves entirely into white a short way back.",
      mood: "Still, cold, waiting.",
      signature: "Stacked grey planes of depth with one warm point of light far inside the fog."
    },
    positive: ["atmospheric fog", "layered depth", "near monochrome", "single warm source"],
    negative: ["clear air", "saturated colour", "hard shadows", "close framing"]
  },
  {
    slug: "cross-process-club",
    name: "Cross Process Club",
    look: "underground",
    category: "Music",
    description: "Slide film run through the wrong chemistry: cyan shadows, acid-yellow highlights, skin going green under a bar's ceiling lights.",
    age: 21,
    uses: 1480,
    favorites: 302,
    featured: true,
    facets: {
      lighting: "Two bare tungsten bulbs in the ceiling and a flash fired over the crowd's heads, so faces are lit from above and from the front at once with nothing from the sides.",
      contrast: "Steep and ugly: shadows block up to a flat cyan, highlights clip to paper, and there is almost no middle between them.",
      color: "Cross-processed colour crossover \u2014 cyan-green in the shadows, acid yellow in the highlights, magenta where the flash lands. Skin reads green on the cheeks and orange on the forehead.",
      camera: "35mm SLR carried at chest height in a crowd, swung up and fired without looking through the finder.",
      lens: "28mm at f/5.6, deep enough that the whole room stays legible, with the nearest shoulder stretched by the wide angle.",
      composition: "Crowded to the edges, the subject off to one side, arms and glasses cutting into the frame, the ceiling visible along the top.",
      texture: "Coarse clumped grain throughout, heaviest in the cyan shadows, with scanner sharpening halos on every edge.",
      motion: "The flash freezes the subject while a dragged half-second lets the background smear into coloured streaks behind them.",
      technique: "E-6 slide film developed in C-41 chemistry, then run through a lab minilab with auto-correction switched off.",
      background: "The room carries on behind, lit by the dragged exposure rather than the flash, lamps and faces pulled sideways into streaks.",
      flaws: "Blocked-up shadows with no detail left, a light leak along one frame edge, a burned-out highlight on a glass.",
      subject: "People caught mid-shout or mid-drink, half-turned to camera, nobody arranged.",
      mood: "Hot, crowded, half past midnight.",
      signature: "The colour crossover itself \u2014 cyan shadows against acid-yellow highlights in the same frame."
    },
    positive: ["cross processed slide film", "flash over a crowd", "cyan shadow crossover", "dragged shutter streaks"],
    negative: ["corrected colour", "soft daylight", "empty room", "clean skin tones"]
  },
  {
    slug: "dye-transfer-plate",
    name: "Dye Transfer Plate",
    look: "magazine",
    category: "Photography",
    description: "A 1950s advertising print: dense colour laid down in three dye passes, blacks printed solid, and no grain anywhere in it.",
    age: 52,
    uses: 690,
    favorites: 118,
    facets: {
      lighting: "Four large studio heads \u2014 key, fill, hair and background \u2014 balanced so nothing falls into true shadow, the key a touch hard from above and to the left.",
      contrast: "Dense: blacks print solid and inky, highlights hold their detail, and the mid-tones are compressed into a rich narrow band.",
      color: "Saturated primaries pushed by the dye set \u2014 fire-engine red, deep cyan-blue, bottle green \u2014 with skin held deliberately warm against them.",
      camera: "8x10 view camera on a studio stand, dead level at chest height, every element placed before the exposure.",
      lens: "300mm plate lens at f/22: the whole arrangement sharp front to back, no distortion and no corner falloff.",
      composition: "Arranged like a poster \u2014 the subject centred with props laid out on a shallow stage, and a flat empty band across the top for type.",
      texture: "Grainless and smooth, with fine detail slightly thickened by the dye layers rather than softened by focus.",
      motion: "Nothing moves. Everything is pinned in place and held under modelling lamps for a long exposure.",
      technique: "Large-format colour transparency separated into three matrices and printed by dye transfer onto gelatin paper.",
      background: "A painted sweep in one flat colour, lit separately so it reads as a solid field with no shadow falling on it.",
      flaws: "A hairline registration offset on one dye pass, a dust speck in the painted sky, paper texture visible at the edges.",
      subject: "People hold a product up and look at it rather than at the lens, hands posed like a diagram.",
      mood: "Confident, mid-century, selling something.",
      signature: "Dye-dense primaries over inky blacks with not a single grain of film in the frame."
    },
    positive: ["dye transfer print", "saturated dye primaries", "8x10 view camera", "painted sweep backdrop"],
    negative: ["film grain", "pastel colour", "handheld framing", "shallow focus"]
  },
  {
    slug: "riso-two-colour",
    name: "Risograph Two Colour",
    look: "mixtape",
    category: "Experimental",
    description: "Printed on a duplicator in fluorescent pink and blue: the two inks sit a few millimetres off each other and the paper shows through.",
    age: 11,
    uses: 1130,
    favorites: 268,
    staff: true,
    facets: {
      lighting: "Whatever the source photograph had, flattened by the duplicator into two ink densities with no modelling left in the mid-tones.",
      contrast: "Blunt. Each ink has about four usable steps, so tone steps rather than graduates, and the darkest value is simply both inks laid on top of each other.",
      color: "Two spot inks only \u2014 fluorescent pink and a medium blue \u2014 their overlap reading as a dull purple, with the stock's warm white as the lightest value.",
      camera: "A photograph re-shot or scanned flat, then separated into two ink channels by hand.",
      lens: "Whatever the original was shot on; the lens survives only as the softness the duplicator leaves behind.",
      composition: "Poster layout \u2014 the subject large and high in the sheet, a wide blank band at the foot, edges cropped by the paper itself.",
      texture: "Visible ink roller streaks, a coarse diffusion dither instead of smooth tone, and paper fibre showing through the lighter areas.",
      motion: "Static. Any movement in the original collapses into a flat silhouette because there is no tone left to describe it.",
      technique: "Two-colour risograph duplication onto uncoated stock, one pass per ink, dithered from a greyscale separation.",
      background: "A single flat ink field or bare paper, cut off hard at the subject's edge with no falloff at all.",
      flaws: "Two to three millimetres of misregistration between the inks, roller marks down one side, and ink offset ghosting from the sheet stacked above.",
      subject: "One figure or object cut out hard from its surroundings and posed flat to the sheet.",
      mood: "Cheap print shop, made in an afternoon.",
      signature: "Fluorescent pink and blue out of register on uncoated paper, with the dither pattern visible up close."
    },
    positive: ["risograph duplication", "fluorescent pink and blue ink", "ink misregistration", "uncoated paper showing through"],
    negative: ["photographic tone", "full colour", "glossy print", "perfect registration"]
  },
  {
    slug: "newsprint-halftone",
    name: "Newsprint Halftone",
    look: "street",
    category: "Photography",
    description: "A press photograph as it reached the page: an 85-line dot screen, ink spread into the paper, grey where black should be.",
    age: 46,
    uses: 420,
    favorites: 72,
    facets: {
      lighting: "Hard on-camera flash from a press camera fired straight down the lens, with the room's own light left far behind the exposure.",
      contrast: "Clipped at both ends by the ink: no true black anywhere, and the highlights dropping out to bare newsprint.",
      color: "A single black ink on grey-brown stock, so the whole image reads warm-neutral rather than cool.",
      camera: "Press camera held at eye height and fired once, shot from inside the scrum rather than outside it.",
      lens: "Normal lens at a working aperture, enough depth to hold two rows of faces, with slight field curvature in the corners.",
      composition: "Cropped hard after the fact to fit a column \u2014 subject jammed to one side, somebody's elbow left in, no margin anywhere.",
      texture: "An 85-line halftone screen at 45 degrees, the dots merging into blots in the shadows and dropping out entirely in the highlights.",
      motion: "A raised hand smears across two dot cells while everything else is frozen stiff by the flash.",
      technique: "Flash-lit negative screened to halftone, printed letterpress on newsprint, then scanned back off the printed page.",
      background: "Collapses into solid dot blots a metre back, leaving a grey mush of unreadable figures behind the subject.",
      flaws: "Ink spread closing the shadow dots, show-through from the reverse page, a fold crease and a yellowed paper edge.",
      subject: "Somebody caught walking or being led, eyes half shut against the flash, nobody posing for it.",
      mood: "Reported, same day, already yesterday.",
      signature: "Halftone rosettes visible at reading distance with the reverse page showing faintly through the stock."
    },
    positive: ["newsprint halftone screen", "press camera flash", "ink spread in the shadows", "hard column crop"],
    negative: ["continuous tone", "colour", "clean white paper", "studio lighting"]
  },
  {
    slug: "ring-flash-gloss",
    name: "Ring Flash Gloss",
    look: "campaign",
    category: "Fashion",
    description: "Ring flash around the lens: flat frontal light, a thin shadow outline hugging the whole body, and a doughnut catchlight in both eyes.",
    age: 16,
    uses: 1620,
    favorites: 356,
    featured: true,
    facets: {
      lighting: "A ring flash mounted around the lens as the only key, with a gridded hair light behind, leaving a narrow even shadow tracing the subject's entire outline on the wall.",
      contrast: "Even across the subject, then a sharp drop to a darker surround, with specular hits on gloss and skin clipping to white.",
      color: "Clean and slightly cool, saturation high on fabric and skin kept neutral so the clothing carries the hue.",
      camera: "Medium-format digital on a stand at waist height, pointed up a few degrees at a standing figure.",
      lens: "80mm at f/11, the whole figure sharp, with a little stretch at the frame edges from the low angle.",
      composition: "Full figure centred with the backdrop close behind, feet in frame, even margin either side.",
      texture: "Glossy and fully resolved: lip shine, fabric sheen and skin pores all sharp, nothing softened.",
      motion: "A hem or a lock of hair is flicked and frozen stone-hard by the short flash duration.",
      technique: "Studio strobe capture with a ring flash head, retouched for colour and never for shape.",
      background: "A flat coloured wall less than a metre behind, carrying the ring shadow as a thin even halo all the way round.",
      flaws: "Blown specular hotspots on the nose and shoulders, and a hint of colour fringing where gloss meets dark fabric.",
      subject: "Standing square to camera, chin level, arms held off the body so the outline shadow stays unbroken.",
      mood: "Brash, frontal, selling the clothes.",
      signature: "The thin even shadow outline hugging the whole body, with a ring catchlight in each eye."
    },
    positive: ["ring flash", "outline shadow halo", "glossy specular highlights", "full figure on a coloured wall"],
    negative: ["soft directional key", "deep side shadows", "matte flat light", "environmental location"]
  },
  {
    slug: "venetian-noir",
    name: "Venetian Noir",
    look: "cinematic",
    category: "Film",
    description: "1940s hard-key black and white: a fresnel cutting through blind slats, the key side bright, the fill side simply gone.",
    age: 38,
    uses: 1240,
    favorites: 289,
    featured: true,
    staff: true,
    facets: {
      lighting: "One hard fresnel high and to the side through a venetian blind gobo, a low kicker on the hair, and no fill at all on the shadow side.",
      contrast: "Extreme and deliberate: the lit cheek sits near white, the shadow side falls to black within an inch, and the slat shadows read as solid bars.",
      color: "Black and white printed on a cool neutral paper, with a trace of blue-green in the deepest blacks.",
      camera: "Studio film camera locked on a dolly at chest height, angled up a few degrees at the subject.",
      lens: "50mm at f/2.8 with focus held on the near eye, the shoulder behind already soft, and a little uncoated-glass flare.",
      composition: "The subject pushed to one third with the blind bars running diagonally across the opposite wall and the headroom kept tight.",
      texture: "Fine silver grain in the mid-greys, lacquered highlights, and print-sharp edges on the slat shadows.",
      motion: "Cigarette smoke drifts through the slat beams while the subject holds still for the length of the take.",
      technique: "Panchromatic black-and-white negative shot on a sound stage and printed hard on grade four paper.",
      background: "A flat plaster wall close behind, carrying the blind shadows and falling to black toward the frame edge.",
      flaws: "Halation around the brightest highlight, a hair in the gate along one edge, and slight gate weave between frames.",
      subject: "Half-turned away with the face toward the key, shot from below so the chin leads and the eyes sit in shadow.",
      mood: "Guarded, late, something withheld.",
      signature: "Hard black blind-slat bars running diagonally behind a completely unfilled shadow side."
    },
    positive: ["hard fresnel key", "venetian blind gobo", "no fill light", "grade four black and white print"],
    negative: ["soft wrap light", "colour", "flat grade", "even fill"]
  },
  {
    slug: "three-strip",
    name: "Three Strip Glow",
    look: "epic",
    category: "Film",
    description: "Technicolor dye imbibition: reds that glow, flesh kept warm, and a faint colour fringe on every high-contrast edge.",
    age: 57,
    uses: 540,
    favorites: 104,
    facets: {
      lighting: "Huge arc keys plus broad fill at close to equal strength, so the whole set is lit to f/8 with no true shadow, and a separate backlight on every principal.",
      contrast: "Moderate and even: nothing clips, nothing blocks, and the shadows hold full colour rather than falling neutral.",
      color: "Dye imbibition primaries \u2014 scarlet, emerald and a rich sky blue \u2014 with skin held deliberately warm and no pastels anywhere in frame.",
      camera: "Three-strip beam-splitter camera locked on a heavy head at chest height, moved only on a crab dolly.",
      lens: "Normal focal length stopped down hard, so everything from the foreground prop to the painted backing is in focus with no distortion.",
      composition: "Proscenium framing: a wide stage, subjects on the centre line, costume and set carrying the colour, the backing painted right to the frame edge.",
      texture: "Low grain and slightly soft, with dye edges that bleed a hair into the neighbouring tone.",
      motion: "Movement is blocked and deliberate, blurred only a little by a 1/50 shutter, and never handheld.",
      technique: "Three separate black-and-white negatives exposed through a prism, then printed by dye imbibition onto a single blank.",
      background: "Painted backings and built sets lit as brightly as the subject, so depth comes from colour rather than from falloff.",
      flaws: "A pixel or two of colour fringing on high-contrast edges where the three records fall out of register, plus gate weave and the odd splice jump.",
      subject: "Posed fully in frame and facing each other rather than the lens, gestures large enough to read from the back of a cinema.",
      mood: "Grand, staged, entirely sincere.",
      signature: "Glowing scarlet against emerald with a faint registration fringe along every edge."
    },
    positive: ["three strip technicolor", "dye imbibition print", "saturated scarlet and emerald", "flat even arc lighting"],
    negative: ["desaturated grade", "crushed shadows", "handheld camera", "teal and orange grade"]
  },
  {
    slug: "bleach-bypass-field",
    name: "Bleach Bypass Field",
    look: "cinematic",
    category: "Film",
    description: "Silver left in the print: colour drained nearly to grey, blacks like tar, and a metallic sheen sitting on every highlight.",
    age: 29,
    uses: 980,
    favorites: 196,
    staff: true,
    facets: {
      lighting: "Hard overhead sun with no bounce and no negative fill, with a single HMI through half grid standing in for it when the cloud comes over.",
      contrast: "Brutal. Blacks go to tar with no detail, highlights clip white, and the mid-range is squeezed into a narrow metallic band.",
      color: "Desaturated to about a quarter, with what colour survives sitting in the mid-tones as khaki and dull brick; the shadows read grey, not blue.",
      camera: "Shoulder-mounted camera moving with the subject, held level and a little low, braced rather than stabilised.",
      lens: "24mm at f/5.6, deep focus, the near shoulder distorted and the horizon bowing slightly at the top of the frame.",
      composition: "Subject hard to one side with a lot of ground in the lower frame, the horizon high and often tilted by the walk.",
      texture: "Heavy grain structure and a dry gritty sharpness, with dust and sweat reading as texture rather than as detail.",
      motion: "A 45-degree shutter chops movement into staccato steps, so running limbs strobe rather than smear.",
      technique: "Colour negative with the bleach step skipped so silver is retained alongside the dye, then printed photochemically.",
      background: "Open ground falling away behind, bleached by the same sun, with dust in the air flattening the far distance.",
      flaws: "Clipped highlights with nothing to recover, grain clumping in the shadows, and a dust scratch running vertically through a few frames.",
      subject: "People caught mid-action \u2014 crouched, running, shouting \u2014 and never looking at the camera.",
      mood: "Hard, exhausted, no relief.",
      signature: "Near-grey colour over tar blacks with a metallic sheen where the retained silver sits."
    },
    positive: ["bleach bypass print", "retained silver sheen", "45 degree shutter", "hard midday sun"],
    negative: ["saturated colour", "soft fill light", "smooth motion blur", "lifted shadows"]
  },
  {
    slug: "aerochrome-false",
    name: "Aerochrome False Colour",
    look: "surreal",
    category: "Experimental",
    description: "Colour infrared film: foliage comes back magenta and coral, the sky stays deep blue, and skin turns a waxy yellow-white.",
    age: 13,
    uses: 760,
    favorites: 182,
    facets: {
      lighting: "Bright direct sun from high and behind the camera, so every leaf faces the light and returns infrared straight back at the film.",
      contrast: "Medium overall but with no blacks at all in the plant life, which stays bright and open while the sky and water go dense.",
      color: "False colour by channel shift: chlorophyll reads magenta through coral, the sky holds a deep saturated blue, and skin goes pale waxy yellow with greenish veins.",
      camera: "35mm film body on a tripod at standing height, pointed slightly down across a landscape.",
      lens: "50mm at f/11 behind a deep yellow filter, with focus shifted back a little because the infrared focal plane sits behind the visible one.",
      composition: "A wide field with a clear band of vegetation across the middle, the horizon low, the subject small against it.",
      texture: "Soft and slightly glowing: the infrared layer resolves less than the others, so leaf edges bloom outward instead of staying crisp.",
      motion: "A long exposure lets leaves on the move smear into pink wool while the trunk behind them stays sharp.",
      technique: "Colour infrared transparency film shot through a yellow filter, processed as E-6 and scanned without correction.",
      background: "Distant trees go pale coral and dissolve into haze, with the sky behind them staying dense and flat.",
      flaws: "Halation blooming around bright foliage, an uneven magenta cast across the frame, and edge fogging where the film was loaded in daylight.",
      subject: "A figure standing still in the open so the lack of infrared in their skin reads against the glowing plants around them.",
      mood: "Familiar place, wrong planet.",
      signature: "Magenta and coral foliage under a deep blue sky with waxy pale skin in the middle of it."
    },
    positive: ["colour infrared film", "magenta foliage", "deep yellow filter", "infrared halation bloom"],
    negative: ["green leaves", "accurate colour", "night scene", "indoor setting"]
  },
  {
    slug: "shift-lens-facade",
    name: "Shift Lens Facade",
    look: "magazine",
    category: "Photography",
    description: "A building shot dead square with a shift lens: verticals perfectly parallel top to bottom, no converging walls, a level horizon.",
    age: 50,
    uses: 310,
    favorites: 56,
    facets: {
      lighting: "Thin high cloud acting as a soft box over the whole street, with the sun's direction readable only as a faint shadow under each ledge.",
      contrast: "Low and controlled: the facade sits in a narrow band of mid-tones, the sky a stop above it, and nothing clipping.",
      color: "Cool and measured \u2014 concrete grey, pale sky, one saturated colour allowed somewhere in frame \u2014 with no grade laid on top.",
      camera: "Technical digital camera on a geared head, levelled with a spirit bubble, set back across the road at pavement height.",
      lens: "24mm tilt-shift with rise applied instead of tilting the camera up, stopped to f/8 for corner-to-corner sharpness and no distortion.",
      composition: "Elevation-like and frontal: the facade fills the frame parallel to the sensor, centred, with a strip of pavement below and sky above.",
      texture: "Fine and even, every brick course and window reveal resolved, with no added grain.",
      motion: "Nothing moves; passers-by are either waited out or left as faint ghosts by a long exposure.",
      technique: "Multi-shot digital capture stitched from shifted frames, corrected for lens cast, with no perspective fix needed afterwards.",
      background: "The sky as a plain graduated field, with neighbouring buildings cropped out rather than included.",
      flaws: "A slight magenta lens cast in the shifted corners, a water stain running down the facade, one bird frozen mid-frame.",
      subject: "Buildings and structures, never people; any figure present reads as scale rather than as a subject.",
      mood: "Catalogued, impersonal, carefully done.",
      signature: "Verticals exactly parallel from top to bottom with no convergence anywhere in the frame."
    },
    positive: ["24mm tilt shift rise", "parallel verticals", "overcast even light", "frontal elevation framing"],
    negative: ["converging verticals", "tilted camera", "golden hour", "shallow focus"]
  },
  {
    slug: "cibachrome-gloss",
    name: "Cibachrome Gloss",
    look: "luxury",
    category: "Fashion",
    description: "A glossy reversal print: mirror-black shadows, biting saturation, and detail so hard it looks pressed into the surface.",
    age: 43,
    uses: 470,
    favorites: 96,
    facets: {
      lighting: "One large soft box close and high with a white bounce under the chin, plus a gridded kicker from behind putting a hard line along the shoulder.",
      contrast: "Very deep but clean: the blacks go to a glossy near-mirror with no detail, and the highlights hold right up to the edge of clipping.",
      color: "Saturated and slightly cold \u2014 azure, deep red, bottle green \u2014 every hue a notch above life, with skin kept just short of it.",
      camera: "6x7 medium format on a stand at eye height, square to the subject and tripod-steady.",
      lens: "127mm at f/8, flat field, the whole garment sharp with the background falling only slightly off.",
      composition: "Half-length and centred, cropped at the hips, generous space above the head, nothing in frame but the subject and the colour behind.",
      texture: "Glassy and hard: the print resolves thread, hair and skin with an edge crispness that comes from the paper rather than the lens.",
      motion: "Nothing moves; the pose is held while the strobes recycle between frames.",
      technique: "Transparency film printed on Ilfochrome glossy polyester, a direct reversal with no internegative in between.",
      background: "A single saturated painted field lit a stop below the subject so it reads dense rather than bright.",
      flaws: "Specular reflections off the glossy surface, deep blacks that lose all shadow detail, and a faint newton ring from the scan.",
      subject: "Standing still and looking straight down the lens, shoulders square, hands visible and relaxed.",
      mood: "Cold, expensive, in no hurry.",
      signature: "Mirror-deep glossy blacks against a saturated painted field, with every edge bitten in."
    },
    positive: ["Ilfochrome reversal print", "glossy deep blacks", "saturated painted backdrop", "medium format sharpness"],
    negative: ["matte paper", "pastel colour", "lifted shadows", "grainy film"]
  },
  {
    slug: "crt-rephotograph",
    name: "CRT Re-Photograph",
    look: "cyber",
    category: "Experimental",
    description: "A picture shot off a tube screen: phosphor triads, scanlines, a bowed glass reflection and bloom around every bright area.",
    age: 8,
    uses: 1050,
    favorites: 240,
    staff: true,
    facets: {
      lighting: "The screen is the only source, lighting itself from inside, with a dim room lamp putting one soft reflection across the curved glass.",
      contrast: "Blacks sit at a lifted grey because the tube never goes fully off, while bright areas bloom past their edges and lose their shape.",
      color: "Phosphor primaries \u2014 a slightly green white, hot red, and a blue that reads violet \u2014 with everything else mixed from those three and nothing neutral.",
      camera: "Digital camera on a tripod square to the screen, with the shutter set to a multiple of the refresh rate so the roll bar sits still.",
      lens: "Macro lens close enough to resolve individual phosphor triads, stopped to f/8, with the curved glass bending the frame's edges.",
      composition: "The screen fills the frame with its bezel just cropped out, and the image inside it slightly pincushioned by the tube.",
      texture: "Visible scanlines across the whole image, an RGB triad grid beneath them, and a fine shadow-mask pattern beating against the sensor.",
      motion: "A single dark refresh band drifts down the frame, and anything moving on screen leaves a short phosphor trail behind it.",
      technique: "Content displayed on a CRT monitor and re-photographed off the glass, with no digital screen effect added afterwards.",
      background: "Whatever the screen shows behind the subject, dimmed by the tube's own falloff toward the corners.",
      flaws: "Moir\xE9 where the shadow mask beats with the sensor grid, geometric distortion at the corners, a room reflection across one side, and the burned-in ghost of a previous image.",
      subject: "Faces and objects shown at low resolution, their edges stepping into the scanlines rather than crossing them cleanly.",
      mood: "Second-hand, recorded off something else.",
      signature: "Individual phosphor triads and a drifting refresh band seen through bowed reflective glass."
    },
    positive: ["CRT phosphor triads", "visible scanlines", "drifting refresh band", "curved glass reflection"],
    negative: ["flat panel sharpness", "clean pixels", "true black levels", "added glitch filter"]
  },
  {
    slug: "corner-camera",
    name: "Corner Camera",
    look: "horror",
    category: "Experimental",
    description: "Ceiling-corner security footage: a wide fisheye looking down, infrared grey, a date burned in the corner, nobody looking up.",
    age: 6,
    uses: 640,
    favorites: 142,
    facets: {
      lighting: "Infrared illuminators ringed around the lens as the only source, hot on whatever is nearest and finished by about six metres, with the ceiling fluorescents contributing no colour the sensor can record.",
      contrast: "Harsh and uneven: the nearest floor clips white under the illuminators while the far end of the room sits in featureless grey-black.",
      color: "Monochrome infrared grey-green, with eyes and some fabrics flaring bright white and dark clothing reading as a flat void.",
      camera: "Fixed dome camera bolted into a ceiling corner, looking steeply down, never moving once in the whole clip.",
      lens: "Very wide fisheye at a fixed small aperture: heavy barrel distortion, everything in focus, straight lines bowing at the edges.",
      composition: "High corner viewpoint with the floor filling most of the frame, subjects small near the middle, and the room's two walls meeting at one side.",
      texture: "Low resolution and heavily compressed: blocky macroblocks in the shadows, smeared detail on faces, no grain at all, just codec mush.",
      motion: "A low frame rate chops walking into skips, and fast movement smears into a compression trail that catches up a frame later.",
      technique: "Low-bitrate H.264 surveillance recording, with a single frame pulled straight from the stream and not cleaned up.",
      background: "The far end of the room dissolves into black where the infrared stops, so nothing beyond six metres exists at all.",
      flaws: "A burned-in date and camera label in the corners, macroblock smearing around moving edges, and a hot spot where the illuminators bounce off the nearest floor tile.",
      subject: "People crossing the frame on their own business, seen from above and behind, faces rarely legible.",
      mood: "Nobody in the room knows it is recording.",
      signature: "A fisheye ceiling view in infrared grey with a burned-in timestamp and a six-metre wall of black."
    },
    positive: ["ceiling dome camera", "infrared monochrome", "burned in timestamp", "low bitrate macroblocks"],
    negative: ["colour", "eye level framing", "shallow focus", "clean high resolution"]
  },
  {
    slug: "gatefold-rock",
    name: "Gatefold Rock",
    look: "epic",
    category: "Music",
    description: "A 1970s album sleeve: the band small in a huge landscape at last light, shot on 8x10 with the sky left empty for the fold.",
    age: 55,
    uses: 580,
    favorites: 128,
    facets: {
      lighting: "Last direct sun raking in from behind and to one side, with a large silver bounce on a stand returning just enough to open the faces.",
      contrast: "Rich but open: long shadows run across the ground, the horizon highlights hold, and the shadow side keeps full detail.",
      color: "Warm and dense \u2014 amber grass, dust gold, a deep blue-violet sky overhead \u2014 with slide-film saturation and no grade on top.",
      camera: "8x10 view camera on a heavy tripod set low, back levelled, framed under a dark cloth and shot on one or two sheets.",
      lens: "240mm at f/22: the whole landscape sharp from the foreground rock to the ridge, with a touch of corner falloff.",
      composition: "Wide and horizontal with the group placed on a third and left small, the horizon a third up, and deliberate empty sky where the sleeve folds.",
      texture: "Almost grainless at that format, with grass blades, boot leather and individual strands of hair all resolved.",
      motion: "A long exposure lets the wind smear the grass and a jacket hem while the figures hold still.",
      technique: "Large-format colour transparency, contact-proofed and drum-scanned, printed across a gatefold sleeve.",
      background: "Open country running back to a ridge, each plane hazier than the last, the sky graduating from gold to violet overhead.",
      flaws: "Lens flare streaking in from the low sun, dust spots from the sheet holder, and a slight magenta shift along one edge.",
      subject: "Four or five people standing apart rather than grouped, looking off in different directions, nobody centred.",
      mood: "Arrived somewhere remote and says nothing about it.",
      signature: "A band left small on one third of a wide landscape with the sky kept empty above them."
    },
    positive: ["8x10 transparency", "raking last light", "small figures in a wide landscape", "amber and violet sky"],
    negative: ["tight portrait crop", "studio backdrop", "flash", "monochrome"]
  },
  {
    slug: "followspot-haze",
    name: "Followspot Haze",
    look: "underground",
    category: "Music",
    description: "A single followspot through hall haze: a hard-edged beam, the performer inside it, and a completely black room around them.",
    age: 10,
    uses: 1310,
    favorites: 275,
    facets: {
      lighting: "One followspot from the back of the room as the key, its iris edge visible in the haze, plus coloured backlights behind the stage and no front fill whatsoever.",
      contrast: "Absolute: inside the beam everything is bright and detailed, an inch outside it there is nothing but black.",
      color: "Warm tungsten-white in the beam against saturated backlight colour \u2014 magenta, deep amber \u2014 with the black of the room staying neutral.",
      camera: "Long lens from the front-of-house desk, braced on a rail, held at the performer's eye level.",
      lens: "135mm at f/2, the near eye sharp and the drum riser behind already soft, flaring into the glass when the beam crosses it.",
      composition: "Tight on one figure with a wide black margin around them, the beam entering from an upper corner, the rest of the stage cropped out.",
      texture: "Clean mid-tones with high-ISO noise living only in the black surround, and visible shafts drawn through the haze.",
      motion: "A 1/60 shutter leaves a short smear on the hand and the microphone while the face stays sharp.",
      technique: "Digital capture at high ISO, exposed for the beam and left dark everywhere else, with no shadow lifting afterwards.",
      background: "The rest of the stage and the whole room fall to pure black, broken only by two coloured backlights reading as bare points.",
      flaws: "A veiling flare where the beam clips the front element, clipped specular on sweat, and noise in the black surround.",
      subject: "A performer mid-phrase with eyes closed and head back, caught rather than posed, hands blurred.",
      mood: "One person, one light, nothing else in the room.",
      signature: "The hard iris edge of a single followspot beam cut straight into pure black."
    },
    positive: ["single followspot", "visible beam in haze", "black surround", "coloured backlight"],
    negative: ["front fill light", "lit audience", "daylight", "wide group shot"]
  },
  {
    slug: "cel-dusk",
    name: "Cel Animation Dusk",
    look: "fantasy",
    category: "Film",
    description: "Hand-painted cel over painted background: flat character colour with hard ink lines against airbrushed cloud and a graded sky.",
    age: 20,
    uses: 1420,
    favorites: 318,
    featured: true,
    facets: {
      lighting: "Light is painted, not cast: one warm direction set by a hard-edged shadow shape on each character plus a second flat shade tone, with no soft gradients on the figures at all.",
      contrast: "Two steps on the characters \u2014 base colour and shade \u2014 against a background painted with a full continuous range, so the figures read flatter than the world behind them.",
      color: "A limited gouache palette: warm coral and violet in the sky, cool teal as the shade tone, and character colours chosen as flat chips that appear nowhere in the background.",
      camera: "Rostrum camera above a stacked cel and background, locked off, panned only by sliding the artwork under it.",
      lens: "Fixed rostrum lens at a working aperture, everything on the table in focus, with painted depth-of-field blur in the background art instead of an optical one.",
      composition: "Wide establishing frame with the horizon low and a lot of sky, the character small on a painted ground plane, telephone wires or grass drawn across the foreground.",
      texture: "Flat acrylic paint on the cel with visible brush grain in the background gouache, plus the faint sheen and dust of the acetate itself.",
      motion: "Animated on twos, so movement steps rather than flows, with speed lines and one smeared drawing on the fastest frames.",
      technique: "Cels inked and painted by hand, laid over a gouache background and photographed on a rostrum onto 35mm, then telecined.",
      background: "A fully painted scene with airbrushed cloud gradients and deliberately soft far hills, keyed one step warmer than the characters.",
      flaws: "Cel shadow along the edge of the top layer, a dust speck locked to one frame, slight registration jitter between layers, and a visible line where two cel levels overlap.",
      subject: "A single figure standing still and looking off frame, hair and clothing drawn as a few large shapes rather than many small ones.",
      mood: "Late afternoon in a quiet town, nothing about to happen.",
      signature: "Flat two-tone figures with hard ink outlines standing in a fully graded gouache landscape."
    },
    positive: ["hand painted cel", "hard ink outline", "gouache painted background", "two tone character shading"],
    negative: ["photographic skin", "3D shading", "soft gradients on characters", "lens bokeh"]
  },
  {
    slug: "lace-light",
    name: "Lace Light",
    look: "seductive",
    category: "Portrait",
    description: "A hard lamp through lace and a half-closed shutter: a sharp pattern laid across skin, everything outside the pattern dark.",
    age: 14,
    uses: 870,
    favorites: 196,
    facets: {
      lighting: "One small hard lamp low and to the side, shot through a lace panel and past a half-closed shutter, so the pattern lands across the body with a sharp edge and nothing fills the rest.",
      contrast: "Deep: where the light falls skin is bright and textured, a centimetre away it drops to near black, with no middle ground between them.",
      color: "Warm tungsten on skin against a cool unlit surround, deep reds in the shadows, and no neutral white anywhere in frame.",
      camera: "35mm body handheld close and low, shot from the side rather than square on.",
      lens: "85mm at f/1.8 with focus on the nearest lit edge, the far shoulder and the room already gone soft.",
      composition: "Cropped tight and off-centre so the body enters and leaves the frame, with large unlit areas and no headroom.",
      texture: "Fine grain, with skin texture fully resolved inside the lit pattern and nothing resolved outside it.",
      motion: "A slight shift during a long handheld exposure softens one edge of the pattern while the rest stays crisp.",
      technique: "Tungsten-balanced colour negative pushed one stop, scanned warm and left uncorrected.",
      background: "A dark room reading only as tone, with one soft slash of the same pattern on the wall behind.",
      flaws: "Focus falling a touch behind the eye, a blown edge where the lamp catches skin directly, and grain clumping in the deep reds.",
      subject: "Lying or leaning away from the light with part of the face in shadow, the pattern crossing the shoulder and ribs.",
      mood: "Private, warm, not performing for anyone.",
      signature: "A hard lace pattern laid across skin with everything outside the pattern falling to black."
    },
    positive: ["hard lamp through lace", "patterned shadow on skin", "tungsten warmth", "deep unlit surround"],
    negative: ["soft even light", "bright background", "full figure framing", "cool colour"]
  },
  {
    slug: "wet-plate",
    name: "Wet Plate Collodion",
    look: "editorial",
    category: "Portrait",
    description: "A collodion tintype: blue-blind tones that darken the eyes, swirling outer edges, and pour marks running down one side.",
    age: 48,
    uses: 390,
    favorites: 92,
    staff: true,
    facets: {
      lighting: "One enormous north skylight overhead and slightly forward with a black cloth on the shadow side, so light arrives almost straight down and the eye sockets go dark.",
      contrast: "Long and strange: skin is bright and luminous, anything blue reads nearly black, and the deepest shadows are a silvery grey rather than true black.",
      color: "Monochrome with a cool silver-grey body and a warm brown-black in the densest areas, the whole plate reading faintly metallic.",
      camera: "Whole-plate wooden view camera on a heavy stand at seated eye height, focused on the ground glass under a cloth.",
      lens: "Brass petzval at f/3.5: the centre bitingly sharp, the outer third swirling into a spiral of soft, with noticeable field curvature.",
      composition: "Head and shoulders centred and still, the sitter braced against a head rest, cropped square by the plate itself.",
      texture: "Grainless but granular in another way \u2014 the collodion's own tooth, with varnish sheen and brushed metal showing under the thin shadows.",
      motion: "An eight-second exposure, so a blink or a breath softens the whole face and the hands are never usable.",
      technique: "Wet collodion poured, sensitised, exposed and developed inside fifteen minutes, fixed as a positive on blackened aluminium.",
      background: "A dark cloth close behind, reading as a mottled grey field with the pour marks continuing across it.",
      flaws: "Comet-shaped pour streaks down one edge, a bare patch where the collodion pulled away, dust fixed into the emulsion, a thumbprint at the plate corner.",
      subject: "The sitter holds absolutely still and unsmiling, hands in the lap, eyes going dark because the plate cannot see blue.",
      mood: "Patient, formal, aware of how long it takes.",
      signature: "Swirling petzval edges with chemical pour marks running down one side of a silver plate."
    },
    positive: ["wet plate collodion tintype", "brass petzval swirl", "blue blind tonality", "chemical pour streaks"],
    negative: ["colour", "fast shutter", "clean even emulsion", "modern lens sharpness"]
  },
  {
    slug: "peel-apart",
    name: "Peel Apart Instant",
    look: "dreamy",
    category: "Portrait",
    description: "Peel-apart instant film: soft pastel colour, a cream-white border that is never straight, and chemistry creeping in from a corner.",
    age: 25,
    uses: 1090,
    favorites: 248,
    facets: {
      lighting: "A single window to one side with a hand-held white card for fill, so the key is soft and directional and the shadow side stays pale rather than dark.",
      contrast: "Low and compressed: blacks sit at a warm charcoal and highlights roll off into cream long before reaching white.",
      color: "Pastel, slightly green-cyan in the shadows and pink-warm on skin, with a faint milky veil over the whole frame.",
      camera: "A press camera fitted with an instant back, held at chest height a step back, shot one sheet at a time.",
      lens: "127mm at f/5.6 with a soft-shouldered rendering, focus on the eyes and the shoulders already going.",
      composition: "Head and shoulders a little off-centre inside the film's own rectangle, border left in, the image sitting slightly offset within it.",
      texture: "Very fine grain, a slightly soft overall rendering, and a visible emulsion mottle through the flat tones.",
      motion: "Nothing fast: a slight sway over a tenth of a second leaves the hair softer than the eyes.",
      technique: "Peel-apart instant pack film exposed and developed by pulling it through rollers, then scanned with the border intact.",
      background: "A plain interior wall going softly out of focus with no detail kept, falling pale rather than dark.",
      flaws: "Roller streaks running down the frame, chemistry bleeding in from one corner, an uneven cream border, a fingerprint where it was peeled.",
      subject: "Sitting still and looking slightly past the lens, one sitting per sheet so the pose stays unrehearsed.",
      mood: "Gentle, one of a kind, handed over still damp.",
      signature: "Milky pastel tone inside an uneven cream border with chemistry creeping in from one corner."
    },
    positive: ["peel apart instant film", "uneven cream border", "pastel milky colour", "roller streaks"],
    negative: ["deep saturated colour", "crisp digital detail", "borderless crop", "hard contrast"]
  },
  {
    slug: "grindhouse-print",
    name: "Grindhouse Print",
    look: "horror",
    category: "Film",
    description: "A 16mm release print that has been round the circuit: vertical scratches, cue dots, a red dye shift and splices that jump.",
    age: 33,
    uses: 720,
    favorites: 158,
    facets: {
      lighting: "A single hard practical in frame \u2014 a bare bulb or a car headlamp \u2014 doing all the work, with a weak hidden eye-light and black everywhere else.",
      contrast: "Crushed at both ends by generations of printing: shadows go solid, highlights burn out with a halo, and the middle sits thin and grey.",
      color: "Faded dye layers leaving a red-pink cast across everything, greens turned brown, and no clean white left anywhere.",
      camera: "16mm camera handheld or on a wobbly tripod, framed loosely and often a little off level.",
      lens: "Fast zoom at its widest, soft wide open, flaring whenever the practical enters frame and breathing audibly when racked.",
      composition: "Loose and badly centred, headroom wrong, the important thing sometimes half out of frame.",
      texture: "Coarse 16mm grain multiplied by duplication, with dirt, hair and emulsion scratches riding on top of it.",
      motion: "Gate weave drifts the whole frame side to side, and a splice causes a hard vertical jump every few hundred frames.",
      technique: "16mm negative blown up and printed several generations down, then projected and telecined off a worn release print.",
      background: "Falls into dirty black a few feet behind, with the practical's halo the only thing drawing the space.",
      flaws: "Vertical emulsion scratches running the height of the frame, cue dots top right, missing frames at a splice, a brown reel-change burn.",
      subject: "People lit from one side by whatever is in the room, often moving away from the camera, faces half lost.",
      mood: "Grubby, cheap, genuinely unpleasant.",
      signature: "Vertical scratches and cue dots over a red-shifted, gate-weaving frame."
    },
    positive: ["worn 16mm release print", "vertical emulsion scratches", "cue dots and splices", "faded red dye shift"],
    negative: ["clean digital capture", "stabilised frame", "accurate colour", "soft studio lighting"]
  },
  {
    slug: "flatbed-scanograph",
    name: "Flatbed Scanograph",
    look: "experimental",
    category: "Experimental",
    description: "Made on a flatbed scanner: whatever touches the glass is razor sharp, anything a centimetre off it dissolves into black.",
    age: 5,
    uses: 520,
    favorites: 124,
    facets: {
      lighting: "The scanner's own moving fluorescent bar is the only source, travelling across the subject from one side, so light arrives as a line rather than from a point.",
      contrast: "Extreme by distance rather than by direction: the contact plane is bright and fully detailed, and tone falls to pure black within about two centimetres of the glass.",
      color: "Cold and slightly green from the lamp, with a magenta fringe along one side of every high-contrast edge from the sensor's three offset rows.",
      camera: "A consumer flatbed scanner with the lid left off, the subject pressed face down onto the platen.",
      lens: "No lens in the usual sense: a fixed contact-plane focus a millimetre above the glass, everything above it out of focus immediately, and no perspective at all.",
      composition: "Flattened and frontal, the subject filling the platen, cropped by the scan area, the whole frame living on one plane.",
      texture: "Absurdly sharp at the contact plane \u2014 pores, dust and fingerprints all resolved \u2014 with nothing but noise everywhere else.",
      motion: "Any movement during the eighteen-second pass shears the subject sideways and repeats it as a smeared band.",
      technique: "A 600 dpi flatbed scan of a physical subject, saved straight out of the scanner software with no correction.",
      background: "Pure black: the open room above the glass returns nothing at all to the sensor.",
      flaws: "Glass dust and fingerprints scanned as sharply as the subject, a banding line where the lamp stuttered, colour fringing along the scan direction, and flattened skin where it pressed the platen.",
      subject: "A face, hands or objects pressed flat to the glass, squashed where they touch and dissolving where they lift away.",
      mood: "Clinical and slightly awful.",
      signature: "A razor-sharp contact plane falling to absolute black two centimetres above the glass."
    },
    positive: ["flatbed scanner capture", "contact plane sharpness", "pure black falloff", "scan line banding"],
    negative: ["camera perspective", "ambient background", "soft focus", "even depth of field"]
  },
  {
    slug: "stadium-strobe",
    name: "Stadium Strobe",
    look: "flash",
    category: "Photography",
    description: "Arena strobes at a short flash duration: sweat frozen in mid-air, the floor lit hard, and the crowd two stops down behind.",
    age: 18,
    uses: 1180,
    favorites: 230,
    facets: {
      lighting: "Four strobe heads hung in the roof firing together at a 1/2000 duration, cross-lighting the floor from above, with the house lights contributing nothing to the exposure.",
      contrast: "Hard: the floor and the players are brightly lit while the stands fall two stops into a dark mass, with specular hits on sweat clipping.",
      color: "Clean neutral white on skin with the floor's own colour saturated beneath it, and the crowd behind going blue-black.",
      camera: "Digital body on a monopod at floor level from the baseline, firing the roof strobes by radio trigger.",
      lens: "400mm at f/4, compressing the action, focus tracking the lead figure with the next player behind already soft.",
      composition: "Tight on the action with the subject filling the upper frame, cropped at the knees, the crowd an unreadable band behind.",
      texture: "Clean and razor sharp at base ISO, every droplet and jersey thread resolved, with no grain at all.",
      motion: "Nothing is smeared: the short flash duration stops sweat mid-flight and a spinning ball dead, so there is no blur anywhere to say it was fast.",
      technique: "Remote-triggered arena strobes with the camera at base ISO and the shutter near sync speed to kill the ambient.",
      background: "The stands drop to a dark field of out-of-focus faces, any bright signage reading as a soft shape rather than as text.",
      flaws: "Clipped specular highlights on wet skin, a faint second-curtain ghost, and a mote of dust lit by the strobe.",
      subject: "Athletes caught mid-air or mid-contact, faces strained, nobody aware of the camera.",
      mood: "The decisive second, held still.",
      signature: "Droplets of sweat frozen hard in mid-air with the crowd two stops down behind them."
    },
    positive: ["arena strobes at short duration", "frozen sweat droplets", "400mm compression", "darkened crowd"],
    negative: ["motion blur", "available light only", "wide establishing shot", "high ISO noise"]
  },
  {
    slug: "gel-split-studio",
    name: "Gel Split Studio",
    look: "beauty",
    category: "Portrait",
    description: "Two gelled heads from opposite sides on a white cove: one cheek orange, the other green, and a clean seam down the nose.",
    age: 12,
    uses: 1250,
    favorites: 262,
    facets: {
      lighting: "Two gridded strip boxes at ninety degrees to each other, one through a deep orange gel and one through a green, with a white cove behind catching both so the background reads as a blend rather than either colour.",
      contrast: "Even on each side and hard at the meeting line: both halves are properly exposed, and the only dark value is the thin seam where neither beam reaches.",
      color: "Two saturated complementary gels on skin with nothing neutral left on the face, and the background sitting as a soft blend where the two spills overlap on white.",
      camera: "Digital body on a stand at exactly eye height, dead square to a seated subject.",
      lens: "100mm at f/8, flat field, the whole face sharp from ear to ear with no distortion.",
      composition: "Dead-centre and symmetrical, cropped just below the collarbone, even margins all round, the colour seam running vertically through the frame.",
      texture: "Clean and fully resolved: skin texture, lip edges and individual lashes sharp, nothing smoothed.",
      motion: "Nothing moves; the pose is held and the strobes freeze whatever is left of it.",
      technique: "Studio strobe with physical colour gels on the heads, captured raw and colour-managed, never hued in afterwards.",
      background: "A white cove a metre and a half back lit only by gel spill, running from orange at one edge through neutral to green at the other.",
      flaws: "A hard-edged colour seam where the two beams meet, a green reflection in the whites of one eye, and gel fringing on stray hair.",
      subject: "Seated square on, chin level, eyes straight down the lens, hair pulled back so the face carries both colours cleanly.",
      mood: "Graphic, deliberate, slightly confrontational.",
      signature: "A clean vertical seam down the nose with orange on one cheek and green on the other."
    },
    positive: ["two gelled strip boxes", "complementary gel split", "white cove spill blend", "symmetrical centred crop"],
    negative: ["neutral white light", "colour added in post", "environmental background", "soft focus"]
  },
  {
    slug: "flat-lay-grid",
    name: "Flat Lay Grid",
    look: "campaign",
    category: "Fashion",
    description: "Shot straight down onto seamless: garments laid flat and squared to the frame, one soft shadow per edge, nothing overlapping.",
    age: 36,
    uses: 450,
    favorites: 82,
    facets: {
      lighting: "One very large soft box directly overhead and slightly to one side, with a white card opposite, giving a short soft shadow on the same side of every object and none on the other.",
      contrast: "Low and controlled: the whole surface sits in the upper mid-tones, with the soft edge shadows as the only dark values in frame.",
      color: "Accurate to a grey card, the product colours carrying the frame, the surface a single off-white, and nothing graded on top.",
      camera: "Digital body on a horizontal arm looking straight down, levelled with a bubble so the sensor sits parallel to the table.",
      lens: "50mm at f/11 from high enough that the garments at the frame edges do not lean, flat field and sharp corner to corner.",
      composition: "An overhead grid with objects squared to the frame on an even rhythm, consistent gaps, generous margin all round, nothing cropped and nothing touching.",
      texture: "Full detail: fabric weave, knit stitch, zip teeth and label print all resolved at the same crispness right across the frame.",
      motion: "Absolutely still; each piece is pinned and steamed before the frame is taken.",
      technique: "Tethered studio strobe capture straight down onto seamless paper, items pinned flat, composited only to remove the pins.",
      background: "A single sheet of seamless paper filling the frame, lit evenly so it reads as one flat value with no gradient.",
      flaws: "A faint pin shadow left in one corner, a stray thread on the paper, and a shallow crease where a sleeve was folded in the box.",
      subject: "Garments and accessories arranged flat and symmetrical, sleeves straightened, never worn and never a person in frame.",
      mood: "Orderly, plain, easy to read.",
      signature: "A squared overhead grid of flat garments with one short soft shadow on the same side of every piece."
    },
    positive: ["overhead flat lay", "large overhead soft box", "seamless paper surface", "squared even grid"],
    negative: ["angled perspective", "worn on a model", "hard shadows", "coloured grade"]
  }
];
var LAUNCH = Date.parse("2026-12-15T12:00:00Z");
var cache = null;
function seedStyleprints() {
  if (cache) return cache;
  cache = [...SEEDS, ...PRODUCTION_SEEDS].map((s) => {
    const { spec } = cleanSpec({ facets: s.facets, positive: s.positive, negative: s.negative });
    const at = new Date(LAUNCH - s.age * 864e5).toISOString();
    return {
      id: `${SEED_PREFIX}${s.slug}`,
      ownerId: null,
      creator: "Styleprint",
      name: s.name,
      description: s.description,
      category: s.category,
      spec,
      version: 1,
      history: [],
      visibility: "public",
      origin: "seed",
      parents: [],
      previews: [],
      examples: GALLERY[s.slug] ?? [],
      uses: s.uses,
      favorites: s.favorites,
      look: s.look ?? DEFAULT_LOOK[s.category],
      ...s.featured ? { featured: true } : {},
      ...s.staff ? { staffPick: true } : {},
      createdAt: at,
      updatedAt: at
    };
  });
  return cache;
}

// tools/styleprint-gallery/subjects.ts
var HERO = {
  Photography: "a person walking alone along a wet city street at night, seen from across the road",
  Portrait: "a close portrait of one person looking just past the camera, head and shoulders",
  Fashion: "one model standing full length against a plain wall, weight on one hip",
  Music: "a singer at a microphone on a small stage, caught mid-phrase",
  Film: "a person sitting alone in a parked car, seen through the windscreen",
  Experimental: "a single wooden chair in the middle of an empty room",
  Social: "one person caught mid-laugh on a pavement outside a restaurant at night",
  Poster: "one person standing in a doorway, facing the camera, a city behind them",
  Advertising: "one person holding still beside an everyday object, as if it were the most precious thing in the world",
  Family: "a mother, a father and two children standing close together, facing the camera",
  Retro: "two friends laughing together on a sofa at a house party"
};
var ALSO = [
  "two people talking on a doorstep, one half-turned away",
  "a person getting out of a car, one foot already on the kerb"
];
function subjectsFor(category) {
  return [HERO[category], ...ALSO];
}

// tools/styleprint-gallery/render.ts
var DRAWER = process.env.WANGP_IMAGE_URL || "http://127.0.0.1:3391";
var ROOT = path.resolve(import.meta.dirname, "../..");
var OUT = path.join(ROOT, "public", "styleprint");
var MANIFEST = path.join(ROOT, "docs", "styleprint-gallery.json");
var SIZES = [
  { w: 1024, h: 1280, out: 1024, q: 80 },
  { w: 896, h: 1120, out: 768, q: 76 },
  { w: 896, h: 1120, out: 768, q: 76 }
];
function seedFor(slug, i) {
  return parseInt(createHash("sha1").update(`${slug}#${i}`).digest("hex").slice(0, 7), 16) % 2e6;
}
async function draw(prompt, negative, w, h, seed) {
  const res = await fetch(`${DRAWER}/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt, negative, width: w, height: h, steps: 4, seed }),
    signal: AbortSignal.timeout(10 * 6e4)
  });
  const body = await res.json();
  if (!res.ok || !body.ok || !body.image) throw new Error(body.error || `drawer said ${res.status}`);
  return body.image;
}
async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const onlyArg = args.find((a) => a.startsWith("--only="));
  const shotsArg = args.find((a) => a.startsWith("--shots="));
  const SHOTS = shotsArg ? Math.max(1, Math.min(3, Number(shotsArg.slice(8)) || 3)) : 3;
  const only = onlyArg ? new Set(onlyArg.slice(7).split(",").map((s) => s.trim())) : null;
  await fs.mkdir(OUT, { recursive: true });
  const model = MODELS.find((m) => m.id === "flux2-klein");
  if (!model) throw new Error("flux2-klein is not in models.ts");
  const health = await fetch(`${DRAWER}/health`).then((r) => r.json()).catch(() => null);
  if (!health?.ok || !health.hasWanGP) {
    console.error("The PC drawer is not up at " + DRAWER + ". Start WanGP in Pinokio first \u2014 nothing here falls back to a paid model.");
    process.exit(2);
  }
  let manifest = {};
  try {
    manifest = JSON.parse(await fs.readFile(MANIFEST, "utf8"));
  } catch {
  }
  const styles = seedStyleprints().filter((s) => !only || only.has(s.id.slice(SEED_PREFIX.length)));
  console.log(`${styles.length} styles, ${SHOTS} picture(s) each, on ${model.name}.`);
  const started = Date.now();
  let drawn = 0;
  for (const style of styles) {
    const slug = style.id.slice(SEED_PREFIX.length);
    const subjects = subjectsFor(style.category);
    const own = productionSubject(slug);
    if (own) subjects[0] = own;
    const shots = manifest[slug] ?? [];
    for (let i = 0; i < SHOTS; i += 1) {
      const file = path.join(OUT, `${slug}-${i + 1}.webp`);
      const rel = `/styleprint/${slug}-${i + 1}.webp`;
      if (!force && shots[i]?.src === rel) {
        try {
          await fs.access(file);
          continue;
        } catch {
        }
      }
      const { prompt, negative } = render({ spec: style.spec, prompt: subjects[i], model });
      const size = SIZES[i];
      const t0 = Date.now();
      let dataUrl = "";
      for (const attempt of [0, 1]) {
        try {
          dataUrl = await draw(prompt, negative, size.w, size.h, seedFor(slug, i) + attempt * 7919);
          if (/^data:image\//i.test(dataUrl)) break;
          dataUrl = "";
        } catch (err) {
          console.error(`  ! ${slug}-${i + 1}${attempt ? " (second try)" : ""}: ${err.message}`);
          dataUrl = "";
        }
      }
      if (!dataUrl) continue;
      const buf = Buffer.from(dataUrl.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, ""), "base64");
      let made;
      let dominant;
      try {
        made = await sharp(buf).rotate().resize({ width: size.out, height: Math.round(size.out * size.h / size.w), fit: "inside", withoutEnlargement: true }).webp({ quality: size.q }).toBuffer({ resolveWithObject: true });
        dominant = (await sharp(made.data).stats()).dominant;
      } catch (err) {
        console.error(`  ! ${slug}-${i + 1}: not a picture (${err.message.slice(0, 60)})`);
        continue;
      }
      await fs.writeFile(file, made.data);
      shots[i] = {
        subject: subjects[i],
        src: rel,
        tint: `rgb(${dominant.r} ${dominant.g} ${dominant.b})`,
        width: made.info.width,
        height: made.info.height,
        model: model.id
      };
      drawn += 1;
      console.log(`  ${slug}-${i + 1}  ${Math.round((Date.now() - t0) / 1e3)}s  ${Math.round(made.data.length / 1024)}KB`);
    }
    manifest[slug] = shots;
    await fs.writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}
`);
  }
  const mins = Math.round((Date.now() - started) / 6e4);
  console.log(`
${drawn} pictures drawn in ${mins} min. Manifest: ${path.relative(ROOT, MANIFEST)}`);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
