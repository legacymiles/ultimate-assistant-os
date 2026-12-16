import { errorResponse, requireUser } from "@/lib/image-studio/styleprint/server/access";
import { listGenerations, readOrFallback } from "@/lib/image-studio/styleprint/server/store";
import type { Generation } from "@/lib/image-studio/styleprint/types";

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
    const out = await readOrFallback(() => listGenerations(who.id), [] as Generation[]);
    return Response.json({ notice: out.notice, generations: out.value });
  } catch (err) {
    return errorResponse(err);
  }
}
