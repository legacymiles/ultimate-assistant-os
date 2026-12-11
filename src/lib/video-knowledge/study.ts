// ---------------------------------------------------------------------------
// The Study pass — what Reverse Engineer asks when it watches a whole
// reference (video + audio), and how the answer is made safe.
//
// The Lab's Reverse step already describes each shot from keyframes. The Study
// is the layer a keyframe can't see: the audio, the dialogue, the timing, why
// it is funny or tense, and HOW to rebuild it with the engines on the owner's
// PC. Its lessons become knowledge entries.
// ---------------------------------------------------------------------------

import { cleanLesson, isProductionType, typesIn } from "./knowledge";
import { PRODUCTION_TYPES, type Study, type StudyMeta, type StudyScene } from "./types";

export const STUDY_SYSTEM =
  "You are a senior film editor and AI-video producer reverse-engineering a short video so it can be recreated with AI video models (MiniMax H3 for generated shots, Viggle for character replacement, ffmpeg for edits). You watch the whole video with its audio. You describe only what is actually there and say so when you cannot tell. You answer with one JSON object and nothing else.";

/** The engines the owner really has — the Study must plan with these, not wishful ones. */
export const KNOWN_ENGINES = "h3 (MiniMax H3 text/reference/first-last-frame video, 5 s per generation, audio included), viggle (replaces a person in a clip keeping the motion; slow), flux (still images and frame edits), ffmpeg (cut, trim, overlay, captions), tts (voices), whisper (transcription)";

export function studyTask(opts: { source: string; note?: string; wantTypes?: string[] }): string {
  return [
    `Study this reference video (${opts.source}).${opts.note ? ` The owner says: "${opts.note}".` : ""}`,
    opts.wantTypes?.length ? `The owner wants to make: ${opts.wantTypes.join(", ")}.` : "",
    "",
    "Work out HOW it was made and how to recreate its production technique — not only what happens.",
    `Plan the recreation with these engines only: ${KNOWN_ENGINES}. Anything those engines cannot do goes in recreation.missing — never pretend an engine can do it.`,
    "",
    "Return JSON exactly in this shape:",
    "{",
    '  "title": "short name for this reference",',
    `  "types": [one or more of ${PRODUCTION_TYPES.map((t) => `"${t}"`).join(", ")}],`,
    '  "summary": "what the video is, 2-3 sentences",',
    '  "hook": "why people watch it - what makes it funny / tense / satisfying, concretely",',
    '  "pacing": "shot lengths, rhythm, where it speeds up or holds",',
    '  "audio": "music, sound effects, room sound, how audio drives the cuts",',
    '  "dialogue": "who says what and when (quote short lines), or \\"none\\"",',
    '  "textOnScreen": "captions, subtitles, meme text and how they are styled, or \\"none\\"",',
    '  "editing": "transitions, effects, overlays, picture-in-picture, speed ramps",',
    '  "scenes": [{"start": 0, "end": 2.5, "what": "...", "camera": "angle + move", "characters": "who, expression, body language", "audio": "..."}],',
    '  "recreation": {',
    '    "approach": "one-continuous" or "split-shots",',
    '    "why": "why that split - H3 makes ~5 s per generation and drifts on long takes",',
    '    "needs": ["capabilities required, e.g. character animation, lip-sync, matting, voice"],',
    '    "missing": ["the needs above that none of the listed engines can do, or []"],',
    '    "steps": ["ordered production steps, each naming its engine"]',
    "  },",
    '  "lessons": [{"kind": "technique" | "failure" | "template" | "workflow" | "capability", "title": "one line", "body": "the usable instruction - exact enough to put in a prompt", "types": [...], "engines": ["h3", ...]}]',
    "}",
    "",
    "Lessons are the point: 3-8 of them, each reusable beyond this one video. A technique says what to do and how to write it in an H3 prompt. A template is a reusable prompt structure with [slots]. A failure is a generation error this kind of video is prone to and how to avoid it. A capability is something needed that the engines above can't do.",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

const str = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.round(x * 100) / 100) : 0);

function cleanScenes(x: unknown): StudyScene[] {
  if (!Array.isArray(x)) return [];
  return x
    .slice(0, 60)
    .map((s): StudyScene | null => {
      if (!s || typeof s !== "object") return null;
      const r = s as Record<string, unknown>;
      const what = str(r.what, 400);
      if (!what) return null;
      return { start: num(r.start), end: num(r.end), what, camera: str(r.camera, 200), characters: str(r.characters, 300), audio: str(r.audio, 200) };
    })
    .filter((s): s is StudyScene => Boolean(s));
}

