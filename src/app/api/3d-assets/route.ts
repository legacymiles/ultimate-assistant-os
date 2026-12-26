import { NextResponse } from "next/server";
import { acceptAsset, addUpload, AssetError, CONTENT_TYPE, fileKey, markUsedIn, parseImageDataUrl, passAsset, slugFor, unpassAsset, type Library } from "@/lib/three-d-assets/engine";
import { putFile, readLibrary, updateLibrary, withUrls } from "@/lib/three-d-assets/server/store";
import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { addRequests, MAX_IMAGE_CHARS } from "@/lib/new-jarvis/requests";
import { updateRequests } from "@/lib/new-jarvis/server/requestsStore";
import { reportServer } from "@/lib/site-errors/store";

// ---------------------------------------------------------------------------
// 3D Assets, for the browser (signed in).
//
//   GET                                   -> { assets } newest first, each with file URLs
//   POST { op: "accept" | "pass" | "unpass", slug }
//   POST { op: "used", slug, where }      -> records a site or game that uses it
//   POST { op: "upload", title, image, noQueue? }  -> the owner's photo becomes an accepted asset on the table at
//                                            once, and its build is filed for the PC (views → parts → CAD → 3js)
//   POST { op: "batch", theme? }          -> files "make the next three" in In Queue app:3d-assets,
//                                            which a Claude Code session on the PC works with the
//                                            3d-builds skill (the Worker cannot reach the PC)
// ---------------------------------------------------------------------------

export const runtime = "nodejs";

export async function GET() {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in to see your 3D assets." }, { status: 401 });
  try {
    const lib = await readLibrary(uid);
    return NextResponse.json({ assets: await withUrls(uid, lib) });
  } catch (e) {
    await reportServer(e, "3d-assets/list");
    return NextResponse.json({ error: "The library couldn't be read. Try again in a moment." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  // A bad body is not a failure to log: it falls through to a plain 400 below.
  const body = (await req.json().catch(() => null)) as { op?: string; slug?: string; where?: string; theme?: string; title?: string; image?: string; noQueue?: boolean } | null;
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
      // noQueue: the photo came through the chat, which has already filed the PC job.
      if (!body?.noQueue) await updateRequests(uid, (d) =>
        addRequests(d, {
          folder: "app:3d-assets",
          text: `Build the 3D asset "${title}" (slug ${slug}) from the owner's photo with the 3d-builds skill. Save the attached photo, then: node tools/3d-builds/forge.mjs add "${title}" --image <photo> --slug ${slug}; forge views ${slug}; parts list; CAD; Three.js; forge publish ${slug}.`,
          images: [String(body?.image)].filter((i) => i.length <= MAX_IMAGE_CHARS),
        }).doc,
      );
      return NextResponse.json({ slug, assets: await withUrls(uid, lib) });
    }
    if (op === "batch") {
      const theme = String(body?.theme ?? "").trim().slice(0, 80);
      const text = `Make the next batch of 3 new 3D assets with the 3d-builds skill${theme ? ` (first one themed: ${theme})` : ""}: node tools/3d-builds/forge.mjs batch${theme ? ` "${theme}"` : ""} --n 3, then publish the concepts here for the owner to accept.`;
      let queued = 0;
      await updateRequests(uid, (d) => {
        const r = addRequests(d, { folder: "app:3d-assets", text });
        queued = r.added.length;
        return r.doc;
      });
      return NextResponse.json({ ok: true, queued });
    }
    let fn: ((l: Library) => Library) | null = null;
    if (op === "accept") fn = (l) => acceptAsset(l, slug);
    else if (op === "pass") fn = (l) => passAsset(l, slug);
    else if (op === "unpass") fn = (l) => unpassAsset(l, slug);
    else if (op === "used") fn = (l) => markUsedIn(l, slug, String(body?.where ?? ""));
    if (!fn) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    const lib = await updateLibrary(uid, fn);
    return NextResponse.json({ assets: await withUrls(uid, lib) });
  } catch (e) {
    if (e instanceof AssetError) return NextResponse.json({ error: e.message }, { status: 400 });
    await reportServer(e, `3d-assets/${op || "post"}`);
    return NextResponse.json({ error: "That didn't save. Try again." }, { status: 500 });
  }
}
