import { listProductions, readProduction, removeProduction, saveProduction } from "@/lib/video-director/server/store";
import { reportServer } from "@/lib/site-errors/store";
import { body, fail, viewerUid } from "@/lib/social-personas/server/http";
import type { Production } from "@/lib/video-director/types";

// GET    /api/video-director/projects          the owner's productions, newest first
// GET    /api/video-director/projects?id=      one production (chat, cast, refs, board)
// POST   /api/video-director/projects {production}   save it
// DELETE /api/video-director/projects?id=      remove it

export const runtime = "nodejs";

const ID = /^[a-z0-9_-]{6,64}$/i;
const MAX_BYTES = 3_500_000;

export async function GET(req: Request) {
  const uid = await viewerUid();
  const id = new URL(req.url).searchParams.get("id");
  try {
    if (id) {
      if (!ID.test(id)) return fail(400, "That isn't a production id.");
      const p = await readProduction(uid, id);
      return p ? Response.json({ production: p }) : fail(404, "That production isn't here any more.");
    }
    return Response.json({ items: await listProductions(uid) });
  } catch (e) {
    await reportServer(e, "video-director/projects");
    return fail(503, e instanceof Error ? e.message : "Your productions couldn't be read just now.");
  }
}

export async function POST(req: Request) {
  const uid = await viewerUid();
  const b = await body(req);
  const p = b?.production as Production | undefined;
  if (!p || !ID.test(String(p.id)) || typeof p.workflowId !== "string") return fail(400, "That production is missing its id or workflow.");
  if (JSON.stringify(p).length > MAX_BYTES) return fail(413, "This production is too big to save — remove some uploaded pictures and try again.");
  const now = new Date().toISOString();
  const clean: Production = {
    ...p,
    title: String(p.title ?? "Untitled production").slice(0, 120),
    createdAt: p.createdAt || now,
    updatedAt: now,
    cast: Array.isArray(p.cast) ? p.cast.slice(0, 12) : [],
    refs: Array.isArray(p.refs) ? p.refs.slice(0, 40) : [],
    scenes: Array.isArray(p.scenes) ? p.scenes.slice(0, 30) : [],
    turns: Array.isArray(p.turns) ? p.turns.slice(-200) : [],
    notes: String(p.notes ?? "").slice(0, 8000),
    intake: p.intake && typeof p.intake === "object" ? p.intake : {},
  };
  try {
    return Response.json({ production: await saveProduction(uid, clean) });
  } catch (e) {
    await reportServer(e, "video-director/projects");
    return fail(503, e instanceof Error ? e.message : "It couldn't be saved just now.");
  }
}

export async function DELETE(req: Request) {
  const uid = await viewerUid();
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ID.test(id)) return fail(400, "That isn't a production id.");
  await removeProduction(uid, id);
  return Response.json({ ok: true });
}
