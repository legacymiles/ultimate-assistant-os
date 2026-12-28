// ---------------------------------------------------------------------------
// Soundprint → Create Music.
//
// What the AI Producer is handed when a song is made with one or more
// Soundprints. Three rules, each one a way this goes wrong if it is left to a
// prompt:
//
//   1  THE FULL PROMPT GOES, NOT THE OVERVIEW. The overview is for a person.
//      The producer gets every section A–L, verbatim.
//   2  THE NEW REQUEST WINS POINT BY POINT. A Soundprint is a starting identity;
//      "make the second voice female" overrides its vocalist line and leaves
//      everything else standing. The saved Soundprint itself is never touched.
//   3  TWO SOUNDPRINTS ARE RECONCILED, NOT STAPLED. Where they disagree on
//      something that cannot be averaged — tempo, how many singers, the genre —
//      the conflict is named and resolved here, in code, so the producer is
//      never handed "96 BPM" and "140 BPM" and left to pick one at random.
//
// Pure, tested in soundprint.test.ts.
// ---------------------------------------------------------------------------

import { compactStyle, fullPrompt } from "./spec";
import type { SoundprintSpec } from "./types";

/** What the browser sends the produce route: the full spec of each picked Soundprint, at the version picked. */
export interface SoundprintForSong {
  id: string;
  name: string;
  version: number;
  spec: SoundprintSpec;
}

export interface Conflict {
  field: string;
  values: { name: string; value: string }[];
  /** What the producer is told to do, in one line. */
  resolution: string;
}

/** Things two Soundprints can disagree on that must be decided, not blended. */
export function conflictsBetween(prints: SoundprintForSong[], idea: string): Conflict[] {
  if (prints.length < 2) return [];
  const [primary] = prints;
  const said = idea.toLowerCase();
  const out: Conflict[] = [];

  const bpms = prints.map((p) => ({ name: p.name, bpm: p.spec.profile.bpm }));
  const known = bpms.filter((b): b is { name: string; bpm: number } => typeof b.bpm === "number");
  if (known.length >= 2) {
    const lo = Math.min(...known.map((b) => b.bpm));
    const hi = Math.max(...known.map((b) => b.bpm));
    // A half-time feel at 70 and a straight 140 are the same grid — not a conflict.
    const sameGrid = known.every((b) => [1, 2, 0.5].some((r) => Math.abs(b.bpm * r - known[0].bpm) <= 4));
    if (hi - lo > 8 && !sameGrid) {
      const asked = /\b\d{2,3}\s*bpm\b|\b(faster|slower|uptempo|up-tempo|downtempo)\b/.test(said);
      out.push({
        field: "Tempo",
        values: known.map((b) => ({ name: b.name, value: `${b.bpm} BPM` })),
        resolution: asked
          ? "The new request names its own tempo — use that, and keep each Soundprint's groove feel at the new speed."
          : `Use ${primary.name}'s ${primary.spec.profile.bpm ?? known[0].bpm} BPM as the grid; take the other's groove ideas, not its tempo.`,
      });
    }
  }

  const singers = prints.map((p) => ({ name: p.name, n: p.spec.profile.vocalists.length }));
  if (new Set(singers.map((s) => s.n).filter((n) => n > 0)).size > 1) {
    out.push({
      field: "Vocalists",
      values: singers.map((s) => ({ name: s.name, value: s.n ? `${s.n} vocalist${s.n > 1 ? "s" : ""}` : "not set" })),
      resolution: /\b(duet|two (singers|voices|vocalists)|male and female|female and male|answer(s|ing)?|call[- ]and[- ]response)\b/.test(said)
        ? "The new request describes the voices — follow it."
        : `Keep the larger cast (${Math.max(...singers.map((s) => s.n))} voices) so a call-and-response or vocal exchange in either Soundprint still has someone to answer.`,
    });
  }

  const genres = prints.map((p) => ({ name: p.name, g: p.spec.profile.genres[0] ?? "" })).filter((x) => x.g);
  if (genres.length >= 2 && new Set(genres.map((x) => x.g.toLowerCase())).size > 1) {
    out.push({
      field: "Genre",
      values: genres.map((x) => ({ name: x.name, value: x.g })),
      resolution: `${primary.name}'s ${genres.find((x) => x.name === primary.name)?.g ?? genres[0].g} is the home genre; borrow the other's techniques into it rather than splitting the song between two genres.`,
    });
  }

  const energies = prints.map((p) => ({ name: p.name, e: p.spec.profile.energy }));
  if (Math.max(...energies.map((x) => x.e)) - Math.min(...energies.map((x) => x.e)) >= 4) {
    out.push({
      field: "Energy",
      values: energies.map((x) => ({ name: x.name, value: `${x.e}/10` })),
      resolution: "Use the calmer one for verses and the hotter one for choruses — the contrast becomes the arrangement.",
    });
  }
  return out;
}