/**
 * Turn a model's answer into a Study, or null when it holds nothing usable.
 * Everything is clipped and typed; unknown production types are dropped.
 */
export function cleanStudy(
  raw: unknown,
  meta: { id: string; source: string; watchedVideo: boolean; model: string; createdAt: string; notice?: string; blueprintId?: string },
): Study | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const summary = str(r.summary, 800);
  const scenes = cleanScenes(r.scenes);
  if (!summary && !scenes.length) return null;
  const rec = (r.recreation && typeof r.recreation === "object" ? r.recreation : {}) as Record<string, unknown>;
  const declared = Array.isArray(r.types) ? [...new Set(r.types.filter(isProductionType))] : [];
  const types = declared.length ? declared : typesIn(`${summary} ${str(r.hook, 400)}`).slice(0, 3);
  const lessons = (Array.isArray(r.lessons) ? r.lessons : [])
    .slice(0, 12)
    .map((raw) => {
      const l = cleanLesson(raw);
      if (!l) return null;
      // A lesson the model didn't tag belongs to this reference's types, not to a guess from its words.
      const tagged = Array.isArray((raw as { types?: unknown }).types) && ((raw as { types: unknown[] }).types).some(isProductionType);
      return { kind: l.kind, title: l.title, body: l.body, types: tagged ? l.types : types, engines: l.engines };
    })
    .filter((l): l is NonNullable<typeof l> => Boolean(l));
  return {
    id: meta.id,
    source: meta.source.slice(0, 500),
    title: str(r.title, 140) || meta.source.slice(0, 80),
    types,
    summary,
    hook: str(r.hook, 600),
    pacing: str(r.pacing, 400),
    audio: str(r.audio, 500),
    dialogue: str(r.dialogue, 800),
    textOnScreen: str(r.textOnScreen, 400),
    editing: str(r.editing, 500),
    scenes,
    recreation: {
      approach: rec.approach === "one-continuous" ? "one-continuous" : "split-shots",
      why: str(rec.why, 500),
      needs: Array.isArray(rec.needs) ? rec.needs.map((n) => str(n, 80)).filter(Boolean).slice(0, 10) : [],
      missing: Array.isArray(rec.missing) ? rec.missing.map((n) => str(n, 80)).filter(Boolean).slice(0, 10) : [],
      steps: Array.isArray(rec.steps) ? rec.steps.map((n) => str(n, 300)).filter(Boolean).slice(0, 16) : [],
    },
    lessons,
    watchedVideo: meta.watchedVideo,
    model: meta.model,
    createdAt: meta.createdAt,
    ...(meta.notice ? { notice: meta.notice } : {}),
    ...(meta.blueprintId ? { blueprintId: meta.blueprintId } : {}),
  };
}

export function studyMeta(s: Study): StudyMeta {
  return {
    id: s.id,
    source: s.source,
    title: s.title,
    types: s.types,
    scenes: s.scenes.length,
    lessons: s.lessons.length,
    watchedVideo: s.watchedVideo,
    ...(s.blueprintId ? { blueprintId: s.blueprintId } : {}),
    createdAt: s.createdAt,
  };
}

/**
 * The studied reference itself as an "example" entry, so retrieval for its
 * production type can point at a real video that worked, with the reason.
 */
export function exampleLesson(s: Study) {
  const body = [s.hook && `Why it works: ${s.hook}`, s.pacing && `Pacing: ${s.pacing}`, `Rebuild: ${s.recreation.approach === "one-continuous" ? "one continuous generation" : "split into shots"}${s.recreation.why ? ` — ${s.recreation.why}` : ""}.`]
    .filter(Boolean)
    .join(" ");
  return { kind: "example" as const, title: `Reference: ${s.title}`, body: body.slice(0, 1500), types: s.types, engines: [] as string[] };
}

/** Capabilities the Study said no installed engine can do, as capability lessons. */
export function capabilityLessons(s: Study) {
  return s.recreation.missing.map((n) => ({
    kind: "capability" as const,
    title: `Missing capability: ${n}`,
    body: `"${s.title}" needs ${n} to be recreated faithfully, and no installed engine does it. Say so before promising this kind of video, and plan around it or get the capability first.`,
    types: s.types,
    engines: [] as string[],
  }));
}
