import "server-only";
import path from "node:path";
import { readDoc, readDocStrict, writeDoc } from "@/lib/server/docStore";
import { getBlob, putBlob } from "@/lib/server/blobStore";
import { aiConfigured } from "@/lib/ai/provider";
import { workflowById } from "@/lib/studio/workflows";
import { loadSkillsFor } from "@/lib/studio/server/skills";
import { CLIP_BUCKET, loadFrames, loadLab, mutateLab } from "@/lib/h3-lab/server/store";
import { askAsText, askHub, brainAvailable, type Ask } from "@/lib/h3-lab/server/brain";
import { compileSpec, log, newId, queueSingle, rendersLeft } from "@/lib/h3-lab/state";
import { currentVersion, guideMarkdown, strategyFor } from "@/lib/h3-lab/guide";
import { flatten } from "@/lib/h3-lab/compile";
import type { LabState, ShotSpec } from "@/lib/h3-lab/model";
import { addLesson, knowledgeBlock, retrieve, typesForWorkflow } from "../knowledge";
import {
  applyMatch,
  cleanTarget,
  cleanTries,
  compareAsk,
  fallbackPrompt,
  metaOf,
  nextMove,
  triesUsed,
  ORIGINAL_FRAMES,
  parseMatch,
  parseWriter,
  recreationLesson,
  SKILL_CHARS,
  specFromStudy,
  writerAsk,
  type Attempt,
  type AttemptSkill,
  type GenState,
  type Recreation,
  type RecreationMeta,
} from "../recreate";
import type { ProductionType, Study } from "../types";
import { loadStudy, mutateKnowledge, readKnowledge, saveStudy } from "./store";

// ---------------------------------------------------------------------------
// The recreation loop on the server. Each call to advance() moves one
// recreation as far as it can without waiting: judge a finished render, then
// write and queue the next attempt. Renders go through the H3 Prompt Lab's
// own queue, so the PC worker that renders the Lab's tests renders these too,
// against the same daily budget.
//
//   video-recreations.<uid>              index (RecreationMeta[])
//   video-recreation.<uid>.<id>          one recreation with every attempt
//   video-recreation-frames.<uid>.<id>   the original's judging frames
//   h3-lab bucket: reference/<uid>/<studyId>.<ext>   the original video
// ---------------------------------------------------------------------------

const DIR = () => process.env.H3LAB_DATA_DIR || path.resolve(".data");
const safe = (s: string) => s.replace(/[^a-z0-9_-]/gi, "");
const indexDoc = (uid: string) => `video-recreations.${uid}`;
const recDoc = (uid: string, id: string) => `video-recreation.${uid}.${safe(id)}`;
const framesDoc = (uid: string, id: string) => `video-recreation-frames.${uid}.${safe(id)}`;
const now = () => new Date().toISOString();
const MAX_KEPT = 40;

export class RecreationError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

// ----- the original video ------------------------------------------------------------------

const EXT: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/x-matroska": "mkv" };

export function originalKey(uid: string, studyId: string, contentType: string): string {
  return `reference/${safe(uid) || "local"}/${safe(studyId)}.${EXT[contentType] ?? "mp4"}`;
}

/** Keep the studied video, so the side-by-side can play the original. Best effort. */
export async function saveOriginal(uid: string, study: Study, bytes: Buffer, contentType: string): Promise<Study> {
  const type = EXT[contentType] ? contentType : "video/mp4";
  const key = originalKey(uid, study.id, type);
  if (!(await putBlob(CLIP_BUCKET, key, DIR(), bytes, type))) return study;
  const next: Study = { ...study, video: { key, contentType: type, bytes: bytes.length } };
  await saveStudy(uid, next);
  return next;
}

export async function loadOriginal(uid: string, studyId: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  const study = await loadStudy(uid, studyId);
  if (!study?.video) return null;
  const bytes = await getBlob(CLIP_BUCKET, study.video.key, DIR());
  return bytes ? { bytes, contentType: study.video.contentType } : null;
}

// ----- storage ---------------------------------------------------------------------------------

