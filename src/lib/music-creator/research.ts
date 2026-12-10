// ---------------------------------------------------------------------------
// Artist Persona Studio — the deep research dossier.
//
// The research stage is deliberately separate from the persona compiler. It
// reads public sources (catalogue, Wikipedia, MusicBrainz, web results), and
// answers one question: what is actually known about how this artist sounds,
// phrased, performed and arranged? The compiler then turns that dossier into
// the short profile the studio uses. Keeping them apart means the evidence can
// be shown, audited and cited instead of disappearing into a paragraph.
//
// The model is told to distinguish what a source says from what it merely
// believes. Anything it cannot evidence goes into the finding with a lower
// confidence, never into a fabricated quote.
// ---------------------------------------------------------------------------

import { isAdlibStamp } from "./adlibs";
import {
  type AdLibCategory,
  type AdLibPlacement,
  type ArtistCatalogue,
  type PerformanceProfile,
  type ResearchAdlib,
  type ResearchDossier,
  type ResearchFinding,
  type ResearchSection,
  type ResearchSource,
} from "./persona";

const SECTIONS: ResearchSection[] = [
  "identity",
  "voice",
  "technique",
  "cadence",
  "range",
  "pronunciation",
  "adlibs",
  "backing",
  "emotion",
  "writing",
  "harmonies",
  "variation",
  "production",
];

export interface ResearchSourceInput {
  title: string;
  url: string;
  provider: string;
  snippet?: string;
  text?: string;
  read?: boolean;
}

const SYSTEM = `You are an artist-research analyst inside a private music studio. You are given
public source material about ONE artist: catalogue facts, reference recordings, and web
pages. Your job is to produce an evidence-led dossier of their VOCAL AND PERFORMANCE
identity — the information a producer needs to direct a session in their manner.

This is not a biography and not a fan summary. Research, specifically:

1. voice — the recognizable timbre, range, register breaks, nasality, rasp, air, weight.
2. technique — how they sing or rap: breath support, runs, growls, falsetto, doubles, layering.
3. cadence — natural speaking rhythm and sung/rapped pocket, where phrases sit against the beat.
4. range — comfortable range and the transitions between chest, mix and head voice (only claim
   what sources or the recordings support).
5. pronunciation — vowel shapes, accent, slurring, clipped consonants, regional colour.
6. adlibs — signature stamps, exclamations, spoken asides, background phrases, call-and-response.
7. backing — recurring background vocals, stacks, choir, gang vocals, whispered layers.
8. emotion — how delivery changes for heartbreak, celebration, menace, tenderness, defiance.
9. writing — recurring subjects, sentence shapes, hook construction, perspective, rhyme habits.
10. harmonies — how doubles, thirds, octaves and stacked harmonies are used.
11. variation — how the delivery changes between records, eras, features and live takes.
12. production — the sonic world the voice sits in, only as far as it affects the vocal.

RULES
- Cite sources by their URL exactly as given. Never invent a URL.
- Distinguish "the source says" from "the recordings suggest". Put that distinction in the detail.
- Use what you know about the records when the web pages are thin, but label those claims
  "Studio inference:" and give them lower confidence. A dossier with specific, clearly-marked
  inference is more useful than ten sections that all say "not documented".
- Signature ad-libs are performance identifiers, not lyrics. If you know the artist's stamps
  from the records, include them even when no page spells them out; mark the source
  "studio inference". A stamp repeated across records is stronger evidence than a one-off.
- Never reproduce or paraphrase real lyrics. Refer to a song by title only.
- Do not present rumours, private life, legal trouble or unverified gossip as musical evidence.
- Confidence: a well-documented artist with several cited findings is 65–85 overall; an artist
  known mainly from the records is 45–65; an obscure or ambiguous name is 25–45.

Answer as JSON only:
{
  "summary": string,                     // 3–5 sentences, the performance identity
  "confidence": number,
  "findings": [{
    "section": "identity|voice|technique|cadence|range|pronunciation|adlibs|backing|emotion|writing|harmonies|variation|production",
    "title": string,                     // max 80 chars
    "detail": string,                    // max 700 chars, concrete and usable
    "evidence": string[],                // URLs from the supplied sources
    "confidence": number
  }],
  "adlibs": [{
    "text": string,                      // the ACTUAL sound, max 5 words, e.g. "Konvict!", "Oh-oh", "Na na na". Never a description like "spoken-word aside" or "vocal fill".
    "category": "signature|exclamation|spoken|background|run|breath|call-response|hook",
    "description": string,
    "placement": "intro|verse-start|verse-end|pre-chorus|chorus-start|chorus-end|bridge|outro|any",
    "frequency": number,                 // 0–1, how often it belongs
    "source": string                     // URL or "studio inference"
  }],
  "performance": {
    "emotion": string, "vibrato": string, "breathiness": string, "grit": string,
    "adlibFrequency": number, "harmonyDensity": number,
    "doubles": string, "runs": string, "phrasing": string, "notes": string
  }
}`;

