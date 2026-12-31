import { areaCode } from "@/lib/business-phone/phone";
import { HttpError, route } from "@/lib/business-phone/server/access";
import { searchNumbers, type AvailableNumber } from "@/lib/business-phone/server/telnyx";

export const dynamic = "force-dynamic";

/** Anyone can search, so the same search within a minute costs one provider call. */
const recent = new Map<string, { at: number; list: Promise<AvailableNumber[]> }>();

export const GET = route("numbers", async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const type = q.get("type") === "toll_free" ? ("toll_free" as const) : ("local" as const);
  const typed = q.get("area")?.trim() ?? "", area = typed ? areaCode(typed) : null;
  if (typed && !area) throw new HttpError(400, "Enter a three-digit area code.");
  const city = (q.get("city") ?? "").replace(/[^\p{L} .'-]/gu, "").trim().slice(0, 40), state = (q.get("state") ?? "").toUpperCase();
  if (state && !/^[A-Z]{2}$/.test(state)) throw new HttpError(400, "Use the two-letter state code.");
  const o = { type, ...(area ? { areaCode: area } : {}), ...(city ? { city } : {}), ...(state ? { state } : {}) };
  const key = JSON.stringify(o), had = recent.get(key);
  let list = had && Date.now() - had.at < 60_000 ? had.list : null;
  if (!list) {
    if (recent.size > 500) recent.clear();
    list = searchNumbers(o);
    recent.set(key, { at: Date.now(), list });
    list.catch(() => recent.delete(key));
  }
  // What the number costs us is not the visitor's business.
  return { numbers: (await list).map(({ e164, type: t, place, sms, voice }) => ({ e164, type: t, place, sms, voice })) };
});
