// Serves a Game Studio reference picture to the account that stored it.

import { NextResponse } from "next/server";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { readImage } from "@/lib/game-studio/server/media";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const key = new URL(req.url).searchParams.get("k") ?? "";
  const img = await readImage(uid, key);
  if (!img) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return new NextResponse(new Uint8Array(img.bytes), {
    headers: { "Content-Type": img.type, "Cache-Control": "private, max-age=86400, immutable" },
  });
}
