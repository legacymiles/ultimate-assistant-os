import { errorResponse, HttpError, readJson, requireOwner, str } from "@/lib/image-studio/styleprint/server/access";
import { getStyleprint, getStyleprints, listReports, putStyleprint, setReportStatus } from "@/lib/image-studio/styleprint/server/store";
import * as v from "@/lib/image-studio/styleprint/server/validate";

export const runtime = "nodejs";

// The studio owner's moderation queue. requireOwner() guards both methods, and
// /api/image-studio/styleprint/moderation is owner-only in the middleware as
// well — two gates, because this one decides whether other people's work stays
// visible.

// GET /api/image-studio/styleprint/moderation?status=open
// The reports, with the style each one is about.
export async function GET(req: Request) {
  try {
    await requireOwner();
    const raw = new URL(req.url).searchParams.get("status");
    const status = raw === "kept" || raw === "removed" ? raw : raw === "all" ? undefined : "open";
    const reports = await listReports(status);
    const styles = await getStyleprints(reports.map((r) => r.styleprintId));
    return Response.json({ reports, styles });
  } catch (err) {
    return errorResponse(err);
  }
}

// POST /api/image-studio/styleprint/moderation
// Body: { reportId, decision: "keep" | "remove" }
//
// "remove" takes the style off Explore and out of everyone else's view; its
// creator still sees it in their own library, marked as taken down. The style
// is never deleted here: destroying someone's work is theirs to do, not the
// moderator's.
export async function POST(req: Request) {
  try {
    await requireOwner();
    const body = await readJson(req);
    const reportId = v.id(body.reportId, "report id");
    const decision = str(body.decision, 10);
    if (decision !== "keep" && decision !== "remove") throw new HttpError(400, "Decide keep or remove.");
    const report = await setReportStatus(reportId, decision === "remove" ? "removed" : "kept");
    if (!report) throw new HttpError(404, "That report isn't here.");
    const style = await getStyleprint(report.styleprintId);
    if (style && decision === "remove" && !style.removed) {
      await putStyleprint({ ...style, removed: true, featured: false, staffPick: false, updatedAt: new Date().toISOString() });
    }
    if (style && decision === "keep" && style.removed) {
      await putStyleprint({ ...style, removed: false, updatedAt: new Date().toISOString() });
    }
    return Response.json({ report, styleId: report.styleprintId });
  } catch (err) {
    return errorResponse(err);
  }
}