/**
 * The block that goes into the producer's and the engineer's prompts.
 *
 * Long on purpose. The engine downstream only takes 1,000 characters of style,
 * which is exactly why the Soundprint goes to the producer whole: the producer
 * is the one who decides which of its instructions earn a place in those
 * thousand characters, and which go into the lyrics' structure tags, the vocal
 * direction and the arrangement.
 */
export function soundprintBlock(prints: SoundprintForSong[], idea: string): string {
  if (!prints.length) return "";
  const conflicts = conflictsBetween(prints, idea);
  const parts: string[] = [];
  parts.push(
    prints.length === 1
      ? `SOUNDPRINT — the musical identity the user picked for this song ("${prints[0].name}", version ${prints[0].version}).`
      : `SOUNDPRINTS — the user picked ${prints.length} saved musical identities to combine. "${prints[0].name}" is the primary.`,
  );
  parts.push(
    "HOW TO USE IT: build the record on this identity. The user's new request (above) is newer and more specific — wherever it changes a point (a voice, the genre, the subject, the energy, the instrumentation), the request wins on that point and every other Soundprint instruction still stands. Never drop a Soundprint's chorus construction, vocal interaction or negative instructions unless the request explicitly replaces them. Never name an artist.",
  );
  for (const p of prints) parts.push(`----- ${p.name} (v${p.version}) -----\n${fullPrompt(p.spec)}`);
  if (conflicts.length) {
    parts.push(
      `WHERE THE SOUNDPRINTS DISAGREE — decided, follow these:\n${conflicts
        .map((c) => `- ${c.field}: ${c.values.map((v) => `${v.name} = ${v.value}`).join(" vs ")}. ${c.resolution}`)
        .join("\n")}`,
    );
  }
  return parts.join("\n\n");
}

/** For the rule-based producer (no AI key): the Soundprint's style line in front of the user's words. */
export function offlineStyle(prints: SoundprintForSong[], style: string): string {
  const lead = prints.map((p) => compactStyle(p.spec, 360)).filter(Boolean).join(". ");
  return [lead, style.trim()].filter(Boolean).join(". ");
}

/** Words a Soundprint cannot lose on the way to the engine — checked by the producer's QC. */
export function signatureTerms(spec: SoundprintSpec): string[] {
  const words = [
    ...spec.profile.genres.slice(0, 1),
    ...spec.profile.vocalArrangement.slice(0, 2),
    spec.profile.chorusArchitecture,
  ]
    .join(" ")
    .toLowerCase();
  const terms = ["call-and-response", "call and response", "duet", "harmon", "gang vocal", "ad-lib", "half-time", "four-on-the-floor", "breakdown", "drop", "whisper", "layered", "answer"];
  const found = terms.filter((t) => words.includes(t));
  const genre = spec.profile.genres[0]?.toLowerCase();
  return [...new Set([...(genre ? [genre] : []), ...found])].slice(0, 4);
}
