import { NextResponse } from "next/server";
import { aiReady, askJson } from "@/lib/money-agents/server/ai";
import { RESALE_PROMPT, normalizeResale, soldChecks } from "@/lib/money-deals/resale";
import { reportServer } from "@/lib/site-errors/store";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST { title, details? } → { resale } | { resale: null, checks, why }
//
// The flip finder's resale estimate. An AI estimate, always labelled as one,
// always with the sold-listing links to check it against. Without the AI, the
// answer is the links alone and says so — never a made-up number.

export async function POST(req: Request) {
  let body: { title?: string; details?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send the item's title." }, { status: 400 });
  }
  const title = (body.title ?? "").trim().slice(0, 160);
  if (title.length < 3) return NextResponse.json({ error: "Name the item first — e.g. 2016 Utility dry van trailer." }, { status: 400 });
  const details = (body.details ?? "").trim().slice(0, 1500);
  if (!aiReady()) {
    return NextResponse.json({ resale: null, checks: soldChecks(title), why: "No AI is set up, so there is no estimate. Check the sold listings below and type the price you find." });
  }
  try {
    const raw = await askJson(RESALE_PROMPT, `${title}\n${details}`, 0.2, 400, 30_000);
    const resale = normalizeResale(raw, title);
    if (resale) return NextResponse.json({ resale });
    return NextResponse.json({ resale: null, checks: soldChecks(title), why: "That item was too vague to price. Check the sold listings below and type the price you find." });
  } catch (err) {
    void reportServer(err, "money-deals/resale");
    return NextResponse.json({ resale: null, checks: soldChecks(title), why: "The estimate did not answer. Check the sold listings below and type the price you find." });
  }
}