export function researchSystem(): string {
  return SYSTEM;
}

export function researchUser(artist: string, catalogue: ArtistCatalogue | null, sources: ResearchSourceInput[]): string {
  const lines = [`Artist: ${artist}`];
  if (catalogue) {
    lines.push(`Catalogue name: ${catalogue.name}`);
    if (catalogue.genres?.length) lines.push(`Catalogue genres: ${catalogue.genres.join(", ")}`);
    if (catalogue.albums) lines.push(`Albums in catalogue: ${catalogue.albums}`);
    if (catalogue.topTracks?.length) {
      lines.push(`Known recordings: ${catalogue.topTracks.slice(0, 10).map((t) => t.title).join("; ")}`);
    }
    if (catalogue.source) lines.push(`Catalogue source: ${catalogue.source}`);
  }
  lines.push("", "SOURCE MATERIAL:");
  sources.slice(0, 12).forEach((source, i) => {
    lines.push(
      `[${i + 1}] ${source.title} — ${source.provider}${source.read ? " (page read)" : " (snippet only)"}`,
      `URL: ${source.url}`,
      source.text ? source.text.slice(0, 2_400) : source.snippet?.slice(0, 700) ?? "(no text)",
      "",
    );
  });
  lines.push(
    "Write the dossier from this material. Cite the numbered URLs. If the material is thin, say so.",
  );
  return lines.join("\n").slice(0, 24_000);
}

// ----- sanitising ----------------------------------------------------------

function text(value: unknown, max: number): string {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
}

const CATEGORIES = new Set<AdLibCategory>([
  "signature",
  "exclamation",
  "spoken",
  "background",
  "run",
  "breath",
  "call-response",
  "hook",
]);
const PLACEMENTS = new Set<AdLibPlacement>([
  "intro",
  "verse-start",
  "verse-end",
  "pre-chorus",
  "chorus-start",
  "chorus-end",
  "bridge",
  "outro",
  "any",
]);