export async function listRecreations(uid: string): Promise<RecreationMeta[]> {
  return ((await readDoc<{ items: RecreationMeta[] }>(indexDoc(uid), DIR()))?.items ?? []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function loadRecreation(uid: string, id: string): Promise<Recreation | null> {
  return readDoc<Recreation>(recDoc(uid, id), DIR());
}

async function loadOriginalFrames(uid: string, id: string): Promise<string[]> {
  return (await readDoc<{ frames: string[] }>(framesDoc(uid, id), DIR()))?.frames ?? [];
}

let chain: Promise<unknown> = Promise.resolve();

async function save(uid: string, rec: Recreation, cover?: string | null): Promise<void> {
  const run = chain.then(async () => {
    if (!(await writeDoc(recDoc(uid, rec.id), DIR(), rec))) throw new RecreationError("Could not save the recreation.", 500);
    const items = (await readDocStrict<{ items: RecreationMeta[] }>(indexDoc(uid), DIR()))?.items ?? [];
    const prev = items.find((m) => m.id === rec.id);
    const meta = metaOf(rec, cover !== undefined ? cover : prev?.cover ?? null);
    const next = [meta, ...items.filter((m) => m.id !== rec.id)].slice(0, MAX_KEPT);
    await writeDoc(indexDoc(uid), DIR(), { items: next });
  });
  chain = run.catch(() => undefined);
  await run;
}

// ----- start / stop -------------------------------------------------------------------------

export interface StartInput {
  studyId: string;
  sceneIndex: number;
  cardId: string | null;
  target?: number;
  maxAttempts?: number;
  aspect?: ShotSpec["aspect"];
  /** Frames of the original shot, grabbed in the browser (small JPEG data URLs). */
  frames: string[];
}

const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export async function startRecreation(uid: string, input: StartInput): Promise<Recreation> {
  const study = await loadStudy(uid, input.studyId);
  if (!study) throw new RecreationError("That Study is gone.", 404);
  const frames = (input.frames ?? []).filter((f) => typeof f === "string" && f.length < 400_000 && DATA_URL.test(f)).slice(0, ORIGINAL_FRAMES);
  if (frames.length < 2) throw new RecreationError("Send at least two frames of the original shot to compare against.");
  const card = input.cardId ? workflowById(input.cardId) : null;
  if (input.cardId && !card) throw new RecreationError(`There is no Studio card "${input.cardId}".`);
  const index = Math.max(0, Math.min(study.scenes.length - 1, Math.round(input.sceneIndex || 0)));
  const scene = study.scenes[index] ?? { start: 0, end: 5, what: study.summary, camera: "", characters: "", audio: "" };
  const at = now();
  const rec: Recreation = {
    id: `rc_${crypto.randomUUID().slice(0, 12)}`,
    studyId: study.id,
    title: study.title,
    source: study.source,
    scene: { index, start: scene.start, end: scene.end, what: scene.what },
    spec: specFromStudy(study, index, input.aspect ?? "16:9"),
    cardId: card?.id ?? null,
    target: cleanTarget(input.target),
    maxAttempts: cleanTries(input.maxAttempts),
    status: "running",
    attempts: [],
    best: null,
    createdAt: at,
    updatedAt: at,
  };
  if (!(await writeDoc(framesDoc(uid, rec.id), DIR(), { frames }))) throw new RecreationError("Could not save the original's frames.", 500);
  await save(uid, rec, frames[0]);
  return advance(uid, rec.id);
}

export async function stopRecreation(uid: string, id: string): Promise<Recreation> {
  const rec = await loadRecreation(uid, id);
  if (!rec) throw new RecreationError("That recreation is gone.", 404);
  if (rec.status === "running" || rec.status === "blocked") {
    rec.status = "stopped";
    rec.reason = "Stopped by you.";
    rec.updatedAt = now();
    await save(uid, rec);
  }
  return rec;
}

/** Keep going: more tries (and optionally a new card or target) on a stopped, blocked or finished recreation. */
export async function resumeRecreation(uid: string, id: string, opts: { more?: number; cardId?: string | null; target?: number }): Promise<Recreation> {
  const rec = await loadRecreation(uid, id);
  if (!rec) throw new RecreationError("That recreation is gone.", 404);
  if (opts.cardId !== undefined) {
    if (opts.cardId && !workflowById(opts.cardId)) throw new RecreationError(`There is no Studio card "${opts.cardId}".`);
    rec.cardId = opts.cardId || null;
  }
  if (opts.target !== undefined) rec.target = cleanTarget(opts.target);
  rec.maxAttempts = triesUsed(rec) + cleanTries(opts.more ?? 3);
  rec.status = "running";
  rec.resumedAt = now();
  rec.reason = undefined;
  rec.updatedAt = now();
  await save(uid, rec);
  return advance(uid, id);
}

// ----- the loop --------------------------------------------------------------------------------

const busy = new Set<string>();

function genState(lab: LabState, a: Attempt | undefined): GenState {
  if (!a?.generationId) return null;
  const g = lab.generations.find((x) => x.id === a.generationId);
  if (!g) return null;
  return { status: g.status, frames: g.frameCount ?? 0, error: g.error };
}

/**
 * Move one recreation as far as it can right now. Safe to call often: it
 * returns at once while a render is in flight, and two overlapping calls on
 * one server never write two attempts.
 */
// ----- who does the thinking -----------------------------------------------------------
//
// Writing a prompt and judging a render are the only two thinking steps in this
// loop, and both can run as Claude Code on the owner's own PC, signed in with
// their own Claude plan â€” the same route the Lab's agent already uses. That is
// the point of the brain switch in H3 Prompt Lab â€º Settings: "Claude Code" means
// their subscription and no API bill, "hub AI" means a paid cloud call. When
// they chose the PC and it is not there, the loop waits and says so rather than
// quietly moving their work onto a paid API.

type Brain = { kind: "pc" | "hub"; why: "" } | { kind: "none"; why: string };

/** Claude Code on the PC, signed in and idle enough to answer. */
function pcCanThink(lab: LabState): boolean {
  const online = Boolean(lab.worker.lastSeen) && Date.now() - Date.parse(lab.worker.lastSeen!) < 90_000;
  return online && Boolean(lab.worker.claude);
}

function brainFor(lab: LabState, rec?: Recreation): Brain {
  if (rec?.pcNote) {
    return aiConfigured()
      ? { kind: "hub", why: "" }
      : { kind: "none", why: `${rec.pcNote} And there is no hub AI key to fall back on, so nothing can write or judge.` };
  }
  return pickBrain(lab);
}

function pickBrain(lab: LabState): Brain {
  // A Claude model never goes to a paid API while the owner's own Claude is
  // sitting on the PC they already pay for (their rule, 11 Dec 2026). Picking
  // another house's model â€” a Gemini for its eyes, say â€” is a real choice and
  // is left alone.
  const claudeWanted = lab.agent.brain === "claude-code" || /^anthropic\//i.test(lab.agent.model);
  if (claudeWanted && pcCanThink(lab)) return { kind: "pc", why: "" };
  if (lab.agent.brain === "claude-code") {
    const why = brainAvailable(lab).why || "Claude Code on the PC is not available.";
    // Nothing renders without the PC either, so waiting for it costs nothing.
    return { kind: "none", why: `${why} Start it, or switch the brain to the hub's AI in H3 Prompt Lab â€º Settings.` };
  }
  return aiConfigured() ? { kind: "hub", why: "" } : { kind: "none", why: "No AI is configured, so nothing can write or judge. Add OPENROUTER_API_KEY, or switch the brain to Claude Code on your PC." };
}

/** Put one question to Claude on the PC. The worker claims it, answers, and the next advance() reads it. */
async function queueThink(uid: string, step: "recreate-write" | "recreate-judge", ask: Ask, rec: Recreation, n: number): Promise<string> {
  const id = newId("think");
  const what = step === "recreate-write" ? `write attempt ${n}'s prompt` : `judge attempt ${n} against the original`;
  await mutateLab(uid, (s) => {
    s.think.push({
      id,
      step,
      prompt: askAsText(ask),
      images: ask.images,
      state: "queued",
      createdAt: now(),
      context: { recreationId: rec.id, attempt: String(n) },
    });
    if (s.think.length > 50) s.think.splice(0, s.think.length - 50);
    log(s, "owner", "queue-render", `Asked Claude Code on the PC to ${what} for "${rec.title}".`, undefined, now());
  });
  return id;
}

type ThinkState = { done: true; text: string } | { done: false; waiting: boolean; why: string };

function thinkState(lab: LabState, thinkId: string): ThinkState {
  const job = lab.think.find((t) => t.id === thinkId);
  if (!job) return { done: false, waiting: false, why: "The question to your PC is no longer in the Lab's list; asking again." };
  if (job.state === "queued") return { done: false, waiting: true, why: "Waiting for your PC to pick the question up." };
  if (job.state === "claimed") return { done: false, waiting: true, why: "Claude on your PC is thinking." };
  if (job.state === "failed") return { done: false, waiting: false, why: job.error || "Claude on your PC could not answer." };
  return { done: true, text: job.result ?? "" };
}

export async function advance(uid: string, id: string): Promise<Recreation> {
  const lock = `${uid}:${id}`;
  let rec = await loadRecreation(uid, id);
  if (!rec) throw new RecreationError("That recreation is gone.", 404);
  if (busy.has(lock) || rec.status !== "running") return rec;
  busy.add(lock);
  try {
    for (let step = 0; step < 3 && rec.status === "running"; step++) {
      const lab = await loadLab(uid);

      // A question is out with Claude on the PC: nothing else happens until it
      // answers. A failed or vanished job clears the hold, and the step is
      // simply taken again on the next pass.
      if (rec.pending) {
        const t = thinkState(lab, rec.pending.thinkId);
        if (!t.done) {
          rec.reason = t.why;
          if (!t.waiting) {
            // It refused or went missing. Take the step again — but on the
            // hub's AI from here on, so a PC that cannot answer (not signed
            // in, say) does not stall the work or get asked in a loop.
            rec.pending = undefined;
            rec.pcNote = `Claude on your PC couldn't answer: ${t.why}`;
            continue;
          }
          break;
        }
        const { kind, n } = rec.pending;
        rec.pending = undefined;
        if (kind === "write") {
          if (!(await finishWrite(uid, rec, lab, n, t.text))) break;
        } else {
          const index = rec.attempts.findIndex((a) => a.n === n);
          if (index < 0) break;
          if (!(await finishJudge(rec, index, t.text, "Claude Code on your PC"))) break;
        }
        if (rec.status !== "running") await fileLesson(uid, rec);
        continue;
      }

      const last = rec.attempts[rec.attempts.length - 1];
      const gs = genState(lab, last);
      if (last && gs && last.status !== "compared" && last.status !== "failed") {
        last.status = gs.status === "done" ? "done" : gs.status === "queued" ? "queued" : gs.status === "failed" || gs.status === "cancelled" ? last.status : "rendering";
      }
      const move = nextMove(rec, gs);
      if (move.kind === "wait") {
        rec.reason = move.why;
        break;
      }
      if (move.kind === "finish") {
        rec.status = move.status;
        rec.reason = move.reason;
        break;
      }
      if (move.kind === "compare") {
        const done = await compare(uid, rec, lab, move.index, gs);
        if (!done) break;
        if (rec.status !== "running") await fileLesson(uid, rec);
        continue;
      }
      if (move.kind === "retry") {
        if (!(await requeue(uid, rec, lab, move.index))) break;
        break;
      }
      const wrote = await writeAndQueue(uid, rec, lab, move.n);
      if (!wrote) break;
      break; // a new render was queued: nothing more to do until it renders
    }
    rec.updatedAt = now();
    await save(uid, rec);
    return rec;
  } finally {
    busy.delete(lock);
  }
}

/** Every running recreation of one owner, one step each. Called by the page's poll and the PC worker's tick. */
export async function advanceRunning(uid: string): Promise<number> {
  const items = (await listRecreations(uid)).filter((m) => m.status === "running").slice(0, 4);
  let moved = 0;
  for (const m of items) {
    try {
      const before = m.attempts;
      const rec = await advance(uid, m.id);
      if (rec.attempts.length !== before || rec.status !== "running") moved++;
    } catch {
      /* one broken recreation never stops the others */
    }
  }
  return moved;
}

async function compare(uid: string, rec: Recreation, lab: LabState, index: number, gs: GenState): Promise<boolean> {
  const a = rec.attempts[index];
  if (gs && (gs.status === "failed" || gs.status === "cancelled")) {
    applyMatch(rec, index, { error: gs.error || `The render was ${gs.status}.` }, now());
    return true;
  }
  const brain = brainFor(lab, rec);
  if (brain.kind === "none") {
    rec.status = "blocked";
    rec.reason = `${brain.why} Press Keep going once it is fixed.`;
    return false;
  }
  const [original, attempt] = await Promise.all([loadOriginalFrames(uid, rec.id), loadFrames(uid, a.generationId!)]);
  if (!original.length || !attempt.length) {
    rec.reason = !original.length ? "The original's frames are missing â€” start this recreation again." : "Waiting for the render's frames from the PC.";
    if (!original.length) rec.status = "blocked";
    return false;
  }
  // Claude Code reads the pictures as files the worker writes out, so it gets
  // the same six-and-six it would have seen in a cloud call.
  const ask = compareAsk(rec, original, attempt.slice(0, brain.kind === "pc" ? ORIGINAL_FRAMES : 8));
  if (brain.kind === "pc") {
    rec.pending = { thinkId: await queueThink(uid, "recreate-judge", ask, rec, a.n), kind: "judge", n: a.n };
    rec.reason = "Asked Claude on your PC to compare it with the original.";
    return false;
  }
  let text = "";
  try {
    text = await askHub(ask, lab.agent.model);
  } catch (e) {
    rec.status = "blocked";
    rec.reason = `The judge could not be reached: ${e instanceof Error ? e.message : e}. Press Keep going to try again.`;
    return false;
  }
  return finishJudge(rec, index, text, lab.agent.model);
}

/** Read the judge's answer â€” from either brain â€” and settle the attempt. */
async function finishJudge(rec: Recreation, index: number, text: string, by: string): Promise<boolean> {
  const match = parseMatch(text, by, now());
  if (!match) {
    rec.status = "blocked";
    rec.reason = "The judge's answer could not be read. Press Keep going to ask again.";
    return false;
  }
  applyMatch(rec, index, { match }, now());
  return true;
}

async function resolveSkill(uid: string, rec: Recreation, lab: LabState): Promise<Omit<AttemptSkill, "writer" | "guideVersion" | "lessonIds">> {
  const card = rec.cardId ? workflowById(rec.cardId) : null;
  if (card) {
    const r = (await loadSkillsFor(uid, [card.id])).get(card.id);
    const text = r?.text || card.brief;
    return {
      cardId: card.id,
      cardName: card.name,
      version: r?.from === "version" ? r.version ?? 0 : 0,
      from: r?.from === "owner-edit" ? "owner" : r?.from === "version" ? "version" : "repo",
      text: text.slice(0, SKILL_CHARS),
    };
  }
  const v = currentVersion(lab.guide);
  return { cardId: null, cardName: `H3 Master Guide v${v.version}`, version: v.version, from: "none", text: guideMarkdown(v).slice(0, SKILL_CHARS) };
}

async function knowledgeFor(uid: string, rec: Recreation, study: Study | null): Promise<{ block: string; ids: string[] }> {
  const card = rec.cardId ? workflowById(rec.cardId) : null;
  const types = [...new Set<ProductionType>([...(study?.types ?? []), ...(card ? typesForWorkflow(card) : [])])].slice(0, 4);
  if (!types.length) return { block: "", ids: [] };
  try {
    const doc = await readKnowledge(uid);
    const entries = retrieve(doc, { types, engines: ["h3"], limit: 10 });
    return { block: entries.length ? knowledgeBlock(entries, types) : "", ids: entries.map((e) => e.id) };
  } catch {
    return { block: "", ids: [] };
  }
}

async function writeAndQueue(uid: string, rec: Recreation, lab: LabState, n: number): Promise<boolean> {
  if (rendersLeft(lab, now()) <= 0) {
    rec.reason = "Today's H3 render budget is spent (H3 Prompt Lab â€º Settings). The next attempt queues tomorrow, or raise the budget.";
    return false;
  }
  const study = await loadStudy(uid, rec.studyId);
  if (!study) {
    rec.status = "blocked";
    rec.reason = "The Study this recreation came from is gone.";
    return false;
  }
  const brain = brainFor(lab, rec);
  if (brain.kind === "pc") {
    const skill = await resolveSkill(uid, rec, lab);
    const know = await knowledgeFor(uid, rec, study);
    const v = currentVersion(lab.guide);
    const compiled = compileSpec(lab, rec.spec, strategyFor(v, rec.spec.genre)).prompt;
    const ask = writerAsk({ study, rec, skillText: skill.text, cardName: skill.cardName, knowledge: know.block, compiled });
    rec.pending = { thinkId: await queueThink(uid, "recreate-write", { ...ask, images: [] }, rec, n), kind: "write", n };
    rec.reason = `Asked Claude on your PC to write attempt ${n}'s prompt.`;
    return false;
  }
  return finishWrite(uid, rec, lab, n, null);
}

/**
 * Turn an answer into attempt `n` and queue its render. `text` is what a brain
 * wrote â€” Claude on the PC answered a think job, or null to ask the hub's AI
 * here and now. Either way the prompt, the card it followed and the lessons it
 * read are kept with the attempt.
 */
async function finishWrite(uid: string, rec: Recreation, lab: LabState, n: number, text: string | null): Promise<boolean> {
  if (rendersLeft(lab, now()) <= 0) {
    rec.reason = "Today's H3 render budget is spent (H3 Prompt Lab â€º Settings). The next attempt queues tomorrow, or raise the budget.";
    return false;
  }
  const study = await loadStudy(uid, rec.studyId);
  if (!study) {
    rec.status = "blocked";
    rec.reason = "The Study this recreation came from is gone.";
    return false;
  }
  const v = currentVersion(lab.guide);
  const compiled = compileSpec(lab, rec.spec, strategyFor(v, rec.spec.genre)).prompt;
  const skill = await resolveSkill(uid, rec, lab);
  const know = await knowledgeFor(uid, rec, study);
  const previous = rec.attempts[rec.attempts.length - 1];

  let written: { prompt: string; changed: string } | null = null;
  let writer = "compiled";
  if (text !== null) {
    written = parseWriter(text);
    if (written) writer = "Claude Code on your PC";
  } else if (aiConfigured()) {
    const ask = writerAsk({ study, rec, skillText: skill.text, cardName: skill.cardName, knowledge: know.block, compiled });
    try {
      written = parseWriter(await askHub({ ...ask, images: [] }, lab.agent.model));
      if (written) writer = lab.agent.model;
    } catch {
      written = null;
    }
  }
  if (!written) written = fallbackPrompt(compiled, previous);

  // Re-check after the slow call: another request may have queued this attempt already.
  const fresh = await loadRecreation(uid, rec.id);
  if (fresh && fresh.attempts.length >= n) {
    Object.assign(rec, fresh);
    return false;
  }

  const { value: g } = await mutateLab(uid, (s) => {
    const gen = queueSingle(s, rec.spec, undefined, null, now());
    gen.prompt = written!.prompt;
    gen.settings = { ...gen.settings, prompt: flatten(written!.prompt) };
    log(s, "owner", "queue-render", `Queued recreation attempt ${n} of "${rec.title}" (written by ${writer === "compiled" ? "the Master Guide" : writer}, following ${skill.cardName}).`, { type: "generation", id: gen.id }, now());
    return { id: gen.id, guideVersion: gen.guideVersion };
  });
  rec.attempts.push({
    n,
    generationId: g.id,
    prompt: written.prompt,
    skill: { ...skill, writer, guideVersion: g.guideVersion, lessonIds: know.ids },
    changed: written.changed,
    status: "queued",
    createdAt: now(),
  });
  rec.reason = "Waiting for the PC to pick up the render.";
  return true;
}

/** Render the same prompt again after the PC failed on it. Same words, same skill: it is not a new try. */
async function requeue(uid: string, rec: Recreation, lab: LabState, index: number): Promise<boolean> {
  const failed = rec.attempts[index];
  if (!failed) return false;
  if (rendersLeft(lab, now()) <= 0) {
    rec.reason = "Today's H3 render budget is spent (H3 Prompt Lab â€º Settings). The render is retried tomorrow, or raise the budget.";
    return false;
  }
  const n = failed.n + 1;
  const fresh = await loadRecreation(uid, rec.id);
  if (fresh && fresh.attempts.length > index + 1) {
    Object.assign(rec, fresh);
    return false;
  }
  const { value: g } = await mutateLab(uid, (s) => {
    const gen = queueSingle(s, rec.spec, undefined, null, now());
    gen.prompt = failed.prompt;
    gen.settings = { ...gen.settings, prompt: flatten(failed.prompt) };
    log(s, "owner", "queue-render", `Re-queued recreation attempt ${failed.n} of "${rec.title}" as attempt ${n}: the PC failed to render it.`, { type: "generation", id: gen.id }, now());
    return { id: gen.id, guideVersion: gen.guideVersion };
  });
  rec.attempts.push({
    n,
    generationId: g.id,
    prompt: failed.prompt,
    skill: { ...failed.skill, guideVersion: g.guideVersion },
    changed: `Same prompt as attempt ${failed.n} â€” its render failed on the PC, so it was rendered again. This does not count as a try.`,
    status: "queued",
    createdAt: now(),
  });
  rec.reason = "Waiting for the PC to pick up the render.";
  return true;
}

async function fileLesson(uid: string, rec: Recreation): Promise<void> {
  const study = await loadStudy(uid, rec.studyId);
  if (!study) return;
  const lesson = recreationLesson(rec, study);
  if (!lesson) return;
  const best = rec.best !== null ? rec.attempts[rec.best] : null;
  await mutateKnowledge(uid, (doc) =>
    addLesson(
      doc,
      { ...lesson, types: study.types, engines: ["h3"], confidence: "tested" },
      { source: "recreation", ref: rec.id, note: best?.match ? `Attempt ${best.n}: ${best.match.overall.toFixed(1)}/10 against the original` : "Recreation" },
      "reverse-engineer",
      now(),
    ),
  ).catch(() => undefined);
}
