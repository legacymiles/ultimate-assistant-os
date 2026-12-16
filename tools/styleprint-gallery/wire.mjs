// tools/styleprint-gallery/wire.ts
import fs from "node:fs/promises";
import path from "node:path";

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
  const out2 = [];
  for (const item of v) {
    const t = text(item, MAX_PHRASE).replace(/^[-•*\s]+/, "");
    if (t && !out2.some((o) => o.toLowerCase() === t.toLowerCase())) out2.push(t);
    if (out2.length >= max) break;
  }
  return out2;
}
var SUBJECT_PATTERNS = [
  { re: /\b(?:wearing|dressed in|in a|in an)\s+[a-z-]*\s*(?:dress|suit|gown|jacket|hoodie|t-?shirt|coat|uniform|jersey|bikini|lingerie)\b/gi, why: "wardrobe" },
  { re: /\b(?:at|on|in)\s+the\s+(?:red carpet|premiere|afterparty|wedding|concert|stadium|beach|airport|gala|awards?)\b/gi, why: "a particular place" },
  { re: new RegExp("\\b(?:a|the)\\s+(?:man|woman|girl|boy|child|model|singer|rapper|actor|actress|celebrity)\\s+(?:called|named)\\s+\\p{Lu}[\\p{L}'-]*", "gu"), why: "a named person" },
  { re: /\b(?:holding|carrying|riding|driving)\s+(?:a|an|the)\s+[a-z-]+/gi, why: "a particular prop" }
];
function scrubSubject(value) {
  let out2 = value;
  const removed = [];
  for (const { re } of SUBJECT_PATTERNS) {
    out2 = out2.replace(new RegExp(re.source, re.flags), (m) => {
      removed.push(m.trim());
      return "";
    });
  }
  out2 = out2.replace(/\s*,\s*(?=[,.;])/g, "").replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1").replace(/^[\s,;.]+/, "").replace(/[\s,;]+$/, "").trim();
  return { text: out2, removed };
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
      examples: [],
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

// tools/styleprint-gallery/wire.ts
var ROOT = path.resolve(import.meta.dirname, "../..");
var manifest = JSON.parse(await fs.readFile(path.join(ROOT, "docs/styleprint-gallery.json"), "utf8"));
var byCategory = new Map(seedStyleprints().map((s) => [s.id.slice(SEED_PREFIX.length), s.category]));
var slugs = Object.keys(manifest).sort();
var pictures = 0;
var body = slugs.map((slug) => {
  const category = byCategory.get(slug);
  const subjects = category ? subjectsFor(category) : ["", "", ""];
  const shots = (manifest[slug] ?? []).filter(Boolean);
  pictures += shots.length;
  const lines = shots.map((s, i) => `    { subject: ${JSON.stringify(s.subject || subjects[i] || "")}, src: ${JSON.stringify(s.src)}, tint: ${JSON.stringify(s.tint)}, width: ${s.width}, height: ${s.height}, model: ${JSON.stringify(s.model)} },`).join("\n");
  return `  ${JSON.stringify(slug)}: [
${lines}
  ],`;
}).join("\n");
var out = `// ---------------------------------------------------------------------------
// The starter set's pictures \u2014 GENERATED, do not edit by hand.
//
// Every one was drawn free on the owner's own card by WanGP (Flux 2 Klein),
// from the style's own spec through the app's own render(), by
// tools/styleprint-gallery/render.ts. Re-run that, then rebuild this with
// tools/styleprint-gallery/wire.ts, to replace them.
//
// They are examples the app generated, not photographs of anything real, and
// every screen that shows one says so.
// ---------------------------------------------------------------------------

import type { StyleprintPreview } from "./types";

export const GALLERY: Record<string, StyleprintPreview[]> = {
${body}
};
`;
await fs.writeFile(path.join(ROOT, "src/lib/image-studio/styleprint/gallery.ts"), out);
console.log(`wired ${slugs.length} styles, ${pictures} pictures`);
