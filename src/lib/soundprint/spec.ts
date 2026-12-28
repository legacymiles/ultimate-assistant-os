// ---------------------------------------------------------------------------
// Soundprint — the spec: reading what a brain wrote, applying a change to it,
// writing the full prompt out, and the rules that keep it honest.
//
// Pure. The brain answers JSON; nothing it says is trusted until it has come
// through `coerceSpec` or `applyPatch`, which is where a missing section, an
// artist name or a quoted lyric line is caught — in code, not on the model's
// word.
// ---------------------------------------------------------------------------

import {
  PROMPT_SECTIONS,
  TECHNIQUE_KINDS,
  type Evidence,
  type PromptSectionId,
  type PromptSections,
  type SoundprintRecord,
  type SoundprintSpec,
  type SoundprintSummary,
  type StructuredProfile,
  type Technique,
  type TechniqueKind,
} from "./types";

export const SECTION_IDS: PromptSectionId[] = PROMPT_SECTIONS.map((s) => s.id);
const EVIDENCE: Evidence[] = ["measured", "heard", "needs-confirmation", "chosen"];

const str = (v: unknown, max = 4000): string =>
  typeof v === "string" ? v.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim().slice(0, max) : "";
const list = (v: unknown, n = 12, max = 160): string[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => str(x, max)).filter(Boolean))].slice(0, n) : [];
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function emptyProfile(): StructuredProfile {
  return {
    genres: [],
    subgenres: [],
    bpm: null,
    bpmEvidence: null,
    feel: "",
    key: null,
    energy: 5,
    mood: [],
    vocalists: [],
    vocalArrangement: [],
    instruments: [],
    chorusArchitecture: "",
    songwritingTechniques: [],
    productionTechniques: [],
    arrangement: [],
    emotion: "",
  };
}

export function emptySections(): PromptSections {
  return Object.fromEntries(SECTION_IDS.map((id) => [id, ""])) as PromptSections;
}

/** The section a brain named, however it spelled it: "E", "chorus", "E. Chorus and hook". */
export function sectionIdOf(key: string): PromptSectionId | null {
  const k = key.trim().toLowerCase();
  for (const s of PROMPT_SECTIONS) {
    if (k === s.id || k === s.letter.toLowerCase() || k.startsWith(`${s.letter.toLowerCase()}.`) || k.startsWith(`${s.letter.toLowerCase()} `)) return s.id;
    if (k === s.label.toLowerCase()) return s.id;
  }
  return null;
}

function readSections(v: unknown, into: PromptSections = emptySections()): PromptSections {
  const out = { ...into };
  if (!v || typeof v !== "object") return out;
  for (const [key, text] of Object.entries(v as Record<string, unknown>)) {
    const id = sectionIdOf(key);
    if (!id) continue;
    const body = Array.isArray(text) ? text.map((x) => str(x, 600)).filter(Boolean).map((l) => `- ${l.replace(/^[-•]\s*/, "")}`).join("\n") : str(text, 6000);
    if (body) out[id] = body;
  }
  return out;
}

function readTechnique(v: unknown): Technique | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const label = str(o.label, 90);
  if (!label) return null;
  const kind = (TECHNIQUE_KINDS as readonly string[]).includes(String(o.kind)) ? (o.kind as TechniqueKind) : "production";
  const evidence = EVIDENCE.includes(o.evidence as Evidence) ? (o.evidence as Evidence) : "needs-confirmation";
  const sourceId = str(o.sourceId, 40);
  return { label, kind, detail: str(o.detail, 400), evidence, ...(sourceId ? { sourceId } : {}) };
}

