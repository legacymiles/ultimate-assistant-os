// ---------------------------------------------------------------------------
// The lab's thinking: write a specialist from one sentence, write test shots,
// look at a rendered clip, and revise the specialist from what was seen.
//
// Honesty rules, enforced here and not left to the UI:
//  - a judge that saw fewer than 4 readable frames returns NO scores;
//  - scores the judge did not give are dropped, never filled in;
//  - a skill the model wrote that fails lintSkill is not saved as written —
//    it is completed from the closest starter and SAYS so in its reason.
// ---------------------------------------------------------------------------

import "server-only";

import { aiFetch } from "@/lib/ai/provider";
import { FREE_BRAIN_MODEL } from "@/lib/jarvis-brain/ladder";
import { parseJsonLoose } from "@/lib/social-import/understand";
import { aiReady } from "@/lib/social-personas/server/ai";
import { searchWeb } from "@/lib/web/fetchPublic";
import { cleanScores, closestWorkflow, lintSkill } from "../director";
import { readSystem, teardownText, type Teardown, type WatchedSource } from "../reverse";
import { RUBRIC_IDS, RUBRIC_LABEL, STARTER_WORKFLOWS } from "../workflows";
import type { CategoryId, DirectorSkill, DirectorWorkflow, IntakeSlot, RubricScore } from "../types";

// Free by default (owner's rule: no paid OpenRouter calls without asking). A
// free model named by hand is only ever backed up by other FREE models in
// aiFetch, so nothing here can spend. Point these at a paid id only on purpose.
const textModel = () => process.env.VIDEO_DIRECTOR_MODEL || FREE_BRAIN_MODEL;
const judgeModel = () => process.env.VIDEO_DIRECTOR_JUDGE_MODEL || FREE_BRAIN_MODEL;

