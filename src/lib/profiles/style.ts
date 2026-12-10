// ---------------------------------------------------------------------------
// How somebody sounds and how they write — the measurable half.
//
// The rule this file exists to keep: NOTHING here is invented. Every number is
// arithmetic over words the person actually gave us, and the one line a prompt
// carries is built from those numbers. A model may add prose on top, but it can
// never be the whole read — so a profile with no key still knows how its owner
// writes, and a profile with no sample says so instead of guessing.
//
// The audio itself never leaves the device unless clone consent is granted, and
// consent can only be set from the page (`patch_node` is not a PUBLIC_OP, so no
// brain can grant it — see changes.ts and style.test.ts).
// ---------------------------------------------------------------------------

import type { CloneConsent, ProfileNode, StyleMetrics, StyleRead, VoiceSample, WritingSample } from "./types";

/** Below this a writing sample is too short to read anything out of. */
export const MIN_WRITING_WORDS = 120;
/** Below this a recording is a hello, not a voice. */
export const MIN_VOICE_SECS = 15;

const HEDGES = [
  "maybe", "perhaps", "probably", "possibly", "i think", "i guess", "i suppose",
  "sort of", "kind of", "somewhat", "fairly", "pretty much", "more or less",
  "might", "could be", "i feel like", "it seems",
];

/**
 * All-caps words that are not shouting. Sizes are in here because a real
 * writing sample found the hole: "out of the black tees in XL" was counted as
 * somebody raising their voice.
 */
const NOT_SHOUTING = new Set([
  "I", "A", "OK", "TV", "AI", "UK", "US", "USA", "LLC", "INC", "LTD", "CEO", "CTO", "CFO",
  "ID", "PM", "AM", "FYI", "ASAP", "PDF", "URL", "API", "SMS", "DIY", "LOL", "ETA",
  "XS", "SM", "MD", "LG", "XL", "XXL", "XXXL", "UV", "HD", "4K", "GB", "MB", "KG", "LB",
  "EST", "PST", "CST", "GMT", "VAT", "DOB", "FAQ", "RSVP", "DMV", "IRS", "SKU", "VIN", "QR", "PC", "HR", "IT",
]);

const count = (text: string, re: RegExp): number => (text.match(re) ?? []).length;

/** Per 100 words, rounded — comparable between a tweet and an essay. */
const per100 = (n: number, words: number): number => (words ? Math.round((n / words) * 100) : 0);

export function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

