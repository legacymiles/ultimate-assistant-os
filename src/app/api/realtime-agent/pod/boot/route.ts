import { timingSafeEqual } from "node:crypto";
import { readSession } from "@/lib/realtime-agent/podState";
import { POD_BOOT_SCRIPT } from "@/lib/realtime-agent/podBoot.generated";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/realtime-agent/pod/boot?k=…  — the script a new RunPod agent pod runs.
//
// Session-exempt in the middleware (TOKEN_AUTH_PATHS): the caller is the pod,
// which has no login. It is let in only with the one-time key the hub put in
// that pod's environment when it started it (podState.bootKey, new on every
// start, cleared on stop). The script itself holds no secret: the relay login
// and links arrive in the pod's own environment.

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("k") ?? "";
  const session = await readSession();
  if (!key || !session.active || !session.bootKey || !same(key, session.bootKey)) {
    return new Response("Not this pod.", { status: 403 });
  }
  return new Response(POD_BOOT_SCRIPT, { headers: { "Content-Type": "text/x-shellscript; charset=utf-8", "Cache-Control": "no-store" } });
}
