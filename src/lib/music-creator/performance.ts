// ---------------------------------------------------------------------------
// Artist Persona Studio — vocal performance intelligence.
//
// A block of lyrics is not a performance. This module turns the words and the
// persona into a plan: what is sung, rapped or spoken, which words are pushed,
// where a line breathes, which vowels stretch, where the harmony stacks, and
// where an ad-lib belongs. The plan is deterministic, inspectable and editable;
// the model is not asked to invent a performance silently.
//
// The plan feeds two different engines honestly:
//   • YuE2 gets the plan as style/direction, because its API accepts a style
//     line and lyrics, not per-word phonemes.
//   • Fish/AuK get the spoken lines and ad-libs, because they accept direction
//     and a cloned voice.
// The annotated sheet is shown to the user either way.
// ---------------------------------------------------------------------------

import {
  type AdLib,
  type AdLibCategory,
  type ArtistPersona,
  type PerformanceCue,
  type PerformanceLine,
  type PerformanceMode,
  type PerformancePlan,
  type PerformanceProfile,
  type PerformanceSection,
} from "./persona";

const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "than", "so", "to", "of", "in", "on", "at",
  "for", "with", "from", "by", "as", "is", "are", "was", "were", "be", "been", "being", "am",
  "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them", "my", "your",
  "his", "its", "our", "their", "this", "that", "these", "those", "not", "no", "yeah", "oh",
]);

const SECTION_ENERGY: Record<string, number> = {
  intro: 0.25,
  verse: 0.48,
  "pre-chorus": 0.66,
  prechorus: 0.66,
  chorus: 0.9,
  hook: 0.9,
  bridge: 0.36,
  outro: 0.3,
  interlude: 0.3,
  refrain: 0.85,
};

/** Everything a persona needs to direct a performance, with sane defaults. */
export function performanceProfileFor(persona: ArtistPersona): PerformanceProfile {
  const p: Partial<PerformanceProfile> = persona.performance ?? {};
  const flow = `${persona.voice.flow} ${persona.voice.delivery}`.toLowerCase();
  return {
    emotion: p.emotion || "warm, direct",
    vibrato: p.vibrato || "narrow, used at phrase ends",
    breathiness: p.breathiness || "clean centre with air on the top notes",
    grit: p.grit || (flow.includes("rasp") || flow.includes("grit") ? "light rasp on stressed words" : "clean"),
    adlibFrequency:
      typeof p.adlibFrequency === "number"
        ? p.adlibFrequency
        : Math.min(0.8, Math.max(0.1, persona.adlibs?.length ? 0.4 : 0.25)),
    harmonyDensity: typeof p.harmonyDensity === "number" ? p.harmonyDensity : 0.35,
    doubles: p.doubles || "doubles on the chorus lead, single on verses",
    runs: p.runs || "short runs at phrase ends, never on every line",
    phrasing: p.phrasing || persona.voice.cadence || "conversational, slightly behind the beat",
    notes: p.notes || "",
  };
}

export function parseSections(lyrics: string): { label: string; lines: string[] }[] {
  const out: { label: string; lines: string[] }[] = [];
  let current: { label: string; lines: string[] } = { label: "Verse", lines: [] };
  for (const raw of String(lyrics ?? "").replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    const tag = line.match(/^\[([^\]]+)\]$/);
    if (tag) {
      if (current.lines.length) out.push(current);
      current = { label: tag[1].trim(), lines: [] };
      continue;
    }
    // A blank line is spacing inside a section, not a new section. Section
    // tags are the boundary; treating every blank line as one split a normal
    // verse-chorus lyric into ten "sections" and mis-timed the ad-lib cues.
    if (!line) continue;
    current.lines.push(line);
  }
  if (current.lines.length) out.push(current);
  return out.length ? out : [{ label: "Verse", lines: [] }];
}

function sectionKind(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes("pre")) return "pre-chorus";
  if (lower.includes("chorus") || lower.includes("hook")) return "chorus";
  if (lower.includes("verse")) return "verse";
  if (lower.includes("bridge")) return "bridge";
  if (lower.includes("intro")) return "intro";
  if (lower.includes("outro")) return "outro";
  return lower.replace(/[^a-z-]/g, "") || "verse";
}

