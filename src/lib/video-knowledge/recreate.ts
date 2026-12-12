// ---------------------------------------------------------------------------
// Recreate a reference until it matches.
//
// One shot of a studied reference is rebuilt on H3, attempt after attempt.
// Every attempt keeps the exact prompt it rendered and the exact skill that
// wrote that prompt (card, version, where the text came from, the text
// itself), so the side-by-side can always answer "what made this video?".
// After each render a vision judge compares the attempt's frames to the
// original's and says what to change; the next prompt is written from that.
// It stops when the match clears the target, or when it runs out of tries.
//
// Pure: no I/O. The server half (server/recreation.ts) loads, renders,
// judges and saves.
// ---------------------------------------------------------------------------

import type { CameraMove, ShotSpec } from "@/lib/h3-lab/model";
import { guessGenre } from "@/lib/h3-lab/genres";
import type { Study, StudyScene } from "./types";

export const ASPECTS = ["subject", "setting", "camera", "motion", "lighting", "style", "timing"] as const;
export type Aspect = (typeof ASPECTS)[number];

export const ASPECT_LABEL: Record<Aspect, string> = {
  subject: "Who / what is in it",
  setting: "Where it is",
  camera: "Framing and camera move",
  motion: "What moves and how",
  lighting: "Light and colour",
  style: "Look and texture",
  timing: "Pacing and beats",
};

export interface MatchScore {
  /** 0..10, the mean of the aspects it could judge. */
  overall: number;
  aspects: Partial<Record<Aspect, { value: number; note: string }>>;
  /** Concrete prompt changes for the next attempt, most important first. */
  fixes: string[];
  summary: string;
  /** Model id, or "measured-only" when no judge was available. */
  by: string;
  at: string;
}

/** The skill that wrote an attempt's prompt — kept whole, so the page can show exactly what it followed. */
export interface AttemptSkill {
  cardId: string | null;
  cardName: string;
  /** Card version that was live (0 = the card file shipped with the app). */
  version: number;
  /** Where the card text came from. */
  from: "owner" | "version" | "repo" | "none";
  /** The Lab's Master Guide version the render settings were compiled with. */
  guideVersion: number;
  /** Who wrote the prompt: a model id, or "compiled" when the Master Guide compiled it without AI. */
  writer: string;
  /** The card text the writer followed (trimmed to what it was given). */
  text: string;
  /** Knowledge entries handed to the writer. */
  lessonIds: string[];
}

export type AttemptStatus = "queued" | "rendering" | "done" | "failed" | "compared";

export interface Attempt {
  n: number;
  generationId: string | null;
  prompt: string;
  skill: AttemptSkill;
  /** What this attempt changed compared with the last one, in plain words. */
  changed: string;
  status: AttemptStatus;
  error?: string;
  match?: MatchScore;
  createdAt: string;
}

export type RecreationStatus = "running" | "matched" | "out-of-tries" | "stopped" | "blocked";

export interface Recreation {
  id: string;
  studyId: string;
  title: string;
  source: string;
  /** The reference shot being rebuilt. */
  scene: { index: number; start: number; end: number; what: string };
  spec: ShotSpec;
  cardId: string | null;
  /** Stop when an attempt scores this or better (0..10). */
  target: number;
  maxAttempts: number;
  status: RecreationStatus;
  /** Why it is stopped or blocked, in plain words. */
  reason?: string;
  attempts: Attempt[];
  /** Index into attempts of the best-scoring one. */
  best: number | null;
  createdAt: string;
  updatedAt: string;
  /** Set by Keep going: render failures before it no longer count towards a stop. */
  resumedAt?: string;
  /**
   * A question put to Claude on the owner's own PC (their subscription, not a
   * paid API call), waiting for its answer. The loop holds here until the think
   * job is done, failed or gone.
   */
  pending?: { thinkId: string; kind: "write" | "judge"; n: number };
  /**
   * Why Claude on the PC is no longer being asked (it refused, or it is not
   * signed in). Set once, so this recreation finishes on the hub's AI instead
   * of asking a PC that cannot answer over and over.
   */
  pcNote?: string;
}

