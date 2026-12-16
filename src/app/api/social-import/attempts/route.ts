import { NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// The download log, for the owner's own screens — and the one place the BROWSER
// can write to it.
//
// The browser half matters: on Facebook and Instagram the page asks the PC
// directly (usePcVideo), which means the server never sees that attempt at all.
// Those are precisely the attempts worth knowing about, so the page posts the
// result here. A failure nobody records is the bug the owner has been
// reporting by hand for weeks.
// ---------------------------------------------------------------------------

import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";
import { summarise, successRate, type DownloadAttempt } from "@/lib/social-import/attempts";
import { PLATFORM_LABEL, type Platform } from "@/lib/social-import/platform";
import { readAttempts, record } from "@/lib/social-import/server/attemptStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const signIn = () => NextResponse.json({ error: "Sign in to see your download history." }, { status: 401 });

export async function GET() {
  const uid = await browserUid();
  if (!uid) return signIn();
  const doc = await readAttempts(uid);
  return NextResponse.json({ doc, groups: summarise(doc), rate: successRate(doc) });
}

const str = (v: unknown, max = 400): string => (typeof v === "string" ? v.slice(0, max) : "");

/** One attempt the BROWSER made — a PC download, which the server never sees. */
export async function POST(req: Request) {
  const uid = await browserUid();
  if (!uid) return signIn();

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Expected JSON." }, { status: 400 });
  }

  const url = str(body.url, 2000);
  if (!url) return NextResponse.json({ error: "No url." }, { status: 400 });
  const platform = str(body.platform, 40);

  const attempt: DownloadAttempt = {
    id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    url,
    // An unknown platform is recorded as "web" rather than refused: a log that
    // rejects what it does not recognise loses the attempts worth seeing.
    platform: platform in PLATFORM_LABEL ? (platform as Platform) : "web",
    app: str(body.app, 60) || "unknown",
    where: "pc",
    ok: body.ok === true,
    ms: typeof body.ms === "number" && Number.isFinite(body.ms) ? Math.max(0, Math.round(body.ms)) : 0,
    trail: Array.isArray(body.trail) ? body.trail.slice(0, 40).map((t) => str(t, 300)) : [],
  };
  if (typeof body.bytes === "number" && Number.isFinite(body.bytes)) attempt.bytes = Math.max(0, Math.round(body.bytes));
  if (!attempt.ok) attempt.error = str(body.error, 400) || "unknown";
  if (body.needsLogin === true) attempt.needsLogin = true;

  return NextResponse.json({ logged: await record(uid, attempt) });
}
