// POST /api/dtf/me/create/check — the spelling check after a draw.
//
// Body: { image: data URL (the art on mid-grey, ≤ 3 MB), expected: string[] (empty = no words were asked for) }
// Reply: { ran: true, ok, missing, nearMisses, read } or { ran: false, why }
//
// "ran: false" is said on the page as "the spelling check didn't run" — never
// read as a pass.
import { errorResponse, HttpError, requireUser } from "@/lib/dtf/server/access";
import { readArtworkWords } from "@/lib/dtf/server/create";
import { bumpAiUsage } from "@/lib/dtf/server/store";
import { checkSpelling } from "@/lib/dtf/create/spelling";

export const dynamic = "force-dynamic";
export const maxDuration = 100;

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    // A body that is not JSON is answered with a plain 400 below, not swallowed.
    const body = (await req.json().catch(() => null)) as { image?: unknown; expected?: unknown } | null;
    const image = typeof body?.image === "string" ? body.image : "";
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(image) || image.length > 4_200_000) throw new HttpError(400, "Send the artwork as a PNG or JPG under 3 MB.");
    const expected = Array.isArray(body?.expected) ? body.expected.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 120)).slice(0, 8) : [];
    if (!user.owner) {
      const used = await bumpAiUsage(user.id, new Date().toISOString().slice(0, 10));
      if (used > 80) return Response.json({ ran: false, why: "Today's AI turns are used up, so the spelling wasn't checked." });
    }
    const words = await readArtworkWords(image);
    if (!words) return Response.json({ ran: false, why: "The spelling reader isn't answering right now, so the words weren't checked — read them yourself before printing." });
    return Response.json({ ran: true, ...checkSpelling(expected, words) });
  } catch (err) {
    return errorResponse(err);
  }
}