export interface RecreationMeta {
  id: string;
  studyId: string;
  title: string;
  status: RecreationStatus;
  attempts: number;
  bestScore: number | null;
  target: number;
  cover: string | null;
  updatedAt: string;
}

export const DEFAULT_TARGET = 8;
export const DEFAULT_TRIES = 5;
export const MAX_TRIES = 12;
/** Frames of the original kept for judging. */
export const ORIGINAL_FRAMES = 6;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");

// ----- the shot ----------------------------------------------------------------------------

const MOVES: [RegExp, CameraMove][] = [
  [/\bstatic|locked|tripod|still\b/, "static"],
  [/\bhand-?held|selfie|shaky\b/, "handheld"],
  [/\bpush(es|ing)?[- ]in|moves? (in|closer)\b/, "push-in"],
  [/\bpull(s|ing)?[- ](out|back)\b/, "pull-out"],
  [/\bdolly\b/, "dolly-in"],
  [/\btrack(s|ing)?\b|follows?\b/, "track"],
  [/\bpan(s|ning)? left\b/, "pan-left"],
  [/\bpan(s|ning)?( right)?\b/, "pan-right"],
  [/\btilt(s|ing)? up\b/, "tilt-up"],
  [/\btilt(s|ing)?( down)?\b/, "tilt-down"],
  [/\bcrane\b/, "crane-up"],
  [/\borbit/, "orbit"],
  [/\barc(s|ing)?\b/, "arc"],
  [/\bzoom(s|ing)? out\b/, "zoom-out"],
  [/\bzoom/, "zoom-in"],
  [/\bpov|point of view|first[- ]person\b/, "pov"],
];

export function moveOf(camera: string): CameraMove {
  const t = camera.toLowerCase();
  for (const [re, m] of MOVES) if (re.test(t)) return m;
  return "static";
}

function framingOf(camera: string): string {
  const m = /\b(extreme close-?up|close-?up|medium close-?up|medium(?: wide)?|wide|full|over-the-shoulder|two-shot|establishing)\b(?: shot)?/i.exec(camera);
  return m ? `${m[1].toLowerCase()} shot` : "medium shot";
}

/** H3 renders 4–10 s well; a longer reference shot is rebuilt from its first 10 s. */
export function shotSeconds(scene: Pick<StudyScene, "start" | "end">): number {
  const len = Math.max(0, scene.end - scene.start);
  return clamp(Math.round(len || 5), 4, 10);
}

/** The Lab's shot spec for one scene of a Study — what the attempts are compiled from and judged against. */
export function specFromStudy(study: Study, index: number, aspect: ShotSpec["aspect"] = "16:9"): ShotSpec {
  const scene = study.scenes[clamp(index, 0, Math.max(0, study.scenes.length - 1))] ?? { start: 0, end: 5, what: study.summary, camera: "", characters: "", audio: study.audio };
  return {
    genre: guessGenre(`${study.title} ${study.summary} ${study.types.join(" ")}`),
    title: clip(`${study.title} — shot ${index + 1}`, 120),
    durationSec: shotSeconds(scene),
    aspect,
    framing: framingOf(scene.camera),
    camera: { move: moveOf(scene.camera), amount: "small", speed: "slow" },
    action: clip(`${scene.what} ${scene.characters}`, 600),
    beats: [],
    characterIds: [],
    environmentId: null,
    dialogue: [],
    mood: clip(study.hook, 160),
    lighting: "",
    style: clip(study.editing, 160),
    sound: clip(scene.audio || study.audio, 200),
    music: "",
    intentionalChanges: [],
  };
}

// ----- what happens next -----------------------------------------------------------------

export type GenState = { status: "queued" | "claimed" | "rendering" | "done" | "failed" | "cancelled"; frames: number; error?: string } | null;

export type NextMove =
  | { kind: "write"; n: number }
  /** The last render crashed on the PC: queue the same prompt again. It is not a try. */
  | { kind: "retry"; index: number }
  | { kind: "compare"; index: number }
  | { kind: "wait"; why: string }
  | { kind: "finish"; status: Exclude<RecreationStatus, "running">; reason: string };

