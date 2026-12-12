// ---------------------------------------------------------------------------
// Music Creator — Artist Personas.
//
// A persona is the musical identity of an artist, written down: how the voice
// sounds, how the words are delivered, what the songs are about, what the
// records are made of. It is deliberately NOT a model. The models are named in
// `PersonaModels` and can be swapped without touching the identity, which is
// what lets the same persona move from AuK to a future singing-voice engine.
//
// This module is shared by the browser and the persona route, so it holds no
// secrets and makes no network calls. The prompts are here because the route
// needs them; the offline builder is here because a missing AI key must produce
// an honest skeleton rather than an invented artist.
//
// What a persona is allowed to claim is bounded by what the models can do:
// YuE2 performs the sung lead from a style line — it cannot clone a singer.
// AuK clones a voice but speaks. So a persona steers the record; the cloned
// voice drives previews and spoken ad-libs. The UI says that where it matters.
// ---------------------------------------------------------------------------

export type ModelSlot = "research" | "voice" | "performance" | "music" | "mastering";

export interface PersonaModels {
  /** How the persona itself is researched and written. */
  research: string;
  /** The cloned voice — reference clip, zero-shot. */
  voice: string;
  /** Spoken performance: previews and ad-libs. */
  performance: string;
  /** The sung record: lead vocal, backing, arrangement. */
  music: string;
  /** Final loudness / polish pass. */
  mastering: string;
}

export interface PersonaVoice {
  /** The first thing anyone notices — "light, nasal-forward tenor". */
  tone: string;
  /** Colour and weight — "warm centre, breathy top, little rasp". */
  timbre: string;
  /** Where the voice sits and how far it reaches. */
  range: string;
  /** Accent and vowel habits, named without caricature. */
  accent: string;
  /** How lines are attacked and released. */
  delivery: string;
  /** Where the words sit against the beat. */
  cadence: string;
  /** Pocket, syllable grouping, runs and patterns. */
  flow: string;
  /** The short vocal stamps that answer a line. */
  adlibs: string[];
  /** Recurring vocal tics that are not words. */
  quirks: string[];
}

export interface PersonaWriting {
  themes: string[];
  /** How songs are built — hook first, two verses and a bridge. */
  structure: string;
  /** Who is being addressed, and from where. */
  perspective: string;
  /** Rhyme habits and line lengths. */
  rhyme: string;
  /** The kind of words this writer reaches for. */
  vocabulary: string;
  /** What a chorus does in this artist's songs. */
  hooks: string;
}

export interface PersonaProduction {
  genres: string[];
  /** The period the persona draws from. */
  era: string;
  /** A tempo range, written as "88–108". */
  bpm: string;
  /** Comfortable keys, when known. */
  keys: string;
  instrumentation: string[];
  /** How the record is mixed — the part a generator can act on. */
  mix: string;
  /** Sonic touchstones, not songs to copy. */
  references: string[];
}

export interface PersonaReference {
  /** Where the clip came from, in plain words. */
  note?: string;
  durationS?: number;
  /** Words in the clip, when known — AuK clones better with a transcript. */
  transcript?: string;
  source?: "catalogue" | "upload" | "recording" | "link";
}

// ----- deep research -------------------------------------------------------

export type ResearchSection =
  | "identity"
  | "voice"
  | "technique"
  | "cadence"
  | "range"
  | "pronunciation"
  | "adlibs"
  | "backing"
  | "emotion"
  | "writing"
  | "harmonies"
  | "variation"
  | "production";

export interface ResearchSource {
  id: string;
  title: string;
  url: string;
  provider: string;
  /** What this source contributed, in one line. */
  note?: string;
  /** True when the page's text was actually read, not just its snippet. */
  read?: boolean;
}

export interface ResearchFinding {
  id: string;
  section: ResearchSection;
  title: string;
  detail: string;
  evidence: string[];
  confidence: number;
}

