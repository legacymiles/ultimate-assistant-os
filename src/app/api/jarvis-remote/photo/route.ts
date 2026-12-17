import { RemoteError } from "@/lib/jarvis-remote/engine";
import { requireMember, requirePerson } from "@/lib/jarvis-remote/server/auth";
import { fail } from "@/lib/jarvis-remote/server/reply";
import { photoFor } from "@/lib/jarvis-remote/server/service";

// One device's picture, for someone allowed to see that device.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const p = await requirePerson();
    const { home, me } = await requireMember(p);
    const url = await photoFor(home.id, me, new URL(req.url).searchParams.get("d") ?? "");
    const m = url && /^data:(image\/\w+);base64,(.+)$/.exec(url);
    if (!m) throw new RemoteError("No picture yet.", 404);
    return new Response(new Uint8Array(Buffer.from(m[2], "base64")), {
      headers: { "Content-Type": m[1], "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return fail(e);
  }
}
