import { NextResponse } from "next/server";
import { builderAccount } from "@/lib/three-d-assets/server/auth";
import { AssetError, CONTENT_TYPE, fileKey, FILE_KINDS, upsertAsset, type FileKind } from "@/lib/three-d-assets/engine";
import { putFile, updateLibrary, uploadLink } from "@/lib/three-d-assets/server/store";
import { reportServer } from "@/lib/site-errors/store";

// ---------------------------------------------------------------------------
// The PC's forge (tools/3d-builds/forge.mjs publish) sends an asset here.
// Authorization: Bearer <JARVIS_MCP_TOKEN> — the connector's token; exempt from
// the session check in middleware by exact path, checked here.
//
//   JSON { op: "asset", asset }               -> upsert the record (no files)
//   JSON { op: "sign", slug, kind, ext }      -> { url, key } signed PUT for a big file, or { local: true }
//   multipart { slug, kind, file }            -> the bytes straight in (pictures, or a local hub)
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 120;

const isKind = (k: string): k is FileKind => (FILE_KINDS as readonly string[]).includes(k);

export async function POST(req: Request) {
  const ctx = builderAccount(req);
  if (!ctx.available) return NextResponse.json({ error: ctx.reason }, { status: ctx.status });
  const uid = ctx.userId;
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      const slug = String(form.get("slug") ?? "");
      const kind = String(form.get("kind") ?? "");
      const file = form.get("file");
      if (!isKind(kind) || !(file instanceof Blob)) return NextResponse.json({ error: "slug, kind and file are required." }, { status: 400 });
      const ext = (file instanceof File ? file.name.split(".").pop() : "") || "jpg";
      const key = fileKey(slug, kind, ext);
      const ok = await putFile(uid, key, Buffer.from(await file.arrayBuffer()), CONTENT_TYPE[ext.toLowerCase()] ?? "application/octet-stream");
      if (!ok) return NextResponse.json({ error: "The file couldn't be stored." }, { status: 500 });
      await updateLibrary(uid, (l) => upsertAsset(l, { slug, files: { [kind]: key }, ...(l.assets.find((a) => a.slug === slug) ? {} : { title: slug }) }));
      return NextResponse.json({ ok: true, key });
    }
    // A bad body is not a failure to log: it falls through to a plain 400 below.
    const body = (await req.json().catch(() => null)) as { op?: string; asset?: unknown; slug?: string; kind?: string; ext?: string } | null;
    if (body?.op === "asset") {
      const lib = await updateLibrary(uid, (l) => upsertAsset(l, body.asset));
      return NextResponse.json({ ok: true, count: lib.assets.length });
    }
    if (body?.op === "sign") {
      const kind = String(body.kind ?? "");
      if (!isKind(kind)) return NextResponse.json({ error: "Unknown file kind." }, { status: 400 });
      const key = fileKey(String(body.slug ?? ""), kind, String(body.ext ?? ""));
      const url = await uploadLink(uid, key);
      return NextResponse.json(url ? { url, key } : { local: true, key });
    }
    if (body?.op === "signed") {
      // The PUT went straight to Storage; record the file on the asset.
      const kind = String(body.kind ?? "");
      if (!isKind(kind)) return NextResponse.json({ error: "Unknown file kind." }, { status: 400 });
      const slug = String(body.slug ?? "");
      const key = fileKey(slug, kind, String(body.ext ?? ""));
      await updateLibrary(uid, (l) => upsertAsset(l, { slug, files: { [kind]: key } }));
      return NextResponse.json({ ok: true, key });
    }
    return NextResponse.json({ error: "Unknown op." }, { status: 400 });
  } catch (e) {
    if (e instanceof AssetError) return NextResponse.json({ error: e.message }, { status: 400 });
    await reportServer(e, "3d-assets/publish");
    return NextResponse.json({ error: e instanceof Error ? e.message : "Publish failed." }, { status: 500 });
  }
}