function readProfile(v: unknown, base: StructuredProfile = emptyProfile()): StructuredProfile {
  if (!v || typeof v !== "object") return base;
  const o = v as Record<string, unknown>;
  const has = (k: string) => k in o;
  const bpm = Number(o.bpm);
  return {
    genres: has("genres") ? list(o.genres, 6, 40) : base.genres,
    subgenres: has("subgenres") ? list(o.subgenres, 6, 40) : base.subgenres,
    bpm: has("bpm") ? (Number.isFinite(bpm) && bpm >= 40 && bpm <= 240 ? Math.round(bpm) : null) : base.bpm,
    bpmEvidence: has("bpmEvidence") && EVIDENCE.includes(o.bpmEvidence as Evidence) ? (o.bpmEvidence as Evidence) : base.bpmEvidence,
    feel: has("feel") ? str(o.feel, 160) : base.feel,
    key: has("key") ? str(o.key, 24) || null : base.key,
    energy: has("energy") && Number.isFinite(Number(o.energy)) ? clamp(Math.round(Number(o.energy)), 1, 10) : base.energy,
    mood: has("mood") ? list(o.mood, 6, 40) : base.mood,
    vocalists: has("vocalists") && Array.isArray(o.vocalists)
      ? o.vocalists
          .map((x) => (x && typeof x === "object" ? { role: str((x as Record<string, unknown>).role, 60), voice: str((x as Record<string, unknown>).voice, 160) } : null))
          .filter((x): x is { role: string; voice: string } => !!x && !!(x.role || x.voice))
          .slice(0, 6)
      : base.vocalists,
    vocalArrangement: has("vocalArrangement") ? list(o.vocalArrangement, 10, 200) : base.vocalArrangement,
    instruments: has("instruments") ? list(o.instruments, 14, 80) : base.instruments,
    chorusArchitecture: has("chorusArchitecture") ? str(o.chorusArchitecture, 600) : base.chorusArchitecture,
    songwritingTechniques: has("songwritingTechniques") ? list(o.songwritingTechniques, 10, 200) : base.songwritingTechniques,
    productionTechniques: has("productionTechniques") ? list(o.productionTechniques, 10, 200) : base.productionTechniques,
    arrangement: has("arrangement") ? list(o.arrangement, 16, 40) : base.arrangement,
    emotion: has("emotion") ? str(o.emotion, 300) : base.emotion,
  };
}

/** Hues for the cover: bright songs sit warm, dark ones cold; energy pushes the second hue away from the first. */
export function huesFor(brightness01: number, energy10: number): [number, number] {
  const a = Math.round(clamp(250 - brightness01 * 220, 0, 359));
  const b = Math.round((a + 40 + clamp(energy10, 1, 10) * 14) % 360);
  return [a, b];
}

export interface Guard {
  /** Names that must never appear: the artist, as read from the file or said by the person. */
  names: string[];
}

/**
 * Take an artist out of the text without leaving a hole.
 *
 * "in the style of X" and "like X" become nothing; a bare name becomes "the
 * reference". A name shorter than three letters is skipped — scrubbing "Al"
 * would eat half the alphabet.
 */
export function scrubNames(text: string, names: string[]): string {
  let out = text;
  for (const raw of names) {
    const name = raw.trim();
    if (name.length < 3) continue;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out
      .replace(new RegExp(`\\s*,?\\s*\\b(?:in the style of|like|à la|a la|inspired by|reminiscent of)\\s+${esc}(?:'s)?\\b`, "gi"), "")
      .replace(new RegExp(`\\b${esc}(?:'s)?\\b`, "gi"), "the reference");
  }
  return out.replace(/ {2,}/g, " ").replace(/ +([,.;:])/g, "$1");
}

/**
 * A quoted line of four or more words is very likely a lyric from the
 * reference, and a Soundprint must never carry one. Short quotes ("hey",
 * "one more time"? — three words) are kept: an ad-lib or a signature word is a
 * technique, not a lyric sheet.
 */
export function scrubQuotedLyrics(text: string): string {
  return text.replace(/["“”]([^"“”\n]{1,200})["“”]/g, (whole, inner: string) =>
    inner.trim().split(/\s+/).length >= 4 ? "(a line from the reference — write a new one)" : whole,
  );
}

function guardText(text: string, g: Guard): string {
  return scrubQuotedLyrics(scrubNames(text, g.names));
}

/** Two or three paragraphs. A brain that wrote one wall of text is split at sentence ends; one that wrote six is cut to three. */
export function shapeOverview(text: string): string {
  const clean = text.replace(/\r\n/g, "\n").trim();
  let paras = clean.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
  if (paras.length === 1 && paras[0].length > 520) {
    const sentences = paras[0].match(/[^.!?]+[.!?]+(\s|$)/g) ?? [paras[0]];
    const third = Math.ceil(sentences.length / 3);
    paras = [0, 1, 2].map((i) => sentences.slice(i * third, (i + 1) * third).join("").trim()).filter(Boolean);
  }
  return paras.slice(0, 3).join("\n\n");
}

