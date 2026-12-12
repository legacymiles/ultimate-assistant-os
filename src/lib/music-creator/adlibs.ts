// ---------------------------------------------------------------------------
// Artist Persona Studio — the ad-lib library.
//
// Ad-libs are not decoration. They have a category, a place in the song, and a
// frequency. A persona that says "Konvict!" after every line is a caricature;
// a persona that says it once, at the top of the intro and at the last chorus,
// is a performance. This module owns that vocabulary and the merge rules.
// ---------------------------------------------------------------------------

import {
  type AdLib,
  type AdLibCategory,
  type AdLibPlacement,
  type ArtistPersona,
  type ResearchAdlib,
} from "./persona";

export const ADLIB_CATEGORIES: { id: AdLibCategory; label: string; hint: string }[] = [
  { id: "signature", label: "Signature", hint: "The stamp everyone knows" },
  { id: "exclamation", label: "Exclamation", hint: "A short shout — yeah, uh, let's go" },
  { id: "spoken", label: "Spoken", hint: "A spoken aside, not a sung line" },
  { id: "background", label: "Background", hint: "A recurring backing phrase" },
  { id: "run", label: "Vocal run", hint: "A melisma or riff, no words" },
  { id: "breath", label: "Breath", hint: "An audible breath as punctuation" },
  { id: "call-response", label: "Call & response", hint: "An answer to the lead line" },
  { id: "hook", label: "Hook embellishment", hint: "A lift on the chorus" },
];

export const ADLIB_PLACEMENTS: { id: AdLibPlacement; label: string }[] = [
  { id: "intro", label: "Intro" },
  { id: "verse-start", label: "Verse start" },
  { id: "verse-end", label: "Verse end" },
  { id: "pre-chorus", label: "Pre-chorus" },
  { id: "chorus-start", label: "Chorus start" },
  { id: "chorus-end", label: "Chorus end" },
  { id: "bridge", label: "Bridge" },
  { id: "outro", label: "Outro" },
  { id: "any", label: "Anywhere" },
];

/**
 * True for something a singer would actually say, false for a description of
 * an ad-lib. The research model sometimes answers "spoken-word aside on the
 * intro" — that is a note, not a stamp, and putting it in the library makes the
 * performance plan speak stage directions over the record.
 */
export function isAdlibStamp(value: string): boolean {
  const text = String(value ?? "")
    .replace(/^["“”'‘’]+|["“”'‘’]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || text.length > 40) return false;
  if (text.split(/\s+/).length > 5) return false;
  if (/^(no|none|not)\b/i.test(text)) return false;
  if (/\b(ad-?lib|aside|pattern|repetition|vocal|background|hook|spoken|interjection|layer|phrase|chant|fill|effect)\b/i.test(text)) {
    return false;
  }
  return true;
}

let seq = 0;
export function adlibId(text = "adlib"): string {
  seq += 1;
  return `al_${Date.now().toString(36)}_${seq.toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
}

/** Turn the old flat `voice.adlibs` strings into real library entries. */
export function adlibsFromStrings(values: string[], source = "researched"): AdLib[] {
  const seen = new Set<string>();
  return values
    .map((v) => String(v ?? "").replace(/\s+/g, " ").trim())
    .filter((v) => v && v.length <= 80)
    .filter(isAdlibStamp)
    .filter((v) => {
      const key = v.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12)
    .map((text, i) => ({
      id: adlibId(),
      text,
      category: categoryFor(text, i),
      description: i === 0 ? "Signature vocal stamp" : "Recurring vocal stamp",
      placement: i === 0 ? "intro" : i % 2 === 0 ? "chorus-end" : "verse-end",
      frequency: i === 0 ? 0.6 : Math.max(0.15, 0.5 - i * 0.05),
      source,
      tags: ["researched"],
    }));
}

function categoryFor(text: string, index: number): AdLibCategory {
  const t = text.toLowerCase();
  if (/^(yeah|uh|oh|woah|hey|ay|let'?s go|come on)\b/.test(t)) return "exclamation";
  if (index === 0) return "signature";
  if (/\?$/.test(text)) return "call-response";
  return "spoken";
}

/** Append library entries without near-duplicates. Researched entries win. */
export function addAdlibs(existing: AdLib[], incoming: AdLib[]): AdLib[] {
  const out = [...existing];
  for (const item of incoming) {
    const text = item.text.toLowerCase();
    if (out.some((a) => a.text.toLowerCase().includes(text) || text.includes(a.text.toLowerCase()))) continue;
    out.push(item);
    if (out.length >= 16) break;
  }
  return out;
}

/** Merge researched/candidate entries into an existing library without dupes. */
export function mergeAdlibs(existing: AdLib[] | undefined, incoming: ResearchAdlib[]): AdLib[] {
  const out: AdLib[] = [...(existing ?? [])];
  const seen = new Set(out.map((a) => a.text.toLowerCase()));
  for (const item of incoming) {
    const text = String(item.text ?? "").replace(/\s+/g, " ").trim();
    const lower = text.toLowerCase();
    if (!text) continue;
    // "Na na na chant" and "Na na na chant pattern" are one library entry,
    // not two cards that do the same thing.
    const duplicate = seen.has(lower) || out.some((a) => {
      const other = a.text.toLowerCase();
      return other.includes(lower) || lower.includes(other);
    });
    if (duplicate) continue;
    seen.add(lower);
    out.push({
      id: adlibId(),
      text: text.slice(0, 80),
      category: item.category,
      description: item.description.slice(0, 220),
      placement: item.placement,
      frequency: Math.max(0, Math.min(1, item.frequency)),
      source: item.source,
      tags: ["researched"],
    });
    if (out.length >= 16) break;
  }
  return out;
}

/** The library's effective voice for one ad-lib. */
export function adlibAudioUrl(path: string | undefined): string | null {
  return path ? `/api/music-creator/persona-asset?path=${encodeURIComponent(path)}` : null;
}

/** How often this persona should use ad-libs, as a plain-English label. */
export function frequencyLabel(value: number): string {
  if (value <= 0.1) return "almost never";
  if (value <= 0.25) return "sparing";
  if (value <= 0.45) return "occasional";
  if (value <= 0.65) return "frequent";
  return "constant";
}

/** A sensible initial library for a persona that has none yet. */
export function ensureAdlibs(persona: ArtistPersona): AdLib[] {
  // Old personas may hold research notes in the text field; keep the stamps,
  // drop the descriptions, then fall back to the voice profile.
  const clean = (persona.adlibs ?? []).filter((a) => isAdlibStamp(a.text));
  if (clean.length) return clean;
  const fromVoice = adlibsFromStrings(persona.voice.adlibs, "voice profile");
  if (fromVoice.length) return fromVoice;
  // A universal performance vocabulary, clearly marked as a default rather
  // than presented as an artist's signature. Better than a plan that cannot
  // place a single ad-lib because the research did not name one.
  return adlibsFromStrings(["Yeah", "Uh", "Oh-oh"], "default").map((a) => ({
    ...a,
    description: "Default vocal stamp — edit it to match the artist.",
  }));
}