/** One JSON answer from the lab's text model. Throws on any failure. */
async function askJson(system: string, user: string, temperature: number, maxTokens: number, timeoutMs: number, _effort?: string): Promise<unknown> {
  const res = await aiFetch({
    method: "POST",
    body: JSON.stringify({
      model: textModel(),
      temperature,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      task: { app: "video-director" },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`The model answered ${res.status}.`);
  return parseJsonLoose(String((await res.json())?.choices?.[0]?.message?.content ?? ""));
}

const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, max = 12, each = 300) => (Array.isArray(v) ? v.map((x) => str(x, each)).filter(Boolean).slice(0, max) : []);

/** Words → the closest starter, so a thin answer is completed from a real specialist. */
export const closestStarter = (text: string): DirectorWorkflow => closestWorkflow(text, STARTER_WORKFLOWS);

function skillFrom(raw: Record<string, any>, base: DirectorSkill): { skill: DirectorSkill; filled: string[] } {
  const filled: string[] = [];
  const pick = <T,>(name: string, v: T, ok: boolean, fallback: T): T => {
    if (ok) return v;
    filled.push(name);
    return fallback;
  };
  const h3 = (raw.h3 ?? {}) as Record<string, any>;
  const sec = Array.isArray(h3.shotSec) && h3.shotSec.length === 2 ? h3.shotSec.map(Number) : [];
  const rubricRaw = Array.isArray(raw.rubric) ? raw.rubric : [];
  const rubric = RUBRIC_IDS.map((id) => {
    const r = rubricRaw.find((x: any) => x?.id === id) ?? {};
    const baseLine = base.rubric.find((b) => b.id === id)!;
    const w = Number(r.weight);
    return { id, weight: Number.isFinite(w) && w >= 0.5 && w <= 2 ? Math.round(w * 10) / 10 : baseLine.weight, look: str(r.look, 300) || baseLine.look };
  });
  const systemPrompt = str(raw.systemPrompt, 4000);
  const method = list(raw.method, 10);
  const cinematography = list(raw.cinematography, 8);
  const continuity = list(raw.continuity, 8);
  const avoid = list(h3.avoid, 6);
  const template = str(h3.template, 600);
  const skill: DirectorSkill = {
    version: 1,
    systemPrompt: pick("system prompt", systemPrompt, systemPrompt.split(/\s+/).length >= 60, base.systemPrompt),
    method: pick("method", method, method.length >= 4, base.method),
    assets: list(raw.assets, 8).length ? list(raw.assets, 8) : base.assets,
    cinematography: pick("cinematography", cinematography, cinematography.length >= 3, base.cinematography),
    continuity: pick("continuity", continuity, continuity.length >= 2, base.continuity),
    h3: {
      form: h3.form === "fl2va" ? "fl2va" : h3.form === "ref2va" ? "ref2va" : base.h3.form,
      shotSec: sec.length === 2 && sec[0] >= 3 && sec[1] <= 15 && sec[0] <= sec[1] ? [sec[0], sec[1]] : base.h3.shotSec,
      aspect: h3.aspect === "9:16" || h3.aspect === "16:9" || h3.aspect === "1:1" ? h3.aspect : base.h3.aspect,
      refOrder: list(h3.refOrder, 4).length ? list(h3.refOrder, 4) : base.h3.refOrder,
      template: pick("H3 template", template, template.includes("{"), base.h3.template),
      avoid: pick("H3 pitfalls", avoid, avoid.length >= 2, base.h3.avoid),
    },
    rubric,
    testConcept: pick("test concept", str(raw.testConcept, 600), str(raw.testConcept, 600).length >= 60, base.testConcept),
  };
  return { skill, filled };
}

const SKILL_SHAPE = `{"name":"","tagline":"","category":"film|music|style|commercial","cta":"Direct my …","systemPrompt":"","method":[""],"assets":[""],"cinematography":[""],"continuity":[""],"h3":{"form":"ref2va|fl2va","shotSec":[4,6],"aspect":"9:16|16:9|1:1","refOrder":[""],"template":"… {slots} …","avoid":[""]},"rubric":[{"id":"visual|character|environment|motion|cinematography|continuity|workflow|professional","weight":1,"look":""}],"testConcept":"","intake":[{"kind":"cast|story|song|product|name|pitch|footage|style|location|vibe|direction","label":"","hint":"","optional":false,"choices":[""]}]}`;

export interface Authored {
  workflow: DirectorWorkflow;
  research: { title: string; url: string }[];
  /** Fields the model left thin, completed from the starter it was nearest. */
  filled: string[];
  by: "ai" | "starter";
}

/** One sentence → a full specialist. Research first, then the skill. */
export async function authorWorkflow(sentence: string, id: string): Promise<Authored> {
  const base = closestStarter(sentence);
  const hits = (await Promise.all([searchWeb(`${sentence} video production techniques`, 5), searchWeb(`${sentence} cinematography shot list`, 4)])).flat();
  const seen = new Set<string>();
  const research = hits.filter((h) => (seen.has(h.url) ? false : (seen.add(h.url), true))).slice(0, 7);
  const now = new Date().toISOString();
  const shell = (skill: DirectorSkill, o: Record<string, any> = {}): DirectorWorkflow => ({
    id,
    name: str(o.name, 48) || sentence.split(/\s+/).slice(0, 4).join(" ").replace(/^\w/, (c) => c.toUpperCase()),
    category: (["film", "music", "style", "commercial"].includes(o.category) ? o.category : base.category) as CategoryId,
    tagline: str(o.tagline, 90) || sentence.slice(0, 90),
    image: base.image,
    cta: str(o.cta, 40) || "Direct my video",
    intake: intakeFrom(o.intake, base.intake),
    skill,
    custom: true,
    createdFrom: sentence,
    createdAt: now,
  });
  if (!aiReady()) return { workflow: shell({ ...base.skill, version: 1 }), research: research.map(({ title, url }) => ({ title, url })), filled: ["everything (no AI key is set)"], by: "starter" };
  try {
    const out = (await askJson(
      `You create a specialist video-production skill for an AI film director that renders with MiniMax H3 (5–8 second clips, reference pictures or first/last frames). Analyse what the requested kind of video really is, what professionals in that format do differently from everyone else, the shots it is built from, what breaks continuity in it, how H3 must be prompted for it and how to judge it. Write like a working professional in that exact field: concrete, technical, opinionated, no filler. The systemPrompt is 120–220 words in the second person ("You are…"). The rubric covers all 8 ids with a 'look' line saying what a 10 looks like in THIS format, checkable in frames. The H3 template uses {slots}. The testConcept is one concrete 5-second clip with a person's full appearance, place, light, action and camera — no text, logos, real people or brands. Use the research notes only where they help. Respond ONLY with minified JSON.`,
      `REQUEST: ${sentence}\n\nRESEARCH NOTES:\n${research.map((h) => `- ${h.title}: ${h.snippet}`).join("\n").slice(0, 5000) || "(search returned nothing)"}\n\nA NEARBY SPECIALIST, for the level of detail expected (do not copy its content):\n${JSON.stringify({ systemPrompt: base.skill.systemPrompt, method: base.skill.method, h3: base.skill.h3 }).slice(0, 3000)}\n\nJSON: ${SKILL_SHAPE}`,
      0.6,
      6000,
      150_000,
      "medium",
    )) as Record<string, any>;
    const { skill, filled } = skillFrom(out ?? {}, base.skill);
    return { workflow: shell(skill, out ?? {}), research: research.map(({ title, url }) => ({ title, url })), filled, by: "ai" };
  } catch {
    return { workflow: shell({ ...base.skill, version: 1 }), research: research.map(({ title, url }) => ({ title, url })), filled: ["everything (the AI didn't answer)"], by: "starter" };
  }
}

function intakeFrom(raw: unknown, fallback: IntakeSlot[]): IntakeSlot[] {
  const kinds = ["cast", "story", "song", "product", "name", "pitch", "footage", "style", "location", "vibe", "direction"];
  const out = (Array.isArray(raw) ? raw : [])
    .map((x: any): IntakeSlot | null =>
      x && kinds.includes(x.kind) && str(x.label, 60)
        ? { kind: x.kind, label: str(x.label, 60), hint: str(x.hint, 120) || undefined, optional: Boolean(x.optional), choices: x.kind === "vibe" ? list(x.choices, 6, 24) : undefined }
        : null,
    )
    .filter((x): x is IntakeSlot => Boolean(x))
    .slice(0, 5);
  return out.length >= 2 ? out : fallback;
}

// --- Reverse Engineer -------------------------------------------------------------

/**
 * Free vision models for the frame read, fastest first. Measured 2026-12-15 on
 * one contact sheet: Muse Ember answered right in ~4 s; the Gemma pair are good
 * but often rate-limited; Nemotron (the brain ladder's free rung) hung past two
 * minutes. VIDEO_DIRECTOR_READ_MODELS (comma list) overrides.
 */
const readModels = () =>
  (process.env.VIDEO_DIRECTOR_READ_MODELS || "meta/muse-ember-1.1:free,google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free," + FREE_BRAIN_MODEL)
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

/**
 * The harness's cloud rung for Reverse Engineer's frame read: one contact
 * sheet to a FREE vision model, with the time a vision answer needs (the shared
 * /api/jarvis-brain route gives a whole ladder 50 s, ~12 s a model — too short
 * to look at a picture and write a teardown). Each model gets its own slice of
 * the time, so one that hangs hands over instead of eating the whole read.
 * Returns the model's words; the browser cleans them (cleanTeardown) and
 * refuses a thin answer.
 */
export async function readSheet(videos: number, text: string, sheet: string): Promise<{ text: string; model: string }> {
  if (!aiReady()) throw new Error("No AI key is set on the site, so nothing could look at the frames.");
  const deadline = Date.now() + 230_000;
  const why: string[] = [];
  for (const model of readModels()) {
    const left = deadline - Date.now();
    if (left < 10_000) break;
    try {
      const res = await aiFetch({
        method: "POST",
        body: JSON.stringify({
          model,
          temperature: 0.2,
          // Reasoning models spend from the same budget before they write a word.
          max_tokens: 6000,
          reasoning: { effort: "low" },
          task: { app: "video-director" },
          messages: [
            { role: "system", content: readSystem(videos) },
            { role: "user", content: [{ type: "text", text: text.slice(0, 6000) }, { type: "image_url", image_url: { url: sheet } }] },
          ],
        }),
        signal: AbortSignal.timeout(Math.min(75_000, left)),
      });
      if (!res.ok) {
        why.push(`${model.split("/").pop()}: ${res.status}`);
        continue;
      }
      const words = String((await res.json())?.choices?.[0]?.message?.content ?? "").trim();
      if (words.length > 80) return { text: words, model };
      why.push(`${model.split("/").pop()}: empty answer`);
    } catch (err) {
      why.push(`${model.split("/").pop()}: ${(err as Error).name === "TimeoutError" || (err as Error).name === "AbortError" ? "too slow" : (err as Error).message}`);
    }
  }
  throw new Error(`No free vision model could read the frames (${why.join("; ") || "out of time"}).`);
}

/**
 * The teardown + the conversation → a full specialist, in the same shape as
 * the 22 starters. Thin fields are completed from the nearest starter and
 * listed — never silently. Not saved here: the owner edits it first.
 */
export async function reverseWorkflow(input: { sources: WatchedSource[]; teardown: Teardown; conversation: string; brief: string; focus: string[] }, id: string): Promise<Authored> {
  const { sources, teardown, conversation, brief, focus } = input;
  const base = closestStarter(`${teardown.format} ${brief} ${teardown.structure.join(" ")}`);
  const now = new Date().toISOString();
  const tall = sources.filter((x) => x.height > x.width).length > sources.length / 2;
  const shell = (skill: DirectorSkill, o: Record<string, any> = {}): DirectorWorkflow => ({
    id,
    name: str(o.name, 48) || teardown.format.replace(/^\w/, (c) => c.toUpperCase()).slice(0, 48),
    category: (["film", "music", "style", "commercial"].includes(o.category) ? o.category : base.category) as CategoryId,
    tagline: str(o.tagline, 90) || teardown.hook.slice(0, 90) || base.tagline,
    image: base.image,
    cta: str(o.cta, 40) || "Direct my video",
    intake: intakeFrom(o.intake, base.intake),
    skill,
    custom: true,
    createdFrom: `Reverse engineered from ${sources.map((x) => x.title || x.platform).join(", ").slice(0, 200)}`,
    createdAt: now,
    reversedFrom: sources.map((x) => ({ title: x.title.slice(0, 120), platform: x.platform, ...(x.url ? { url: x.url } : {}) })),
  });
  const starterSkill = (): DirectorSkill => ({ ...base.skill, version: 1, h3: { ...base.skill.h3, aspect: tall ? "9:16" : base.skill.h3.aspect } });
  if (!aiReady()) return { workflow: shell(starterSkill()), research: [], filled: ["everything (no AI key is set)"], by: "starter" };
  try {
    const out = (await askJson(
      `You turn a reverse-engineered video format into a specialist skill for an AI film director that renders with MiniMax H3 (5–8 second clips, reference pictures or first/last frames). The skill must let someone make NEW videos in this exact format — keep the structure, pacing, camera grammar and look that make it work, with the owner's own cast, product or song. Never carry over a creator's identity, brand, logo or a real person. Write like the best working professional in this format: concrete, technical, opinionated. The systemPrompt is 140–240 words in the second person ("You are…") and names the format's hook, beats, shot lengths and camera rules. Method = the production steps in order. The rubric covers all 8 ids with a 'look' line saying what a 10 looks like in THIS format, checkable in frames. The H3 template uses {slots}. aspect follows the originals (${tall ? "vertical 9:16" : "horizontal"}) unless the owner said otherwise. The intake is the requirements screen: 3–5 fields the user fills in before directing, in the order they think of them, each with a one-line hint; use "vibe" with 4–6 chips only when a choice really matters. The testConcept is one concrete 5-second clip in this format with a person's full appearance, place, light, action and camera — no text, logos, real people or brands. The OWNER's words in the conversation override the teardown. Respond ONLY with minified JSON.`,
      `TEARDOWN (what was watched):\n${teardownText(teardown, sources).slice(0, 5500)}\n\n${focus.length ? `THE OWNER MARKED THESE SHOTS AS THE ONES TO BUILD AROUND: ${focus.join(", ")}\n\n` : ""}${brief ? `AGREED BRIEF:\n${brief}\n\n` : ""}CONVERSATION:\n${conversation || "(the owner didn't add anything — follow the teardown)"}\n\nA NEARBY SPECIALIST, for the level of detail expected (do not copy its content):\n${JSON.stringify({ systemPrompt: base.skill.systemPrompt, method: base.skill.method, h3: base.skill.h3 }).slice(0, 2500)}\n\nJSON: ${SKILL_SHAPE}`,
      0.5,
      6500,
      180_000,
    )) as Record<string, any>;
    const { skill, filled } = skillFrom(out ?? {}, starterSkill());
    return { workflow: shell(skill, out ?? {}), research: [], filled, by: "ai" };
  } catch {
    return { workflow: shell(starterSkill()), research: [], filled: ["everything (the AI didn't answer)"], by: "starter" };
  }
}

/** The shots one test attempt renders. Written from the skill's own template. */
export async function testShots(w: DirectorWorkflow, skill: DirectorSkill, concept: string, count: number, lastProblems: string[]): Promise<{ prompts: string[]; by: "ai" | "template" }> {
  const n = Math.max(1, Math.min(3, count));
  if (aiReady()) {
    try {
      const out = (await askJson(
        `You are the specialist below. Write ${n} consecutive shot prompt(s) for MiniMax H3 that test this skill on the concept. Follow the skill's H3 template and rules exactly. One framing, one camera move, one action per shot; describe each person's full appearance every time; 70–140 words each; no on-screen text, logos, real people or brands.${lastProblems.length ? " The last attempt had these problems — design the shots so they cannot happen again." : ""} Respond ONLY with minified JSON.`,
        `SKILL (${w.name} v${skill.version}):\n${skill.systemPrompt}\nH3: ${skill.h3.template}\nAvoid: ${skill.h3.avoid.join("; ")}\nContinuity: ${skill.continuity.join("; ")}\n\nCONCEPT: ${concept}\n${lastProblems.length ? `\nLAST ATTEMPT'S PROBLEMS:\n- ${lastProblems.join("\n- ")}\n` : ""}\nJSON: {"prompts":[""]}`,
        0.5,
        3000,
        90_000,
        "low",
      )) as { prompts?: unknown };
      const prompts = list(out?.prompts, n, 1600).filter((p) => p.split(/\s+/).length >= 40);
      if (prompts.length) return { prompts, by: "ai" };
    } catch {
      // The concept itself, shaped by the template, is a fair test too.
    }
  }
  return { prompts: [`${concept} ${skill.h3.aspect} aspect, cinematic, one continuous shot.`], by: "template" };
}

export interface Judgement {
  scores: RubricScore[];
  overall?: number;
  problems: string[];
  seen: string;
  judgedBy: string;
  /** Set when nobody could actually look — then there are NO scores. */
  unseen?: string;
}

/** Look at the frames and score them on the workflow's 8 lines. */
export async function judgeFrames(w: DirectorWorkflow, skill: DirectorSkill, prompts: string[], frames: string[]): Promise<Judgement> {
  const pics = frames.filter((f) => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f) && f.length < 500_000).slice(0, 12);
  const model = judgeModel();
  if (pics.length < 4) return { scores: [], problems: [], seen: "", judgedBy: model, unseen: "Fewer than 4 frames of the clip could be read, so it was not scored." };
  if (!aiReady()) return { scores: [], problems: [], seen: "", judgedBy: model, unseen: "No AI key is set, so nothing could look at the clip. It was not scored." };
  try {
    const res = await aiFetch({
      method: "POST",
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 2500,
        response_format: { type: "json_object" },
        task: { app: "video-director" },
        messages: [
          {
            role: "system",
            content: `You are a strict film-festival technical reviewer scoring AI-generated video for a ${w.name} production. You see frames in time order from the clip(s). First describe only what is actually visible. Then score each category 0–10 against what a 10 looks like for THIS format. 7 means a professional would accept it with notes; 5 is a visible problem; 3 is broken. Look for: face or body morphing between frames, melted hands, objects changing, flicker, wrong framing, a camera move that didn't happen, and anything that breaks the format. Never give the benefit of the doubt. Respond ONLY with minified JSON.`,
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `WHAT WAS ASKED:\n${prompts.map((p, i) => `Shot ${i + 1}: ${p}`).join("\n").slice(0, 3500)}\n\nSCORECARD:\n${skill.rubric.map((r) => `- ${r.id} (${RUBRIC_LABEL[r.id]}): ${r.look}`).join("\n")}\n\nJSON: {"seen":"","scores":[{"id":"visual","score":0,"note":"what in the frames earned this"}],"problems":["the most damaging problem first, in plain words, saying which frame/shot"]}`,
              },
              ...pics.map((url) => ({ type: "image_url", image_url: { url } })),
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) return { scores: [], problems: [], seen: "", judgedBy: model, unseen: `The AI that reviews clips couldn't be reached (${res.status}). The attempt was not scored.` };
    const out = parseJsonLoose(String((await res.json())?.choices?.[0]?.message?.content ?? "")) as Record<string, unknown>;
    const scores = cleanScores(out?.scores);
    if (scores.length < 6) return { scores: [], problems: [], seen: str(out?.seen, 800), judgedBy: model, unseen: "The reviewer looked but didn't score enough categories to trust. The attempt was not scored." };
    return { scores, problems: list(out?.problems, 6, 240), seen: str(out?.seen, 800), judgedBy: model };
  } catch {
    return { scores: [], problems: [], seen: "", judgedBy: model, unseen: "The AI that reviews clips didn't answer in time. The attempt was not scored." };
  }
}

/** A new version of the skill that fixes what the judge saw. */
export async function reviseSkill(w: DirectorWorkflow, skill: DirectorSkill, problems: string[], scores: RubricScore[]): Promise<{ skill: DirectorSkill; reason: string } | null> {
  if (!aiReady() || !problems.length) return null;
  const weak = scores.filter((s) => s.score < 7).map((s) => `${RUBRIC_LABEL[s.id]} ${s.score}/10: ${s.note}`);
  try {
    const out = (await askJson(
      `You improve a video-production specialist skill after a real test render was reviewed. Change only what addresses the problems: sharpen rules, add H3 pitfalls, tighten the template, adjust shot lengths or reference order. Keep everything that worked. Do not make it longer for its own sake. Return the COMPLETE revised skill. Respond ONLY with minified JSON.`,
      `CURRENT SKILL (${w.name} v${skill.version}):\n${JSON.stringify({ ...skill, version: undefined })}\n\nREVIEWED PROBLEMS:\n- ${problems.join("\n- ")}\n\nWEAK SCORES:\n- ${weak.join("\n- ") || "none"}\n\nJSON: {"change":"one sentence: what you changed and why", ...same shape as the current skill}`,
      0.4,
      6000,
      150_000,
      "medium",
    )) as Record<string, any>;
    const { skill: next } = skillFrom(out ?? {}, skill);
    next.version = skill.version + 1;
    if (!lintSkill(next).ok) return null;
    return { skill: next, reason: str(out?.change, 300) || `Revised after review: ${problems[0]}` };
  } catch {
    return null;
  }
}
