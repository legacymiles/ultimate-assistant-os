import { NextResponse } from "next/server";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { readDesk, updateDesk } from "@/lib/vendor-sourcing/server/store";
import { runTurn } from "@/lib/vendor-sourcing/server/brain";
import { reportServer } from "@/lib/site-errors/store";
import { comparison, rank, summary, type RankOptions } from "@/lib/vendor-sourcing/engine";

// ---------------------------------------------------------------------------
// One turn of the sourcing harness.
//
// The owner (2026-12-27): "i will add vendors my self with the jarvis chat
// harness agent on the website." So this route is the app's hands, not a
// chatbot: a sentence goes in, real rows come out, and the answer carries the
// whole board back so the screen is already right when the words appear.
//
// It is never a dead end. With no AI key the sentence is read on the spot
// (`runOffline`), and a turn that saved two things before the model wandered
// off still keeps those two things.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY = 8_000_000; // a pasted listing screenshot fits

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in to Jarvis to use the sourcing chat." }, { status: 401 });

  const raw = await req.text();
  if (raw.length > MAX_BODY) {
    return NextResponse.json({ error: "That picture is too big. Crop it or send a smaller one." }, { status: 413 });
  }

  let body: {
    text?: string;
    history?: { role: "user" | "assistant"; content: string }[];
    images?: string[];
    model?: string;
    view?: Record<string, string>;
  };
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return NextResponse.json({ error: "That message didn't arrive in one piece. Send it again." }, { status: 400 });
  }

  const text = String(body.text ?? "").slice(0, 6_000);
  if (!text.trim()) return NextResponse.json({ error: "Say what you found and I'll put it on the board." }, { status: 400 });

  try {
    // One read-change-write around the whole turn, so a tool the model calls
    // halfway through cannot be overwritten by a stale copy of the desk.
    const before = await readDesk(uid);
    const turn = await runTurn(
      before,
      text,
      Array.isArray(body.history) ? body.history.slice(-12) : [],
      Array.isArray(body.images) ? body.images.filter((s) => typeof s === "string").slice(0, 4) : [],
      typeof body.model === "string" && body.model ? body.model : undefined,
    );

    const doc = turn.changed
      ? (await updateDesk(uid, () => ({ doc: turn.doc, out: null }))).doc
      : before;

    const lane = body.view?.lane;
    const opts: RankOptions = {
      lane: lane === "cheapest" || lane === "quality" || lane === "value" ? lane : "value",
      ...(turn.view ?? {}),
    };

    return NextResponse.json({
      said: turn.said,
      steps: turn.steps,
      changed: turn.changed,
      offline: turn.offline ?? false,
      view: turn.view ?? null,
      rows: rank(doc, opts),
      compare: comparison(doc),
      summary: summary(doc),
      vendors: doc.vendors,
      samples: doc.samples,
      purchases: doc.purchases,
      messages: doc.messages,
      costing: doc.costing,
    });
  } catch (err) {
    await reportServer(err, "vendor-sourcing/chat");
    return NextResponse.json(
      { error: "That turn didn't finish. Nothing was lost - say it again, or add the supplier with the Add supplier button." },
      { status: 500 },
    );
  }
}
