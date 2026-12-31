import { HttpError, requireLive, requireTenant, route } from "@/lib/business-phone/server/access";
import { speak } from "@/lib/business-phone/server/telnyx";

export const dynamic = "force-dynamic";

/** Hear a voice say a line before choosing it. */
export const GET = route("receptionist", async (req: Request) => {
  const s = await requireTenant(), q = new URL(req.url).searchParams, voice = q.get("voice") ?? "", text = (q.get("text") ?? "").trim().slice(0, 300);
  if (!requireLive(s).ai) throw new HttpError(402, "The AI receptionist is on the AI Receptionist plan.", "needs_ai_plan");
  if (!/^Telnyx\.[\w.:-]{2,110}$/.test(voice)) throw new HttpError(400, "Choose a voice.");
  if (!text) throw new HttpError(400, "Write a greeting to hear it.");
  return new Response(await speak(voice, text), { headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600" } });
});
