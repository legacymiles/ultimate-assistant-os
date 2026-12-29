// ---------------------------------------------------------------------------
// Image Studio › Styleprint — the shapes.
//
// Plain data only: these cross the wire between the browser and the routes and
// are stored as JSON, so nothing here may hold a function, a Date or a class.
//
// The ONE idea this file exists to express: a Styleprint is a *specification of
// an aesthetic*, kept apart from any subject and apart from any model's prompt
// dialect. `StyleSpec` is the aesthetic. `src/lib/image-studio/styleprint/
// render.ts` turns it into instructions for a particular model. Keeping those
// two apart is what lets the same style work on Flux and on Gemini, and what
// stops a reference photograph's subject leaking into every generation made
// with it.
// ---------------------------------------------------------------------------

/** The fourteen characteristics a Styleprint is made of, in reading order. */
export const FACET_IDS = [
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
  "signature",
] as const;

export type FacetId = (typeof FACET_IDS)[number];

export interface FacetMeta {
  id: FacetId;
  /** What the person reads. */
  label: string;
  /** What the vision model is asked to look for. */
  prompt: string;
  /**
   * Which profile this facet belongs to. The profiles are what a generation
   * weights separately, and what the mixer reconciles as a group.
   */
  profile: "lighting" | "color" | "camera" | "texture" | "composition" | "mood";
  /**
   * Facets that cannot be averaged. When two styles are mixed, a hard facet is
   * taken WHOLE from the dominant parent rather than blended — blending
   * "bare on-camera flash" with "motivated three-point key" produces a
   * sentence that describes no real lighting setup at all.
   */
  hard?: boolean;
}

export const FACETS: FacetMeta[] = [
  { id: "lighting", label: "Lighting", profile: "lighting", hard: true, prompt: "light direction, quality (hard/soft), source size and distance, falloff, how many sources" },
  { id: "color", label: "Colour grade", profile: "color", prompt: "palette, grade, cast, saturation, where colour sits in highlights, mids and shadows" },
  { id: "camera", label: "Camera", profile: "camera", prompt: "camera type and era, height, angle, how deliberately it was held" },
  { id: "lens", label: "Lens & depth", profile: "camera", prompt: "focal length, aperture feel, depth of field, where focus lands, distortion" },
  { id: "composition", label: "Composition", profile: "composition", hard: true, prompt: "framing, where the subject sits, crop, negative space, horizon, how composed it is" },
  { id: "texture", label: "Texture & grain", profile: "texture", prompt: "grain structure and size, noise, sharpening, surface detail, any medium texture" },
  { id: "motion", label: "Sharpness & motion", profile: "texture", prompt: "overall sharpness, motion blur, shutter feel, what is frozen and what is smeared" },
  { id: "technique", label: "Technique", profile: "camera", hard: true, prompt: "the photographic or artistic technique and medium — how this image was physically made" },
  { id: "mood", label: "Atmosphere", profile: "mood", prompt: "mood, emotional register, what the picture feels like to look at" },
  { id: "contrast", label: "Contrast & exposure", profile: "lighting", prompt: "contrast curve, exposure, highlight and shadow behaviour, dynamic range" },
  { id: "background", label: "Background", profile: "composition", prompt: "how the background is treated — separation, falloff, blur, legibility" },
  { id: "flaws", label: "Imperfections", profile: "texture", prompt: "artefacts and flaws kept on purpose: flare, fringing, leaks, stamps, vignetting, banding" },
  { id: "subject", label: "Subject treatment", profile: "composition", prompt: "how subjects are treated in general — posed or caught, where they look, how they are lit. NEVER who the subject is" },
  { id: "signature", label: "What makes it distinctive", profile: "mood", hard: true, prompt: "the one thing that makes this look itself and not a neighbouring look" },
];

export const FACET_BY_ID: Record<FacetId, FacetMeta> = Object.fromEntries(FACETS.map((f) => [f.id, f])) as Record<FacetId, FacetMeta>;

