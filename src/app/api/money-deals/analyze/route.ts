import { NextResponse } from "next/server";
import { LISTING_PROMPT, guessListing, normalizeListing } from "@/lib/money-deals/analyze";
import { aiReady, askJson } from "@/lib/money-agents/server/ai";
import { reportServer } from "@/lib/site-errors/store";

export const runtime = "nodejs";
export const maxDuration = 120;

// POST { url?: string, text?: string } → { listing, page?: { title, words }, note? }
//
// Paste-a-listing. A link is read through the hub's page reader (public
// addresses only); sites that block readers (Zillow, eBay, Facebook) come back
// thin, and the answer says to paste the listing's text instead. The AI turns
// the words into facts; without it, or when it fails, the pattern reader runs
// and the answer says so. The math happens in the browser from these facts.

export async function POST(req: Request) {
  let body: { url?: string; text?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Paste a link or the listing's text." }, { status: 400 });
  }
  const url = (body.url ?? "").trim();
  let text = (body.text ?? "").trim().slice(0, 20_000);
  let page: { title: string | null; words: number } | undefined;
  let note: string | undefined;

  if (url) {
    if (!/^https?:\/\//i.test(url)) return NextResponse.json({ error: "A link must start with http:// or https://." }, { status: 400 });
    try {
      const { readPage } = await import("@/lib/search/client");
      const p = await readPage(url);
      page = { title: p.title, words: p.words };
      if (p.words < 60) note = "That site would not let the reader in (it shows a sign-in or robot check). Paste the listing's text below for a full read.";
      text = `${p.title ?? ""}\n${p.text}\n${text}`.slice(0, 20_000);
    } catch (err) {
      void reportServer(err, "money-deals/analyze-read");
      note = "That page could not be read from here. Paste the listing's text below for a full read.";
    }
  }
  if (!text.trim()) return NextResponse.json({ error: note ?? "Paste a link or the listing's text." }, { status: 422 });

  if (aiReady()) {
    try {
      const listing = normalizeListing(await askJson(LISTING_PROMPT, text, 0.1, 1500, 60_000));
      if (listing) return NextResponse.json({ listing, page, note });
    } catch (err) {
      void reportServer(err, "money-deals/analyze-ai");
    }
  }
  const listing = guessListing(text);
  return NextResponse.json({
    listing,
    page,
    note: [note, "Read by pattern, not AI — check the numbers it found and fill the blanks."].filter(Boolean).join(" "),
  });
}
