import { NextResponse } from "next/server";
import { cleanSlug, publicView } from "@/lib/site-media/plan";
import { readMedia } from "@/lib/site-media/server/store";
import { reportServer } from "@/lib/site-errors/store";

// GET ?site=<slug> → which of that site's pictures and videos are finished.
// Public (a client site's visitor has no session here), read only, and it says
// nothing about prompts, errors or other sites.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=30" };

export async function GET(req: Request) {
  const site = cleanSlug(new URL(req.url).searchParams.get("site"));
  if (!site) return NextResponse.json({ error: "Which site?" }, { status: 400, headers: CORS });
  try {
    return NextResponse.json(publicView(await readMedia(), site), { headers: CORS });
  } catch (e) {
    await reportServer(e, "site-media/read");
    return NextResponse.json({ error: "The pictures can't be looked up right now." }, { status: 503, headers: { ...CORS, "Cache-Control": "no-store" } });
  }
}
