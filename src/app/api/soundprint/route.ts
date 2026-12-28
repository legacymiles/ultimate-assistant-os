import { NextResponse } from "next/server";
import { failure, requireOwner } from "@/lib/soundprint/server/access";
import {
  StoreError,
  createRecord,
  deleteRecord,
  duplicateRecord,
  getRecord,
  listSummaries,
  parentsFor,
  putWorking,
  renameRecord,
  restoreRecordVersion,
  saveRecordVersion,
  validId,
} from "@/lib/soundprint/server/store";

export const runtime = "nodejs";

// GET    /api/soundprint            → { items: SoundprintSummary[] }   this account's library
// GET    /api/soundprint?id=sp_…    → { record }                       one Soundprint, whole
// POST   /api/soundprint            { action, … }                      see below
// DELETE /api/soundprint?id=sp_…    → { ok: true }
//
// Every read and write is scoped to the signed-in owner (server/access.ts).

export async function GET(req: Request) {
  try {
    const owner = await requireOwner();
    const id = new URL(req.url).searchParams.get("id");
    if (id) {
      const record = await getRecord(owner, id);
      if (!record) throw new StoreError(404, "That Soundprint isn't in your library.");
      return NextResponse.json({ record });
    }
    return NextResponse.json({ items: await listSummaries(owner) });
  } catch (err) {
    return failure(err, "list");
  }
}

export async function POST(req: Request) {
  try {
    const owner = await requireOwner();
    // A body that is not JSON is answered with a plain 400 just below, not ignored.
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new StoreError(400, "That request was empty.");
    const id = body.id;
    const needId = () => {
      if (!validId(id)) throw new StoreError(400, "Which Soundprint? The id is missing.");
      return id;
    };

    switch (body.action) {
      // A new, empty draft — the workspace's "New Soundprint".
      case "create":
        return NextResponse.json({ record: await createRecord(owner) });
      // The working copy: sources, chat and the spec being edited. Never a saved version.
      case "put":
        return NextResponse.json({
          record: await putWorking(owner, needId(), {
            sources: body.sources as unknown[] | undefined,
            spec: body.spec,
            chat: body.chat as unknown[] | undefined,
          }),
        });
      // Create Soundprint / Save new version — the only way a version is written.
      case "save":
        return NextResponse.json({ record: await saveRecordVersion(owner, needId(), String(body.note ?? "")) });
      case "restore":
        return NextResponse.json({ record: await restoreRecordVersion(owner, needId(), Number(body.version)) });
      case "rename":
        return NextResponse.json({ record: await renameRecord(owner, needId(), String(body.name ?? "")) });
      case "duplicate":
        return NextResponse.json({ record: await duplicateRecord(owner, needId()) });
      // Combine saved Soundprints into a new draft that starts from snapshots of them.
      case "combine": {
        const ids = (Array.isArray(body.ids) ? body.ids : []).filter(validId);
        if (ids.length < 2) throw new StoreError(400, "Pick two or more saved Soundprints to combine.");
        return NextResponse.json({ record: await createRecord(owner, await parentsFor(owner, ids)) });
      }
      default:
        throw new StoreError(400, "Soundprint doesn't know that action.");
    }
  } catch (err) {
    return failure(err, "write");
  }
}

export async function DELETE(req: Request) {
  try {
    const owner = await requireOwner();
    const id = new URL(req.url).searchParams.get("id");
    if (!validId(id)) throw new StoreError(400, "Which Soundprint? The id is missing.");
    await deleteRecord(owner, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return failure(err, "delete");
  }
}
