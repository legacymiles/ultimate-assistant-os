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

import { listModels } from "@/lib/ai/models";
import { aiFetch } from "@/lib/ai/provider";
import { FREE_BRAIN_MODEL } from "@/lib/jarvis-brain/ladder";
import { parseJsonLoose } from "@/lib/social-import/understand";
import { aiReady } from "@/lib/social-personas/server/ai";
import { searchWeb } from "@/lib/web/fetchPublic";
import { cleanScores, closestWorkflow, lintSkill } from "../director";
import {
  CHECK_SYSTEM,
  cleanTeardown,
  FRAME_READERS,
  hearsAudio,
  jsonFrom,
  rankFreeModels,
  readSystem,
  teardownText,
  VIDEO_READERS,
  watchRequestText,
  watchSystem,
  WRITERS,
  type Teardown,
  type WatchedSource,
} from "../reverse";
import { RUBRIC_IDS, RUBRIC_LABEL, STARTER_WORKFLOWS } from "../workflows";
import type { CategoryId, DirectorSkill, DirectorWorkflow, IntakeSlot, RubricScore } from "../types";

// Free by default (owner's rule: no paid OpenRouter calls without asking). A
// free model named by hand is only ever backed up by other FREE models in
// aiFetch, so nothing here can spend. Point these at a paid id only on purpose.
const judgeModel = () => process.env.VIDEO_DIRECTOR_JUDGE_MODEL || FREE_BRAIN_MODEL;

/**
 * Today's free models for a job, best first: the owner's own pin (an env list),
 * then the preferred ones that are still free, then any other free model that
 * can take the input. Read live from the catalogue, because the free list
 * changes under us and a single named model is a single point of failure.
 */
async function freeModels(need: "video" | "image" | "text", prefer: string[], pin = "", pick = ""): Promise<string[]> {
  const pinned = pin.split(",").map((m) => m.trim()).filter(Boolean);
  const all = await listModels().catch(() => []);
  // The owner's own pick from the chat's model menu goes first when it can do
  // this job (a cloud id that takes this kind of input). Their pick, their call.
  const picked = all.find((m) => m.id === pick && (need === "text" || m.input.includes(need)));
  const live = rankFreeModels(all, need, prefer).filter((m) => !(need === "video" && NO_VIDEO_LINKS.includes(m)));
  return [...new Set([...(picked ? [picked.id] : []), ...pinned, ...(live.length ? live : prefer)])];
}

/** Listed as taking video, but refuses a video by link (404 "No endpoints found that support video URLs"). */
const NO_VIDEO_LINKS = ["nvidia/nemotron-3.5-super-vl:free"];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const short = (model: string) => model.split("/").pop() ?? model;

/**
 * Ask each model in turn until one gives an answer `accept` takes. A busy
 * model (429) gets one more try a moment later; a slow one hands over at its
 * own time limit; a thin answer moves on instead of ending the job. Throws only
 * when every model was tried, naming what each did.
 */
async function firstGood<T>(models: string[], o: { body: (model: string) => Record<string, unknown>; accept: (text: string, model: string, asked: string) => T | null; totalMs: number; eachMs: number }): Promise<{ value: T; model: string }> {
  const deadline = Date.now() + o.totalMs;
  const why: string[] = [];
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const left = deadline - Date.now();
      if (left < 8_000) throw new Error(`ran out of time (${why.join("; ") || "nothing answered"})`);
      try {
        const res = await aiFetch({ method: "POST", body: JSON.stringify({ model, task: { app: "video-director" }, ...o.body(model) }), signal: AbortSignal.timeout(Math.min(o.eachMs, left)) });
        // Busy or a passing server fault: one more try a moment later.
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          await wait(4_000);
          continue;
        }
        if (!res.ok) {
          why.push(`${short(model)}: ${res.status === 429 ? "busy" : res.status}`);
          break;
        }
        const body = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
        const words = String(body?.choices?.[0]?.message?.content ?? "").trim();
        // The provider can hand a request to a sibling model (a free model that
        // refuses video links passes it on): name the one that actually answered.
        const answered = typeof body?.model === "string" && body.model ? body.model : model;
        const value = words ? o.accept(words, answered, model) : null;
        if (value) return { value, model: answered };
        // Free models answer differently each time: a thin answer gets one more go.
        if (attempt === 0) continue;
        why.push(`${short(model)}: ${words ? "answer too thin" : "empty answer"}`);
      } catch (err) {
        const name = (err as Error).name;
        const slowOne = name === "TimeoutError" || name === "AbortError";
        if (attempt === 0 && !slowOne) continue;
        why.push(`${short(model)}: ${slowOne ? "too slow" : (err as Error).message}`);
      }
      break;
    }
  }
  throw new Error(why.join("; ") || "no free model was available");
}

