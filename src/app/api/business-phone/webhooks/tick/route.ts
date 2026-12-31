import { createHash, timingSafeEqual } from "node:crypto";
import { route } from "@/lib/business-phone/server/access";
import { tick } from "@/lib/business-phone/server/provision";

export const dynamic = "force-dynamic";

const hash = (s: string) => createHash("sha256").update(s).digest();

/** Called every few minutes by a scheduler. Carries on with number orders that stalled. */
export const POST = route("numbers", async (req: Request) => {
  const secret = process.env.BUSINESS_PHONE_TICK_SECRET?.trim();
  if (!secret) return Response.json({ error: "BUSINESS_PHONE_TICK_SECRET is not set." }, { status: 503 });
  if (!timingSafeEqual(hash(req.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`))) return Response.json({ error: "Not allowed." }, { status: 401 });
  return tick();
});
