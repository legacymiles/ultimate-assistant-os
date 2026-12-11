import { NextResponse } from "next/server";
import { viewerUid } from "@/lib/social-personas/server/http";
import { WORKFLOWS, workflowById } from "@/lib/studio/workflows";
import { readCardVersions, mutateCardVersions } from "@/lib/studio/server/cardVersions";
import { loadSkill, loadSkillFor } from "@/lib/studio/server/skills";
import { changeSize, CardVersionError, propose, rollback, setStatus, versionOf, withLessons, type CardStatus } from "@/lib/studio/cardVersions";
import { retrieve, typesForWorkflow } from "@/lib/video-knowledge/knowledge";
import { readKnowledge } from "@/lib/video-knowledge/server/store";
import { PC_SKILLS } from "@/lib/studio/queueText";

// Studio card versions — how Reverse Engineer improves a Video Studio card.
// Owner-only (middleware default). Only the owner's session can put a version
// in production; everything else lands as experimental and waits.
//
//   GET  ?card=<id>        that card's history + which text is live and from where
//   GET                    every card that has versions
//   GET  ?catalog=1        every H3 video card (id, name, production types) — the recreation skill picker
//   POST { action: "learn", card }                write what the knowledge base knows for this card into a new version
//   POST { action: "propose", card, body, note, source? }
//   POST { action: "status", card, version, status }
//   POST { action: "rollback", card, to }        to = a production version, or 0 for the repo file

export const runtime = "nodejs";

// PC_SKILLS is keyed by queue folder ("flow:<card id>"), not by the card id itself.
const has = (k: string) => Object.prototype.hasOwnProperty.call(PC_SKILLS, k);
const engineOf = (id: string): "h3" | "pc" => (has(id) || has(`flow:${id}`) ? "pc" : "h3");

export async function GET(req: Request) {
  const uid = await viewerUid();
  const q = new URL(req.url).searchParams;
  const card = q.get("card");
  if (q.get("catalog") === "1") {
    const cards = WORKFLOWS.filter((w) => w.medium === "video" && w.category !== "build" && engineOf(w.id) === "h3").map((w) => ({ id: w.id, name: w.name, types: typesForWorkflow(w) }));
    return NextResponse.json({ cards });
  }
  const doc = await readCardVersions(uid);
  if (!card) {
    const cards = Object.values(doc.cards).map((h) => ({
      cardId: h.cardId,
      name: workflowById(h.cardId)?.name ?? h.cardId,
      live: h.live,
      versions: h.versions.map(({ body: _b, ...v }) => v),
    }));
    return NextResponse.json({ cards });
  }
  if (!workflowById(card)) return NextResponse.json({ error: "No such Studio card." }, { status: 404 });
  const [running, repo] = await Promise.all([loadSkillFor(uid, card), loadSkill(card)]);
  return NextResponse.json({
    card,
    history: doc.cards[card] ?? { cardId: card, versions: [], live: 0, log: [] },
    running: running ? { from: running.from, version: running.version ?? 0 } : null,
    repo: repo ?? "",
  });
}

type Body =
  | { action: "learn"; card: string }
  | { action: "propose"; card: string; body: string; note: string; basedOn?: number }
  | { action: "status"; card: string; version: number; status: CardStatus }
  | { action: "rollback"; card: string; to: number };

export async function POST(req: Request) {
  const uid = await viewerUid();
  const body = (await req.json().catch(() => null)) as Body | null;
  const w = body?.card ? workflowById(body.card) : null;
  if (!body || !w) return NextResponse.json({ error: "Name a Studio card that exists — improvements never make a new card." }, { status: 400 });
  try {
    if (body.action === "learn") {
      // Written on top of what runs now (a version or the repo file), never on the owner's own edit — that stays theirs.
      const doc = await readCardVersions(uid);
      const live = doc.cards[w.id]?.live ?? 0;
      const base = live ? versionOf(doc, w.id, live)?.body ?? "" : (await loadSkill(w.id)) ?? "";
      if (!base) return NextResponse.json({ error: `${w.name} has no skill file to improve yet.` }, { status: 409 });
      const knowledge = await readKnowledge(uid);
      const types = typesForWorkflow(w);
      const entries = retrieve(knowledge, { types, text: `${w.name} ${w.blurb}`, limit: 14 });
      if (!entries.length) return NextResponse.json({ error: `Reverse Engineer has learned nothing for ${types.join(", ")} yet. Study a reference first.` }, { status: 409 });
      const next = withLessons(base, entries, `${entries.length} lessons for ${types.join(", ")}, written ${new Date().toISOString().slice(0, 10)}`);
      const size = changeSize(base, next);
      const { value } = await mutateCardVersions(uid, (d) =>
        propose(d, w.id, {
          body: next,
          note: `Reverse Engineer wrote in ${entries.length} lessons (+${size.added} / −${size.removed} lines).`,
          source: "reverse-engineer",
          basedOn: live,
          knowledgeIds: entries.map((e) => e.id),
          studyIds: [...new Set(entries.flatMap((e) => e.evidence.filter((v) => v.source === "study" && v.ref).map((v) => v.ref!)))],
          engine: engineOf(w.id),
        }),
      );
      return NextResponse.json({ ...value, size });
    }
    if (body.action === "propose") {
      if (typeof body.body !== "string" || body.body.trim().length < 50) return NextResponse.json({ error: "Send the whole card text." }, { status: 400 });
      const { value } = await mutateCardVersions(uid, (d) =>
        propose(d, w.id, { body: body.body, note: String(body.note ?? ""), source: "owner", basedOn: Number(body.basedOn) || 0, engine: engineOf(w.id) }),
      );
      return NextResponse.json(value);
    }
    if (body.action === "status") {
      const { value } = await mutateCardVersions(uid, (d) => setStatus(d, w.id, Number(body.version), body.status, "owner"));
      return NextResponse.json({ version: value });
    }
    if (body.action === "rollback") {
      await mutateCardVersions(uid, (d) => rollback(d, w.id, Number(body.to) || 0));
      return NextResponse.json({ ok: true });
    }
  } catch (e) {
    if (e instanceof CardVersionError) return NextResponse.json({ error: e.message }, { status: 409 });
    throw e;
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
