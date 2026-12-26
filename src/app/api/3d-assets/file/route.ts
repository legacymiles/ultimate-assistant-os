import { NextResponse } from "next/server";
import { CONTENT_TYPE } from "@/lib/three-d-assets/engine";
import { getFile } from "@/lib/three-d-assets/server/store";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";

// One file of one of your assets, when the host has no Storage to sign a URL from.
// GET ?key=<slug>/<kind>.<ext> — only ever your own account's files.

export const runtime = "nodejs";

export async function GET(req: Request) {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!/^[a-z0-9][a-z0-9-]{1,63}\/[a-z]+\.(jpg|jpeg|png|webp|glb|mp4)$/.test(key)) return NextResponse.json({ error: "Bad key." }, { status: 400 });
  const bytes = await getFile(uid, key);
  if (!bytes) return NextResponse.json({ error: "That file isn't here." }, { status: 404 });
  const ext = key.split(".").pop() ?? "";
  return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": CONTENT_TYPE[ext] ?? "application/octet-stream", "cache-control": "private, max-age=3600" } });
}