export interface ResearchAdlib {
  text: string;
  category: AdLibCategory;
  description: string;
  placement: AdLibPlacement;
  /** 0–1: how often this belongs in a song, not how loud it is. */
  frequency: number;
  source?: string;
}

export interface ResearchDossier {
  summary: string;
  findings: ResearchFinding[];
  sources: ResearchSource[];
  adlibs: ResearchAdlib[];
  performance: Partial<PerformanceProfile>;
  /** Recordings that informed the research. */
  references: { title: string; year?: number; note?: string }[];
  confidence: number;
  researchedAt: number;
  /** Provider of the web search leg, for the honesty line. */
  searchProvider: string;
  queries: string[];
}

// ----- trained voice -------------------------------------------------------

export type VoiceProvider = "fish" | "auk" | "none";

export interface VoiceSample {
  id: string;
  title: string;
  sourceUrl?: string;
  /** Object path under the account's library, when the prepared clip was kept. */
  storagePath?: string;
  durationS: number;
  isolated: boolean;
  lufs?: number;
  /** Average spectral centroid, for a measured brightness comparison. */
  centroid?: number;
  note?: string;
}

export interface VoiceTest {
  id: string;
  label: string;
  text: string;
  storagePath?: string;
  passed: boolean;
  notes: string;
  lufs?: number;
  durationS?: number;
  centroid?: number;
  /** What the ASR heard back — evidence of intelligibility, not identity. */
  transcript?: string;
  intelligibility?: number;
}

export interface QualityCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface VoiceModelRecord {
  provider: VoiceProvider;
  mode: "instant" | "studio";
  state: "none" | "training" | "ready" | "failed";
  /** Fish model id / reference_id, or the AuK voice reference id. */
  modelId?: string;
  /** The provider-native checkpoint identity, for the memory record. */
  checkpoint?: string;
  title?: string;
  createdAt: number;
  trainedAt?: number;
  samples: VoiceSample[];
  tests: VoiceTest[];
  checks: QualityCheck[];
  trainingLog: string[];
  settings: {
    model?: string;
    speed?: number;
    temperature?: number;
    enhanceAudio?: boolean;
    trainMode?: "fast" | "full";
  };
  error?: string;
}

// ----- ad-libs -------------------------------------------------------------

export type AdLibCategory =
  | "signature"
  | "exclamation"
  | "spoken"
  | "background"
  | "run"
  | "breath"
  | "call-response"
  | "hook";

export type AdLibPlacement =
  | "intro"
  | "verse-start"
  | "verse-end"
  | "pre-chorus"
  | "chorus-start"
  | "chorus-end"
  | "bridge"
  | "outro"
  | "any";

export interface AdLib {
  id: string;
  text: string;
  category: AdLibCategory;
  description: string;
  placement: AdLibPlacement;
  /** 0–1. The song planner uses it as a budget, never per-line sprinkling. */
  frequency: number;
  /** Object path under the account's library. */
  audioPath?: string;
  durationS?: number;
  source?: string;
  tags?: string[];
}

// ----- delivery ------------------------------------------------------------

export interface PerformanceProfile {
  /** Default emotional temperature: "warm", "cold", "wounded", "celebratory". */
  emotion: string;
  vibrato: string;
  breathiness: string;
  grit: string;
  /** 0–1; drives the ad-lib budget. */
  adlibFrequency: number;
  /** 0–1; how much stacked harmony belongs in a chorus. */
  harmonyDensity: number;
  doubles: string;
  runs: string;
  phrasing: string;
  notes: string;
}

export type PerformanceMode = "sung" | "half-sung" | "rapped" | "spoken";

export interface PerformanceLine {
  text: string;
  mode: PerformanceMode;
  emphasis: string[];
  stretch: string[];
  pauseAfterMs: number;
  breathBefore: boolean;
  pitch: string;
  emotion: string;
  harmony: boolean;
  double: boolean;
  adlib?: string;
}

