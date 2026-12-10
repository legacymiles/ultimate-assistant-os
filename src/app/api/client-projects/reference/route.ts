import { readReference } from "@/lib/client-projects/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ---------------------------------------------------------------------------
// /api/client-projects/reference?project=crp_…&ref=ref_… — one reference's bytes.
//
// Owner-only, like the rest of this folder: the pictures and clips a client
// handed over are the owner's working material, never part of the client's own
// view (portalView is a whitelist and does not copy `references`).
//
// Streamed from the private bucket through here rather than handed out as a
// signed Storage URL, so a link that leaks is a link that still needs the
// owner's session.
// ---------------------------------------------------------------------------

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const project = q.get("project") ?? "";
  const ref = q.get("ref") ?? "";
  if (!project || !ref) return new Response("Which reference?", { status: 400 });

  const found = await readReference(project, ref);
  if (!found) return new Response("That reference is no longer here.", { status: 404 });

  const { reference, bytes } = found;
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": reference.mime || (reference.kind === "video" ? "video/mp4" : "image/png"),
      "Content-Length": String(bytes.length),
      "Content-Disposition": `inline; filename="${reference.name.replace(/[^\w.() -]/g, "_")}"`,
      // The owner's own material: cached in their browser, never by a proxy.
      "Cache-Control": "private, max-age=3600",
    },
  });
}
