import { route } from "@/lib/business-phone/server/access";
import { telnyxSigned, verifyTelnyx } from "@/lib/business-phone/server/telnyx";
import { handleTool } from "@/lib/business-phone/server/webhooks";

export const dynamic = "force-dynamic";

export const POST = route("receptionist", async (req: Request) => {
  if (!telnyxSigned()) return Response.json({ error: "TELNYX_PUBLIC_KEY is not set." }, { status: 503 });
  const raw = await req.text();
  if (!(await verifyTelnyx(raw, req.headers))) return Response.json({ error: "Bad signature." }, { status: 401 });
  return handleTool(JSON.parse(raw));
});