function words(line: string): string[] {
  return line
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function emphasisIn(line: string): string[] {
  const all = words(line);
  const candidates = all
    .map((w) => w.replace(/^['"]|['"]$/g, ""))
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w.toLowerCase()));
  const chosen: string[] = [];
  if (candidates[0]) chosen.push(candidates[0]);
  const last = candidates[candidates.length - 1];
  if (last && last !== chosen[0]) chosen.push(last);
  return chosen.slice(0, 3);
}

function modeFor(section: string, persona: ArtistPersona, profile: PerformanceProfile): PerformanceMode {
  const text = `${persona.voice.flow} ${persona.voice.delivery} ${persona.production.genres.join(" ")} ${profile.phrasing}`.toLowerCase();
  const rap = /rap|drill|trap|spoken|chant/.test(text);
  const kind = sectionKind(section);
  if (kind === "chorus") return "sung";
  if (kind === "bridge") return "half-sung";
  if (kind === "verse" && rap) return "rapped";
  if (kind === "intro" && /spoken/.test(text)) return "spoken";
  return "sung";
}

function stretchIn(line: string, mode: PerformanceMode): string[] {
  if (mode === "spoken") return [];
  const all = words(line);
  const last = all[all.length - 1]?.replace(/[^\p{L}]/gu, "");
  if (!last || last.length < 3) return [];
  return [last];
}

function pauseAfter(line: string): number {
  if (/[!?]$/.test(line)) return 420;
  if (/[.,;:]$/.test(line)) return 220;
  if (/[-—]$/.test(line)) return 180;
  return 120;
}

/**
 * Build the performance plan.
 *
 * `energy` and `notes` are guidance for the engines and the human; the
 * per-line values are what the annotated sheet and the ad-lib planner use.
 */
export function planPerformance(
  lyrics: string,
  persona: ArtistPersona,
  opts: { adlibs?: AdLib[]; intensity?: number; generatedAt?: number } = {},
): PerformancePlan {
  const profile = performanceProfileFor(persona);
  const adlibs = (opts.adlibs ?? persona.adlibs ?? []).filter((a) => a.text.trim());
  const sections = parseSections(lyrics);
  const intensity = Math.max(0.3, Math.min(1.5, opts.intensity ?? 1));

  const plannedSections: PerformanceSection[] = sections.map((section) => {
    const kind = sectionKind(section.label);
    const energy = Math.min(1, (SECTION_ENERGY[kind] ?? 0.5) * intensity);
    const mode = modeFor(section.label, persona, profile);
    const lines: PerformanceLine[] = section.lines.map((line, i) => ({
      text: line,
      mode,
      emphasis: emphasisIn(line),
      stretch: stretchIn(line, mode),
      pauseAfterMs: Math.round(pauseAfter(line) * (kind === "chorus" ? 1.1 : 1)),
      breathBefore: i === 0 || (i > 0 && section.lines[i - 1].split(/\s+/).length > 9),
      pitch: kind === "chorus" ? "rise into the chorus, hold the top note" : kind === "verse" ? "stay low, fall at the line end" : "float, then settle",
      emotion: sectionEmotion(kind, profile),
      harmony: kind === "chorus" && profile.harmonyDensity > 0.25,
      double: kind === "chorus" ? profile.harmonyDensity > 0.15 : false,
      adlib: undefined,
    }));
    return {
      label: section.label,
      tone: sectionEmotion(kind, profile),
      energy,
      lines,
    };
  });

  // Ad-libs belong at edges, not after every line. The budget is driven by the
  // persona's frequency and the number of sections, and a cue is only placed
  // where the library has something that matches the section.
  const cues = placeCues(plannedSections, adlibs, profile.adlibFrequency);
  for (const cue of cues) {
    const section = plannedSections.find((s) => s.label === cue.section);
    if (!section) continue;
    const lineIndex = cue.at === "start" ? 0 : section.lines.length - 1;
    if (section.lines[lineIndex] && !section.lines[lineIndex].adlib) section.lines[lineIndex].adlib = cue.text;
  }

  const styleDirection = [
    `Performance: ${profile.phrasing}.`,
    profile.emotion ? `Emotion: ${profile.emotion}.` : "",
    profile.doubles ? `Doubles: ${profile.doubles}.` : "",
    profile.harmonyDensity > 0.2 ? "Stacked harmonies on the choruses." : "Sparse harmony, keep the lead exposed.",
    cues.length ? `Ad-libs at ${cues.map((c) => `${c.section} ${c.at}`).join(", ")} — never every line.` : "No ad-libs in this pass.",
    "Leave breaths at the line ends; do not crowd the phrasing.",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 600);

  return {
    sections: plannedSections,
    cues,
    notes: [
      `${plannedSections.length} sections, ${plannedSections.reduce((n, s) => n + s.lines.length, 0)} lines.`,
      cues.length ? `${cues.length} ad-lib cue${cues.length === 1 ? "" : "s"} placed at section edges.` : "No ad-lib cues.",
      "The sung lead is YuE2; spoken lines and ad-libs use the cloned voice.",
    ].join(" "),
    styleDirection,
    generatedAt: opts.generatedAt ?? Date.now(),
  };
}

function sectionEmotion(kind: string, profile: PerformanceProfile): string {
  const base = profile.emotion || "warm";
  if (kind === "chorus") return `${base}, open and lifted`;
  if (kind === "bridge") return `${base}, exposed`;
  if (kind === "verse") return `${base}, conversational`;
  if (kind === "intro") return `${base}, close`;
  return base;
}

function placementFor(kind: string): "chorus-end" | "verse-end" | "pre-chorus" | "bridge" | "outro" | "intro" | "any" {
  if (kind === "chorus") return "chorus-end";
  if (kind === "verse") return "verse-end";
  if (kind === "pre-chorus") return "pre-chorus";
  if (kind === "bridge") return "bridge";
  if (kind === "outro") return "outro";
  if (kind === "intro") return "intro";
  return "any";
}

function fitsPlacement(adlib: AdLib, placement: string): boolean {
  return adlib.placement === placement || adlib.placement === "any";
}

function placeCues(sections: PerformanceSection[], adlibs: AdLib[], frequency: number): PerformanceCue[] {
  if (!sections.length || !adlibs.length) return [];
  const budget = Math.max(1, Math.min(6, Math.round(frequency * 8)));
  const cues: PerformanceCue[] = [];
  const used = new Set<string>();
  for (const section of sections) {
    if (cues.length >= budget) break;
    const kind = sectionKind(section.label);
    if (!section.lines.length) continue;
    const placement = placementFor(kind);
    const candidates = adlibs.filter((a) => fitsPlacement(a, placement) && !used.has(a.id));
    if (!candidates.length) continue;
    // Prefer higher-frequency library items; ties stay stable.
    const chosen = [...candidates].sort((a, b) => b.frequency - a.frequency)[0];
    used.add(chosen.id);
    cues.push({
      section: section.label,
      at: kind === "chorus" || kind === "verse" ? "end" : "start",
      text: chosen.text,
      category: chosen.category,
      reason: `${placement} cue from the ad-lib library`,
    });
  }
  return cues;
}

/** An annotated sheet for the UI; words are never changed, only marked. */
export function annotatedLines(plan: PerformancePlan): string {
  return plan.sections
    .map((section) => {
      const body = section.lines
        .map((line) => {
          const marks = [
            line.emphasis.length ? `emphasis: ${line.emphasis.join(", ")}` : "",
            line.stretch.length ? `hold: ${line.stretch.join(", ")}` : "",
            line.breathBefore ? "breath" : "",
            line.mode !== "sung" ? line.mode : "",
            line.adlib ? `ad-lib: ${line.adlib}` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return `  ${line.text}${marks ? `\n    (${marks})` : ""}`;
        })
        .join("\n");
      return `[${section.label}] ${section.tone} · energy ${Math.round(section.energy * 100)}%\n${body}`;
    })
    .join("\n\n");
}

/** What the ad-lib layer should perform, and how many cues survived the budget. */
export function adlibScriptFromPlan(plan: PerformancePlan): { text: string; count: number } {
  const texts = plan.cues.map((c) => c.text).filter(Boolean);
  return { text: texts.join(". ").slice(0, 400), count: texts.length };
}

/** Compact direction for YuE2's style line. */
export function performanceStyleLine(plan: PerformancePlan): string {
  return plan.styleDirection;
}
