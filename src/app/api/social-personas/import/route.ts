// Moving posts and drafts out of the board blob and into their own tables.
//
// Owner's sign-in, enforced by the hub middleware like every other route in
// this folder (the publish tick is the one deliberate exception, and it
// authenticates with its own key).

import { fail, tooMany, viewerUid, withinRate } from "@/lib/social-personas/server/http";
import { lastImport, runImport } from "@/lib/social-personas/server/importBlob";
import { isTablesConfigured, rowCounts } from "@/lib/social-personas/server/tables";

export const runtime = "nodejs";

// GET → has it run, and what is actually in the tables now.
export async function GET() {
  const uid = await viewerUid();
  return Response.json({
    configured: isTablesConfigured(),
    last: await lastImport(uid),
    counts: isTablesConfigured() ? await rowCounts(uid) : {},
  });
}

// POST → run it. Safe to call twice; the second call changes nothing.
export async function POST() {
  const uid = await viewerUid();
  // A re-run is harmless but not free, and the button is one press away from a
  // double-click. One a minute is plenty for a job nobody runs twice on purpose.
  if (!withinRate(`personas-import:${uid}`, 3, 60_000)) return tooMany("import runs");
  const report = await runImport(uid);
  return report.ok ? Response.json(report) : fail(503, report.note, { report });
}
