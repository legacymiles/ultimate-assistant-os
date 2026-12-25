import { reportServer } from "@/lib/site-errors/store";
import { NextResponse } from "next/server";
import { applyAction } from "@/lib/ai-rankings/boardActions";
import { readBoard, saveBoard, viewerCanEdit } from "@/lib/ai-rankings/boardServer";
import { findExisting } from "@/lib/ai-rankings/leaderboard";
import {
  applyChannelAdds,
  checkChannel,
  getChannelFeed,
  getOrCatalogue,
  readChannelDoc,
  saveChannelDoc,
} from "@/lib/ai-rankings/channelServer";
import { modelFromItem, modelFromOr, stateOf, type Decisions } from "@/lib/ai-rankings/channelAdd";
import { buildOrIndex, matchOrModel } from "@/lib/ai-rankings/openrouter";
import type { FeedItem } from "@/lib/ai-rankings/channel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET  /api/ai-rankings/channel — public. The AI News feed: the channel's
//      recent videos and every model link in them, each classified. The
//      owner also gets their decisions and whether they may edit.
// POST /api/ai-rankings/channel — owner only. { action: "add" | "skip" |
//      "undo" | "refresh" }.
//
// This path is public in hubAccess so a visitor can read the feed, which makes
// the owner check below the only thing guarding writes — so it runs first.

const NO_STORE = { "Cache-Control": "no-store" };

/** Whether a mentioned model is already a record on the board. */
function onBoardFinder(models: Parameters<typeof findExisting>[0]) {
  return (item: FeedItem): boolean =>
    Boolean(findExisting(models, { name: item.name, hfId: item.hfId }));
}

