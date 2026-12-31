import { getBlob } from "@/lib/server/blobStore";
import { HttpError, requireTenant, route } from "@/lib/business-phone/server/access";
import { BLOBS, BUCKET } from "@/lib/business-phone/server/webhooks";
import type { Call } from "@/lib/business-phone/types";

export const dynamic = "force-dynamic";

export const GET = route("calls", async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const s = await requireTenant();
  const c = await s.db.one<Call>("bp_calls", { id: (await params).id });
  if (!c?.recording_key) throw new HttpError(404, "There is no recording for this call.");
  const audio = await getBlob(BUCKET, c.recording_key, BLOBS);
  if (!audio) throw new Error(`Recording ${c.recording_key} is missing from storage.`);
  return new Response(new Uint8Array(audio), { headers: { "content-type": "audio/mpeg", "content-length": String(audio.length), "cache-control": "private, no-store" } });
});
