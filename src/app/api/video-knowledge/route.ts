import { NextResponse } from "next/server";
import { viewerUid } from "@/lib/social-personas/server/http";
import { addLesson, cleanLesson, editEntry, isProductionType, knowledgeStats, retrieve, setConfidence } from "@/lib/video-knowledge/knowledge";
import { mutateKnowledge, readKnowledge } from "@/lib/video-knowledge/server/store";
import type { Confidence, KnowledgeEntry } from "@/lib/video-knowledge/types";

// Reverse Engineer's knowledge base. Owner-only (middleware default).
//
//   GET  /api/video-knowledge                 everything + stats + study list
//   GET  /api/video-knowledge?types=a,b&q=    what a production of those types would be handed
//   POST { action: "add", lesson }            the owner (or an agent on their session) teaches it
//   POST { action: "edit", id, patch }
//   POST { action: "confidence", id, confidence, note }   prove, retire, or demote an entry

export const runtime = "nodejs";

export async function GET(req: Request) {
  const uid = await viewerUid();
  const q = new URL(req.url).searchParams;
  const doc = await readKnowledge(uid);
  const types = (q.get("types") ?? "").split(",").filter(isProductionType);
  if (types.length || q.get("q")) {
    const entries = retrieve(doc, { types, text: q.get("q") ?? "", limit: Number(q.get("limit")) || 20 });
    return NextResponse.json({ entries });
  }
  return NextResponse.json({ entries: doc.entries, studies: doc.studies, stats: knowledgeStats(doc) });
}

type Body =
  | { action: "add"; lesson: unknown }
  | { action: "edit"; id: string; patch: Partial<Pick<KnowledgeEntry, "title" | "body" | "types" | "engines" | "kind">> }
  | { action: "confidence"; id: string; confidence: Confidence; note?: string };

export async function POST(req: Request) {
  const uid = await viewerUid();
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.action) return NextResponse.json({ error: "Say what to do." }, { status: 400 });
  if (body.action === "add") {
    const lesson = cleanLesson(body.lesson);
    if (!lesson) return NextResponse.json({ error: "A lesson needs a title (4+ characters) and a body (8+)." }, { status: 400 });
    const { value, saved } = await mutateKnowledge(uid, (doc) => addLesson(doc, lesson, { source: "owner", note: "Added by hand." }, "owner"));
    return NextResponse.json({ ...value, saved });
  }
  if (body.action === "edit" || body.action === "confidence") {
    const { value, saved } = await mutateKnowledge(uid, (doc) =>
      body.action === "edit" ? editEntry(doc, String(body.id), body.patch ?? {}) : setConfidence(doc, String(body.id), body.confidence, body.note ?? "", "owner"),
    );
    if (!value) return NextResponse.json({ error: "No such entry, or that change isn't allowed." }, { status: 404 });
    return NextResponse.json({ entry: value, saved });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
