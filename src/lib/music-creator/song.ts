// ---------------------------------------------------------------------------
// Music Creator — turning a persona + a brief into a song plan.
//
// A plan is the three things the renderer actually needs (style, lyrics, a
// title) plus the two things a producer wants to see (ad-libs and notes). It
// is deliberately separate from the persona: the persona is stable, the plan
// is per-song, and a revision must not quietly edit the artist.
//
// What the plan is NOT allowed to do is reproduce a real song. The model is
// told to write new words, and the style line describes the sound rather than
// naming the artist. That is both the legal line and the practical one: YuE2
// responds to "glossy 2000s R&B, 96 BPM, 808 and hand percussion", not to a
// name it cannot look up.
// ---------------------------------------------------------------------------

import type { ArtistPersona } from "./persona";
import { adlibScript, fitStyleLine, personaStyleLine } from "./persona";

export type SongMode = "idea" | "lyrics" | "instrumental";

export interface SongInput {
  mode: SongMode;
  brief: string;
  /** The words the artist must perform, in lyrics mode. */
  lyrics?: string;
  language?: string;
  /** Ask for a hook-first pop length rather than a full arrangement. */
  length?: "short" | "full";
}

export interface SongPlan {
  title: string;
  style: string;
  lyrics: string;
  adlibs: string[];
  notes: string;
  /** The persona this plan was written for, for the session header. */
  personaId?: string;
  /** The input mode the plan was written for, so switching tabs cannot reuse it. */
  mode?: SongMode;
}

const SYSTEM = `You are a songwriter and producer inside a private music studio. You write a
complete song for a SPECIFIC ARTIST PERSONA described in the prompt. The persona is a
style direction, not a real recording: you are writing new words and a new arrangement
in its manner.

What the song generator receives:
  style   one line of prose: language, genre, instruments, vocal character, tempo in BPM,
          production feel. Max 1,000 characters. No section tags, no lyrics, no stage
          directions, no artist names. A name makes the model guess; the sound makes it work.
  lyrics  section tags on their own line — [Intro] [Verse] [Pre-Chorus] [Chorus] [Bridge]
          [Outro] — with ONLY the words that should be sung underneath. Blank line between
          sections. Never put production notes, timings or commentary in the lyrics.

Rules that matter:
  • Never reproduce, paraphrase or quote the lyrics of a real song.
  • Never name the artist in the style line or in the lyrics.
  • Write in the persona's themes, vocabulary and perspective, not a generic pop voice.
  • A chorus repeats; a verse moves the story. Keep lines singable.
  • Ad-libs are short vocal stamps ("Konvict!", "Oh-oh", "Yeah!"), 3–6 of them, never
    full lines and never real song lines.
  • An intro may be one short line, but never four repeated filler syllables. If there is
    nothing to say yet, put [Intro] and go straight to the first verse.
  • Do not pad the lyric sheet with repeated "na na na" or "oh oh oh" lines to fill time.

Answer as JSON only:
{"title": string, "style": string, "lyrics": string, "adlibs": string[], "notes": string}
"notes" is 1–3 lines for the human about the form and the production choices.`;

export function songSystem(): string {
  return SYSTEM;
}

export function songUser(persona: ArtistPersona, input: SongInput): string {
  const style = personaStyleLine(persona, input.mode === "instrumental" ? "instrumental" : "", {
    instrumental: input.mode === "instrumental",
    language: input.language,
  });
  const performance = persona.performance;
  const adlibs = (persona.adlibs ?? []).slice(0, 8);
  const lines: string[] = [
    `Artist persona: ${persona.artist}`,
    `Identity: ${persona.tagline}. ${persona.summary}`,
    `Voice: ${[persona.voice.tone, persona.voice.timbre, persona.voice.range].filter(Boolean).join("; ")}`,
    `Delivery: ${[persona.voice.delivery, persona.voice.cadence, persona.voice.flow].filter(Boolean).join("; ")}`,
    `Writing: ${persona.writing.themes.join(", ")}. ${persona.writing.structure} ${persona.writing.hooks}`,
    `Production: ${persona.production.genres.join(", ")}. ${persona.production.bpm} BPM. ${persona.production.instrumentation.join(", ")}. ${persona.production.mix}`,
    performance
      ? `Performance profile: ${performance.emotion}; phrasing ${performance.phrasing}; harmony ${performance.harmonyDensity}; ad-libs ${performance.adlibFrequency}.`
      : "",
    adlibs.length
      ? `Ad-lib library (use as vocabulary, never after every line): ${adlibs.map((a) => `"${a.text}" (${a.category}, ${a.placement})`).join("; ")}`
      : "",
    `Start from this style line (refine it, keep it under 1,000 characters, never name the artist): ${style}`,
  ].filter(Boolean);
  if (input.mode === "lyrics" && input.lyrics?.trim()) {
    lines.push(
      `The words are already written and MUST be kept. Add or fix section tags only, never rewrite a line:\n${input.lyrics}`,
    );
  } else if (input.mode === "instrumental") {
    lines.push("Instrumental: write no lyrics at all, and make the style line say instrumental with no lead vocal.");
  } else {
    lines.push(`The idea: ${input.brief || "a song worth finishing"}`);
  }
  if (input.length === "short") lines.push("Keep it to a hook-first short form: intro, verse, chorus, verse, chorus.");
  return lines.join("\n\n");
}

