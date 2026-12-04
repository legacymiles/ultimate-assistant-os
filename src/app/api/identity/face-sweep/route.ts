import { NextResponse } from "next/server";
import { aiEndpoint, aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import { callerIsMember } from "@/lib/recall/lists/session";

// POST /api/identity/face-sweep
//
// "Is this one person in these pictures?" — the back catalogue's question.
//
// Camera Autopilot asks a much wider one of every new photo (who is in it,
// what it is, where it belongs) against a contact sheet of everybody. Looking
// through photos already filed for somebody just enrolled does not need any of
// that: the person is known, the pictures are already where they live, and the
// only thing wanted is a number per picture. One narrow question is cheaper,
// faster and easier to be sure about than re-running the whole triage.
//
// It returns a CONFIDENCE, never a decision. The caller sorts the answers with
// the owner's own two thresholds (lib/identity/settings), so the back catalogue
// and the camera roll can never disagree about how sure is sure.
//
// Owner only. With no key: `available: false` and no verdicts — a sweep that
// cannot run says so rather than quietly finding nobody.

export const runtime = "nodejs";
export const maxDuration = 120;

const DATA_URL = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+\/=]+$/;
/** Reference faces shown per run. The templates are capped at six anyway. */
const MAX_FACES = 6;
/** Pictures asked about in one call. Matches SWEEP_BATCH on the client. */
const MAX_PHOTOS = 6;

interface Shot {
  id: string;
  url: string;
}

function pick(list: unknown, max: number): Shot[] {
  return (Array.isArray(list) ? list : [])
    .filter((s): s is Shot => {
      const o = s as Shot | null;
      return Boolean(o && typeof o.id === "string" && o.id && typeof o.url === "string" && o.url.length < 2_000_000 && DATA_URL.test(o.url));
    })
    .slice(0, max);
}

function systemPrompt(name: string, faces: number, photos: number, identifiers: string[]): string {
  const who = name || "this person";
  return [
    `You are looking for ONE person in a private photo library.`,
    `The first ${faces} image${faces === 1 ? " is a" : "s are"} reference photo${faces === 1 ? "" : "s"} of ${who}. ` +
      `The ${photos} image${photos === 1 ? "" : "s"} after them ${photos === 1 ? "is a photo" : "are photos"} from the library, in order.`,
    identifiers.length
      ? `Features of ${who} that a photograph cannot change — compare on THESE, not on hair, clothing or expression: ${identifiers.join("; ")}.`
      : "",
    `For each library photo, give your confidence from 0 to 1 that ${who} appears in it — anywhere in the picture, not only as the subject.`,
    "Calibrate honestly, because a wrong name on a family photo is worse than a missed one:\n" +
      "  0.9-1.0  the same face, clearly visible, no real doubt\n" +
      "  0.7-0.89 very probably them — partly turned, small in frame, or lit badly\n" +
      "  0.4-0.69 could be them, could be someone who looks like them\n" +
      "  0.1-0.39 probably not\n" +
      "  0.0-0.09 definitely not them, or no person in the picture at all",
    "A relative of a similar age is the mistake to avoid. When the face is too small, too blurred " +
      "or turned too far to tell them from a sibling, that is 0.4-0.6, NOT 0.8.",
    "`why` is one short clause the owner reads beside the picture, ten words at most, no full stop: " +
      '"same face, front on", "too far away to tell", "no people in it".',
    `Respond ONLY with minified JSON: {"hits":[{"i":number,"confidence":number,"why":string}]} ` +
      `with exactly ${photos} entries, \`i\` being the library photo's 1-based position.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function POST(req: Request) {
  if (await callerIsMember()) return NextResponse.json({ error: "Not shared." }, { status: 403 });

  let body: { name?: unknown; faces?: unknown; photos?: unknown; identifiers?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const faces = pick((body.faces as unknown[])?.map?.((u, i) => ({ id: `ref${i}`, url: u })) ?? [], MAX_FACES);
  const photos = pick(body.photos, MAX_PHOTOS);
  if (!faces.length) return NextResponse.json({ error: "No reference faces were sent." }, { status: 400 });
  if (!photos.length) return NextResponse.json({ error: "No photos were sent." }, { status: 400 });

  if (!aiEndpoint()?.key) return NextResponse.json({ available: false, hits: [] });

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
  const identifiers = (Array.isArray(body.identifiers) ? body.identifiers : [])
    .map((v) => String(v).trim())
    .filter(Boolean)
    .slice(0, 6);
  const model = process.env.AI_VISION_MODEL || process.env.AI_MODEL || DEFAULT_MODEL;

  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt(name, faces.length, photos.length, identifiers) },
          {
            role: "user",
            content: [
              { type: "text", text: `Reference photos of ${name || "the person"}:` },
              ...faces.map((f) => ({ type: "image_url", image_url: { url: f.url } })),
              { type: "text", text: `Library photos to judge, in order (1-${photos.length}):` },
              ...photos.map((p) => ({ type: "image_url", image_url: { url: p.url } })),
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(110_000),
    });
    if (!res.ok) throw new Error(`Gateway ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? "{}"));
    const rows = Array.isArray(parsed?.hits) ? parsed.hits : [];

    const hits = rows
      .map((r: { i?: unknown; confidence?: unknown; why?: unknown }) => {
        const shot = photos[Number(r?.i) - 1];
        const c = Number(r?.confidence);
        if (!shot || !Number.isFinite(c)) return null;
        return { id: shot.id, confidence: Math.min(1, Math.max(0, c)), why: String(r?.why ?? "").trim().slice(0, 120) };
      })
      .filter(Boolean);

    // A photo the model skipped counts as looked at and not them, so the run
    // does not offer it again on every future sweep.
    const seen = new Set(hits.map((h: { id: string }) => h.id));
    for (const p of photos) if (!seen.has(p.id)) hits.push({ id: p.id, confidence: 0, why: "couldn't be read" });

    return NextResponse.json({ available: true, hits, model });
  } catch (err) {
    console.error("Face sweep failed:", err);
    return NextResponse.json({ available: false, hits: [], error: err instanceof Error ? err.message : "Those photos could not be checked." });
  }
}