/**
 * Decide the loop's next move from the recreation and the state of its latest
 * attempt's render. Never writes a new attempt while one is still rendering or
 * waiting to be judged — one render at a time.
 */
export function nextMove(rec: Recreation, latestGen: GenState): NextMove {
  if (rec.status !== "running") return { kind: "wait", why: rec.reason ?? rec.status };
  const last = rec.attempts[rec.attempts.length - 1];
  if (!last) return { kind: "write", n: 1 };
  if (last.status === "failed") {
    // A render that crashed on the PC says nothing about the prompt: run it again,
    // and stop after two crashes in a row so a broken WanGP does not burn the budget.
    if (failStreak(rec) >= 2) return { kind: "finish", status: "blocked", reason: `The PC failed to render twice in a row (${last.error ?? "no reason given"}). Check WanGP in H3 Prompt Lab › H3 Connection, then press Keep going.` };
    return { kind: "retry", index: rec.attempts.length - 1 };
  }
  if (last.status === "compared") {
    if (last.match && last.match.overall >= rec.target) return { kind: "finish", status: "matched", reason: `Attempt ${last.n} matched the original at ${last.match.overall.toFixed(1)} / 10.` };
    const tried = triesUsed(rec);
    if (tried >= rec.maxAttempts) {
      const best = bestIndex(rec.attempts);
      return { kind: "finish", status: "out-of-tries", reason: `${tried} judged attempts, none reached ${rec.target}.${best !== null ? ` Closest: attempt ${rec.attempts[best].n} at ${rec.attempts[best].match!.overall.toFixed(1)}.` : ""}` };
    }
    return { kind: "write", n: last.n + 1 };
  }
  if (!latestGen) return { kind: "wait", why: "Its render is no longer in the Lab." };
  if (latestGen.status === "failed" || latestGen.status === "cancelled") return { kind: "compare", index: rec.attempts.length - 1 };
  if (latestGen.status === "done") {
    return latestGen.frames > 0 ? { kind: "compare", index: rec.attempts.length - 1 } : { kind: "wait", why: "The render is done; waiting for its frames from the PC." };
  }
  return { kind: "wait", why: latestGen.status === "queued" ? "Waiting for the PC to pick up the render." : "Rendering on the PC." };
}

/** Tries are judged attempts: a render that crashed on the PC is not the prompt's fault. */
export function triesUsed(rec: Recreation): number {
  return rec.attempts.filter((a) => a.status !== "failed").length;
}

/** Render failures in a row at the end, counting only those since the last Keep going. */
export function failStreak(rec: Recreation): number {
  let n = 0;
  for (let i = rec.attempts.length - 1; i >= 0; i--) {
    const a = rec.attempts[i];
    if (a.status !== "failed" || (rec.resumedAt && a.createdAt < rec.resumedAt)) break;
    n++;
  }
  return n;
}

export function bestIndex(attempts: Attempt[]): number | null {
  let best: number | null = null;
  attempts.forEach((a, i) => {
    if (a.match && (best === null || a.match.overall > attempts[best].match!.overall)) best = i;
  });
  return best;
}

/** Record a judged (or failed) attempt and settle the recreation's status. */
export function applyMatch(rec: Recreation, index: number, result: { match?: MatchScore; error?: string }, now: string): Recreation {
  const a = rec.attempts[index];
  if (!a) return rec;
  if (result.match) {
    a.match = result.match;
    a.status = "compared";
  } else {
    a.status = "failed";
    a.error = clip(result.error ?? "The render failed.", 400);
  }
  rec.best = bestIndex(rec.attempts);
  rec.updatedAt = now;
  const move = nextMove(rec, null);
  if (move.kind === "finish") {
    rec.status = move.status;
    rec.reason = move.reason;
  }
  return rec;
}

// ----- writing the next prompt ----------------------------------------------------------

export interface WriterInput {
  study: Study;
  rec: Recreation;
  /** The card text the writer must follow. */
  skillText: string;
  cardName: string;
  /** "What Reverse Engineer has learned" — the knowledge block for these production types. */
  knowledge: string;
  /** The Master Guide's compiled prompt for this shot — a correct starting shape. */
  compiled: string;
}

