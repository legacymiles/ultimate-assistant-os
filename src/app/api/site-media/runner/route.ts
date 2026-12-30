import { NextResponse } from "next/server";
import { builderAccount } from "@/lib/three-d-assets/server/auth";
import { claimNext, cleanSlug, fail, fileKey, findSlot, finish, MediaError, planSite, redraw, release, type SlotKind } from "@/lib/site-media/plan";
import { putMedia, readMedia, updateMedia, uploadLink } from "@/lib/site-media/server/store";
import { reportServer } from "@/lib/site-errors/store";

// ---------------------------------------------------------------------------
// The owner's PC plans a live site's media here and draws it, one slot at a time
// (tools/site-media/site-media.mjs, tools/jarvis-bridge/site-media.mjs).
// Authorization: Bearer <JARVIS_MCP_TOKEN>, exempt from the session check in
// middleware by exact path, checked here.
//
//   { op: "plan", site, media }            media = the brief's media list
//   { op: "status", site? }                every slot, with what went wrong
//   { op: "claim", can: ["image","video"] } → { job } | { job: null }
//   { op: "sign", site, slot, ext }        → { url, key } signed PUT, or { local: true }
//   { op: "done", site, slot, ext, engine } the PUT landed
//   { op: "fail", site, slot, error } · { op: "release" | "redraw", site, slot }
//   multipart { site, slot, engine, file } the bytes, on a host with no Storage
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 120;

const EXT = new Set(["jpg", "png", "webp", "mp4"]);

export async function POST(req: Request) {
  const ctx = builderAccount(req);
  if (!ctx.available) return NextResponse.json({ error: ctx.reason }, { status: ctx.status });
  const now = Date.now();
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData();
      const site = cleanSlug(form.get("site"));
      const slot = cleanSlug(form.get("slot"));
      const file = form.get("file");
      const ext = file instanceof File ? (file.name.split(".").pop() ?? "") : "";
      if (!(file instanceof File) || !EXT.has(ext)) return NextResponse.json({ error: "A jpg, png, webp or mp4 file is required." }, { status: 400 });
      if (!findSlot(await readMedia(), site, slot)) throw new MediaError("That slot is no longer planned.");
      const key = fileKey(site, slot, ext);
      if (!(await putMedia(key, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream"))) throw new Error("The file couldn't be stored.");
      await updateMedia((d) => ({ doc: finish(d, site, slot, key, String(form.get("engine") ?? ""), now) }));
      return NextResponse.json({ ok: true });
    }

    // A bad body is not a failure to log: it falls through to a plain 400 below.
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const site = cleanSlug(b?.site);
    const slot = cleanSlug(b?.slot);
    const ext = String(b?.ext ?? "");
    switch (b?.op) {
      case "plan": {
        const { doc } = await updateMedia((d) => ({ doc: planSite(d, site, b.media, now) }));
        return NextResponse.json({ ok: true, slots: doc.sites.find((s) => s.slug === site)?.slots });
      }
      case "status": {
        const { sites } = await readMedia();
        return NextResponse.json({ sites: site ? sites.filter((s) => s.slug === site) : sites });
      }
      case "claim": {
        const can = (Array.isArray(b.can) ? b.can : []).filter((k): k is SlotKind => k === "image" || k === "video");
        // A quiet poll writes nothing.
        if (!claimNext(await readMedia(), can, now).job) return NextResponse.json({ job: null });
        const { job } = await updateMedia((d) => claimNext(d, can, now));
        return NextResponse.json({ job });
      }
      case "sign": {
        if (!EXT.has(ext)) return NextResponse.json({ error: "Unknown file type." }, { status: 400 });
        if (!findSlot(await readMedia(), site, slot)) throw new MediaError("That slot is no longer planned.");
        const key = fileKey(site, slot, ext);
        const url = await uploadLink(key);
        return NextResponse.json(url ? { url, key } : { local: true });
      }
      case "done":
        if (!EXT.has(ext)) return NextResponse.json({ error: "Unknown file type." }, { status: 400 });
        await updateMedia((d) => ({ doc: finish(d, site, slot, fileKey(site, slot, ext), String(b.engine ?? ""), now) }));
        return NextResponse.json({ ok: true });
      case "fail":
        await updateMedia((d) => ({ doc: fail(d, site, slot, String(b.error ?? "It didn't draw."), now) }));
        return NextResponse.json({ ok: true });
      case "release":
        await updateMedia((d) => ({ doc: release(d, site, slot, now) }));
        return NextResponse.json({ ok: true });
      case "redraw":
        await updateMedia((d) => ({ doc: redraw(d, site, slot, now) }));
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ error: "Unknown op." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof MediaError) return NextResponse.json({ error: e.message }, { status: 400 });
    await reportServer(e, "site-media/runner");
    return NextResponse.json({ error: e instanceof Error ? e.message : "The media queue failed." }, { status: 500 });
  }
}
