import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { reportServer } from "@/lib/site-errors/store";
import { body, fail } from "@/lib/social-personas/server/http";
import { deleteProject, listProjects, readProject, saveProject } from "@/lib/motion-lab/server/store";
import { audioKey, MOTION_BUCKET } from "@/lib/motion-lab/server/audio";
import { deleteBlob } from "@/lib/server/blobStore";
import { dataDir } from "@/lib/recall/dataDir";
import type { MotionProject } from "@/lib/motion-lab/types";

// GET    /api/motion-lab           the owner's projects, newest first
// GET    /api/motion-lab?id=       one whole project (track, analysis, film, chat)
// POST   /api/motion-lab {project} save it
// DELETE /api/motion-lab?id=       remove it, and its song

export const runtime = "nodejs";

const ID = /^[a-z0-9_-]{6,64}$/i;
/** A long song's analysis and two films. Over this, something is wrong. */
const MAX_BYTES = 6_000_000;

export async function GET(req: Request) {
  const uid = await browserUid();
  if (!uid) return fail(401, "Sign in to keep your Motion Lab projects on every device.");
  const id = new URL(req.url).searchParams.get("id");
  try {
    if (id) {
      if (!ID.test(id)) return fail(400, "That isn't a project id.");
      const p = await readProject(uid, id);
      return p ? Response.json({ project: p }) : fail(404, "That project isn't here any more.");
    }
    return Response.json({ items: await listProjects(uid) });
  } catch (e) {
    await reportServer(e, "motion-lab/projects");
    return fail(503, e instanceof Error ? e.message : "Your projects couldn't be read just now.");
  }
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return fail(401, "Sign in to keep your Motion Lab projects on every device.");
  const b = await body(req);
  const p = b?.project as MotionProject | undefined;
  if (!p || !ID.test(String(p.id))) return fail(400, "That project is missing its id.");

  const size = JSON.stringify(p).length;
  if (size > MAX_BYTES) {
    return fail(
      413,
      "This project is too big to save. Clearing the Compare take (the previous version) usually fixes it — the song itself is stored separately and is not the problem.",
    );
  }

  const now = new Date().toISOString();
  const clean: MotionProject = {
    ...p,
    title: String(p.title ?? "Untitled").slice(0, 120),
    createdAt: p.createdAt || now,
    updatedAt: now,
    turns: Array.isArray(p.turns) ? p.turns.slice(-60) : [],
    renders: Array.isArray(p.renders) ? p.renders.slice(-30) : [],
    styles: Array.isArray(p.styles) ? p.styles.slice(0, 40) : [],
    prompts: Array.isArray(p.prompts) ? p.prompts.slice(0, 60) : [],
  };

  try {
    const row = await saveProject(uid, clean);
    return Response.json({ ok: true, summary: row });
  } catch (e) {
    await reportServer(e, "motion-lab/save");
    return fail(503, e instanceof Error ? e.message : "It couldn't be saved just now. Your work is still on this device.");
  }
}

export async function DELETE(req: Request) {
  const uid = await browserUid();
  if (!uid) return fail(401, "Sign in first.");
  const id = new URL(req.url).searchParams.get("id");
  if (!id || !ID.test(id)) return fail(400, "That isn't a project id.");
  try {
    await deleteProject(uid, id);
    // Best effort: the project is gone either way, and a stranded song costs
    // storage, not correctness.
    await deleteBlob(MOTION_BUCKET, audioKey(uid, id), dataDir()).catch(() => false);
    return Response.json({ ok: true });
  } catch (e) {
    await reportServer(e, "motion-lab/delete");
    return fail(503, e instanceof Error ? e.message : "It couldn't be removed just now.");
  }
}
