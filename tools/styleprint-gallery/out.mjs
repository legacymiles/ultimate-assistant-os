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
    references: false,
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
  { re: new RegExp("\\b(?:a|the)\\s+(?:man|woman|girl|boy|child|model|singer|rapper|actor|actress|celebrity)\\s+(?:called|named)\\s+\\p{Lu}[\\p{L}'-]*", "gu"), why: "a named person" },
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
  return { spec, scrubbed: [...new Set(scrubbed)] };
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
  for (const s of [...styleSentences(spec), ...spec.positive]) {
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
  cache = SEEDS.map((s) => {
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
      look: s.look,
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
  Experimental: "a single wooden chair in the middle of an empty room"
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
  console.log(`${styles.length} styles, 3 pictures each, on ${model.name}.`);
  const started = Date.now();
  let drawn = 0;
  for (const style of styles) {
    const slug = style.id.slice(SEED_PREFIX.length);
    const subjects = subjectsFor(style.category);
    const shots = manifest[slug] ?? [];
    for (let i = 0; i < 3; i += 1) {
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
