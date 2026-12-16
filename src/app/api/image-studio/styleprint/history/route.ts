import { errorResponse, requireUser } from "@/lib/image-studio/styleprint/server/access";
import { listGenerations } from "@/lib/image-studio/styleprint/server/store";

export const runtime = "nodejs";

// GET /api/image-studio/styleprint/history
// Every image this account has generated, newest first, each carrying the
// exact prompt, style, version, model and settings it was made with — which is
// what makes "run it again" honest rather than approximate. Re-running posts
// the same body back to /generate.
//
// One account's history is its own: the row filter and row-level security both
// say so.
export async function GET() {
  try {
    const who = await requireUser("see your history");
    return Response.json({ generations: await listGenerations(who.id) });
  } catch (err) {
    return errorResponse(err);
  }
}
