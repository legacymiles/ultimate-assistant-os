import { NextResponse } from "next/server";
import { cleanSlug, findSlot } from "@/lib/site-media/plan";
import { readLink, readLocal, readMedia } from "@/lib/site-media/server/store";
import { reportServer } from "@/lib/site-errors/store";

// GET ?site=&slot= → one finished file. Sends the browser to Storage with a
// day-long link, so no video ever passes through the Worker.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4" };

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  try {
    const slot = findSlot(await readMedia(), cleanSlug(q.get("site")), cleanSlug(q.get("slot")));
    if (!slot?.key) return NextResponse.json({ error: "That picture isn't ready yet." }, { status: 404 });
    const link = await readLink(slot.key);
    if (link) return NextResponse.redirect(link, { status: 302, headers: { "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });
    const bytes = await readLocal(slot.key);
    if (!bytes) return NextResponse.json({ error: "That file isn't here." }, { status: 404 });
    return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": TYPE[slot.key.split(".").pop() ?? ""] ?? "application/octet-stream" } });
  } catch (e) {
    await reportServer(e, "site-media/file");
    return NextResponse.json({ error: "That picture can't be opened right now." }, { status: 503 });
  }
}