// ----- sanitising ----------------------------------------------------------

function text(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function lines(value: unknown, max: number, itemMax = 40): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    const item = text(raw, itemMax);
    if (!item || seen.has(item.toLowerCase())) continue;
    seen.add(item.toLowerCase());
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

/** Strip the two things that ruin a render: notes inside lyrics, and empty sections. */
export function tidySongLyrics(lyrics: string): string {
  return String(lyrics ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => !/^\s*[({[]?\s*(note|production|instrument\w*|guitar|drums?|synth|beat|mix)\s*:/i.test(line))
    .filter((line) => !/^\s*\((?![^)]*\b(hey|yeah|oh|uh|woah)\b)[^)]{0,100}\)\s*$/i.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** True when there is at least one section tag and one sung line. */
export function hasUsableLyrics(lyrics: string): boolean {
  const tags = lyrics.match(/^\[[^\]]+\]\s*$/gm) ?? [];
  const words = lyrics
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^\[[^\]]+\]$/.test(l));
  return tags.length >= 2 && words.length >= 4;
}

export function sanitizeSongPlan(
  raw: Record<string, unknown>,
  persona: ArtistPersona,
  input: SongInput,
): SongPlan {
  const modelStyle = text(raw.style, 1_200);
  const fallback = personaStyleLine(persona, input.mode === "instrumental" ? "instrumental" : input.brief, {
    instrumental: input.mode === "instrumental",
    language: input.language,
  });
  // An instrumental request is a hard constraint: a model that forgot to say
  // "no lead vocal" must not put a singer on the bed.
  const style = fitStyleLine(
    [modelStyle || fallback, input.mode === "instrumental" && !/instrumental/i.test(modelStyle) ? "instrumental, no lead vocal" : ""]
      .filter(Boolean)
      .join(", "),
  );
  const lyrics =
    input.mode === "lyrics" && input.lyrics?.trim()
      ? tidySongLyrics(input.lyrics)
      : input.mode === "instrumental"
        ? ""
        : tidySongLyrics(String(raw.lyrics ?? ""));
  return {
    title: text(raw.title, 80) || titleFromBrief(input.brief || persona.artist),
    style,
    lyrics,
    adlibs: lines(raw.adlibs, 6).length ? lines(raw.adlibs, 6) : adlibScript(persona).split("\n").slice(0, 3),
    notes: text(raw.notes, 800),
    personaId: persona.id,
    mode: input.mode,
  };
}

export function titleFromBrief(brief: string): string {
  const words = brief
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !/^(a|an|the|and|of|about|making|song|with|for|in|on|to)$/i.test(w))
    .slice(0, 4);
  const title = words.join(" ").trim();
  return title ? title.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60) : "Untitled";
}

// ----- the offline plan ----------------------------------------------------

/**
 * A usable plan with no AI key.
 *
 * For lyrics mode that is genuinely complete: the words are the user's, the
 * style line is the persona's, and the only thing missing is a written hook.
 * For idea mode it is a scaffold, labelled as such — never a pretend song.
 */
export function offlineSongPlan(persona: ArtistPersona, input: SongInput): SongPlan {
  const instrumental = input.mode === "instrumental";
  const style = personaStyleLine(persona, instrumental ? "instrumental" : input.brief, {
    instrumental,
    language: input.language,
  });
  const given = input.mode === "lyrics" && input.lyrics?.trim() ? tidySongLyrics(input.lyrics) : "";
  const seed = input.brief.trim() || "write the first line here";
  const scaffold = ["[Verse]", seed, "", "[Chorus]", seed, "", "[Verse]", "…", "", "[Chorus]", seed, "", "[Bridge]", "…"]
    .join("\n")
    .trim();
  return {
    title: titleFromBrief(input.brief || persona.artist),
    style,
    lyrics: instrumental ? "" : given || scaffold,
    adlibs: adlibScript(persona).split("\n").filter(Boolean).slice(0, 4),
    notes: given
      ? "Local plan: your lyrics and the persona's style line. No AI key, so no changes were made to your words or the arrangement."
      : "Local plan: the persona's style line and a blank lyric scaffold. Add an AI key to have the song written.",
    personaId: persona.id,
    mode: input.mode,
  };
}
