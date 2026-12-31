import { route } from "@/lib/business-phone/server/access";
import { telnyxSigned, verifyTelnyx } from "@/lib/business-phone/server/telnyx";
import { handleTelnyx, receive } from "@/lib/business-phone/server/webhooks";

export const dynamic = "force-dynamic";

export const POST = route("webhooks", async (req: Request) => {
  if (!telnyxSigned()) return Response.json({ error: "TELNYX_PUBLIC_KEY is not set." }, { status: 503 });
  const raw = await req.text();
  if (!(await verifyTelnyx(raw, req.headers))) return Response.json({ error: "Bad signature." }, { status: 401 });
  const ev = (JSON.parse(raw) as { data?: { id?: string; event_type?: string; payload?: Record<string, unknown> } }).data;
  if (!ev?.id || !ev.event_type) return Response.json({ ignored: true });
  const e = { id: ev.id, event_type: ev.event_type, payload: ev.payload ?? {} };
  return receive("telnyx", e.id, e.event_type, () => handleTelnyx(e));
});
