// ---------------------------------------------------------------------------
// The voices the "Your own face" agent can speak in.
//
// Google's live model speaks in one of its own 30 prebuilt voices, named in
// the setup frame (`speech_config.voice_config.prebuilt_voice_config`). Until
// Dec 2026 the page never sent one, so every face — a woman's included — spoke
// as "Puck", a man's voice. The owner's words: "I put a woman on and it was a
// man voice speaking."
//
// So: every voice is listed with whether it sounds female or male and a
// one-word feel (Google's own word for each), eight are shown first, and the
// face's photo picks a sensible one before anyone presses anything. The pick is
// only a starting point; whatever the owner chooses by hand wins and stays.
//
// Pure. The server only ever sends a name that is in this list (`cleanVoice`),
// so the page cannot put an arbitrary string into Google's setup frame.
// ---------------------------------------------------------------------------

export type VoiceSound = "female" | "male";

export interface Voice {
  name: string;
  sound: VoiceSound;
  /** Google's own one-word description of the voice. */
  feel: string;
  /** Shown before "More voices" is opened. */
  featured?: boolean;
}

export const VOICES: readonly Voice[] = [
  { name: "Kore", sound: "female", feel: "Firm", featured: true },
  { name: "Aoede", sound: "female", feel: "Breezy", featured: true },
  { name: "Leda", sound: "female", feel: "Youthful", featured: true },
  { name: "Zephyr", sound: "female", feel: "Bright", featured: true },
  { name: "Puck", sound: "male", feel: "Upbeat", featured: true },
  { name: "Charon", sound: "male", feel: "Informative", featured: true },
  { name: "Fenrir", sound: "male", feel: "Excitable", featured: true },
  { name: "Orus", sound: "male", feel: "Firm", featured: true },
  { name: "Callirrhoe", sound: "female", feel: "Easy-going" },
  { name: "Autonoe", sound: "female", feel: "Bright" },
  { name: "Despina", sound: "female", feel: "Smooth" },
  { name: "Erinome", sound: "female", feel: "Clear" },
  { name: "Laomedeia", sound: "female", feel: "Upbeat" },
  { name: "Achernar", sound: "female", feel: "Soft" },
  { name: "Gacrux", sound: "female", feel: "Mature" },
  { name: "Pulcherrima", sound: "female", feel: "Forward" },
  { name: "Vindemiatrix", sound: "female", feel: "Gentle" },
  { name: "Sulafat", sound: "female", feel: "Warm" },
  { name: "Enceladus", sound: "male", feel: "Breathy" },
  { name: "Iapetus", sound: "male", feel: "Clear" },
  { name: "Umbriel", sound: "male", feel: "Easy-going" },
  { name: "Algieba", sound: "male", feel: "Smooth" },
  { name: "Algenib", sound: "male", feel: "Gravelly" },
  { name: "Rasalgethi", sound: "male", feel: "Informative" },
  { name: "Alnilam", sound: "male", feel: "Firm" },
  { name: "Schedar", sound: "male", feel: "Even" },
  { name: "Achird", sound: "male", feel: "Friendly" },
  { name: "Zubenelgenubi", sound: "male", feel: "Casual" },
  { name: "Sadachbia", sound: "male", feel: "Lively" },
  { name: "Sadaltager", sound: "male", feel: "Knowledgeable" },
];

/** What every session used before there was a choice. Kept as the fallback so
 *  an account that never picks hears exactly what it heard before. */
export const DEFAULT_VOICE = "Puck";

/** The first pick for a face that reads as each. */
export const VOICE_FOR: Record<VoiceSound, string> = { female: "Kore", male: "Puck" };

const BY_NAME = new Map(VOICES.map((v) => [v.name.toLowerCase(), v]));

export function findVoice(name: unknown): Voice | null {
  if (typeof name !== "string") return null;
  return BY_NAME.get(name.trim().toLowerCase()) ?? null;
}

/** A voice name the setup frame may carry, or null. Never an arbitrary string. */
export function cleanVoice(name: unknown): string | null {
  return findVoice(name)?.name ?? null;
}

/** How the face in the photo reads, as far as a voice is concerned. */
export type Presents = VoiceSound | "unsure";

/** The voice a face starts with. "unsure" keeps the default rather than guessing. */
export function voiceForFace(presents: Presents): string {
  return presents === "unsure" ? DEFAULT_VOICE : VOICE_FOR[presents];
}

export function voicesBySound(sound: VoiceSound, all = false): Voice[] {
  return VOICES.filter((v) => v.sound === sound && (all || v.featured));
}

/** The line under the tiles saying where the current voice came from. */
export function voiceLine(o: { voice: string; auto: boolean; presents?: Presents | null }): string {
  const v = findVoice(o.voice);
  const name = v ? `${v.name} (${v.sound}, ${v.feel.toLowerCase()})` : o.voice;
  if (!o.auto) return `${name} — your pick.`;
  if (o.presents === "unsure") return `${name} — the photo didn't say clearly, so pick the one that fits.`;
  return `${name} — picked from your photo. Tap any voice to change it.`;
}

// --- what is remembered ------------------------------------------------------

export interface VoiceChoice {
  voice: string;
  /** True when the photo picked it; false once the owner chose by hand. */
  auto: boolean;
  /** The Anam face the choice was made for. */
  faceId: string;
  /** How that face read, when the photo made the pick. */
  presents?: Presents;
}

export function readVoiceChoice(raw: unknown): VoiceChoice | null {
  const o = raw as Partial<VoiceChoice> | null;
  const voice = cleanVoice(o?.voice);
  if (!voice) return null;
  const p = o?.presents;
  return {
    voice,
    auto: o?.auto === true,
    faceId: typeof o?.faceId === "string" ? o.faceId.slice(0, 120) : "",
    ...(p === "female" || p === "male" || p === "unsure" ? { presents: p } : {}),
  };
}

/**
 * Whether the photo may replace the stored voice.
 *
 * Only when the face changes. A voice chosen by hand is kept for as long as
 * that face is worn — a re-check of the same photo never undoes it — but a new
 * face gets a new pick, because a woman's photo speaking in the man's voice
 * picked for the last face is exactly the bug this file exists to fix.
 */
export function mayAutoPick(stored: VoiceChoice | null, faceId: string): boolean {
  if (!stored) return true;
  return stored.faceId !== faceId;
}

/** The voice a session opens with: a valid request, then the stored one, then the default. */
export function sessionVoice(requested: unknown, stored: VoiceChoice | null): string {
  return cleanVoice(requested) ?? stored?.voice ?? DEFAULT_VOICE;
}