export interface PerformanceCue {
  /** Section label the cue belongs to. */
  section: string;
  /** Where in the section: "start" | "end" | "after-line:<n>". */
  at: string;
  text: string;
  category: AdLibCategory;
  reason: string;
}

export interface PerformanceSection {
  label: string;
  tone: string;
  energy: number;
  lines: PerformanceLine[];
}

export interface PerformancePlan {
  sections: PerformanceSection[];
  cues: PerformanceCue[];
  notes: string;
  /** A compact direction appended to YuE2's style line. */
  styleDirection: string;
  generatedAt: number;
}

export interface ArtistPersona {
  id: string;
  artist: string;
  aka?: string;
  /** Public artist portrait. A URL, never bytes in the synced store. */
  image?: string;
  /** One line that names the identity. */
  tagline: string;
  /** The paragraph a producer would read before the session. */
  summary: string;
  voice: PersonaVoice;
  writing: PersonaWriting;
  production: PersonaProduction;
  /** How sure the build is, 0–100. Shown rather than hidden. */
  confidence: number;
  models: PersonaModels;
  /** A Voice Library profile built from the reference clip. */
  voiceId?: string;
  reference?: PersonaReference;
  /** Deep research dossier: findings, sources, web evidence. */
  research?: ResearchDossier;
  /** The saved voice model, its samples, tests and quality checks. */
  voiceModel?: VoiceModelRecord;
  /** The structured ad-lib library. */
  adlibs?: AdLib[];
  /** Delivery defaults used by the performance planner. */
  performance?: PerformanceProfile;
  source: "researched" | "edited" | "offline";
  createdAt: number;
  updatedAt: number;
}

/** What the catalogue knows about an artist, before any model is asked. */
export interface ArtistCatalogue {
  name: string;
  image?: string;
  fans?: number;
  albums?: number;
  genres?: string[];
  topTracks?: { title: string; album?: string; year?: number }[];
  /** Deezer or iTunes — the UI says which, because it is not the same source. */
  source?: string;
}

const SLOT_IDS: ModelSlot[] = ["research", "voice", "performance", "music", "mastering"];

export const MODEL_SLOTS: {
  id: ModelSlot;
  label: string;
  hint: string;
  options: { id: string; label: string; note: string }[];
}[] = [
  {
    id: "research",
    label: "Artist research",
    hint: "Turns public musical identity into the persona",
    options: [
      { id: "deep-research", label: "Deep research", note: "Jarvis Search + public sources, then the research agent" },
      { id: "jarvis-ai", label: "Jarvis AI", note: "Model knowledge only, no web research" },
      { id: "catalogue", label: "Catalogue only", note: "No AI key: names, image, genres and track titles only" },
    ],
  },
  {
    id: "voice",
    label: "Voice",
    hint: "Clones the reference clip, zero-shot",
    options: [
      { id: "fish-trained", label: "Fish trained model", note: "Persistent provider model trained from several references" },
      { id: "auk-clone", label: "AuK instant", note: "Reference-conditioned, no training, speaks the words" },
      { id: "none", label: "None", note: "The persona still steers the record; no cloned voice" },
    ],
  },
  {
    id: "performance",
    label: "Speech & performance",
    hint: "Ad-libs, spoken tags and voice previews",
    options: [
      { id: "auk-speech", label: "AuK speech", note: "Performs ad-libs and previews in the cloned voice" },
      { id: "none", label: "None", note: "Instrumental and sung lead only" },
    ],
  },
  {
    id: "music",
    label: "Music generation",
    hint: "Writes and performs the whole record",
    options: [
      { id: "yue2", label: "YuE2", note: "48 kHz song with sung lead and arrangement" },
      { id: "none", label: "None", note: "Lyrics and plan only, no render" },
    ],
  },
  {
    id: "mastering",
    label: "Mastering",
    hint: "Final loudness pass on the mixed song",
    options: [
      { id: "ffmpeg-loudnorm", label: "ffmpeg loudnorm", note: "Two-pass −14 LUFS, true peak limited" },
      { id: "none", label: "None", note: "Keep the raw mix" },
    ],
  },
];