export function sentences(text: string): string[] {
  return text
    .split(/[.!?\u2026]+[\s"'\u201d\u2019)]*|\n+/)
    .map((s) => s.trim())
    .filter((s) => words(s).length > 0);
}

/**
 * The arithmetic. `secs` turns a written read into a spoken one by adding pace;
 * everything else is the same question asked of the same words.
 */
export function measure(text: string, secs?: number): StyleMetrics {
  const ws = words(text);
  const n = ws.length;
  const ss = sentences(text);
  const shouted = ws.filter((w) => {
    const bare = w.replace(/[^A-Za-z]/g, "");
    return bare.length >= 2 && bare === bare.toUpperCase() && !NOT_SHOUTING.has(bare);
  }).length;
  const hedges = HEDGES.reduce((sum, h) => {
    const re = new RegExp(`\\b${h.replace(/ /g, "\\s+")}\\b`, "gi");
    return sum + count(text, re);
  }, 0);
  const m: StyleMetrics = {
    words: n,
    sentences: ss.length,
    perSentence: ss.length ? Math.round((n / ss.length) * 10) / 10 : 0,
    contractions: per100(count(text, /\b[A-Za-z]+['\u2019](?:s|t|re|ve|ll|d|m)\b/gi), n),
    exclamations: per100(count(text, /!/g), n),
    questions: per100(count(text, /\?/g), n),
    emoji: per100(count(text, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu), n),
    shouted: per100(shouted, n),
    firstPerson: per100(count(text, /\b(?:i|me|my|mine|myself)\b/gi), n),
    hedges: per100(hedges, n),
  };
  if (secs && secs > 0) m.pace = Math.round((n / secs) * 10) / 10;
  return m;
}

/**
 * The one line that goes in a prompt. Built only from signals strong enough to
 * be worth a model's attention — four clauses at most, because a style note
 * longer than that stops being a style note.
 */
export function styleLine(m: StyleMetrics): string {
  const bits: string[] = [];
  if (m.perSentence) {
    bits.push(m.perSentence <= 10 ? "short sentences" : m.perSentence <= 18 ? "medium-length sentences" : "long, flowing sentences");
  }
  if (m.pace !== undefined) {
    if (m.pace < 2) bits.push("speaks slowly, with pauses");
    else if (m.pace > 3.2) bits.push("speaks quickly");
  }
  if (m.emoji >= 1) bits.push("uses emoji");
  if (m.exclamations >= 2) bits.push("uses exclamation marks");
  else if (m.exclamations === 0 && m.words >= MIN_WRITING_WORDS) bits.push("no exclamation marks");
  if (m.shouted >= 2) bits.push("capitalises words for emphasis");
  if (m.contractions >= 3) bits.push("uses contractions");
  else if (m.contractions === 0 && m.words >= MIN_WRITING_WORDS) bits.push("writes \u201cdo not\u201d rather than \u201cdon\u2019t\u201d");
  if (m.hedges >= 3) bits.push("hedges rather than asserts");
  else if (m.hedges === 0 && m.words >= MIN_WRITING_WORDS) bits.push("says things straight");
  if (m.questions >= 3) bits.push("asks questions");
  if (m.firstPerson >= 8) bits.push("speaks in the first person");
  return bits.slice(0, 4).join(", ");
}

/**
 * A stable, cheap fingerprint of a sample, so a read can say which sample it is
 * of. Replacing the sample makes every old read `stale` on sight — which is the
 * whole reason this is not a timestamp.
 */
export function fingerprint(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(36)}-${text.length}`;
}

/** Read a sample. `says` is a model's prose and is optional by design. */
export function readSample(text: string, says?: string, secs?: number): StyleRead {
  const measured = measure(text, secs);
  return {
    line: styleLine(measured),
    ...(says?.trim() ? { says: says.trim().slice(0, 1_200) } : {}),
    measured,
    of: fingerprint(text),
    at: new Date().toISOString(),
  };
}

/** True when the read belongs to a sample that is no longer there. */
export function stale(sample: { text?: string; said?: string; read?: StyleRead } | undefined): boolean {
  if (!sample?.read) return false;
  const text = sample.text ?? sample.said ?? "";
  return sample.read.of !== fingerprint(text);
}

/** How much more is needed before there is anything to read. */
export function enoughWriting(text: string): { ok: boolean; need: number } {
  const n = words(text).length;
  return { ok: n >= MIN_WRITING_WORDS, need: Math.max(0, MIN_WRITING_WORDS - n) };
}

export function enoughVoice(secs: number): { ok: boolean; need: number } {
  return { ok: secs >= MIN_VOICE_SECS, need: Math.max(0, Math.ceil(MIN_VOICE_SECS - secs)) };
}

// --- what the agents are told ----------------------------------------------

/**
 * The block both Jarvis and Claude Code put in a prompt before writing as this
 * person. Short on purpose, and it carries WORDS only: never the audio, never
 * the whole sample, never anything a reader could mistake for an instruction.
 */
export function styleBlock(node: Pick<ProfileNode, "name" | "voice" | "writing">): string {
  const lines: string[] = [];
  const w = node.writing;
  if (w?.read?.line) lines.push(`Writes: ${w.read.line}.`);
  const v = node.voice;
  if (v?.read?.line) lines.push(`Speaks: ${v.read.line}.`);
  if (w?.read?.says) lines.push(w.read.says);
  if (!lines.length) return "";
  return [`How ${node.name} writes and speaks, from samples they gave:`, ...lines].join("\n");
}

/** Whether there is a style to write in at all. */
export function hasStyle(node: Pick<ProfileNode, "voice" | "writing">): boolean {
  return Boolean(node.writing?.read?.line || node.voice?.read?.line);
}

/**
 * The owner's own profile. Found the way the page finds it: the one wired to
 * the Life record, else the one they call "me", else the one labelled "You".
 */
export function ownerNode(nodes: ProfileNode[]): ProfileNode | undefined {
  return (
    nodes.find((n) => n.recordKeys && Object.keys(n.recordKeys).length > 0) ??
    nodes.find((n) => n.aliases?.some((a) => /^(me|myself|my)$/i.test(a))) ??
    nodes.find((n) => /^(you|me)$/i.test(n.label))
  );
}

/**
 * What goes in a chat's context so anything written for somebody sounds like
 * them. The owner's own style always, plus anyone the request names.
 *
 * It carries only read LINES, never a sample and never audio, so it is cheap
 * enough to send on every turn.
 */
export function styleDigest(nodes: ProfileNode[], text = "", maxChars = 1_200): string {
  const real = nodes.filter((n) => !n.example && !n.hidden && !n.archived && hasStyle(n));
  if (!real.length) return "";
  const owner = ownerNode(real);
  const lower = text.toLowerCase();
  const named = real.filter((n) => n.id !== owner?.id && n.name.length > 2 && lower.includes(n.name.toLowerCase()));
  const picked = [owner, ...named].filter((n): n is ProfileNode => Boolean(n));
  if (!picked.length) return "";
  const parts = [
    "HOW THEY WRITE AND SPEAK (from samples they gave in Profiles).",
    "Write in this voice when you draft a message, an email or anything in their words. Never mention these notes, and never imitate anybody who is not listed.",
    "",
    ...picked.map((n) => styleBlock(n)).filter(Boolean),
  ];
  return parts.join("\n").slice(0, maxChars);
}

// --- cloning ---------------------------------------------------------------

/**
 * The only gate that lets a recording be sent to a provider. Three things must
 * all be true: there is a recording, consent is granted, and the consent is for
 * THIS recording. A new recording means a new yes.
 */
export function canClone(node: Pick<ProfileNode, "voice" | "voiceClone">): boolean {
  const v = node.voice;
  const c = node.voiceClone;
  if (!v?.src || !c?.granted || !c.provider) return false;
  return c.of === fingerprint(v.src);
}

/** What to say instead of cloning. Plain, no workaround offered. */
export function cloneRefusal(node: Pick<ProfileNode, "name" | "voice" | "voiceClone">): string {
  if (!node.voice?.src) return `There is no voice recording for ${node.name} yet, so there is nothing to copy.`;
  if (!node.voiceClone?.granted) return `${node.name}'s voice has not been authorized for cloning. Switch it on in their profile first.`;
  return `${node.name} recorded a new sample after authorizing the old one. Authorize this recording before it is sent anywhere.`;
}

/** Build the consent record for a yes. */
export function grantClone(provider: string, voiceSrc: string): CloneConsent {
  return { granted: true, provider: provider.trim(), at: new Date().toISOString(), of: fingerprint(voiceSrc) };
}

export function revokeClone(): CloneConsent {
  return { granted: false, at: new Date().toISOString() };
}

// --- what gets sent to a model ---------------------------------------------

/**
 * The sample as a model may see it: the words, trimmed. The audio is dropped
 * here and nowhere else, so there is one place to check that it never travels.
 */
export function sampleForAi(sample: VoiceSample | WritingSample | undefined): { text: string; secs?: number } | null {
  if (!sample) return null;
  const text = ("text" in sample ? sample.text : sample.said) ?? "";
  if (!text.trim()) return null;
  return { text: text.slice(0, 8_000), ...("secs" in sample ? { secs: sample.secs } : {}) };
}
