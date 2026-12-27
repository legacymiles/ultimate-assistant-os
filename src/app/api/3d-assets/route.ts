import { NextResponse } from "next/server";
import { acceptAsset, addUpload, askBatch, AssetError, CONTENT_TYPE, describeAsset, fileKey, markUsedIn, parseImageDataUrl, passAsset, slugFor, startBuild, unpassAsset, type Library } from "@/lib/three-d-assets/engine";
import { putFile, readLibrary, readPc, updateLibrary, withUrls } from "@/lib/three-d-assets/server/store";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { reportServer } from "@/lib/site-errors/store";

// ---------------------------------------------------------------------------
// 3D Assets, for the browser (signed in).
//
//   GET                                   -> { assets, pc, batch } newest first, each with file URLs
//   POST { op: "accept" | "pass" | "unpass", slug }   accept = Build it: the build starts on the PC
//   POST { op: "build", slug }            -> start, or try again, whatever is left (the film included)
//   POST { op: "used", slug, where }      -> records a site or game that uses it
//   POST { op: "upload", title, image }   -> the owner's photo is on the table at once and its build starts
//   POST { op: "describe", text }         -> a machine in words: the PC draws it, then it waits for Build it
//   POST { op: "batch", theme? }          -> three new concepts
//
// Nothing here is filed in In Queue: the PC's builder (tools/3d-builds/worker.mjs)
// reads its jobs from the library itself, through /api/3d-assets/worker.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";

const view = async (uid: string, lib: Library) => {
  const [assets, pc] = await Promise.all([withUrls(uid, lib), readPc(uid)]);
  return { assets, batch: lib.batch ?? null, pc: pc ? { at: pc.at, signedIn: pc.signedIn, slug: pc.slug, note: pc.note } : null };
};

export async function GET() {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in to see your 3D assets." }, { status: 401 });
  try {
    return NextResponse.json(await view(uid, await readLibrary(uid)));
  } catch (e) {
    await reportServer(e, "3d-assets/list");
    return NextResponse.json({ error: "The library couldn't be read. Try again in a moment." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  // A bad body is not a failure to log: it falls through to a plain 400 below.
  const body = (await req.json().catch(() => null)) as { op?: string; slug?: string; where?: string; theme?: string; title?: string; image?: string; text?: string } | null;
  const op = body?.op ?? "";
  const slug = String(body?.slug ?? "");
  try {
    if (op === "upload") {
      const pic = parseImageDataUrl(body?.image);
      if (!pic) return NextResponse.json({ error: "That needs a photo (PNG, JPG or WebP, up to 8 MB)." }, { status: 400 });
      const title = String(body?.title ?? "").trim().slice(0, 120) || "My upload";
      const slug = slugFor(await readLibrary(uid), title);
      const key = fileKey(slug, "concept", pic.ext);
      if (!(await putFile(uid, key, pic.bytes, CONTENT_TYPE[pic.ext]))) {
        return NextResponse.json({ error: "The photo couldn't be stored on this host. Try again, or send it in the chat." }, { status: 500 });
      }
      const lib = await updateLibrary(uid, (l) => addUpload(l, title, key).lib);
      return NextResponse.json({ slug, ...(await view(uid, lib)) });
    }
    if (op === "describe") {
      let made = "";
      const lib = await updateLibrary(uid, (l) => {
        const r = describeAsset(l, String(body?.text ?? ""));
        made = r.slug;
        return r.lib;
      });
      return NextResponse.json({ slug: made, ...(await view(uid, lib)) });
    }
    let fn: ((l: Library) => Library) | null = null;
    if (op === "accept") fn = (l) => acceptAsset(l, slug);
    else if (op === "pass") fn = (l) => passAsset(l, slug);
    else if (op === "unpass") fn = (l) => unpassAsset(l, slug);
    else if (op === "build") fn = (l) => startBuild(l, slug);
    else if (op === "batch") fn = (l) => askBatch(l, String(body?.theme ?? ""));
    else if (op === "used") fn = (l) => markUsedIn(l, slug, String(body?.where ?? ""));
    if (!fn) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    const lib = await updateLibrary(uid, fn);
    return NextResponse.json(await view(uid, lib));
  } catch (e) {
    if (e instanceof AssetError) return NextResponse.json({ error: e.message }, { status: 400 });
    await reportServer(e, `3d-assets/${op || "post"}`);
    return NextResponse.json({ error: "That didn't save. Try again." }, { status: 500 });
  }
}
