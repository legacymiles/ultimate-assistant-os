import { NextResponse } from "next/server";
import { builderAccount } from "@/lib/three-d-assets/server/auth";
import { AssetError, CONTENT_TYPE, endBatch, FILE_KEY, nextJob, reportBuild } from "@/lib/three-d-assets/engine";
import { getFile, readLibrary, readPc, updateLibrary, withUrls, writePc } from "@/lib/three-d-assets/server/store";
import { pcOnline } from "@/lib/three-d-assets/view";
import { reportServer } from "@/lib/site-errors/store";

// ---------------------------------------------------------------------------
// The PC's builder (tools/3d-builds/worker.mjs) asks here what to build and
// says how it is going. The hub never calls the PC: a Worker cannot reach it.
// Authorization: Bearer <JARVIS_MCP_TOKEN>, exempt from the session check in
// middleware by exact path, checked here.
//
//   POST { op: "next", by, signedIn }               -> { job: { kind:"build", asset } | { kind:"batch", theme } | null }
//   POST { op: "beat", by, signedIn, slug?, note? } -> still here, and what it is doing
//   POST { op: "report", slug, state, step, note, signin? }   state "done" finishes the machine
//   POST { op: "batch-done", error? }
//   GET  ?key=<slug>/<kind>.<ext>                   -> one file, on a host with no Storage to sign a link from
// ---------------------------------------------------------------------------

export const runtime = "nodejs";

export async function GET(req: Request) {
  const ctx = builderAccount(req);
  if (!ctx.available) return NextResponse.json({ error: ctx.reason }, { status: ctx.status });
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!FILE_KEY.test(key)) return NextResponse.json({ error: "Bad key." }, { status: 400 });
  const bytes = await getFile(ctx.userId, key);
  if (!bytes) return NextResponse.json({ error: "That file isn't here." }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": CONTENT_TYPE[key.split(".").pop() ?? ""] ?? "application/octet-stream" } });
}

export async function POST(req: Request) {
  const ctx = builderAccount(req);
  if (!ctx.available) return NextResponse.json({ error: ctx.reason }, { status: ctx.status });
  const uid = ctx.userId;
  // A bad body is not a failure to log: it falls through to a plain 400 below.
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const op = String(body?.op ?? "");
  try {
    if (op === "next" || op === "beat") {
      const by = String(body?.by ?? "").slice(0, 80);
      const before = await readPc(uid);
      // Two builders on one library would do every job twice: the second waits until the first goes quiet.
      if (before && before.by !== by && pcOnline(before)) return NextResponse.json({ job: null, reason: "Another builder is already working on this library." });
      const signedIn = Boolean(body?.signedIn);
      await writePc(uid, {
        by, signedIn, at: new Date().toISOString(),
        slug: body?.slug ? String(body.slug).slice(0, 64) : undefined,
        note: body?.note ? String(body.note).slice(0, 300) : undefined,
      });
      if (op === "beat") return NextResponse.json({ ok: true });
      const lib = await readLibrary(uid);
      const job = nextJob(lib, { signedIn });
      if (job?.kind !== "build") return NextResponse.json({ job });
      const [asset] = await withUrls(uid, { v: 1, assets: lib.assets.filter((a) => a.slug === job.slug) });
      return NextResponse.json({ job: { kind: "build", asset } });
    }
    if (op === "report") {
      await updateLibrary(uid, (l) => reportBuild(l, String(body?.slug ?? ""), body ?? {}));
      // A stopped build is a failure the owner must be able to find in the error log too.
      if (body?.state === "failed") await reportServer(new Error(String(body?.note ?? "stopped").slice(0, 400)), `3d-assets/build/${String(body?.step ?? "")}`);
      return NextResponse.json({ ok: true });
    }
    if (op === "batch-done") {
      const error = String(body?.error ?? "");
      await updateLibrary(uid, (l) => endBatch(l, error));
      if (error) await reportServer(new Error(error.slice(0, 400)), "3d-assets/build/batch");
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown op." }, { status: 400 });
  } catch (e) {
    if (e instanceof AssetError) return NextResponse.json({ error: e.message }, { status: 400 });
    await reportServer(e, `3d-assets/worker/${op}`);
    return NextResponse.json({ error: e instanceof Error ? e.message : "The library didn't answer." }, { status: 500 });
  }
}
