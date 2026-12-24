import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { byImpact, markFiled } from "@/lib/site-errors/log";
import { filings } from "@/lib/site-errors/autofile";
import { readLog, writeLog } from "@/lib/site-errors/store";
import { addRequests } from "@/lib/new-jarvis/requests";
import { readRequests, updateRequests } from "@/lib/new-jarvis/server/requestsStore";

// ---------------------------------------------------------------------------
// Crashes that file themselves (owner, 2026-12-24).
//
// Run nightly by .github/workflows/errors-nightly.yml. It weighs the whole
// error log, takes only what is hurting someone right now (autofile.ts), and
// files one In Queue row per crash in that app's folder, with the stack and
// the deploy that brought it. Each entry files ONCE: it is stamped `filedAt`.
//
// Nothing here changes an app. It writes a task, which is still worked and
// shipped under whatever gate the agent or the session has.
//
// Needs two things, and says which is missing rather than failing quietly:
//   JARVIS_ERRORS_TOKEN  the same bearer token the error feed uses
//   JARVIS_OWNER_UID     whose In Queue to file into (the owner's user id)
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function tokenOk(header: string | null): boolean {
  const want = process.env.JARVIS_ERRORS_TOKEN ?? "";
  const got = (header ?? "").replace(/^Bearer\s+/i, "");
  if (!want || !got) return false;
  const a = Buffer.from(want);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const missing = [
    process.env.JARVIS_ERRORS_TOKEN ? "" : "JARVIS_ERRORS_TOKEN",
    process.env.JARVIS_OWNER_UID ? "" : "JARVIS_OWNER_UID (your user id, from Jarvis › Profile)",
  ].filter(Boolean);
  if (missing.length) {
    return NextResponse.json(
      { error: `Crashes can't file themselves yet. Add ${missing.join(" and ")} on Cloudflare.`, filed: 0 },
      { status: 503 },
    );
  }
  if (!tokenOk(req.headers.get("authorization"))) {
    return NextResponse.json({ error: "That token doesn't match.", filed: 0 }, { status: 401 });
  }

  const uid = process.env.JARVIS_OWNER_UID!;
  const origin = new URL(req.url).origin;
  const now = new Date();
  const log = await readLog();
  const due = filings(byImpact(log, now, process.env.NEXT_PUBLIC_RELEASE), origin);
  if (due.length === 0) return NextResponse.json({ filed: 0, considered: log.entries.length });

  const filed: string[] = [];
  const skipped: string[] = [];
  for (const f of due) {
    try {
      // addRequests drops a row whose words already sit in that folder, so a
      // crash the owner is already working on is not filed a second time.
      const before = await readRequests(uid);
      const had = before.requests.length;
      const after = await updateRequests(uid, (doc) => addRequests(doc, { folder: f.folder, text: f.text }, now).doc);
      if (after.requests.length > had) filed.push(f.id);
      else skipped.push(f.id);
    } catch (err) {
      console.error("[site-errors] could not file", f.id, err);
      skipped.push(f.id);
    }
  }
  // A row already in the queue counts as filed: the work is where it belongs.
  if (filed.length || skipped.length) await writeLog(markFiled(log, [...filed, ...skipped], now));
  return NextResponse.json({ filed: filed.length, alreadyThere: skipped.length, apps: [...new Set(due.map((f) => f.slug))] });
}
