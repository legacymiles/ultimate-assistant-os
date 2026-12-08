import { NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// POST /api/websites — the server half of the Websites library.
//
// Stages:
//   "sources" — the URL-holding places that only the server can read: the
//               Lists board and Jarvis's memory. The client adds its own two
//               (folders, inbox) and derives the library from all four.
//   "enrich"  — fetch each page, have the model write down what it offers, and
//               mirror the result into jarvis_memories so the library is
//               searchable BY MEANING. Batched, because this is the expensive
//               half and it runs in the background.
//   "ask"     — the RAG answer: the client's keyword shortlist fused with a
//               pgvector search over the mirrored rows, then one call that
//               explains WHY each site matches.
//
// Nothing here throws at the client. Every stage degrades to something true:
// no key means heuristic indexing and an extractive answer, no Supabase means
// word search only. A library that 500s is worse than one that says it is
// guessing.
// ---------------------------------------------------------------------------

import { aiEndpoint, aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import { callerIsMember } from "@/lib/recall/lists/session";
import { adminCaller, getBoard } from "@/lib/recall/lists/store";
import { listMemories, memoryContext, saveMemories } from "@/lib/jarvis/server/memory";
import { embedOne } from "@/lib/jarvis/server/embed";
import { rrf } from "@/lib/jarvis/rank";
import type { ListSourceItem, MemorySourceItem } from "@/lib/websites/collect";
import type { WebsiteEnrichment } from "@/lib/websites/types";
import {
  ENRICH_SYSTEM,
  enrichmentPrompt,
  heuristicEnrichment,
  parseEnrichment,
  type EnrichTarget,
} from "@/lib/websites/enrich";

export const runtime = "nodejs";
export const maxDuration = 300;

/** How many pages one request will index. The client loops for the rest. */
const BATCH = 6;

interface AskCandidate {
  key: string;
  title: string;
  url: string;
  category: string;
  tags: string[];
  summary: string;
  purpose: string;
  products: string[];
  places: string[];
}

export async function POST(req: Request) {
  // Family members get the Lists board and nothing else; the library spans the
  // owner's whole Jarvis, so it is refused here and not merely hidden.
  if (await callerIsMember()) {
    return NextResponse.json({ error: "The website library is not shared." }, { status: 403 });
  }

  let body: {
    stage?: string;
    targets?: EnrichTarget[];
    question?: string;
    candidates?: AskCandidate[];
    index?: { key: string; text: string; title: string; url: string }[];
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  switch (body.stage) {
    case "sources":
      return NextResponse.json(await serverSources());
    case "enrich":
      return NextResponse.json(await enrichBatch(body.targets ?? []));
    case "ask":
      return NextResponse.json(await ask(body.question ?? "", body.candidates ?? []));
    default:
      return NextResponse.json({ error: "unknown stage" }, { status: 400 });
  }
}

// ----- Stage: sources ------------------------------------------------------

/**
 * The two places the browser cannot see. Both are best-effort: a library that
 * refuses to open because the Lists board is unconfigured would be absurd.
 */
async function serverSources(): Promise<{
  lists: ListSourceItem[];
  memories: MemorySourceItem[];
  notes: string[];
}> {
  const notes: string[] = [];
  let lists: ListSourceItem[] = [];
  let memories: MemorySourceItem[] = [];

  try {
    const board = await getBoard(await adminCaller());
    const names = new Map(board.lists.map((l) => [l.id, l.name]));
    lists = board.items.map((it) => ({
      id: it.id,
      text: it.text,
      url: it.url ?? null,
      note: it.note ?? null,
      listName: names.get(it.listId) ?? "Lists",
      createdAt: it.createdAt,
    }));
  } catch {
    notes.push("Lists could not be read, so list links are missing from the library.");
  }

  try {
    const ctx = await memoryContext();
    if (ctx.available) {
      // Websites' own mirror rows are excluded: including them would make the
      // library a source of itself and every site would cite itself.
      memories = (await listMemories(ctx, 4000))
        .filter((m) => m.source !== "website")
        .map((m) => ({
          id: m.id,
          title: m.title,
          content: m.content,
          tags: m.tags ?? [],
          capturedAt: m.capturedAt,
          source: m.source,
        }));
    } else {
      notes.push(`Memory is not being read: ${ctx.reason}`);
    }
  } catch {
    notes.push("Memory could not be read, so remembered links are missing from the library.");
  }

  return { lists, memories, notes };
}

// ----- Stage: enrich -------------------------------------------------------

async function enrichBatch(
  targets: EnrichTarget[],
): Promise<{ entries: WebsiteEnrichment[]; indexed: number; engine: "ai" | "heuristic" }> {
  const slice = targets.slice(0, BATCH).filter((t) => t.key && t.url);
  if (!slice.length) return { entries: [], indexed: 0, engine: "heuristic" };

  const key = aiEndpoint()?.key;
  const entries: WebsiteEnrichment[] = [];

  for (const target of slice) {
    const page = await fetchPage(target.url);
    if (!key) {
      entries.push(
        heuristicEnrichment(
          target,
          page.ok ? "heuristic" : page.dead ? "dead" : "unreachable",
          page.ok ? "No AI key is set, so this is a guess from the address." : page.note,
        ),
      );
      continue;
    }
    try {
      const raw = await callModel(ENRICH_SYSTEM, enrichmentPrompt(target, page.text));
      const parsed = parseEnrichment(
        raw,
        target,
        page.ok ? "ok" : page.dead ? "dead" : "unreachable",
        page.title || undefined,
      );
      // The reason a page could not be read belongs on the card, so it is
      // carried through rather than dropped once the model has answered.
      entries.push(
        parsed
          ? { ...parsed, note: page.ok ? undefined : page.note }
          : heuristicEnrichment(
              target,
              // A dead page is a fact the FETCH established. The model failing
              // to answer about it does not un-kill it, so "dead" outranks
              // "failed" in both fallbacks — otherwise an outage (an expired
              // key, a credit limit) quietly empties the dead-links filter.
              page.dead ? "dead" : "failed",
              page.dead ? page.note : "The model's answer could not be read.",
            ),
      );
    } catch (err) {
      console.error("Website enrich failed:", target.url, err);
      entries.push(
        heuristicEnrichment(target, page.dead ? "dead" : "failed", page.dead ? page.note : undefined),
      );
    }
  }

  const indexed = await mirrorToMemory(slice, entries);
  return { entries, indexed, engine: key ? "ai" : "heuristic" };
}

/** HTTP answers that mean the page is GONE, not merely guarded. */
const DEAD_STATUS = new Set([404, 410, 451]);

async function fetchPage(
  url: string,
): Promise<{ ok: boolean; dead: boolean; title: string; text: string; note?: string }> {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: {
        // Plenty of sites serve a blank shell to anything that does not look
        // like a browser, and an empty page would be indexed as an empty page.
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      const dead = DEAD_STATUS.has(res.status);
      return {
        ok: false,
        dead,
        title: "",
        text: "",
        note: dead
          ? `The page is gone — it answered ${res.status}.`
          : `The page answered ${res.status}, so it could not be read.`,
      };
    }
    const type = res.headers.get("content-type") ?? "";
    if (type && !/html|text|xml/i.test(type)) {
      return { ok: false, dead: false, title: "", text: "", note: `Not a readable page (${type.split(";")[0]}).` };
    }
    const html = (await res.text()).slice(0, 400_000);
    const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").trim();
    const meta =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i)?.[1] ??
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)/i)?.[1] ??
      "";
    const text = [title, meta, stripHtml(html)].filter(Boolean).join("\n").slice(0, 8000);
    return { ok: true, dead: false, title, text };
  } catch (err) {
    // A domain that no longer resolves is as dead as a 404, and far more
    // common in an old library — a supplier who let the registration lapse.
    const code = (err as { cause?: { code?: string } })?.cause?.code ?? "";
    const gone = code === "ENOTFOUND" || code === "EAI_AGAIN";
    return {
      ok: false,
      dead: gone,
      title: "",
      text: "",
      note: gone
        ? "This domain no longer exists — nothing answers at that address."
        : "The page would not load (it timed out or refused the connection).",
    };
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cheap content hash, so an unchanged site is not re-embedded every sweep. */
function hashOf(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Mirror each indexed site into jarvis_memories as source "website", keyed by
 * its canonical URL. That buys pgvector retrieval, RLS and dedupe without a
 * new table or a migration the owner has to run — and it makes websites show
 * up in Jarvis's own Memory search, which is where they belong.
 */
async function mirrorToMemory(
  targets: EnrichTarget[],
  entries: WebsiteEnrichment[],
): Promise<number> {
  const ctx = await memoryContext();
  if (!ctx.available) return 0;
  const byKey = new Map(entries.map((e) => [e.key, e]));
  const rows = targets
    .map((t) => {
      const e = byKey.get(t.key);
      if (!e) return null;
      const content = [
        t.url,
        e.purpose,
        e.summary,
        e.category && `Category: ${e.category}${e.subcategory ? ` › ${e.subcategory}` : ""}`,
        e.products.length && `Sells: ${e.products.join(", ")}`,
        e.topics.length && `About: ${e.topics.join(", ")}`,
        e.tags.length && `Tags: ${e.tags.join(", ")}`,
        e.searchTerms.length && `Also known as: ${e.searchTerms.join(", ")}`,
        t.context,
      ]
        .filter(Boolean)
        .join("\n");
      return {
        source: "website" as const,
        title: t.title || t.url,
        content,
        origin: "a website saved in Jarvis",
        tags: e.tags,
        externalId: t.key,
        meta: { url: t.url, category: e.category, hash: hashOf(content) },
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  if (!rows.length) return 0;
  try {
    const res = await saveMemories(ctx, rows);
    return res.saved;
  } catch (err) {
    console.error("Website memory mirror failed:", err);
    return 0;
  }
}

// ----- Stage: ask ----------------------------------------------------------

/**
 * Keys the meaning search found, in order. This is the half the keyword
 * shortlist cannot do: "somewhere I can get frames in bulk" shares no word
 * with a page that says "wholesale picture moulding".
 */
async function semanticKeys(question: string, k: number): Promise<string[]> {
  const ctx = await memoryContext();
  if (!ctx.available) return [];
  const vector = await embedOne(question);
  if (!vector) return [];
  try {
    const { data, error } = await ctx.db.rpc("jarvis_search", {
      p_user: ctx.userId,
      p_profile: ctx.profileId,
      p_embedding: vector,
      p_query: question,
      p_k: Math.max(k, 12),
      p_sources: ["website"],
    });
    if (error) return [];
    const rows = (data ?? []) as { id: string; vector_rank: number; word_rank: number }[];
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    // jarvis_search returns row ids; the library is keyed by URL, so the keys
    // are read back in one extra query rather than guessed from the title.
    const { data: keyed } = await ctx.db
      .from("jarvis_memories")
      .select("id,external_id")
      .in("id", ids);
    const keyOf = new Map(
      ((keyed ?? []) as { id: string; external_id: string | null }[]).map((r) => [r.id, r.external_id]),
    );
    const byVector = rows
      .filter((r) => r.vector_rank > 0)
      .sort((a, b) => a.vector_rank - b.vector_rank)
      .map((r) => keyOf.get(r.id))
      .filter((v): v is string => Boolean(v));
    const byWords = rows
      .filter((r) => r.word_rank > 0)
      .sort((a, b) => a.word_rank - b.word_rank)
      .map((r) => keyOf.get(r.id))
      .filter((v): v is string => Boolean(v));
    return rrf([byVector, byWords]).map((r) => r.id);
  } catch {
    return [];
  }
}

const ASK_SYSTEM = [
  "You answer questions about the owner's own saved websites, from the list given to you.",
  "They are searching from memory and will describe a site rather than name it.",
  "Pick the sites that actually answer the question, best first, and for each one say in",
  "one short sentence WHY it matches — quoting what the site offers, not restating the question.",
  "Only use sites from the list. Never invent a site, a product or a price.",
  "If none of them fit, say so plainly and suggest what to search for instead.",
  'Answer with one JSON object: {"answer": string, "matches": [{"key": string, "why": string}]}.',
  "answer is two or three sentences of plain English, no markdown headings.",
].join(" ");

async function ask(
  question: string,
  candidates: AskCandidate[],
): Promise<{
  reply: { answer: string; matches: { key: string; why: string }[]; engine: "ai" | "heuristic" } | null;
  semanticKeys: string[];
  semantic: boolean;
}> {
  const q = question.trim();
  const keys = q ? await semanticKeys(q, 12) : [];
  if (!q) return { reply: null, semanticKeys: [], semantic: false };

  const apiKey = aiEndpoint()?.key;
  // No key: the client still has the keyword shortlist and says, out loud, that
  // this is a search and not an answer.
  if (!apiKey || !candidates.length) {
    return { reply: null, semanticKeys: keys, semantic: keys.length > 0 };
  }

  const list = candidates
    .slice(0, 20)
    .map((c, i) =>
      [
        `${i + 1}. key: ${c.key}`,
        `   name: ${c.title}`,
        `   url: ${c.url}`,
        c.category && `   category: ${c.category}`,
        c.tags.length && `   tags: ${c.tags.join(", ")}`,
        c.products.length && `   sells: ${c.products.join(", ")}`,
        c.purpose && `   for: ${c.purpose}`,
        c.summary && `   about: ${c.summary.slice(0, 400)}`,
        c.places.length && `   saved in: ${c.places.join("; ")}`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");

  try {
    const raw = await callModel(ASK_SYSTEM, `Question: ${q}\n\nSaved websites:\n\n${list}`);
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("no JSON in answer");
    const obj = JSON.parse(raw.slice(start, end + 1)) as {
      answer?: string;
      matches?: { key?: string; why?: string }[];
    };
    const known = new Set(candidates.map((c) => c.key));
    return {
      reply: {
        answer: String(obj.answer ?? "").trim(),
        // A key the model invented is dropped rather than rendered as a dead card.
        matches: (obj.matches ?? [])
          .map((m) => ({ key: String(m.key ?? ""), why: String(m.why ?? "").trim() }))
          .filter((m) => known.has(m.key))
          .slice(0, 12),
        engine: "ai",
      },
      semanticKeys: keys,
      semantic: keys.length > 0,
    };
  } catch (err) {
    console.error("Website ask failed:", err);
    return { reply: null, semanticKeys: keys, semantic: keys.length > 0 };
  }
}

// ----- the model -----------------------------------------------------------

async function callModel(system: string, user: string): Promise<string> {
  if (!aiEndpoint()) throw new Error("No AI provider configured");
  const res = await aiFetch({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.AI_MODEL || DEFAULT_MODEL,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`AI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return String(data?.choices?.[0]?.message?.content ?? "");
}