/** The aesthetic itself. Model-agnostic and subject-agnostic, by construction. */
export interface StyleSpec {
  /** One short sentence per facet. "" where the reference says nothing about it. */
  facets: Record<FacetId, string>;
  /**
   * Short phrases that always help, whatever the subject. Written by the
   * analyser from the facets, editable by hand.
   */
  positive: string[];
  /**
   * Short phrases that must never appear. Always contains the anti-copy rule
   * (see `ANTI_COPY`); the analyser adds what this particular look forbids.
   */
  negative: string[];
  /**
   * The style as a creative director would hand it to another artist — the
   * owner's ask of 26 Dec 2026: *"We are building a creative style extraction
   * system, not an image caption generator."* The fourteen facets are the
   * recipe a model follows; this is the identity a person recognises.
   *
   * Optional on purpose: every style saved before it existed, and the forty
   * starter styles, simply have none and keep working exactly as they did.
   */
  overview?: StyleOverview;
}

/** What makes a look itself, in words a photographer would actually write. */
export interface StyleOverview {
  /** Two or three words under the name — "Cinematic Force", "Cyber Glam". */
  subtitle: string;
  /** About 75-110 words: the visual identity, never the photograph's contents. */
  description: string;
  /** 4-7 short identifiers — "Dramatic violet-white backlighting". */
  traits: string[];
  /**
   * The established artistic terms that NAME this look - "Trypophobia",
   * "Chromatic Aberration", "Bioluminescence", "Double Exposure". A real term
   * carries more than a paragraph describing the same effect, which is why
   * they are stored apart from the prose and sent with every render.
   *
   * Optional: a style read before 28 Dec 2026 has none, and still works.
   */
  keywords?: string[];
  /**
   * THE STYLEPRINT ITSELF - the reusable creative prompt, in complete
   * sentences, that another artist (or an image model) can point at any
   * subject at all. The owner's rule of 28 Dec 2026: the deliverable is a
   * prompt, not a technical report about the reference. The fourteen facets
   * stay underneath it as the analysis that produced it.
   *
   * Optional for the same reason as `keywords`: an older style falls back to
   * the facets, which is what it always used.
   */
  prompt?: string;
}

export type Visibility = "private" | "public";

/** How a Styleprint came to exist. Drives the shelves in My Styleprints. */
export type Origin = "analyzed" | "mixed" | "remixed" | "seed";

export interface Parent {
  id: string;
  name: string;
  /** Mixed parents carry their influence; a remix parent carries 100. */
  influence: number;
}

export interface StyleprintPreview {
  /** The subject this preview was made from — never the reference's subject. */
  subject: string;
  /**
   * The object key in the bucket (`pv/<id>.webp`), or a `/` path for the
   * starter set. NOT a URL: a picture is fetched by naming the style, draft or
   * generation it belongs to, so the file route can decide who may see it —
   * see `imageUrl()` in ./images.ts. A bare URL on the object would be the same
   * address whoever asked.
   */
  src: string;
  tint: string;
  width: number;
  height: number;
  /** Which lane drew it. */
  model: string;
}

export interface StyleprintVersion {
  v: number;
  spec: StyleSpec;
  /** One line: what this version changed, and why. */
  note: string;
  /** The facets this version touched, for the Director's diff. */
  changed: FacetId[];
  at: string;
}

