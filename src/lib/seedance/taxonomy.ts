// ---------------------------------------------------------------------------
// The three vocabularies of a music video, kept apart on purpose.
//
// "Style" used to mean everything at once — what the picture looks like, how it
// is cut, what is in it — and a word that means everything can be set to
// nothing in particular. So there are three separate lists here and nothing
// may appear in two of them:
//
//   RENDERING STYLE   what the image IS. Photoreal, anime, claymation… It is a
//                     property of the generated footage and travels in the
//                     generation prompt. Never an edit.
//   TECHNIQUE         how the footage is cut and finished (fx/catalog.ts holds
//                     every one, by category). A property of the edit.
//   COMPOSITION       what the film CONTAINS at a given moment — performance,
//                     B-roll, story, choreography… A property of a shot.
//
// A director preset (presets/) chooses from all three, but it configures them
// side by side; it never merges them into one field.
// ---------------------------------------------------------------------------

export type RenderingStyleId =
  | "photoreal"
  | "cinematic-realism"
  | "3d-animation"
  | "stylized-3d"
  | "anime"
  | "cartoon"
  | "stick-figure"
  | "claymation"
  | "comic-book"
  | "hand-drawn"
  | "stop-motion"
  | "pixel-art"
  | "surreal-illustration"
  | "living-painting"
  | "paper-collage"
  | "ink-wash";

export interface RenderingStyle {
  id: RenderingStyleId;
  name: string;
  /** What the generator is told. Physical and visual, never an edit instruction. */
  prompt: string;
}

export const RENDERING_STYLES: RenderingStyle[] = [
  { id: "photoreal", name: "Photorealistic", prompt: "photorealistic live-action footage, real skin texture, real optics, natural motion" },
  { id: "cinematic-realism", name: "Cinematic realism", prompt: "live action shot on a cinema camera, shallow depth of field, motivated practical lighting, film-like highlight roll-off" },
  { id: "3d-animation", name: "3D animation", prompt: "feature-film 3D animation, global illumination, soft subsurface skin, polished CG materials" },
  { id: "stylized-3d", name: "Stylized 3D", prompt: "stylized 3D render with exaggerated proportions, toon-shaded edges, saturated graphic materials" },
  { id: "anime", name: "Anime", prompt: "2D anime, clean cel shading, crisp line art, painted backgrounds, expressive key-frame animation" },
  { id: "cartoon", name: "Cartoon", prompt: "2D cartoon animation, bold outlines, flat colour fills, squash-and-stretch motion" },
  { id: "stick-figure", name: "Stick figure", prompt: "hand-drawn stick-figure animation on plain paper, wobbly black ink lines, minimal detail" },
  { id: "claymation", name: "Claymation", prompt: "claymation stop-motion, visible fingerprints in plasticine, miniature practical sets, slight frame-to-frame jitter" },
  { id: "comic-book", name: "Comic book", prompt: "comic-book illustration in motion, heavy ink outlines, halftone shading, bold primary colours" },
  { id: "hand-drawn", name: "Hand-drawn", prompt: "hand-drawn animation, pencil and watercolour texture, visible paper grain, imperfect lines" },
  { id: "stop-motion", name: "Stop motion", prompt: "stop-motion animation of real miniature objects, choppy 12 fps cadence, tactile materials" },
  { id: "pixel-art", name: "Pixel art", prompt: "pixel-art animation, limited palette, crisp square pixels, sprite-like motion" },
  { id: "surreal-illustration", name: "Surreal illustration", prompt: "surreal painterly illustration in motion, dreamlike impossible architecture, soft airbrushed gradients" },
  { id: "living-painting", name: "Living painting", prompt: "a moving post-impressionist oil painting, thick impasto brushstrokes, swirling skies, bold complementary colours, every stroke visible and flowing" },
  { id: "paper-collage", name: "Paper collage", prompt: "cut-paper collage animation, magazine cut-outs and torn coloured card, visible paper edges and soft tabletop shadows" },
  { id: "ink-wash", name: "Ink wash", prompt: "East Asian ink-wash painting in motion, black sumi ink on rice paper, soft washes of grey, generous empty space" },
];

export type CompositionId =
  | "performance"
  | "b-roll"
  | "narrative"
  | "choreography"
  | "lifestyle"
  | "luxury"
  | "concert"
  | "abstract"
  | "surreal"
  | "action"
  | "environment";

export interface Composition {
  id: CompositionId;
  name: string;
  /** True when the artist must be on camera and recognisable. */
  artist: boolean;
  /** How a shot of this kind is directed, for the generator. */
  direction: string;
}

export const COMPOSITIONS: Composition[] = [
  { id: "performance", name: "Artist performance", artist: true, direction: "the artist performs to camera, face and mouth clearly visible, framed as the subject" },
  { id: "b-roll", name: "Cinematic B-roll", artist: false, direction: "a cinematic insert or cutaway that carries the mood: texture, detail, place" },
  { id: "narrative", name: "Narrative story", artist: false, direction: "a story beat: a character does something that moves the narrative forward" },
  { id: "choreography", name: "Dance & choreography", artist: false, direction: "dancers in a rehearsed routine, full bodies in frame, movement on the beat" },
  { id: "lifestyle", name: "Lifestyle", artist: false, direction: "candid lived-in moments of the people in the song's world" },
  { id: "luxury", name: "Luxury environment", artist: false, direction: "a high-end space shot with restraint: materials, scale, light — never a pile of status objects" },
  { id: "concert", name: "Concert", artist: true, direction: "a live-show moment: stage light, crowd energy, the artist mid-performance" },
  { id: "abstract", name: "Abstract visuals", artist: false, direction: "non-figurative light, shape and texture that answers the music" },
  { id: "surreal", name: "Surreal environment", artist: false, direction: "an impossible place that obeys its own consistent rules" },
  { id: "action", name: "Action sequence", artist: false, direction: "physical action with clear geography and a beginning, middle and end inside the shot" },
  { id: "environment", name: "Environment & location", artist: false, direction: "an establishing view of the place, scale and weather" },
];

/** The ten technique categories. The catalog files every technique under one. */
export type TechniqueCategory =
  | "editing"
  | "sync"
  | "transition"
  | "vfx"
  | "overlay"
  | "grade"
  | "camera"
  | "motion"
  | "typography"
  | "montage";

export const TECHNIQUE_CATEGORIES: { id: TechniqueCategory; name: string }[] = [
  { id: "editing", name: "Editing techniques" },
  { id: "sync", name: "Music synchronization" },
  { id: "transition", name: "Transitions" },
  { id: "vfx", name: "VFX" },
  { id: "overlay", name: "Overlays & compositing" },
  { id: "grade", name: "Filters & color grading" },
  { id: "camera", name: "Camera & lens" },
  { id: "motion", name: "Motion & time" },
  { id: "typography", name: "Typography & motion graphics" },
  { id: "montage", name: "Montage" },
];

export const renderingStyle = (id: string): RenderingStyle | undefined => RENDERING_STYLES.find((s) => s.id === id);
export const composition = (id: string): Composition | undefined => COMPOSITIONS.find((c) => c.id === id);