export function sanitizeResearch(
  raw: Record<string, unknown>,
  input: {
    sources: ResearchSourceInput[];
    artist: string;
    searchProvider: string;
    queries: string[];
    catalogue?: ArtistCatalogue | null;
    now?: number;
  },
): ResearchDossier {
  const now = input.now ?? Date.now();
  const allowedUrls = new Set(input.sources.map((s) => s.url));
  const sources: ResearchSource[] = input.sources.slice(0, 12).map((s, i) => ({
    id: `s${i + 1}`,
    title: text(s.title, 160),
    url: s.url,
    provider: text(s.provider, 60),
    read: !!s.read,
    note: text(s.snippet, 220) || undefined,
  }));

  const findings: ResearchFinding[] = Array.isArray(raw.findings)
    ? (raw.findings as Record<string, unknown>[])
        .filter((f) => f && typeof f === "object")
        .slice(0, 18)
        .map((f, i) => {
          const section = SECTIONS.includes(f.section as ResearchSection)
            ? (f.section as ResearchSection)
            : "identity";
          const evidence = Array.isArray(f.evidence)
            ? (f.evidence as unknown[])
                .map((u) => String(u))
                .filter((u) => allowedUrls.has(u))
                .slice(0, 6)
            : [];
          return {
            id: `rf${i + 1}`,
            section,
            title: text(f.title, 90) || "Finding",
            detail: text(f.detail, 700),
            evidence,
            confidence: num(f.confidence, 50),
          };
        })
        .filter((f) => f.detail)
    : [];

  const adlibs: ResearchAdlib[] = Array.isArray(raw.adlibs)
    ? (raw.adlibs as Record<string, unknown>[])
        .filter((a) => a && typeof a === "object" && isAdlibStamp(text(a.text, 40)))
        .slice(0, 12)
        .map((a) => ({
          text: text(a.text, 40),
          category: CATEGORIES.has(a.category as AdLibCategory) ? (a.category as AdLibCategory) : "signature",
          description: text(a.description, 180),
          placement: PLACEMENTS.has(a.placement as AdLibPlacement) ? (a.placement as AdLibPlacement) : "any",
          frequency: Math.max(0, Math.min(1, Number(a.frequency) || 0.3)),
          source: text(a.source, 240) || "studio inference",
        }))
    : [];

  const p = (raw.performance ?? {}) as Record<string, unknown>;
  const performance: Partial<PerformanceProfile> = {
    emotion: text(p.emotion, 120),
    vibrato: text(p.vibrato, 120),
    breathiness: text(p.breathiness, 120),
    grit: text(p.grit, 120),
    adlibFrequency: Math.max(0, Math.min(1, Number(p.adlibFrequency) || 0.35)),
    harmonyDensity: Math.max(0, Math.min(1, Number(p.harmonyDensity) || 0.3)),
    doubles: text(p.doubles, 180),
    runs: text(p.runs, 180),
    phrasing: text(p.phrasing, 180),
    notes: text(p.notes, 480),
  };

  const references = (input.catalogue?.topTracks ?? []).slice(0, 8).map((t) => ({
    title: t.title,
    year: t.year,
    note: "Catalogue reference",
  }));

  return {
    summary: text(raw.summary, 1_200),
    findings,
    sources,
    adlibs,
    performance,
    references,
    // Evidence and model knowledge both count. A dossier shouldn't be marked
    // 15% just because a blog did not use the word "timbre" — but an empty
    // dossier must not look confident either.
    confidence: findings.length
      ? Math.min(95, Math.max(35, Math.round((num(raw.confidence, 50) + evidenceCap(findings)) / 2)))
      : Math.min(30, num(raw.confidence, 25)),
    researchedAt: now,
    searchProvider: input.searchProvider,
    queries: input.queries.slice(0, 12),
  };
}

function evidenceCap(findings: ResearchFinding[]): number {
  const cited = findings.filter((f) => f.evidence.length > 0).length;
  if (!findings.length) return 25;
  return Math.min(95, 40 + Math.round((cited / findings.length) * 55));
}

/** Compact text for the persona compiler and for the UI's "what we read" line. */
export function researchToPrompt(dossier: ResearchDossier | null | undefined): string {
  if (!dossier) return "";
  const findings = dossier.findings
    .map((f) => `- [${f.section}] ${f.title}: ${f.detail} (${f.confidence}%)${f.evidence.length ? ` [${f.evidence.join(", ")}]` : ""}`)
    .join("\n");
  const adlibs = dossier.adlibs.map((a) => `- "${a.text}" · ${a.category} · ${a.placement} · ${a.frequency}`).join("\n");
  return [
    `RESEARCH SUMMARY: ${dossier.summary}`,
    `CONFIDENCE: ${dossier.confidence}%`,
    "FINDINGS:",
    findings,
    "AD-LIBS:",
    adlibs || "- none found",
    "PERFORMANCE:",
    JSON.stringify(dossier.performance),
  ].join("\n");
}