/** Which integrations this deployment can actually use right now. */
export interface ModelCaps {
  ai: boolean;
  gpu: boolean;
  auk: boolean;
  yue2: boolean;
  demucs?: boolean;
  ffmpeg: boolean;
  /** Fish Audio key present: persistent trained voice models. */
  fish: boolean;
  /** Jarvis Search service or a local search source is reachable. */
  search: boolean;
  /** True when a stopped pod exists and a render would wake it. */
  wakeable?: boolean;
}

export const NO_CAPS: ModelCaps = {
  ai: false,
  gpu: false,
  auk: false,
  yue2: false,
  ffmpeg: false,
  fish: false,
  search: false,
};

/** True when the named option can run with these capabilities. */
export function optionAvailable(slot: ModelSlot, option: string, caps: ModelCaps): boolean {
  switch (slot) {
    case "research":
      return (
        option === "catalogue" ||
        (option === "jarvis-ai" && caps.ai) ||
        (option === "deep-research" && caps.ai)
      );
    case "voice":
      return (
        option === "none" ||
        (option === "auk-clone" && caps.gpu && caps.auk) ||
        (option === "fish-trained" && caps.fish)
      );
    case "performance":
      return option === "none" || (option === "auk-speech" && caps.gpu && caps.auk);
    case "music":
      return option === "none" || (option === "yue2" && caps.gpu && caps.yue2);
    case "mastering":
      return option === "none" || (option === "ffmpeg-loudnorm" && caps.ffmpeg);
    default:
      return false;
  }
}

/**
 * The best model per slot for what is available.
 *
 * Research falls back to the catalogue rather than to nothing, because a
 * catalogue-only persona is still useful (image, genres, top tracks) and the
 * UI can say which parts were not researched. A GPU slot with no GPU is
 * simply off, and the persona keeps its identity — the record is what cannot
 * be made yet.
 */
export function defaultModels(caps: ModelCaps): PersonaModels {
  return {
    research: caps.ai ? (caps.search ? "deep-research" : "jarvis-ai") : "catalogue",
    voice: caps.gpu && caps.auk ? "auk-clone" : "none",
    performance: caps.gpu && caps.auk ? "auk-speech" : "none",
    music: caps.gpu && caps.yue2 ? "yue2" : "none",
    mastering: caps.ffmpeg ? "ffmpeg-loudnorm" : "none",
  };
}

/**
 * Keep the chosen models but replace anything this deployment cannot run.
 *
 * A stored persona travels between devices and a GPU pod sleeps, so a choice
 * that was valid when it was made may not be valid now. Silently failing is
 * worse than silently falling back, so the caller is told what moved.
 */
export function resolveModels(choice: Partial<PersonaModels> | undefined, caps: ModelCaps): {
  models: PersonaModels;
  fellBack: { slot: ModelSlot; from: string; to: string }[];
} {
  const best = defaultModels(caps);
  const models = { ...best };
  const fellBack: { slot: ModelSlot; from: string; to: string }[] = [];
  if (!choice) return { models, fellBack };
  for (const slot of SLOT_IDS) {
    const picked = choice[slot];
    if (!picked || picked === best[slot]) continue;
    if (optionAvailable(slot, picked, caps)) models[slot] = picked;
    else fellBack.push({ slot, from: picked, to: best[slot] });
  }
  return { models, fellBack };
}

/** The one-line answer to "can this persona make a record right now?". */
export function personaReady(persona: ArtistPersona, caps: ModelCaps): {
  canWrite: boolean;
  canRender: boolean;
  canClone: boolean;
  canMaster: boolean;
} {
  return {
    canWrite: optionAvailable("research", persona.models.research, caps),
    canRender: optionAvailable("music", persona.models.music, caps),
    canClone: optionAvailable("voice", persona.models.voice, caps),
    canMaster: optionAvailable("mastering", persona.models.mastering, caps),
  };
}

// ----- identity ------------------------------------------------------------

