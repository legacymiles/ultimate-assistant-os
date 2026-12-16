import { canSee, errorResponse, HttpError, newId, readJson, requireUser, str } from "@/lib/image-studio/styleprint/server/access";
import { addReport, getStyleprint } from "@/lib/image-studio/styleprint/server/store";
import * as v from "@/lib/image-studio/styleprint/server/validate";
import { REPORT_REASONS, type Report } from "@/lib/image-studio/styleprint/types";

export const runtime = "nodejs";

// POST /api/image-studio/styleprint/report
// Body: { id, reason, note? }
// Reports a published style to the studio owner. Anyone signed in may report;
// the queue itself is the owner's (/moderation).
export async function POST(req: Request) {
  try {
    const who = await requireUser("report a style");
    const body = await readJson(req);
    const id = v.id(body.id, "style id");
    const style = await getStyleprint(id);
    if (!style || !canSee(style, who)) throw new HttpError(404, "That style isn't here.");
    const raw = str(body.reason, 60);
    const reason = REPORT_REASONS.find((r) => r === raw) ?? "Something else";
    const report: Report = {
      id: newId("rp"),
      styleprintId: id,
      styleprintName: style.name,
      reporterId: who.id,
      reason,
      note: str(body.note, 600),
      status: "open",
      createdAt: new Date().toISOString(),
    };
    await addReport(report);
    return Response.json({ ok: true, report });
  } catch (err) {
    return errorResponse(err);
  }
}