export async function GET() {
  try {
    const [feed, canEdit] = await Promise.all([getChannelFeed(), viewerCanEdit()]);
    // The board is read only to mark rows that are already on it: when it cannot be
    // read the tab still works, so this null is a visible downgrade, not a lost error.
    const board = await readBoard().catch(() => null);
    const isOnBoard = board ? onBoardFinder(board.models) : () => false;
    // No doc means the owner has made no decisions yet, which is the same as a doc that
    // will not read: every row shows its plain state instead of the whole tab failing.
    const doc = canEdit ? await readChannelDoc().catch(() => null) : null;
    const decisions: Decisions = doc?.decisions ?? {};

    // The state of every row is computed here rather than in the browser so a
    // visitor is never sent the owner's decisions at all.
    const videos = feed.videos.map((v) => ({
      ...v,
      items: v.items.map((item) => ({ ...item, state: stateOf(item, decisions, isOnBoard(item)) })),
    }));

    return NextResponse.json(
      {
        videos,
        fetchedAt: feed.fetchedAt,
        source: feed.source,
        note: feed.note,
        canEdit,
        ...(canEdit ? { lastCheckedAt: doc?.lastCheckedAt ?? null, lastNote: doc?.lastNote ?? null } : {}),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    await reportServer(err, "ai-rankings/news-read");
    return NextResponse.json(
      { error: "The AI News feed couldn't be loaded right now. Try again in a minute." },
      { status: 503, headers: NO_STORE },
    );
  }
}

interface Body {
  action?: string;
  key?: string;
  /** Which category an added model is filed under; defaults to LLMs. */
  category?: string;
}

export async function POST(req: Request) {
  if (!(await viewerCanEdit())) {
    return NextResponse.json({ error: "Only the owner can change the feed." }, { status: 403 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "That request didn't make sense." }, { status: 400 });
  }

  const action = String(body.action ?? "");

  // "Check for a new video" — exactly what the nightly run does: re-read the
  // channel and the catalogue from scratch, then add the confirmed language
  // models. It is the same function, not a weaker second path, so pressing the
  // button and waiting for tomorrow give the same board.
  if (action === "refresh") {
    let board;
    try {
      board = await readBoard();
    } catch (err) {
      await reportServer(err, "ai-rankings/news-refresh");
      return NextResponse.json({ error: "Couldn't reach the board, so nothing was changed." }, { status: 503 });
    }

    const now = new Date().toISOString();
    const check = await checkChannel(board, now);
    const { board: next, added } = applyChannelAdds(board, check, now);

    if (added.length && !(await saveBoard(next))) {
      return NextResponse.json({ error: "Read the channel, but couldn't save the new models." }, { status: 503 });
    }
    await saveChannelDoc(check.doc);

    const parts = [
      check.newVideo && check.latestTitle ? `New video: ${check.latestTitle.slice(0, 48)}` : "No new video",
      added.length ? `${added.length} language model${added.length === 1 ? "" : "s"} added` : "nothing new to add",
      check.waiting ? `${check.waiting} waiting on you` : "",
    ].filter(Boolean);

    return NextResponse.json(
      { message: parts.join(" · "), refreshed: true, autoAdded: added },
      { headers: NO_STORE },
    );
  }

  const key = String(body.key ?? "");
  if (!key) return NextResponse.json({ error: "No link named." }, { status: 400 });

  const feed = await getChannelFeed();
  const item = feed.videos.flatMap((v) => v.items).find((i) => i.key === key);
  if (!item) return NextResponse.json({ error: "That link isn't on the feed any more." }, { status: 404 });

  let doc;
  try {
    doc = await readChannelDoc();
  } catch (err) {
    await reportServer(err, "ai-rankings/news-write");
    return NextResponse.json({ error: "Couldn't reach storage, so nothing was changed." }, { status: 503 });
  }

  const now = new Date().toISOString();

  if (action === "skip") {
    doc.decisions[key] = { state: "skipped", at: now };
    if (!(await saveChannelDoc(doc))) {
      return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 503 });
    }
    return NextResponse.json({ message: `Left ${item.name} off the board`, state: "skipped" }, { headers: NO_STORE });
  }

  if (action === "undo") {
    // Undo has to undo. Clearing the decision alone leaves the model sitting on
    // the board, where the row reads "Already on your board" and offers nothing
    // — the owner pressed Undo and the thing they undid stayed. So a decision
    // that PUT a model on the board takes it off again, and only then is the
    // link free to be decided afresh. A model the owner has since edited by
    // hand is left alone: their work outranks this feed.
    const prior = doc.decisions[key];
    const addedId = prior?.state === "added" ? prior.modelId : undefined;
    let removed = "";
    if (addedId) {
      try {
        const board = await readBoard();
        const onBoard = board.models.find((m) => m.id === addedId);
        const touched = onBoard ? Object.values(onBoard.metricsFrom ?? {}).includes("owner") : false;
        if (onBoard && !touched) {
          const result = applyAction(board, { type: "delete", id: addedId }, now);
          if (result.ok && !(await saveBoard(result.board))) {
            return NextResponse.json({ error: "Couldn't take it off the board. Try again." }, { status: 503 });
          }
          if (result.ok) removed = onBoard.name;
        }
      } catch (err) {
        await reportServer(err, "ai-rankings/news-undo");
        return NextResponse.json({ error: "Couldn't reach the board, so nothing was changed." }, { status: 503 });
      }
    }

    // Not a delete: the row goes back to Your call, but the daily run must not
    // add it again tomorrow. Once the owner has touched a link, it is theirs.
    doc.decisions[key] = { state: "open", at: now };
    if (!(await saveChannelDoc(doc))) {
      return NextResponse.json({ error: "Couldn't save that. Try again." }, { status: 503 });
    }
    return NextResponse.json(
      {
        message: removed
          ? `${removed} taken off the board and back on the list`
          : `${item.name} is back on the list`,
        state: "open",
      },
      { headers: NO_STORE },
    );
  }

  if (action !== "add") {
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }

  // ----- add it to the board -------------------------------------------------
  let board;
  try {
    board = await readBoard();
  } catch (err) {
    await reportServer(err, "ai-rankings/news-add");
    return NextResponse.json({ error: "Couldn't reach the board, so nothing was added." }, { status: 503 });
  }

  // Prefer the catalogue entry: it carries the real price and context window,
  // so a model added from the feed arrives measured rather than empty.
  const { models: catalogue } = await getOrCatalogue();
  const or = item.orId ? matchOrModel(item.name, buildOrIndex(catalogue)) : undefined;
  const category = String(body.category || (item.isLlm ? "llm" : "platforms"));

  const model = or
    ? modelFromOr(or, now, { category, url: item.url, summary: or.summary || undefined }).model
    : modelFromItem(item, now, category);

  const result = applyAction(board, { type: "upsert", model }, now);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  if (!(await saveBoard(result.board))) {
    return NextResponse.json({ error: "Couldn't save to the board. Try again." }, { status: 503 });
  }

  doc.decisions[key] = { state: "added", modelId: result.id, at: now };
  await saveChannelDoc(doc);

  return NextResponse.json(
    { message: `${item.name} added to ${category === "llm" ? "LLMs" : category}`, state: "added", id: result.id },
    { headers: NO_STORE },
  );
}
