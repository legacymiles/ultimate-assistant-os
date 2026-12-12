import { NextResponse } from "next/server";
import { viewerUid } from "@/lib/social-personas/server/http";
import { loadLab } from "@/lib/h3-lab/server/store";
import {
  advance,
  advanceRunning,
  listRecreations,
  loadRecreation,
  RecreationError,
  resumeRecreation,
  startRecreation,
  stopRecreation,
  type StartInput,
} from "@/lib/video-knowledge/server/recreation";

// Recreate a studied reference on H3 until it matches.
//
//   GET  /api/video-knowledge/recreation                 every recreation (summaries)
//   GET  /api/video-knowledge/recreation?id=&advance=1   one, with each attempt's render state;
//                                                        advance=1 moves it on first
//   POST {action:"start", studyId, sceneIndex, cardId, target, maxAttempts, aspect, frames[]}
//   POST {action:"stop" | "advance", id}
//   POST {action:"resume", id, more?, cardId?, target?}
//
// Owner-only (middleware default). The PC worker's tick also advances running ones.

export const runtime = "nodejs";
export const maxDuration = 120;

function fail(e: unknown) {
  if (e instanceof RecreationError) return NextResponse.json({ error: e.message }, { status: e.status });
  return NextResponse.json({ error: `The recreation failed: ${e instanceof Error ? e.message : e}` }, { status: 502 });
}

async function withRenders(uid: string, id: string) {
  const rec = await loadRecreation(uid, id);
  if (!rec) return null;
  const lab = await loadLab(uid);
  const renders = Object.fromEntries(
    rec.attempts
      .filter((a) => a.generationId)
      .map((a) => {
        const g = lab.generations.find((x) => x.id === a.generationId);
        return [a.generationId!, g ? { status: g.status, hasClip: Boolean(g.clip), renderSeconds: g.renderSeconds ?? null, seed: g.seed, error: g.error ?? null } : null];
      }),
  );
  return { recreation: rec, renders, worker: { online: Boolean(lab.worker.lastSeen && Date.now() - Date.parse(lab.worker.lastSeen) < 90_000), current: lab.worker.current } };
}

export async function GET(req: Request) {
  const uid = await viewerUid();
  const q = new URL(req.url).searchParams;
  const id = q.get("id");
  try {
    if (!id) {
      if (q.get("advance") === "1") await advanceRunning(uid);
      return NextResponse.json({ recreations: await listRecreations(uid) });
    }
    if (q.get("advance") === "1") await advance(uid, id);
    const out = await withRenders(uid, id);
    return out ? NextResponse.json(out) : NextResponse.json({ error: "No such recreation." }, { status: 404 });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const uid = await viewerUid();
  const body = (await req.json().catch(() => null)) as ({ action?: string; id?: string; more?: number; cardId?: string | null; target?: number } & Partial<StartInput>) | null;
  if (!body?.action) return NextResponse.json({ error: "action is required." }, { status: 400 });
  try {
    let id = body.id ?? "";
    switch (body.action) {
      case "start": {
        if (!body.studyId) return NextResponse.json({ error: "studyId is required." }, { status: 400 });
        const rec = await startRecreation(uid, {
          studyId: body.studyId,
          sceneIndex: Number(body.sceneIndex ?? 0),
          cardId: body.cardId ?? null,
          target: body.target,
          maxAttempts: body.maxAttempts,
          aspect: body.aspect === "9:16" || body.aspect === "1:1" ? body.aspect : "16:9",
          frames: Array.isArray(body.frames) ? body.frames : [],
        });
        id = rec.id;
        break;
      }
      case "stop":
        await stopRecreation(uid, id);
        break;
      case "resume":
        await resumeRecreation(uid, id, { more: body.more, cardId: body.cardId, target: body.target });
        break;
      case "advance":
        await advance(uid, id);
        break;
      default:
        return NextResponse.json({ error: `Unknown action "${body.action}".` }, { status: 400 });
    }
    const out = await withRenders(uid, id);
    return out ? NextResponse.json(out) : NextResponse.json({ error: "No such recreation." }, { status: 404 });
  } catch (e) {
    return fail(e);
  }
}
