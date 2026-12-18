import { addAttempt, addVersion, budgetLeft, nextAttemptNumber, overallScore, PASS_MARK, skillDiff, updateAttempt } from "@/lib/video-director/director";
import { reportServer } from "@/lib/site-errors/store";
import { judgeFrames, reviseSkill, testShots } from "@/lib/video-director/server/brain";
import { workflowFor } from "@/lib/video-director/server/catalog";
import { changeLab, changeWorkflows, readLab } from "@/lib/video-director/server/store";
import { body, fail, tooMany, viewerUid, withinRate } from "@/lib/social-personas/server/http";
import type { LabFolder, RefItem } from "@/lib/video-director/types";

// The test loop's server half. The browser renders on the owner's GPU (the
// studio bridge — free, local); this route plans each attempt, keeps it, has
// the frames judged and writes the next skill version. Attempts are numbered
// once and never overwritten; budget is counted when a shot is SENT.
//
// GET  ?wf=                       the workflow's Reverse Engineer folder
// POST {action:"plan", wf, concept?, shots?}         reserve the next attempt + write its prompts
// POST {action:"judge", wf, n, frames, clips, posters, gpuSec}  score it from real frames
// POST {action:"fail", wf, n, failure}               the render failed — kept, never scored
// POST {action:"revise", wf}                         a new skill version from the best attempt's problems
// POST {action:"budget", wf, maxRenders}             raise or lower the cap (≤ 24)
// POST {action:"refs", wf, refs}                     the workflow's original references

export const runtime = "nodejs";
export const maxDuration = 300;

const WF = /^[a-z0-9-]{2,64}$/;

/** The folder, with v1 on file the first time it is opened. */
async function folderOf(uid: string, wf: string): Promise<LabFolder> {
  const have = await readLab(uid, wf);
  if (have.versions.length) return have;
  const w = await workflowFor(uid, wf);
  if (!w) return have;
  return changeLab(uid, wf, (f) =>
    f.versions.length ? f : addVersion(f, { version: w.skill.version, at: new Date().toISOString(), reason: w.custom ? `Written from: "${w.createdFrom}"` : "Shipped specialist skill", diff: skillDiff(null, w.skill), skill: w.skill }),
  );
}

export async function GET(req: Request) {
  const uid = await viewerUid();
  const wf = new URL(req.url).searchParams.get("wf") ?? "";
  if (!WF.test(wf)) return fail(400, "Which workflow?");
  try {
    return Response.json({ folder: await folderOf(uid, wf) });
  } catch (e) {
    await reportServer(e, "video-director/lab");
    return fail(503, e instanceof Error ? e.message : "The lab couldn't be read just now.");
  }
}

