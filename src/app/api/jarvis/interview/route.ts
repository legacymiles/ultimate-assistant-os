import { NextResponse } from "next/server";
import { DEFAULT_MODEL, aiFetch, aiKey } from "@/lib/ai/provider";
import { coerceFacts } from "@/lib/capture/detect";
import { parseEnvelope } from "@/lib/interview/envelope";
import { scrub } from "@/lib/capture/scrub";
import { TOPIC_BY_ID, isTopic, type Topic } from "@/lib/interview/topics";
import { interviewMessages, interviewSystem, offlineSay, type InterviewContext } from "@/lib/interview/prompt";
import type { InterviewTurn } from "@/lib/interview/types";

// POST /api/jarvis/interview
//   { turns: InterviewTurn[], open: string[], pending?: string,
//     known: {...}, ownerName?: string, firstRun?: boolean }
//
// One turn of the interview: the thread in, the next thing Jarvis says plus
// any facts the last answer contained out.
//
// Two things make this route safe to point a conversation at:
//
//   It never writes. It returns PROPOSALS, judged and confirmed in the
//   browser by the same capture sheet a mid-conversation fact goes through.
//   Nothing here can reach the owner's record.
//
//   It never goes silent. Unlike capture — which is allowed to decide a turn
//   was not worth reading — an interview that returns nothing is a
//   conversation that stopped answering. With no key, or on a model failure,
//   the topic table's own question is asked instead, so the feature works on
//   a hub with no keys set at all.
//
// Facts are coerced by `coerceFacts`, the capture detector's own trust
// boundary, rather than a second copy of those rules. That is what guarantees
// an interview cannot produce a fact shape — or a credential — that capture
// would have refused.

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_TURNS = 16;

function coerceTurns(v: unknown): InterviewTurn[] {
  const out: InterviewTurn[] = [];
  for (const raw of (Array.isArray(v) ? v : []).slice(-MAX_TURNS)) {
    const o = (raw ?? {}) as Record<string, unknown>;
    const text = String(o.text ?? "").trim().slice(0, 2_000);
    if (!text) continue;
    const topic = typeof o.topic === "string" && isTopic(o.topic) ? o.topic : undefined;
    out.push({
      role: o.role === "owner" ? "owner" : "jarvis",
      text,
      at: String(o.at ?? ""),
      ...(topic ? { topic } : {}),
    });
  }
  return out;
}

function coerceKnown(v: unknown): InterviewContext["known"] {
  const o = (v ?? {}) as Record<string, unknown>;
  const list = (x: unknown, max: number) =>
    (Array.isArray(x) ? x : []).map((s) => String(s).slice(0, 80)).filter(Boolean).slice(0, max);
  return {
    profilePaths: list(o.profilePaths, 80),
    folders: list(o.folders, 60),
    people: (Array.isArray(o.people) ? o.people : [])
      .slice(0, 60)
      .map((p) => {
        const q = (p ?? {}) as Record<string, unknown>;
        return {
          displayName: String(q.displayName ?? "").slice(0, 80),
          kind: String(q.kind) === "business" ? ("business" as const) : ("person" as const),
        };
      })
      .filter((p) => p.displayName),
  };
}

function coerceOpen(v: unknown): Topic[] {
  return (Array.isArray(v) ? v : [])
    .map((id) => TOPIC_BY_ID[String(id)])
    .filter((t): t is Topic => Boolean(t))
    .slice(0, 14);
}

function str(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

export async function POST(req: Request) {
  let ctx: InterviewContext;
  let turns: InterviewTurn[];

  try {
    const body = (await req.json()) as Record<string, unknown>;
    turns = coerceTurns(body.turns);
    const pendingId = str(body.pending, 40);
    ctx = {
      open: coerceOpen(body.open),
      pending: isTopic(pendingId) ? TOPIC_BY_ID[pendingId] : undefined,
      known: coerceKnown(body.known),
      ownerName: str(body.ownerName, 60) || undefined,
      firstRun: Boolean(body.firstRun),
    };
  } catch {
    return NextResponse.json({ status: "failed", reply: null }, { status: 400 });
  }

  const fallback = () => {
    // Did the owner just answer something nothing has read? Then say so,
    // rather than asking the next scripted question as if we had.
    const unread = turns.length > 0 && turns[turns.length - 1]?.role === "owner";
    const { say, topic, chips } = offlineSay(ctx, { unread });
    return NextResponse.json({
      status: "offline",
      reply: { say, topic, chips, facts: [], satisfied: !ctx.open.length },
    });
  };

  if (!aiKey()) return fallback();

  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        // Warm but not inventive: the words may vary, the facts may not.
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: interviewSystem(ctx) },
          // Scrubbed for the same reason capture scrubs: a pasted block or a
          // stray credential in an answer should never reach the model.
          ...interviewMessages(
            turns.map((t) => (t.role === "owner" ? { ...t, text: scrub(t.text) } : t)),
          ),
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) throw new Error(`AI ${res.status}: ${await res.text()}`);

    const data = await res.json();
    // `parseEnvelope`, not `JSON.parse`: a model that escapes its own JSON
    // inside `say` still parses cleanly, with `facts` undefined, and three
    // facts the owner had just said were dropped in silence on production.
    // See `src/lib/interview/envelope.ts`.
    const parsed = parseEnvelope(String(data?.choices?.[0]?.message?.content ?? "{}"));

    const say = str(parsed.say, 1_200);
    // An empty answer is a dead conversation, so the table's question stands in.
    if (!say) return fallback();

    const topicId = str(parsed.topic, 40);
    const chips = (Array.isArray(parsed.chips) ? parsed.chips : [])
      .map((c) => str(c, 40))
      .filter(Boolean)
      .slice(0, 4);

    // The capture detector's own coercion: same drops, same credential guard.
    const { facts } = coerceFacts({ facts: parsed.facts, known: 0 });

    return NextResponse.json({
      status: "ok",
      reply: {
        say,
        topic: isTopic(topicId) ? topicId : undefined,
        chips: chips.length ? chips : undefined,
        // Provisional verdicts; the browser judges against the real record.
        facts: facts.map((f) => ({ ...f, verdict: "new" as const, chosen: true })),
        satisfied: Boolean(parsed.satisfied) || !ctx.open.length,
      },
    });
  } catch (err) {
    console.error("Interview turn failed:", err);
    return fallback();
  }
}
