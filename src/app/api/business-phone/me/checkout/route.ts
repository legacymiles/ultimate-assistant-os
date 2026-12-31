import { toE164 } from "@/lib/business-phone/phone";
import { body, HttpError, requireTenant, route } from "@/lib/business-phone/server/access";
import { startCheckout } from "@/lib/business-phone/server/billing";

export const dynamic = "force-dynamic";

export const POST = route("billing", async (req: Request) => {
  const s = await requireTenant("owner"), b = await body(req), e164 = toE164(String(b.number ?? ""));
  if (!e164) throw new HttpError(400, "Choose a phone number first.");
  return startCheckout(s, String(b.plan ?? ""), e164, b.type === "toll_free" ? "toll_free" : "local");
});