export async function POST(req: Request) {
  const uid = await viewerUid();
  const b = await body(req);
  const wf = String(b?.wf ?? "");
  if (!b || !WF.test(wf)) return fail(400, "Which workflow?");
  const w = await workflowFor(uid, wf);
  if (!w) return fail(404, "That workflow isn't here.");

  try {
    if (b.action === "plan") {
      if (!withinRate(`vd-plan:${uid}`, 10, 10 * 60_000)) return tooMany("test attempts");
      const folder = await folderOf(uid, wf);
      const shots = Math.max(1, Math.min(3, Number(b.shots) || 1));
      if (budgetLeft(folder) < shots) return fail(402, `The test budget for ${w.name} is used up (${folder.budget.used} of ${folder.budget.maxRenders} renders). Raise it to keep testing.`, { folder });
      if (folder.attempts.some((a) => a.status === "rendering")) return fail(409, "An attempt is still rendering. Finish or fail it first.", { folder });
      const last = [...folder.attempts].reverse().find((a) => a.status === "scored");
      const concept = String(b.concept ?? "").trim().slice(0, 800) || w.skill.testConcept;
      const { prompts, by } = await testShots(w, w.skill, concept, shots, last?.problems ?? []);
      let n = 0;
      const next = await changeLab(uid, wf, (f) => {
        n = nextAttemptNumber(f);
        return addAttempt(f, { n, at: new Date().toISOString(), skillVersion: w.skill.version, concept, prompts, clips: [], posters: [], status: "rendering", scores: [], problems: [] });
      });
      return Response.json({ folder: next, n, prompts, by, aspect: w.skill.h3.aspect, durationSec: w.skill.h3.shotSec[0] });
    }

    if (b.action === "check-shot") {
      // A production's clip, checked the moment it comes back: frames vs. its prompt and this workflow's scorecard.
      if (!withinRate(`vd-check:${uid}`, 40, 10 * 60_000)) return tooMany("clip checks");
      const prompt = String(b.prompt ?? "").slice(0, 2000);
      const frames = Array.isArray(b.frames) ? b.frames.map(String) : [];
      const verdict = await judgeFrames(w, w.skill, [prompt], frames);
      return Response.json({ overall: verdict.unseen ? null : overallScore(verdict.scores, w.skill), problems: verdict.problems, seen: verdict.seen, unseen: verdict.unseen, pass: PASS_MARK });
    }

    if (b.action === "judge") {
      const n = Number(b.n);
      const folder = await readLab(uid, wf);
      const attempt = folder.attempts.find((a) => a.n === n);
      if (!attempt) return fail(404, `There is no attempt ${n}.`);
      const frames = Array.isArray(b.frames) ? b.frames.map(String) : [];
      const verdict = await judgeFrames(w, w.skill, attempt.prompts, frames);
      const clips = (Array.isArray(b.clips) ? b.clips.map(String) : []).filter((k) => k.startsWith(`${uid.replace(/[^a-z0-9_-]/gi, "") || "local"}/`)).slice(0, 3);
      const posters = (Array.isArray(b.posters) ? b.posters.map(String) : []).filter((p) => p.startsWith("data:image/") && p.length < 80_000).slice(0, 3);
      const gpuSec = Number(b.gpuSec) > 0 ? Math.round(Number(b.gpuSec)) : undefined;
      const next = await changeLab(uid, wf, (f) =>
        updateAttempt(
          f,
          n,
          verdict.unseen
            ? { status: "failed", failure: verdict.unseen, clips, posters, gpuSec, judgedBy: verdict.judgedBy }
            : { status: "scored", scores: verdict.scores, overall: overallScore(verdict.scores, w.skill) ?? undefined, problems: verdict.problems, clips, posters, gpuSec, judgedBy: verdict.judgedBy },
        ),
      );
      return Response.json({ folder: next, seen: verdict.seen, unseen: verdict.unseen, pass: PASS_MARK });
    }

    if (b.action === "fail") {
      const n = Number(b.n);
      const failure = String(b.failure ?? "The render failed.").slice(0, 400);
      return Response.json({ folder: await changeLab(uid, wf, (f) => updateAttempt(f, n, { status: "failed", failure })) });
    }

    if (b.action === "revise") {
      if (!withinRate(`vd-revise:${uid}`, 6, 10 * 60_000)) return tooMany("revisions");
      const folder = await readLab(uid, wf);
      const latest = [...folder.attempts].reverse().find((a) => a.status === "scored" && a.skillVersion === w.skill.version);
      if (!latest) return fail(409, `Score an attempt on skill v${w.skill.version} first — a revision comes from what a real render showed.`);
      const out = await reviseSkill(w, w.skill, latest.problems, latest.scores);
      if (!out) return fail(503, "The skill couldn't be revised just now (no reviewer answer, or the revision didn't pass the skill checks). Nothing was changed.");
      await changeWorkflows(uid, (d) => (w.custom ? { ...d, custom: d.custom.map((c) => (c.id === wf ? { ...c, skill: out.skill } : c)) } : { ...d, live: { ...d.live, [wf]: out.skill } }));
      const next = await changeLab(uid, wf, (f) => addVersion(f, { version: out.skill.version, at: new Date().toISOString(), reason: `After attempt ${latest.n} (${latest.overall}/10): ${out.reason}`, diff: skillDiff(w.skill, out.skill), skill: out.skill }));
      return Response.json({ folder: next, skill: out.skill });
    }

    if (b.action === "budget") {
      const max = Math.max(1, Math.min(24, Math.round(Number(b.maxRenders) || 6)));
      return Response.json({ folder: await changeLab(uid, wf, (f) => ({ ...f, budget: { ...f.budget, maxRenders: max } })) });
    }

    if (b.action === "refs") {
      const refs = (Array.isArray(b.refs) ? b.refs : []).slice(0, 24) as RefItem[];
      return Response.json({ folder: await changeLab(uid, wf, (f) => ({ ...f, references: refs.map((r) => ({ id: String(r.id), name: String(r.name).slice(0, 80), kind: r.kind, role: r.role, key: r.key, thumb: typeof r.thumb === "string" && r.thumb.length < 80_000 ? r.thumb : undefined })) })) });
    }
  } catch (e) {
    await reportServer(e, "video-director/lab");
    return fail(500, e instanceof Error ? e.message : "That couldn't be done.");
  }
  return fail(400, "Unknown action.");
}
