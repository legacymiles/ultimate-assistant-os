import { NextResponse } from "next/server";
import { ensureBucket, putBlob } from "@/lib/server/blobStore";
import { libraryDir, libraryUid, savedSongBytes, takeBytes, BUCKET, SAVED_FILE_RE } from "@/lib/music-creator/library";
import { masterAudio } from "@/lib/music-creator/master";

// POST /api/music-creator/master
// Body: { saved?: string, fileId?: string, targetLufs?: number }
//
// Masters a finished take into the account's library and answers with the new
// file name. Two inputs are accepted because a take may or may not have been
// archived yet:
//   saved   a file already in the library (the normal case after a mix)
//   fileId  a take still on the GPU (fetched through the same archive path)
//
// The master is `<name>-master.mp3`, stored next to the original. It is a new
// file, never an overwrite: the unmastered mix stays playable.

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const uid = await libraryUid();
  if (!uid) return NextResponse.json({ error: "Sign in to master and save a song." }, { status: 401 });

  const saved = typeof body.saved === "string" ? body.saved : "";
  const fileId = typeof body.fileId === "string" ? body.fileId : "";
  if (!saved && !fileId) return NextResponse.json({ error: "Nothing to master." }, { status: 400 });

  try {
    let input: Buffer | null = null;
    if (saved) {
      if (!SAVED_FILE_RE.test(saved)) return NextResponse.json({ error: "Bad file name." }, { status: 400 });
      input = await savedSongBytes(uid, saved);
      if (!input) return NextResponse.json({ error: "That song is not in the library." }, { status: 404 });
    } else {
      // The take has not been archived yet: fetch the bytes straight off the
      // GPU and master without creating an intermediate library copy.
      input = await takeBytes(fileId);
    }

    const mastered = await masterAudio(input, { targetLufs: Number(body.targetLufs) || undefined });
    if (!mastered) {
      return NextResponse.json(
        { error: "ffmpeg is not available on this deployment, so the mix was left unmastered." },
        { status: 503 },
      );
    }

    const base = (saved || `take-${Date.now().toString(36)}`).replace(/\.[a-z0-9]+$/i, "").replace(/[^A-Za-z0-9_-]/g, "-");
    const name = `${base}-master.mp3`.slice(0, 90);
    if (!SAVED_FILE_RE.test(name)) return NextResponse.json({ error: "Bad master file name." }, { status: 400 });

    await ensureBucket(BUCKET);
    const ok = await putBlob(BUCKET, `${uid}/${name}`, libraryDir(), mastered.bytes, "audio/mpeg");
    if (!ok) return NextResponse.json({ error: "The master could not be written to the library." }, { status: 500 });

    return NextResponse.json({ saved: name, lufs: -14, bytes: mastered.bytes.length });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