/** Most card text a writer is handed; past this it only dilutes the shot. */
export const SKILL_CHARS = 9000;

export function writerAsk(input: WriterInput): { system: string; user: string } {
  const { study, rec } = input;
  const tries = rec.attempts
    .map((a) => {
      const m = a.match;
      const scores = m ? ASPECTS.filter((k) => m.aspects[k]).map((k) => `${k} ${m.aspects[k]!.value}`).join(", ") : "";
      return [
        `ATTEMPT ${a.n}${m ? ` — scored ${m.overall.toFixed(1)}/10 (${scores})` : a.error ? ` — render failed: ${a.error}` : ""}`,
        `Prompt: ${a.prompt}`,
        m ? `Judge: ${m.summary}` : "",
        m?.fixes.length ? `Fix next: ${m.fixes.join(" | ")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
  const system = [
    `You write ONE prompt for MiniMax H3 (an image-to-video model, ${rec.spec.durationSec} s, ${rec.spec.aspect}) whose job is to RECREATE a reference shot as closely as possible: same subject, setting, framing, camera move, motion, light, look and timing.`,
    `Follow the skill "${input.cardName}" below — it is how this kind of video is made. Follow the H3 prompt rules: one shot, one camera move written as one plain verb, present tense, concrete visible detail, no shot lists, under 180 words.`,
    `When earlier attempts exist, keep what scored well and change only what the judge said was wrong. Never repeat an earlier prompt word for word.`,
    `Answer JSON only: {"prompt": "...", "changed": "one sentence: what you changed and why (empty for the first attempt)"}`,
    `\n=== SKILL: ${input.cardName} ===\n${input.skillText.slice(0, SKILL_CHARS)}`,
  ].join("\n");
  const user = [
    `REFERENCE: "${study.title}" (${study.source}).`,
    `Why it works: ${study.hook}`,
    `The shot to recreate (${rec.scene.start.toFixed(1)}–${rec.scene.end.toFixed(1)} s): ${rec.scene.what}`,
    `Camera: ${study.scenes[rec.scene.index]?.camera ?? rec.spec.framing}. Audio: ${rec.spec.sound || "—"}. Editing: ${study.editing}`,
    input.knowledge ? input.knowledge : "",
    `The Master Guide compiled this starting prompt for the shot (a correct shape, not the answer):\n${input.compiled}`,
    tries ? `EARLIER ATTEMPTS — each was rendered and compared with the original:\n\n${tries}` : "This is the first attempt.",
  ]
    .filter(Boolean)
    .join("\n\n");
  return { system, user };
}

export function parseWriter(text: string): { prompt: string; changed: string } | null {
  const j = parseLoose(text);
  const prompt = clip(j?.prompt, 2400);
  if (!prompt || prompt.length < 30) return null;
  return { prompt, changed: clip(j?.changed, 300) };
}

/**
 * The prompt when no AI writer is available: the Master Guide's compiled
 * prompt with the judge's fixes written in. Honest about being mechanical.
 */
export function fallbackPrompt(compiled: string, previous: Attempt | undefined): { prompt: string; changed: string } {
  const fixes = previous?.match?.fixes.slice(0, 3) ?? [];
  if (!fixes.length) return { prompt: compiled, changed: previous ? "No AI writer and no judge notes — re-rendered the compiled prompt with a new seed." : "" };
  return { prompt: `${compiled}\n\nCorrections: ${fixes.join(" ")}`, changed: `Wrote the judge's fixes into the compiled prompt: ${fixes.join("; ")}.` };
}

// ----- comparing with the original -----------------------------------------------------

export function compareAsk(rec: Recreation, original: string[], attempt: string[]): { system: string; user: string; images: string[] } {
  const system = `You compare a generated clip with the reference shot it was meant to recreate. You only judge what you can SEE in the frames given. Score each aspect 0-10 (10 = indistinguishable from the reference in that respect). Evidence must name frames. Then say, as concrete prompt edits, what the next attempt must change to get closer — most important first.`;
  const user = [
    `The reference shot: ${rec.scene.what}`,
    `Frames 0..${original.length - 1} are the ORIGINAL, in time order. Frames ${original.length}..${original.length + attempt.length - 1} are ATTEMPT ${rec.attempts.length}, in time order.`,
    `Aspects:\n${ASPECTS.map((a) => `- ${a}: ${ASPECT_LABEL[a]}`).join("\n")}`,
    `Answer JSON: {"aspects": {"<aspect>": {"value": n, "note": "what differs, naming frames"}}, "fixes": ["concrete prompt edit", ...up to 4], "summary": "two sentences"}`,
  ].join("\n\n");
  return { system, user, images: [...original, ...attempt] };
}

export function parseMatch(text: string, by: string, now: string): MatchScore | null {
  const j = parseLoose(text);
  if (!j || typeof j.aspects !== "object" || !j.aspects) return null;
  const aspects: MatchScore["aspects"] = {};
  for (const a of ASPECTS) {
    const raw = (j.aspects as Record<string, unknown>)[a] as { value?: unknown; note?: unknown } | undefined;
    const v = Number(raw?.value);
    if (raw && Number.isFinite(v)) aspects[a] = { value: Math.round(clamp(v, 0, 10) * 10) / 10, note: clip(raw.note, 300) };
  }
  const vals = Object.values(aspects).map((x) => x!.value);
  if (!vals.length) return null;
  const overall = Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10;
  const fixes = Array.isArray(j.fixes) ? j.fixes.map((f) => clip(f, 240)).filter(Boolean).slice(0, 4) : [];
  return { overall, aspects, fixes, summary: clip(j.summary, 500), by, at: now };
}

function parseLoose(text: string): Record<string, unknown> | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const s = t.indexOf("{");
  const e = t.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try {
    const v = JSON.parse(t.slice(s, e + 1));
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// ----- after it matched -------------------------------------------------------------------

/** What the knowledge base keeps from a finished recreation: the prompt that matched, or the closest one. */
export function recreationLesson(rec: Recreation, study: Study): { kind: "example" | "failure"; title: string; body: string } | null {
  if (rec.best === null) return null;
  const a = rec.attempts[rec.best];
  const m = a.match!;
  if (rec.status === "matched") {
    return {
      kind: "example",
      title: clip(`H3 prompt that recreated "${study.title}" (${m.overall.toFixed(1)}/10 in ${rec.attempts.length} tries)`, 140),
      body: clip(`Matched the reference shot "${rec.scene.what}" at ${m.overall.toFixed(1)}/10 on attempt ${a.n}, written by ${a.skill.writer} following ${a.skill.cardName}${a.skill.version ? ` v${a.skill.version}` : ""}. Prompt: ${a.prompt}`, 1800),
    };
  }
  if (rec.status !== "out-of-tries") return null;
  const weak = ASPECTS.filter((k) => m.aspects[k] && m.aspects[k]!.value < rec.target).sort((x, y) => m.aspects[x]!.value - m.aspects[y]!.value);
  if (!weak.length) return null;
  return {
    kind: "failure",
    title: clip(`H3 could not match ${weak.slice(0, 2).map((w) => ASPECT_LABEL[w].toLowerCase()).join(" and ")} of "${study.title}"`, 140),
    body: clip(`${triesUsed(rec)} judged attempt${triesUsed(rec) === 1 ? "" : "s"}; the closest scored ${m.overall.toFixed(1)}/10. Weakest: ${weak.map((w) => `${w} ${m.aspects[w]!.value} (${m.aspects[w]!.note})`).join("; ")}.`, 1200),
  };
}

export function metaOf(rec: Recreation, cover: string | null): RecreationMeta {
  return {
    id: rec.id,
    studyId: rec.studyId,
    title: rec.title,
    status: rec.status,
    attempts: rec.attempts.length,
    bestScore: rec.best !== null ? rec.attempts[rec.best].match?.overall ?? null : null,
    target: rec.target,
    cover,
    updatedAt: rec.updatedAt,
  };
}

export function cleanTarget(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(Math.round(n * 2) / 2, 5, 10) : DEFAULT_TARGET;
}

export function cleanTries(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(Math.round(n), 1, MAX_TRIES) : DEFAULT_TRIES;
}
