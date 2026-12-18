import { addVersion, emptyFolder, lintSkill, skillDiff } from "@/lib/video-director/director";
import { reportServer } from "@/lib/site-errors/store";
import { authorWorkflow } from "@/lib/video-director/server/brain";
import { workflowsFor } from "@/lib/video-director/server/catalog";
import { changeLab, changeWorkflows } from "@/lib/video-director/server/store";
import { body, fail, tooMany, viewerUid, withinRate } from "@/lib/social-personas/server/http";

// GET  /api/video-director/workflows            every workflow this account sees
// POST /api/video-director/workflows {action}   author (one sentence → a specialist) · delete

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET() {
  const uid = await viewerUid();
  try {
    return Response.json({ workflows: await workflowsFor(uid) });
  } catch (e) {
    await reportServer(e, "video-director/workflows");
    return fail(503, e instanceof Error ? e.message : "The workflows couldn't be read just now.");
  }
}

export async function POST(req: Request) {
  const uid = await viewerUid();
  const b = await body(req);
  if (!b) return fail(400, "That request wasn't readable.");

  if (b.action === "author") {
    const sentence = String(b.sentence ?? "").trim().slice(0, 400);
    if (sentence.split(/\s+/).length < 3) return fail(400, "Say what kind of video in a sentence — at least a few words.");
    if (!withinRate(`vd-author:${uid}`, 6, 10 * 60_000)) return tooMany("new workflows");
    const id = `my-${sentence.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32)}-${crypto.randomUUID().slice(0, 4)}`;
    const made = await authorWorkflow(sentence, id);
    const lint = lintSkill(made.workflow.skill);
    await changeWorkflows(uid, (d) => ({ ...d, custom: [made.workflow, ...d.custom.filter((w) => w.id !== id)].slice(0, 100) }));
    await changeLab(uid, id, (f) =>
      addVersion(f.versions.length ? f : emptyFolder(id), {
        version: 1,
        at: new Date().toISOString(),
        reason: `Written from: "${sentence}"${made.filled.length ? ` — completed from the nearest starter: ${made.filled.join(", ")}` : ""}`,
        diff: skillDiff(null, made.workflow.skill),
        skill: made.workflow.skill,
      }),
    );
    return Response.json({ workflow: made.workflow, research: made.research, filled: made.filled, by: made.by, lint });
  }

  if (b.action === "delete") {
    const id = String(b.id ?? "");
    if (!id.startsWith("my-")) return fail(400, "Only workflows you made can be removed.");
    await changeWorkflows(uid, (d) => ({ ...d, custom: d.custom.filter((w) => w.id !== id), live: Object.fromEntries(Object.entries(d.live).filter(([k]) => k !== id)) }));
    return Response.json({ ok: true });
  }

  return fail(400, "Unknown action.");
}