// The first six are looks; the last five are FINISHED THINGS — what someone would
// post, print, frame, put on a record or hand a relative. (Owner, 27 Dec 2026:
// "every selection should produce something people would actually want to post,
// print, frame, use as an album cover, or share.")
export const CATEGORIES = ["Photography", "Portrait", "Fashion", "Music", "Film", "Experimental", "Social", "Poster", "Advertising", "Family", "Retro"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Styleprint {
  id: string;
  /** null for the starter set that ships with the app. */
  ownerId: string | null;
  creator: string;
  name: string;
  description: string;
  category: Category;
  spec: StyleSpec;
  version: number;
  /** Older versions, newest first. The current one is NOT repeated here. */
  history: StyleprintVersion[];
  visibility: Visibility;
  origin: Origin;
  /** What it was mixed or remixed from. Never modified by its children. */
  parents: Parent[];
  previews: StyleprintPreview[];
  /** Example generations other people made with it, newest first. */
  examples: StyleprintPreview[];
  /**
   * A CSS swatch recipe, on starter styles only. Their cards draw the look
   * instead of showing a picture nobody generated — see ./seed.ts.
   */
  look?: string;
  uses: number;
  favorites: number;
  /** Owner-set shelf flags. */
  featured?: boolean;
  staffPick?: boolean;
  /** Taken down by the studio owner. Hidden from everyone but its owner. */
  removed?: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * A Styleprint that has not been approved yet.
 *
 * Kept in its own row, never listed in the library and never published: the
 * owner's rule is that a style becomes permanent only when a person says so.
 * Approving copies it into a real Styleprint and deletes the draft.
 */
export interface StyleDraft {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  category: Category;
  spec: StyleSpec;
  /** Everything the Director has done to it, so the diff survives a reload. */
  history: StyleprintVersion[];
  version: number;
  /** What the person said to keep, and to leave behind. */
  keep: string;
  drop: string;
  /** Private to the drafter. Never served to anybody else, ever. */
  referenceIds: string[];
  previews: StyleprintPreview[];
  chat: DirectorTurn[];
  /** Set when this draft is a remix or a mix, so approving records lineage. */
  origin: Origin;
  parents: Parent[];
  /** Mixer drafts only: the influence each parent was given. */
  mix?: MixRequest;
  createdAt: string;
  updatedAt: string;
}

export interface DirectorTurn {
  role: "user" | "director";
  text: string;
  /** Director turns that edited the spec say which facets moved. */
  changed?: FacetId[];
  at: string;
}

export interface MixPart {
  styleprintId: string;
  influence: number;
}

export interface MixRequest {
  parts: MixPart[];
  /** Facets the person pinned to one parent — they are exempt from influence. */
  locked?: { facet: FacetId; styleprintId: string }[];
}

/** Which parent a mixed facet came from, and why. Shown as the provenance table. */
export interface MixProvenance {
  facet: FacetId;
  /** A parent's id, or "both" when the facet is genuinely a blend. */
  from: string;
  why: string;
}

export interface GenerationSettings {
  aspect: string;
  width: number;
  height: number;
  count: number;
  negative: string;
  modelId: string;
}

export interface Generation {
  id: string;
  userId: string;
  styleprintId: string;
  styleprintName: string;
  styleprintVersion: number;
  prompt: string;
  settings: GenerationSettings;
  /** The lane that actually drew it, as a person would say it. */
  lane: string;
  images: StyleprintPreview[];
  /** Set instead of images when nothing came back, in plain English. */
  failure?: string;
  createdAt: string;
}

/** Why someone reported a style. Shown as the only choices, in this order. */
export const REPORT_REASONS = [
  "Copies someone's work",
  "Explicit or unsafe",
  "Not a visual style",
  "Stolen reference image",
  "Something else",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface Report {
  id: string;
  styleprintId: string;
  styleprintName: string;
  reporterId: string;
  reason: string;
  note: string;
  status: "open" | "kept" | "removed";
  createdAt: string;
}

export interface Me {
  signedIn: boolean;
  id: string | null;
  email: string | null;
  handle: string;
  owner: boolean;
  /** No Supabase: one local account, files on disk. */
  local: boolean;
  ai: boolean;
  plan: { id: string; label: string; aiPerDay: number | null; aiUsedToday: number };
  /**
   * What can draw right now, so the UI can say so instead of spinning.
   *
   * `paidKeyed` is "a key exists"; `paidAllowed` is "the owner said a picture
   * may cost money" (ALLOW_PAID_IMAGES). They are separate because treating a
   * key as permission is exactly what spent credit nobody agreed to.
   */
  lanes: { localUp: boolean; paidKeyed: boolean; paidAllowed: boolean };
}

/**
 * What the browser needs to know about an image model.
 *
 * A structural copy of ImageModel (./models.ts) so a client component can type
 * the /me answer without importing the registry, which would pull the server's
 * idea of what is available into the bundle.
 */
export interface ImageModelLike {
  id: string;
  name: string;
  lane: "local" | "paid";
  cost: string;
  ratios: string[];
  maxSide: number;
  maxCount: number;
  negative: boolean;
  references: boolean;
  speed: string;
  ready: boolean;
  why?: string;
}

/** One row of the Director's diff, as it crosses the wire. */
export interface FacetDiffLike {
  facet: FacetId;
  label: string;
  before: string;
  after: string;
}
