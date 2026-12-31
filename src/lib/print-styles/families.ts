// What every style of one kind shares. Written once here so a style in ./sets
// only carries what makes it itself.
import type { FamilyId } from "./types";

export interface Family {
  // Styleprint's side: the camera.
  camera: string;
  lens: string;
  motion: string;
  contrast: string;
  flaws: string;
  look: string;
  // DTF Studio's side: the press.
  medium: string;
  shading: string;
  linework: string;
  depth: string;
  detail: string;
  print: string;
}

export const FAMILIES: Record<FamilyId, Family> = {
  toy: {
    camera: "Product camera on a tripod at the object's eye level.", lens: "100mm macro, stopped down, the whole object sharp.", motion: "Perfectly still.",
    contrast: "Medium, clean whites, soft shadow under the object.", flaws: "One tiny manufacturing mark so it reads as a real object.", look: "gallery",
    medium: "Photoreal product render of a real physical object", shading: "Real studio light falloff on solid material", linework: "No outlines; edges are the object's own edges",
    depth: "Solid three-dimensional object with a contact shadow kept inside the design", detail: "High on the hero object, nothing around it", print: "Clean cut edge all round the object; small printed details at least 1 mm.",
  },
  ad: {
    camera: "Large-format commercial camera, slightly below the product.", lens: "80mm, deep focus on the product, gentle falloff behind.", motion: "Liquids and fabric frozen sharp.",
    contrast: "High, with controlled highlights.", flaws: "None on the product; one real water bead or crease.", look: "campaign",
    medium: "High-end advertising photograph", shading: "Sculpted photographic light, smooth real gradients", linework: "No outlines; photographic edges",
    depth: "Hero in front, atmosphere behind falling away into the shirt", detail: "Very high on the product, calm everywhere else", print: "Photographic colour; keep the darkest areas on dark shirts as open fabric.",
  },
  game: {
    camera: "Virtual camera at chest height, slightly low.", lens: "35mm equivalent with mild perspective drama.", motion: "Drifting particles, cloth caught mid-swing.",
    contrast: "High, with glowing accents.", flaws: "Faint scanline or paint-stroke texture at the edges.", look: "epic",
    medium: "Current-generation game key art, photoreal with painted finish", shading: "Cinematic real-time light with coloured rims", linework: "Crisp graphic interface shapes, no outline on the figure",
    depth: "Foreground hero, mid-ground graphics, distant world", detail: "High on the figure, simple in the graphics", print: "Interface lines at least 0.7 mm; glows kept short.",
  },
  surreal: {
    camera: "Medium-format camera, level and calm.", lens: "50mm, natural perspective so the impossible looks true.", motion: "Still, with slow drift in cloth and cloud.",
    contrast: "Soft to medium, open shadows.", flaws: "Fine film grain and one ordinary imperfection that sells the trick.", look: "dreamy",
    medium: "Seamless photographic composite", shading: "One consistent light source across every element", linework: "No outlines; natural photographic edges",
    depth: "Deep space with matched haze between layers", detail: "High and believable", print: "Soft gradients stay wide and smooth; edges dissolve gradually.",
  },
  craft: {
    camera: "Copy-stand camera pointing straight down or straight on.", lens: "Flat-field macro, no distortion.", motion: "None.",
    contrast: "Medium, honest to the material.", flaws: "Small handmade irregularities, slight wear at corners.", look: "gallery",
    medium: "A real crafted object or printed piece", shading: "The material's own relief, thread, line or glass", linework: "Fine but confident lines, consistent weight",
    depth: "Low relief", detail: "Intricate, with clear large shapes underneath", print: "Lines at least 0.4 mm; crisp outer edge so it presses cleanly.",
  },
  cinema: {
    camera: "Cinema camera at chest height, slightly low.", lens: "40mm anamorphic, faces critically sharp.", motion: "Debris, rain and cloth frozen mid-air.",
    contrast: "High, faces always readable.", flaws: "Light film grain, natural skin, a small flare from the back light.", look: "cinematic",
    medium: "Photorealistic film key art built from real photographs", shading: "True photographic light and shadow on skin and cloth", linework: "No outlines and no drawn edges",
    depth: "Leads in front, setting in softer focus, atmosphere fading outward", detail: "Very high on faces, looser toward the edges", print: "Full photographic colour with a white underbase; outer edge fades out, no hard box.",
  },
  portrait: {
    camera: "Medium-format portrait camera at eye level.", lens: "85mm, eyes critically sharp.", motion: "Still.",
    contrast: "Medium to high with clean shadow detail.", flaws: "Real skin texture, a few loose hairs.", look: "editorial",
    medium: "Photorealistic portrait photography", shading: "Natural photographic modelling of the face", linework: "No outlines; individual hairs at the edge",
    depth: "Face forward, everything else quieter", detail: "Highest at the eyes", print: "Skin tones need the white underbase; hair edges stay fine but not wispy.",
  },
  street: {
    camera: "Flat, straight-on graphic view.", lens: "None: no perspective beyond the motif's own.", motion: "None, or graphic speed lines.",
    contrast: "Very high.", flaws: "Ink wear, slight mis-registration, print grain inside the shapes.", look: "underground",
    medium: "Premium streetwear print, illustration and photo collage", shading: "Hard halftone or engraved shading", linework: "Confident varied line weight, at least 0.5 mm",
    depth: "Stacked flat layers", detail: "Dense in the motif, open around it", print: "Heavy blacks become open fabric on a black shirt; distress stays inside shapes.",
  },
  humor: {
    camera: "Straight-on camera at eye level, deadpan.", lens: "50mm, everything important sharp.", motion: "One small thing mid-air at most.",
    contrast: "Medium and clear so the joke reads instantly.", flaws: "One small awkward detail that makes it feel real.", look: "paparazzi",
    medium: "Realistic picture with a comic idea, finished like a real production", shading: "Clean and simple, faces fully readable", linework: "Bold where graphic, none where photographic",
    depth: "Subject forward, joke detail second", detail: "Only what the joke needs", print: "Expression and punchline must read from three metres.",
  },
  emblem: {
    camera: "Flat front view.", lens: "None: orthographic.", motion: "None.",
    contrast: "Very high, readable as one ink.", flaws: "None, or light even wear.", look: "gallery",
    medium: "Original emblem artwork in clean vector shapes", shading: "Engraved lines or two to three flat tones", linework: "Even, closed, at least 0.5 mm",
    depth: "Flat with light relief", detail: "Medium, still clear at pocket size", print: "Closed shapes and solid inks; works at 9 cm on a left chest.",
  },
  fantasy: {
    camera: "Low hero camera, monumental scale.", lens: "35mm with deep focus.", motion: "Cloth, embers and cloud moving slowly.",
    contrast: "High, glowing highlights against deep darks.", flaws: "Weathering, dust and fine painterly grain.", look: "epic",
    medium: "Photoreal fantasy key art with painted atmosphere", shading: "Dramatic directional light with volume", linework: "No outlines; crisp silhouettes",
    depth: "Huge scale from near figure to far horizon", detail: "Ornate on the figure, soft in the distance", print: "Glows stay within the art; the outer edge fades gradually into the shirt.",
  },
  sports: {
    camera: "Pro sports camera, low and close.", lens: "200mm for action, 85mm for the portrait.", motion: "Peak action frozen, sweat and dust sharp.",
    contrast: "Punchy, deep blacks, natural skin.", flaws: "Real sweat, scuffs and fabric strain.", look: "epic",
    medium: "Photorealistic sports photography with promo graphics", shading: "Hard strobes with coloured rims", linework: "Clean condensed graphics, no outline on the athlete",
    depth: "Portrait large behind, action figures in front, smoke fading out", detail: "High on faces and hands", print: "Two spot-bright accent colours; smoke fades out before the print edge.",
  },
};
