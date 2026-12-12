import { NextResponse } from "next/server";
import {
  PERSONA_ASSET_RE,
  contentTypeFor,
  libraryUid,
  personaAssetBytes,
  personaAssetUrl,
} from "@/lib/music-creator/library";

// GET /api/music-creator/persona-asset?path=personas/<id>/adlibs/x.mp3
//
// Plays a persona-owned asset (training sample, voice test, ad-lib clip) from
// the account's library. The path is validated by PERSONA_ASSET_RE and the
// bytes are always looked up under the signed-in owner's folder, so one
// persona's assets cannot be read by another account.

export const runtime = "nodejs";

export async function GET(req: Request) {
  const path = new URL(req.url).searchParams.get("path") ?? "";
  if (!PERSONA_ASSET_RE.test(path)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const uid = await libraryUid();
  if (!uid) return NextResponse.json({ error: "Sign in to play this asset." }, { status: 401 });

  const download = !!new URL(req.url).searchParams.get("download");
  const signed = await personaAssetUrl(uid, path, download);
  if (signed) return NextResponse.redirect(signed, { status: 302, headers: { "cache-control": "private, no-store" } });

  const bytes = await personaAssetBytes(uid, path);
  if (!bytes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "content-type": contentTypeFor(path),
      "content-length": String(bytes.length),
      "cache-control": "private, max-age=3600",
      ...(download ? { "content-disposition": `attachment; filename="${path.split("/").pop()}"` } : {}),
    },
  });
}