/** A stable id for an artist, so "Akon" and "akon " are the same persona. */
export function personaId(artist: string): string {
  const slug = normalizeArtist(artist)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `ap_${slug || "artist"}`;
}

export function normalizeArtist(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    // Punctuation is noise in a name match: "B.I.G." has to become "b i g"
    // before the alias below can see it as one name.
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bthe\b/g, " ")
    // "2Pac" and "Tupac" are the same artist to a search box even though the
    // strings are different. These aliases are the few worth carrying here.
    .replace(/\b2pac\b/g, "tupac")
    .replace(/\bnotorious b i g\b/g, "biggie")
    .replace(/\s+/g, " ")
    .trim();
}

/** Find a saved persona by exact id, name or alias. Null when there is none. */
export function findPersona(personas: ArtistPersona[], query: string): ArtistPersona | null {
  const q = normalizeArtist(query);
  if (!q) return null;
  const id = personaId(query);
  return (
    personas.find((p) => p.id === id) ??
    personas.find((p) => normalizeArtist(p.artist) === q || normalizeArtist(p.aka ?? "") === q) ??
    // A search for "Akon Lonely" should still find Akon, so a name that starts
    // the query counts — but only when it is a whole word, not a substring.
    personas.find((p) => {
      const name = normalizeArtist(p.artist);
      return name.length > 2 && (q.startsWith(`${name} `) || q === name);
    }) ??
    null
  );
}