/** One JSON answer from the lab's writer, trying each free writer in turn. Throws when none answered. */
async function askJson(system: string, user: string, temperature: number, maxTokens: number, timeoutMs: number, _effort?: string, pick = ""): Promise<unknown> {
  const models = await freeModels("text", WRITERS, process.env.VIDEO_DIRECTOR_MODEL || "", pick);
  const { value } = await firstGood(models.slice(0, 6), {
    body: () => ({
      temperature,
      max_tokens: maxTokens,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    accept: (text) => {
      const v = parseJsonLoose(text) ?? jsonFrom(text);
      return v && typeof v === "object" ? (v as object) : null;
    },
    totalMs: timeoutMs,
    eachMs: Math.min(timeoutMs, 200_000),
  });
  return value;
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
  const sr = (raw.series ?? {}) as Record<string, any>;
  const ideas = list(sr.ideas, 16, 300);
  if (str(sr.premise, 300) && ideas.length >= 3) {
    skill.series = { premise: str(sr.premise, 300), constants: list(sr.constants, 8), variables: list(sr.variables, 8), titleFormula: str(sr.titleFormula, 300), ideas };
  } else if (base.series) skill.series = base.series;
  return { skill, filled };
}

const SKILL_SHAPE = `{"name":"","tagline":"","category":"film|music|style|commercial","cta":"Direct my …","systemPrompt":"","method":[""],"assets":[""],"cinematography":[""],"continuity":[""],"h3":{"form":"ref2va|fl2va","shotSec":[4,6],"aspect":"9:16|16:9|1:1","refOrder":[""],"template":"… {slots} …","avoid":[""]},"rubric":[{"id":"visual|character|environment|motion|cinematography|continuity|workflow|professional","weight":1,"look":""}],"testConcept":"","series":{"premise":"the format as a channel pitch, one line","constants":["what every episode keeps"],"variables":["what each episode changes"],"titleFormula":"how each title/hook is built","ideas":["12 different ready-to-make episodes, each one line"]},"intake":[{"kind":"cast|story|song|product|name|pitch|footage|style|location|vibe|direction","label":"","hint":"","optional":false,"choices":[""]}]}`;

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
 * The video itself → a teardown, by a free model that WATCHES the file (and,
 * for Nano Omni, hears it). This is the path that works the same from a phone:
 * the browser only uploads; nothing depends on the phone's video player giving
 * back real frames. `urls` are short-lived signed links to the owner's own
 * uploads. A thin answer moves to the next model; only all of them failing is a
 * failure.
 */
export async function watchVideos(urls: string[], sources: Pick<WatchedSource, "title" | "platform" | "durationSec" | "caption">[], pick = ""): Promise<{ teardown: Teardown; model: string; heard: boolean }> {
  if (!aiReady()) throw new Error("No AI key is set on the site, so nothing could watch the video.");
  const models = await freeModels("video", VIDEO_READERS, process.env.VIDEO_DIRECTOR_WATCH_MODELS || "", pick);
  try {
    const { value, model } = await firstGood(models, {
      body: (model) => ({
        temperature: 0.2,
        // Free reasoning models think first: a 6-7K cap went entirely on thinking and the
        // answer came back empty (measured 2026-12-17). Cap the thinking, leave room to answer.
        max_tokens: 20000,
        reasoning: { max_tokens: 6000 },
        messages: [
          { role: "system", content: watchSystem(urls.length, hearsAudio(model)) },
          { role: "user", content: [{ type: "text", text: watchRequestText(sources, hearsAudio(model)) }, ...urls.map((url) => ({ type: "video_url", video_url: { url } }))] },
        ],
      }),
      // "Heard" only when the model that answered could hear AND was asked to listen.
      accept: (text, answered, asked) => cleanTeardown(jsonFrom(text), { heard: hearsAudio(answered) && hearsAudio(asked) }),
      // The reply is streamed (route.ts slow()), so nothing cuts this off early.
      totalMs: 540_000,
      eachMs: 200_000,
    });
    return { teardown: value, model, heard: Boolean(value.heard) };
  } catch (err) {
    throw new Error(`No free model could watch the video (${(err as Error).message}).`);
  }
}

/**
 * A second look: frames from the video check what the first reader said, and
 * correct it — above all the formula (every prop and obstacle, what changes,
 * each repeat's outcome). Returns null when no model could check; the first
 * reading then stands, and the page says it was not double-checked.
 */
export async function checkTeardown(teardown: Teardown, sheet: string, pick = ""): Promise<{ teardown: Teardown; model: string; corrections: string[] } | null> {
  if (!aiReady()) return null;
  const models = await freeModels("image", FRAME_READERS, process.env.VIDEO_DIRECTOR_READ_MODELS || "", pick);
  try {
    const { value, model } = await firstGood(models.slice(0, 4), {
      body: () => ({
        temperature: 0.1,
        // Free reasoning models think first: a 6-7K cap went entirely on thinking and the
        // answer came back empty (measured 2026-12-17). Cap the thinking, leave room to answer.
        max_tokens: 20000,
        reasoning: { max_tokens: 6000 },
        messages: [
          { role: "system", content: CHECK_SYSTEM },
          { role: "user", content: [{ type: "text", text: `THE READING TO CHECK:\n${JSON.stringify(teardown).slice(0, 9000)}` }, { type: "image_url", image_url: { url: sheet } }] },
        ],
      }),
      accept: (words) => {
        const raw = jsonFrom(words) as Record<string, unknown> | null;
        const fixed = cleanTeardown(raw, { heard: Boolean(teardown.heard) });
        // A check that lost the shots or the formula made it worse: keep what was there.
        if (!fixed) return null;
        if (!fixed.formula && teardown.formula) fixed.formula = teardown.formula;
        if (fixed.shots.length < teardown.shots.length / 2) fixed.shots = teardown.shots;
        return { fixed, corrections: list(raw?.corrections, 8, 240) };
      },
      totalMs: 300_000,
      eachMs: 150_000,
    });
    return { teardown: value.fixed, model, corrections: value.corrections };
  } catch {
    return null;
  }
}

/**
 * The frames path: one contact sheet to a free vision model. Used when the
 * video itself couldn't be handed over (not uploaded, or every video model was
 * busy). Same rule: a thin answer is not the end, the next model gets it.
 */
export async function readSheet(videos: number, text: string, sheet: string, pick = ""): Promise<{ text: string; model: string }> {
  if (!aiReady()) throw new Error("No AI key is set on the site, so nothing could look at the frames.");
  const models = await freeModels("image", FRAME_READERS, process.env.VIDEO_DIRECTOR_READ_MODELS || "", pick);
  try {
    const { value, model } = await firstGood(models, {
      body: () => ({
        temperature: 0.2,
        // Free reasoning models think first: a 6-7K cap went entirely on thinking and the
        // answer came back empty (measured 2026-12-17). Cap the thinking, leave room to answer.
        max_tokens: 20000,
        reasoning: { max_tokens: 6000 },
        messages: [
          { role: "system", content: readSystem(videos) },
          { role: "user", content: [{ type: "text", text: text.slice(0, 6000) }, { type: "image_url", image_url: { url: sheet } }] },
        ],
      }),
      accept: (words) => (cleanTeardown(jsonFrom(words)) ? words : null),
      totalMs: 420_000,
      eachMs: 120_000,
    });
    return { text: value, model };
  } catch (err) {
    throw new Error(`No free vision model could read the frames (${(err as Error).message}).`);
  }
}

/**
 * The teardown + the conversation → a full specialist, in the same shape as
 * the 22 starters. Thin fields are completed from the nearest starter and
 * listed — never silently. Not saved here: the owner edits it first.
 */
export async function reverseWorkflow(input: { sources: WatchedSource[]; teardown: Teardown; conversation: string; brief: string; focus: string[] }, id: string, pick = ""): Promise<Authored> {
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
      `You turn a reverse-engineered video format into a specialist skill for an AI film director that renders with MiniMax H3 (5–8 second clips, reference pictures or first/last frames). Think like the creator who has run a channel of this exact format for years: you know why it holds attention, what keeps it fresh episode after episode, and how to make it with AI video. If the teardown has a FORMULA (one repeat, what never changes, what changes, the outcomes), it IS the format — the systemPrompt, method, template and rubric must keep it exactly (every prop and obstacle, the variable, the payoff order). The "series" section is the channel bible: what every episode keeps, what each episode varies, the title formula, and 12 fresh episode ideas that are all different from each other and from the original (new courses, objects, materials, settings, twists). The director must fit any idea the user brings into the formula — write that into the systemPrompt. The skill must let someone make NEW videos in this exact format — keep the structure, pacing, camera grammar and look that make it work, with the owner's own cast, product or song. Never carry over a creator's identity, brand, logo or a real person. Write like the best working professional in this format: concrete, technical, opinionated. The systemPrompt is 140–240 words in the second person ("You are…") and names the format's hook, beats, shot lengths and camera rules. Method = the production steps in order. The rubric covers all 8 ids with a 'look' line saying what a 10 looks like in THIS format, checkable in frames. The H3 template uses {slots}. aspect follows the originals (${tall ? "vertical 9:16" : "horizontal"}) unless the owner said otherwise. The intake is the requirements screen: 3–5 fields the user fills in before directing, in the order they think of them, each with a one-line hint; use "vibe" with 4–6 chips only when a choice really matters. The testConcept is one concrete 5-second clip in this format with a person's full appearance, place, light, action and camera — no text, logos, real people or brands. The OWNER's words in the conversation override the teardown. Respond ONLY with minified JSON.`,
      `TEARDOWN (what was watched):\n${teardownText(teardown, sources).slice(0, 5500)}\n\n${focus.length ? `THE OWNER MARKED THESE SHOTS AS THE ONES TO BUILD AROUND: ${focus.join(", ")}\n\n` : ""}${brief ? `AGREED BRIEF:\n${brief}\n\n` : ""}CONVERSATION:\n${conversation || "(the owner didn't add anything — follow the teardown)"}\n\nA NEARBY SPECIALIST, for the level of detail expected (do not copy its content):\n${JSON.stringify({ systemPrompt: base.skill.systemPrompt, method: base.skill.method, h3: base.skill.h3 }).slice(0, 2500)}\n\nJSON: ${SKILL_SHAPE}`,
      0.5,
      12000,
      // Streamed by the route, so the writer gets the time a free model needs.
      420_000,
      undefined,
      pick,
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
