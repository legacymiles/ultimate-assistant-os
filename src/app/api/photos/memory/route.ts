import { NextResponse } from "next/server";
import { callerIsMember } from "@/lib/recall/lists/session";
import { deleteByKeys, listKeys, memoryContext, saveMemories, type SaveInput } from "@/lib/jarvis/server/memory";

// ---------------------------------------------------------------------------
// Jarvis Memory's copy of WHAT THE PHOTO LIBRARY HAS.
//
// The pictures live in the owner's browser, so nothing on the server can query
// them and "do I have any Thanksgiving photos?" would otherwise be answered by
// a model that has never seen the library. What travels is the index, not the
// library: one `occasion` memory per tag — how many, the span of dates, who is
// in them — keyed `occasion:<tag>`, built by lib/recall/photos/occasionMemory.
//
// Same contract as /api/identity/memory, for the same reasons: the browser
// sends the WHOLE current list, each card is upserted and hash-gated so an
// unchanged occasion costs nothing, and a key the client did not send is
// deleted — an occasion whose last photo was untagged must stop being
// something Jarvis says the owner has.
//
// No pixels, no file ids, no people the owner marked private: the client
// builds the cards that way and the route re-checks the shape it is given.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";

interface CardIn {
  externalId: string;
  title: string;
  content: string;
  tags: string[];
  hash?: string;
}

function clean(raw: unknown): CardIn | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const externalId = typeof r.externalId === "string" ? r.externalId : "";
  if (!/^occasion:[a-z0-9-]{1,60}$/.test(externalId)) return null;
  const strip = (x: string) => x.replace(/data:[^\s"')]+/gi, "[image]");
  const title = typeof r.title === "string" ? strip(r.title).slice(0, 200) : "";
  const content = typeof r.content === "string" ? strip(r.content).slice(0, 4000) : "";
  if (!title || !content) return null;
  return {
    externalId,
    title,
    content,
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === "string").slice(0, 8) : ["photos"],
    hash: typeof r.hash === "string" ? r.hash.slice(0, 128) : undefined,
  };
}

export async function POST(req: Request) {
  if (await callerIsMember()) return NextResponse.json({ error: "Not shared." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { cards?: unknown[] };
  if (!Array.isArray(body.cards)) return NextResponse.json({ error: "cards must be a list" }, { status: 400 });

  const sent = body.cards.slice(0, 200);
  const cards = sent.map(clean).filter((c): c is CardIn => c !== null);
  // Every key the client sent is a live occasion, even if its card was
  // unusable this time — only keys it did NOT send are stale.
  const live = new Set(
    sent
      .map((c) => (c && typeof c === "object" ? (c as Record<string, unknown>).externalId : null))
      .filter((k): k is string => typeof k === "string"),
  );

  const ctx = await memoryContext("owner");
  if (!ctx.available) return NextResponse.json({ available: false, reason: ctx.reason });
  try {
    const inputs: SaveInput[] = cards.map((c) => ({
      source: "occasion",
      title: c.title,
      content: c.content,
      origin: "photos",
      tags: c.tags,
      externalId: c.externalId,
      meta: c.hash ? { hash: c.hash } : undefined,
    }));
    const { saved, skipped } = await saveMemories(ctx, inputs);
    const stale = (await listKeys(ctx, "occasion")).map((k) => k.externalId).filter((k) => !live.has(k));
    const removed = await deleteByKeys(ctx, "occasion", stale);
    return NextResponse.json({ available: true, saved, skipped, removed });
  } catch (e) {
    return NextResponse.json({ available: false, reason: e instanceof Error ? e.message : "occasion sync failed" });
  }
}
