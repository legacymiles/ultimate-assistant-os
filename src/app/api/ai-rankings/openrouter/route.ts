import { reportServer } from "@/lib/site-errors/store";
import { NextResponse } from "next/server";
import { applyAction } from "@/lib/ai-rankings/boardActions";
import { readBoard, saveBoard, viewerCanEdit } from "@/lib/ai-rankings/boardServer";
import { findExisting } from "@/lib/ai-rankings/leaderboard";
import { getOrCatalogue } from "@/lib/ai-rankings/channelServer";
import { modelFromOr } from "@/lib/ai-rankings/channelAdd";
import { isTextOnly } from "@/lib/ai-rankings/openrouter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET  /api/ai-rankings/openrouter — public. The whole OpenRouter catalogue,
//      normalised: name, vendor, prices per 1M, context, modalities, open
//      weights. Around 490 models and ~120 KB, sent once so the search box
//      filters in the browser with no round trip per keystroke — which is what
//      "type it and click it" has to feel like.
// POST /api/ai-rankings/openrouter — owner only. { id } adds that model to the
//      board, priced and measured from the catalogue entry.
//
// Public in hubAccess: GET only reads OpenRouter's own public model list.

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const [{ models }, canEdit] = await Promise.all([getOrCatalogue(), viewerCanEdit()]);
    // Same as the channel route: the board only marks rows as already added, so a null
    // here costs the Added badge and nothing else. The search itself still answers.
    const board = await readBoard().catch(() => null);

    // Each row says whether it is already on the board, so the search can show
    // "Added" instead of offering to add it twice.
    const onBoard = new Set<string>();
    if (board) {
      for (const m of models) {
        if (findExisting(board.models, { name: m.name, hfId: m.hfId ?? undefined })) onBoard.add(m.id);
      }
    }

    return NextResponse.json(
      {
        models: models.map((m) => ({ ...m, onBoard: onBoard.has(m.id), textOnly: isTextOnly(m) })),
        canEdit,
        count: models.length,
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    await reportServer(err, "ai-rankings/openrouter-read");
    return NextResponse.json(
      { error: "OpenRouter's model list couldn't be read right now. Try again in a minute." },
      { status: 503, headers: NO_STORE },
    );
  }
}

export async function POST(req: Request) {
  if (!(await viewerCanEdit())) {
    return NextResponse.json({ error: "Only the owner can add to the board." }, { status: 403 });
  }

  let id = "";
  let category = "llm";
  try {
    const body = (await req.json()) as { id?: unknown; category?: unknown };
    id = typeof body.id === "string" ? body.id : "";
    if (typeof body.category === "string" && body.category) category = body.category;
  } catch {
    return NextResponse.json({ error: "That request didn't make sense." }, { status: 400 });
  }
  if (!id) return NextResponse.json({ error: "No model named." }, { status: 400 });

  const { models } = await getOrCatalogue();
  const or = models.find((m) => m.id === id);
  if (!or) return NextResponse.json({ error: "OpenRouter doesn't list that model." }, { status: 404 });

  let board;
  try {
    board = await readBoard();
  } catch (err) {
    await reportServer(err, "ai-rankings/openrouter-add");
    return NextResponse.json({ error: "Couldn't reach the board, so nothing was added." }, { status: 503 });
  }

  const now = new Date().toISOString();
  const { model, note } = modelFromOr(or, now, { category });
  const result = applyAction(board, { type: "upsert", model }, now);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  if (!(await saveBoard(result.board))) {
    return NextResponse.json({ error: "Couldn't save to the board. Try again." }, { status: 503 });
  }

  return NextResponse.json(
    { message: `${or.name} added — ${note}`, id: result.id, models: result.board.models },
    { headers: NO_STORE },
  );
}