/** Search the library as the user types. Newest and closest first. */
export function searchPersonas(personas: ArtistPersona[], query: string): ArtistPersona[] {
  const q = normalizeArtist(query);
  if (!q) return [...personas].sort((a, b) => b.updatedAt - a.updatedAt);
  return personas
    .map((p) => {
      const name = normalizeArtist(p.artist);
      const genres = p.production.genres.map(normalizeArtist).join(" ");
      const score =
        name === q ? 100 : name.startsWith(q) ? 80 : name.includes(q) ? 60 : genres.includes(q) ? 35 : 0;
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.updatedAt - a.p.updatedAt)
    .map((x) => x.p);
}

// ----- prompt --------------------------------------------------------------

const SYSTEM = `You build music-artist personas for a private production studio. A persona is a
producer's written understanding of an artist's musical identity — the thing a session
singer, a beatmaker and a mix engineer would read before making a new record IN THAT
STYLE. It is not a biography and it is not a clone.

Write ONLY from public musical identity: the records, the voice, the writing, the
production. No private facts, no rumours, no legal trouble, no family detail, no
defamation, no speculation about living people's private lives. If you are unsure of a
fact, describe the sound rather than asserting the fact.

Never reproduce or paraphrase real lyrics. Do not quote a song line. "Ad-libs" are short
vocal stamps the artist is known for saying, not lines from a song. If the artist is famous
for a stamp, include it even when no web page mentions it — for example "Konvict!" for Akon,
"Yeah!" / "What?" for Lil Jon, a producer tag, or a recurring shout from the records. Mark it
as a studio inference; do not invent a stamp for an artist who has none.

Be concrete enough to act on. "Warm, slightly nasal tenor with a breathy top and a
Senegalese-tinged English" is usable; "unique voice" is not. Tempo is a real range in
BPM. Genres are real genres, not moods. Production names instruments and a mix character.

Answer as JSON only:
{
  "aka": string,                         // other names the artist is known by, or ""
  "tagline": string,                     // max 90 chars, names the identity
  "summary": string,                      // 2-3 sentences, max 480 chars
  "confidence": number,                   // 0-100, honest about how well known the sound is
  "voice": {
    "tone": string, "timbre": string, "range": string, "accent": string,
    "delivery": string, "cadence": string, "flow": string,
    "adlibs": string[],                   // 3-6 short stamps
    "quirks": string[]                    // 1-4 vocal tics, no lyrics
  },
  "writing": {
    "themes": string[],                   // 3-5
    "structure": string, "perspective": string, "rhyme": string,
    "vocabulary": string, "hooks": string
  },
  "production": {
    "genres": string[],                   // 2-5, most specific first
    "era": string, "bpm": string,         // "88-108"
    "keys": string,                       // "C minor, E-flat major" or ""
    "instrumentation": string[],          // 4-7 real instruments / sounds
    "mix": string,
    "references": string[]                // 2-4 sonic touchstones, not songs to copy
  }
}`;

export function personaSystem(): string {
  return SYSTEM;
}

export function personaUser(artist: string, catalogue: ArtistCatalogue | null, dossierText = ""): string {
  const lines = [`Artist: ${artist}`];
  if (catalogue?.genres?.length) lines.push(`Catalogue genres: ${catalogue.genres.join(", ")}`);
  if (catalogue?.topTracks?.length) {
    lines.push(`Known recordings (titles only — do not quote them): ${catalogue.topTracks.slice(0, 8).map((t) => t.title).join("; ")}`);
  }
  if (catalogue?.albums) lines.push(`Albums in catalogue: ${catalogue.albums}`);
  if (catalogue?.fans) lines.push(`Audience size (public): ${catalogue.fans}`);
  if (dossierText.trim()) {
    lines.push(
      "",
      "RESEARCH DOSSIER (evidence already gathered; use it as the source of truth, and do not contradict a cited finding without saying why):",
      dossierText.slice(0, 14_000),
    );
  }
  lines.push(
    "Build the persona. When the catalogue is thin, say what the known records sound like and lower confidence rather than inventing detail.",
  );
  return lines.join("\n");
}

// ----- sanitising ----------------------------------------------------------

function text(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * A tempo range as "88–108", never "88-108 BPM (ballads near 76- BPM".
 *
 * The model is good at knowing a range and bad at formatting it; the style
 * line is where a malformed string becomes a malformed render.
 */
function tempoRange(value: unknown): string {
  const raw = String(value ?? "").trim();
  const numbers = (raw.match(/\d{2,3}/g) ?? [])
    .map(Number)
    .filter((n) => n >= 40 && n <= 220);
  if (numbers.length >= 2) {
    const low = Math.min(...numbers);
    const high = Math.max(...numbers);
    return low === high ? String(low) : `${low}–${high}`;
  }
  if (numbers.length === 1) return String(numbers[0]);
  return raw.replace(/\s*BPM\b/gi, "").slice(0, 24);
}

function list(value: unknown, max: number, itemMax = 80): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    const item = text(raw, itemMax);
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Coerce a model answer into a persona, without inventing anything it omitted.
 *
 * Missing fields stay empty and confidence is capped when the answer is thin:
 * a half-built persona that says so is more useful than a complete-looking one
 * assembled from guesses.
 */
export function sanitizePersona(
  raw: Record<string, unknown>,
  artist: string,
  opts: {
    image?: string;
    catalogue?: ArtistCatalogue | null;
    models?: Partial<PersonaModels>;
    caps?: ModelCaps;
    now?: number;
    research?: ResearchDossier;
    performance?: PerformanceProfile;
  } = {},
): ArtistPersona {
  const voice = (raw.voice ?? {}) as Record<string, unknown>;
  const writing = (raw.writing ?? {}) as Record<string, unknown>;
  const production = (raw.production ?? {}) as Record<string, unknown>;
  const genres = list(production.genres, 5, 36);
  const catalogueGenres = opts.catalogue?.genres ?? [];
  const mergedGenres = genres.length ? genres : catalogueGenres.slice(0, 5);
  const now = opts.now ?? Date.now();
  const confidenceRaw = Number(raw.confidence);
  const confidence = Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(100, Math.round(confidenceRaw))) : 50;

  const persona: ArtistPersona = {
    id: personaId(artist),
    artist: text(artist, 80) || "Unknown artist",
    aka: text(raw.aka, 80) || undefined,
    image: opts.image,
    tagline: text(raw.tagline, 90) || `A ${mergedGenres[0] ?? "new"} direction`,
    summary: text(raw.summary, 480),
    voice: {
      tone: text(voice.tone, 160),
      timbre: text(voice.timbre, 160),
      range: text(voice.range, 120),
      accent: text(voice.accent, 160),
      delivery: text(voice.delivery, 180),
      cadence: text(voice.cadence, 180),
      flow: text(voice.flow, 180),
      adlibs: list(voice.adlibs, 6, 40),
      quirks: list(voice.quirks, 4, 80),
    },
    writing: {
      themes: list(writing.themes, 5, 48),
      structure: text(writing.structure, 220),
      perspective: text(writing.perspective, 160),
      rhyme: text(writing.rhyme, 160),
      vocabulary: text(writing.vocabulary, 180),
      hooks: text(writing.hooks, 180),
    },
    production: {
      genres: mergedGenres,
      era: text(production.era, 60),
      bpm: tempoRange(production.bpm),
      keys: text(production.keys, 60),
      instrumentation: list(production.instrumentation, 7, 48),
      mix: text(production.mix, 220),
      references: list(production.references, 4, 60),
    },
    confidence,
    models: resolveModels(opts.models, opts.caps ?? NO_CAPS).models,
    research: opts.research,
    performance: opts.performance,
    adlibs: [],
    source: "researched",
    createdAt: now,
    updatedAt: now,
  };

  // A model that answered with nothing is not 94% sure. Cap confidence by how
  // much of the profile actually exists.
  const filled = [
    persona.voice.tone,
    persona.voice.delivery,
    persona.voice.cadence,
    persona.writing.structure,
    persona.writing.hooks,
    persona.production.mix,
    persona.production.bpm,
  ].filter(Boolean).length;
  persona.confidence = Math.min(persona.confidence, Math.round((filled / 7) * 100));
  return persona;
}

/**
 * The honest no-AI persona: catalogue facts only.
 *
 * Nothing here is invented. Empty trait strings are what the UI shows as "not
 * researched yet", and the style line still works because genre and known
 * recordings are real.
 */
export function offlinePersona(
  artist: string,
  catalogue: ArtistCatalogue | null,
  models?: Partial<PersonaModels>,
  caps?: ModelCaps,
  now = Date.now(),
): ArtistPersona {
  const genres = catalogue?.genres?.length ? catalogue.genres.slice(0, 5) : [];
  return {
    id: personaId(artist),
    artist: catalogue?.name || text(artist, 80) || "Unknown artist",
    image: catalogue?.image,
    tagline: genres.length ? `${genres[0]} artist` : "Not researched yet",
    summary:
      "Built from the public catalogue only — no research model was available. Add an AI key and rebuild to fill in voice, delivery, writing and production.",
    voice: {
      tone: "",
      timbre: "",
      range: "",
      accent: "",
      delivery: "",
      cadence: "",
      flow: "",
      adlibs: [],
      quirks: [],
    },
    writing: { themes: [], structure: "", perspective: "", rhyme: "", vocabulary: "", hooks: "" },
    production: {
      genres,
      era: "",
      bpm: "",
      keys: "",
      instrumentation: [],
      mix: "",
      references: catalogue?.topTracks?.slice(0, 4).map((t) => t.title) ?? [],
    },
    confidence: genres.length ? 25 : 10,
    models: resolveModels(models, caps ?? NO_CAPS).models,
    source: "offline",
    createdAt: now,
    updatedAt: now,
  };
}

// ----- turning a persona into production instructions ----------------------

/** Clamp a style line to YuE2's 1,000-character budget without cutting mid-word. */
export function fitStyleLine(line: string, limit = 1000): string {
  const clean = String(line ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const lastComma = cut.lastIndexOf(", ");
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  const at = Math.max(lastComma, lastStop);
  return (at > limit * 0.6 ? cut.slice(0, at) : cut.slice(0, cut.lastIndexOf(" "))).trim();
}

/**
 * The YuE2 style line for a song in this persona's manner.
 *
 * The order is deliberate: language and genre first (the model weights those
 * most), then tempo, instrumentation, vocal character and mix. The brief's own
 * words come last so a specific request cannot be drowned by the persona.
 */
export function personaStyleLine(persona: ArtistPersona, brief = "", opts: { instrumental?: boolean; language?: string } = {}): string {
  const p = persona.production;
  const v = persona.voice;
  const parts: string[] = [];
  parts.push(opts.language?.trim() || "English");
  if (p.genres.length) parts.push(p.genres.slice(0, 3).join(" / "));
  if (p.era) parts.push(p.era);
  if (v.tone) parts.push(`${v.tone} ${opts.instrumental ? "instrumental, no lead vocal" : "lead vocal"}`);
  if (v.delivery) parts.push(v.delivery);
  if (p.bpm) parts.push(`${p.bpm} BPM`);
  if (p.keys) parts.push(p.keys);
  if (p.instrumentation.length) parts.push(p.instrumentation.slice(0, 5).join(", "));
  if (p.mix) parts.push(p.mix);
  if (brief.trim()) parts.push(brief.trim());
  return fitStyleLine(parts.filter(Boolean).join(", "));
}

/** What AuK is told when it performs an ad-lib or a persona preview. */
export function personaVocalInstruction(persona: ArtistPersona): string {
  const v = persona.voice;
  return [
    v.delivery && `Delivery: ${v.delivery}`,
    v.cadence && `Cadence: ${v.cadence}`,
    v.accent && `Accent: ${v.accent}`,
    v.tone && `Tone: ${v.tone}`,
  ]
    .filter(Boolean)
    .join(". ")
    .slice(0, 300);
}

/**
 * The spoken ad-libs for a persona, as a single performable script.
 *
 * AuK speaks one clip at a time and the mix stage has one offset, so a handful
 * of stamps becomes one short take rather than six files. The caller places it
 * under the song at a low gain.
 */
export function adlibScript(persona: ArtistPersona, lyrics = ""): string {
  const stamps = persona.voice.adlibs.length
    ? persona.voice.adlibs
    : ["Yeah", "Uh", "Let's go", "Oh-oh"].slice(0, 3);
  // A section tag is not a word to speak. Strip them before looking for a
  // hook line to answer.
  const hookLine = lyrics
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^\[[^\]]+\]$/.test(l))
    .slice(0, 1)[0];
  const lines = [stamps.slice(0, 3).join(". "), stamps[3] ?? ""].filter(Boolean);
  if (hookLine) lines.push(hookLine.split(/\s+/).slice(0, 4).join(" "));
  return lines.join("\n").slice(0, 400);
}

/** A preview script that demonstrates the voice without pretending to sing. */
export function personaPreviewScript(persona: ArtistPersona): string {
  const first = persona.voice.adlibs[0];
  return `This is the ${persona.artist} persona. ${first ? `${first}. ` : ""}${persona.tagline}.`.slice(0, 240);
}

/** How the persona card describes the build, for an honest badge. */
/**
 * The persona payload a song-writing call needs.
 *
 * The research dossier and the training samples are memory, not prompt
 * material; sending them made a fully-researched persona larger than the song
 * route's body limit. This keeps the writing identity, delivery profile and
 * ad-lib vocabulary, and drops the evidence archive.
 */
export function personaForSong(persona: ArtistPersona): ArtistPersona {
  return {
    ...persona,
    research: undefined,
    voiceModel: persona.voiceModel
      ? { ...persona.voiceModel, samples: [], tests: [], checks: [], trainingLog: [] }
      : undefined,
    adlibs: (persona.adlibs ?? []).map(({ audioPath: _audio, ...rest }) => rest),
  };
}

export function personaSourceLabel(persona: ArtistPersona): string {
  if (persona.source === "offline") return "Catalogue only · not researched";
  if (persona.source === "edited") return "Researched · edited by you";
  return "Researched persona";
}