/** A whole spec from a brain's JSON. Missing parts stay empty rather than invented. */
export function coerceSpec(raw: unknown, g: Guard, fallback?: Partial<SoundprintSpec>): SoundprintSpec {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const profile = readProfile(o.profile, fallback?.profile ?? emptyProfile());
  const prompt = readSections(o.prompt, fallback?.prompt ?? emptySections());
  const techniques = Array.isArray(o.techniques)
    ? o.techniques.map(readTechnique).filter((t): t is Technique => !!t).slice(0, 12)
    : (fallback?.techniques ?? []);
  const spec: SoundprintSpec = {
    name: str(o.name, 60) || fallback?.name || "Untitled Soundprint",
    overview: shapeOverview(str(o.overview, 4000) || fallback?.overview || ""),
    tags: "tags" in o ? list(o.tags, 10, 32) : (fallback?.tags ?? []),
    techniques,
    prompt,
    profile,
    hues: fallback?.hues ?? [260, 320],
  };
  return guardSpec(spec, g);
}

/** Every text field of a spec run through the name and lyric guards. */
export function guardSpec(spec: SoundprintSpec, g: Guard): SoundprintSpec {
  const t = (s: string) => guardText(s, g);
  return {
    ...spec,
    name: scrubNames(spec.name, g.names).replace(/the reference/gi, "").trim() || "Untitled Soundprint",
    overview: t(spec.overview),
    tags: spec.tags.map((x) => scrubNames(x, g.names)).filter((x) => !/the reference/i.test(x)),
    techniques: spec.techniques.map((x) => ({ ...x, label: t(x.label), detail: t(x.detail) })),
    prompt: Object.fromEntries(SECTION_IDS.map((id) => [id, t(spec.prompt[id] ?? "")])) as PromptSections,
    profile: {
      ...spec.profile,
      chorusArchitecture: t(spec.profile.chorusArchitecture),
      emotion: t(spec.profile.emotion),
      vocalArrangement: spec.profile.vocalArrangement.map(t),
      songwritingTechniques: spec.profile.songwritingTechniques.map(t),
      productionTechniques: spec.profile.productionTechniques.map(t),
    },
  };
}

/** What a chat turn may change. Only the parts it names are touched. */
export interface SpecPatch {
  name?: string;
  overview?: string;
  tags?: string[];
  techniques?: unknown[];
  prompt?: Record<string, unknown>;
  profile?: Record<string, unknown>;
}

export function applyPatch(spec: SoundprintSpec, patch: SpecPatch | null | undefined, g: Guard): { spec: SoundprintSpec; changed: string[] } {
  if (!patch || typeof patch !== "object") return { spec, changed: [] };
  const changed = new Set<string>();
  const next: SoundprintSpec = { ...spec, prompt: { ...spec.prompt }, profile: { ...spec.profile } };

  const name = str(patch.name, 60);
  if (name && name !== spec.name) {
    next.name = name;
    changed.add("name");
  }
  const overview = shapeOverview(str(patch.overview, 4000));
  if (overview && overview !== spec.overview) {
    next.overview = overview;
    changed.add("overview");
  }
  if (Array.isArray(patch.tags)) {
    next.tags = list(patch.tags, 10, 32);
    changed.add("tags");
  }
  if (Array.isArray(patch.techniques)) {
    const t = patch.techniques.map(readTechnique).filter((x): x is Technique => !!x).slice(0, 12);
    if (t.length) {
      next.techniques = t;
      changed.add("techniques");
    }
  }
  if (patch.prompt && typeof patch.prompt === "object") {
    const merged = readSections(patch.prompt, spec.prompt);
    for (const id of SECTION_IDS) if (merged[id] !== spec.prompt[id]) changed.add(id);
    next.prompt = merged;
  }
  if (patch.profile && typeof patch.profile === "object") {
    next.profile = readProfile(patch.profile, spec.profile);
    if (JSON.stringify(next.profile) !== JSON.stringify(spec.profile)) changed.add("profile");
  }
  return { spec: guardSpec(next, g), changed: [...changed] };
}

/** The full generation prompt as one document — what Create Music sends and what "Copy" copies. */
export function fullPrompt(spec: SoundprintSpec): string {
  const head = `SOUNDPRINT: ${spec.name}`;
  const body = PROMPT_SECTIONS.filter((s) => spec.prompt[s.id]?.trim()).map((s) => `${s.letter}. ${s.label.toUpperCase()}\n${spec.prompt[s.id].trim()}`);
  return [head, ...body].join("\n\n");
}

/** Sections a brain left empty. A Soundprint is not finished until there are none. */
export function missingSections(spec: SoundprintSpec): PromptSectionId[] {
  return SECTION_IDS.filter((id) => !spec.prompt[id]?.trim());
}

/** Paragraph count of the overview. The rule is two or three. */
export function overviewParagraphs(spec: SoundprintSpec): number {
  return spec.overview.split(/\n\s*\n/).filter((p) => p.trim()).length;
}

