import { NextResponse } from "next/server";
import {
  accept,
  addChat,
  addOwnIdea,
  deny,
  markShipped,
  queueFolder,
  queueText,
  removeOwnIdea,
  undecide,
  DecideError,
} from "@/lib/self-improving/decide";
import { coerceImprovement, type ImproveDoc, type Improvement } from "@/lib/self-improving/types";
import { readImprove, updateImprove } from "@/lib/self-improving/server/store";
import { addRequests, RequestError } from "@/lib/new-jarvis/requests";
import { updateRequests } from "@/lib/new-jarvis/server/requestsStore";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { reportServer } from "@/lib/site-errors/store";

// ---------------------------------------------------------------------------
// Self-Improving Apps — the owner's decisions.
//
//   GET                                      -> { doc }
//   POST { action: "accept", improvement }    -> files it into the app's In
//                                               Queue folder, then records the
//                                               decision with that row's id
//   POST { action: "deny", id, note? }        -> never offered again
//   POST { action: "shipped" | "undecide", id }
//   POST { action: "idea", improvement }      -> the owner's own card
//   POST { action: "remove", id }             -> only their own
//
// Accept is the only action with a side effect outside this document, and it
// is deliberately in this order: the queue row is filed FIRST, and the
// decision is only recorded once that worked. A card that says "accepted"
// when nothing was queued is the one failure that would waste the owner's
// time without telling them.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const signIn = () =>
  NextResponse.json({ error: "Sign in to see your apps' improvements." }, { status: 401 });

export async function GET() {
  const uid = await browserUid();
  if (!uid) return signIn();
  try {
    return NextResponse.json({ doc: await readImprove(uid) });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Couldn't read your decisions." },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "That request was empty." }, { status: 400 });
  const id = typeof body.id === "string" ? body.id : "";
  const now = new Date();

  try {
    switch (body.action) {
      case "accept": {
        const idea = coerceImprovement(body.improvement);
        if (!idea) return NextResponse.json({ error: "That improvement was incomplete." }, { status: 400 });
        const queued = await fileInQueue(uid, idea);
        const doc = await updateImprove(uid, (d) => accept(d, idea.id, now, queued.id));
        return NextResponse.json({ doc, queued, folder: queueFolder(idea) });
      }
      case "deny": {
        if (!id) return NextResponse.json({ error: "Which idea?" }, { status: 400 });
        const note = typeof body.note === "string" ? body.note : undefined;
        return NextResponse.json({ doc: await updateImprove(uid, (d) => deny(d, id, now, note)) });
      }
      case "shipped": {
        if (!id) return NextResponse.json({ error: "Which idea?" }, { status: 400 });
        return NextResponse.json({ doc: await updateImprove(uid, (d) => markShipped(d, id, now)) });
      }
      case "undecide": {
        if (!id) return NextResponse.json({ error: "Which idea?" }, { status: 400 });
        return NextResponse.json({ doc: await updateImprove(uid, (d) => undecide(d, id)) });
      }
      case "idea": {
        const idea = coerceImprovement(body.improvement);
        if (!idea) return NextResponse.json({ error: "Type a sentence and I'll make a card for it." }, { status: 400 });
        const doc = await updateImprove(uid, (d: ImproveDoc) => {
          const withIdea = addOwnIdea(d, idea);
          const said = typeof body.said === "string" ? body.said : "";
          const reply = typeof body.reply === "string" ? body.reply : "";
          let next = said ? addChat(withIdea, "you", said, [idea.id], now) : withIdea;
          if (reply) next = addChat(next, "jarvis", reply, [], now);
          return next;
        });
        return NextResponse.json({ doc, idea });
      }
      case "remove": {
        if (!id) return NextResponse.json({ error: "Which idea?" }, { status: 400 });
        return NextResponse.json({ doc: await updateImprove(uid, (d) => removeOwnIdea(d, id)) });
      }
      default:
        return NextResponse.json({ error: "That action isn't one of mine." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof DecideError || e instanceof RequestError) {
      // The owner's own mistake, not a fault: shown, never logged as a crash.
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    await reportServer(e, `self-improving/${String(body.action)}`);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "That didn't go through." },
      { status: 500 },
    );
  }
}

/**
 * The accepted idea as a real row in that app's In Queue folder, so Claude
 * Code picks it up the next time it works the queue. Its whole brief goes in,
 * evidence and all — the session that takes it should not have to come back
 * here to find out why it exists.
 */
async function fileInQueue(uid: string, idea: Improvement): Promise<{ id: string; text: string }> {
  let filed: { id: string; text: string } | null = null;
  await updateRequests(uid, (d) => {
    const { doc, added } = addRequests(d, {
      folder: queueFolder(idea),
      text: queueText(idea),
      from: "you",
    });
    if (added[0]) filed = { id: added[0].id, text: added[0].text };
    return doc;
  });
  // Nothing added means the same brief is already open in that folder — which
  // is a success from the owner's point of view, not a failure.
  if (!filed) {
    const existing = (await readQueueId(uid, idea)) ?? "";
    return { id: existing, text: queueText(idea) };
  }
  return filed;
}

async function readQueueId(uid: string, idea: Improvement): Promise<string | null> {
  const { readRequests } = await import("@/lib/new-jarvis/server/requestsStore");
  const doc = await readRequests(uid);
  const folder = queueFolder(idea);
  const head = queueText(idea).split("\n")[0].trim().toLowerCase();
  return doc.requests.find((r) => r.folder === folder && r.text.trim().toLowerCase().startsWith(head))?.id ?? null;
}