/**
 * A short style line from the structured half, for the one case a long prompt
 * cannot be used: the rule-based producer that runs with no AI key.
 */
export function compactStyle(spec: SoundprintSpec, limit = 420): string {
  const p = spec.profile;
  const bits = [
    [...p.genres, ...p.subgenres].slice(0, 4).join(", "),
    p.bpm ? `${p.bpm} BPM${p.feel ? `, ${p.feel}` : ""}` : p.feel,
    p.mood.slice(0, 3).join(", "),
    p.vocalists.map((v) => `${v.role}: ${v.voice}`).join("; "),
    p.vocalArrangement.slice(0, 2).join("; "),
    p.instruments.slice(0, 6).join(", "),
    p.chorusArchitecture,
  ].filter(Boolean);
  let out = "";
  for (const b of bits) {
    const next = out ? `${out}. ${b}` : b;
    if (next.length > limit) break;
    out = next;
  }
  return out;
}

// ----- the record -------------------------------------------------------------

export function latestVersion(rec: SoundprintRecord): number {
  return rec.versions[rec.versions.length - 1]?.version ?? 0;
}

/** True when the working spec has changes no saved version holds. */
export function isDirty(rec: SoundprintRecord): boolean {
  if (!rec.spec) return false;
  const last = rec.versions[rec.versions.length - 1];
  return !last || JSON.stringify(last.spec) !== JSON.stringify(rec.spec);
}

/** Save the working spec as the next version. The only way a saved version is ever written. */
export function saveVersion(rec: SoundprintRecord, note: string, at: string): SoundprintRecord {
  if (!rec.spec) throw new Error("There is nothing to save yet — analyse a song first.");
  if (rec.versions.length && !isDirty(rec)) return rec;
  const version = latestVersion(rec) + 1;
  return {
    ...rec,
    status: "saved",
    updatedAt: at,
    versions: [...rec.versions, { version, savedAt: at, note: str(note, 200) || (version === 1 ? "Created" : `Version ${version}`), spec: rec.spec }],
  };
}

/** Put an old version back as the working copy. It is not saved until the person saves it. */
export function restoreVersion(rec: SoundprintRecord, version: number, at: string): SoundprintRecord {
  const v = rec.versions.find((x) => x.version === version);
  if (!v) throw new Error(`There is no version ${version}.`);
  return { ...rec, spec: v.spec, updatedAt: at };
}

export function summaryOf(rec: SoundprintRecord): SoundprintSummary {
  const spec = rec.spec;
  const first = spec?.overview.split(/\n\s*\n/)[0] ?? "";
  return {
    id: rec.id,
    status: rec.status,
    name: spec?.name ?? (rec.sources[0]?.name ? `Listening to ${rec.sources[0].name}` : "New Soundprint"),
    blurb: first.length > 240 ? `${first.slice(0, 237).replace(/\s+\S*$/, "")}…` : first,
    tags: spec?.tags.slice(0, 6) ?? [],
    techniques: spec?.techniques.slice(0, 4).map((t) => t.label) ?? [],
    hues: spec?.hues ?? [250, 300],
    version: latestVersion(rec),
    dirty: isDirty(rec) && rec.versions.length > 0,
    sources: rec.sources.map((s) => s.name),
    bpm: spec?.profile.bpm ?? rec.sources[0]?.measured?.bpm ?? null,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

/** Library search: name, tags, techniques, blurb and source names, every word must match. */
export function searchSummaries(items: SoundprintSummary[], query: string): SoundprintSummary[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((s) => {
    const hay = [s.name, s.blurb, ...s.tags, ...s.techniques, ...s.sources].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Artist names to guard against, read from file names like "Artist - Title.mp3" and from what the person said. */
export function namesFromFiles(fileNames: string[], extra: string[] = []): string[] {
  const out = new Set<string>();
  for (const f of fileNames) {
    const base = f.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_]+/g, " ");
    const m = base.split(/\s+[-–—]\s+/);
    if (m.length >= 2) {
      for (const part of m[0].split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b)\s*/i)) if (part.trim().length >= 3) out.add(part.trim());
    }
    const feat = base.match(/\((?:feat\.?|ft\.?)\s+([^)]+)\)/i);
    if (feat) for (const part of feat[1].split(/\s*(?:,|&)\s*/)) if (part.trim().length >= 3) out.add(part.trim());
  }
  for (const e of extra) if (e.trim().length >= 3) out.add(e.trim());
  return [...out];
}
