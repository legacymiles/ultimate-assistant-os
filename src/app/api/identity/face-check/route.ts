import { NextResponse } from "next/server";
import { aiEndpoint, aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import { callerIsMember } from "@/lib/recall/lists/session";

// POST /api/identity/face-check
//
// Screen the photos sitting in a person's profile before any of them becomes
// biometric data. One call, several pictures, one verdict each:
//
//   face     one clear face, usable as a reference — pre-ticked for the owner
//   group    more than one person in it; which face is theirs is a guess
//   notface  a logo, a screenshot, a document, an object, a pet
//   unknown  too dark, too small, too blurred to say
//
// This is a SUGGESTION, never a decision: the answer goes onto a confirm card
// and the owner has the last word. That is the point of the step — a profile
// collects company logos and school letters alongside photos of the person,
// and nothing should turn one of those into a face template on its own.
//
// Owner only, and honest with no key: `available: false` and no verdicts, so
// the card asks plainly instead of inventing confidence it does not have.

export const runtime = "nodejs";
export const maxDuration = 120;

const DATA_URL = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
/** Twelve pictures is one screening round; more than that is a second call. */
const MAX_IMAGES = 12;
const READS = new Set(["face", "group", "notface", "unknown"]);

interface Shot {
  id: string;
  url: string;
}

function systemPrompt(name: string, count: number): string {
  const who = name ? `The owner says every one of these should be a photo of ${name}.` : "";
  return [
    "You are screening pictures taken from one person's profile in a private " +
      "photo app, to decide which could be used as a FACE REFERENCE for " +
      "recognising that person in new photographs.",
    who,
    "A profile holds all sorts of pictures, not just portraits: company logos, " +
      "screenshots, scanned letters, receipts, pets, cars, landscapes, group " +
      "photos. Judge each picture on its own and say which it is.",
    "For each picture, in the order they are attached, answer:\n" +
      "  face     — exactly ONE person's face, clear enough and large enough to " +
      "recognise them by. A hat or sunglasses is fine if the face still reads.\n" +
      "  group    — more than one person's face is visible, so which one is the " +
      "subject cannot be known from the picture.\n" +
      "  notface  — no human face to use: a logo, text, a document, a " +
      "screenshot, an object, a landscape, an animal, or a person turned away.\n" +
      "  unknown  — a face is there but too dark, too small, too blurred or too " +
      "far away to be a useful reference.",
    "`why` is one short clause the owner reads next to the picture, plain and " +
      'specific: "a company logo", "two faces in the shot", "face is turned ' +
      'away", "clear, well lit". Never more than ten words, no full stop.',
    `Respond ONLY with minified JSON: {"reads":[{"i":number,"read":string,"why":string}]} ` +
      `with exactly ${count} entries, \`i\` being the picture's 1-based position.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function POST(req: Request) {
  if (await callerIsMember()) return NextResponse.json({ error: "Not shared." }, { status: 403 });

  let body: { name?: unknown; images?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const shots: Shot[] = (Array.isArray(body.images) ? body.images : [])
    .filter((s): s is Shot => {
      const o = s as Shot | null;
      return Boolean(o && typeof o.id === "string" && o.id && typeof o.url === "string" && o.url.length < 2_000_000 && DATA_URL.test(o.url));
    })
    .slice(0, MAX_IMAGES);
  if (!shots.length) return NextResponse.json({ error: "No usable pictures were sent." }, { status: 400 });

  // No model configured: say so. The confirm card then lists the photos
  // untouched and lets the owner tick them, which still works.
  if (!aiEndpoint()?.key) return NextResponse.json({ available: false, reads: [] });

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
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
          { role: "system", content: systemPrompt(name, shots.length) },
          {
            role: "user",
            content: [
              { type: "text", text: `${shots.length} picture${shots.length === 1 ? "" : "s"}, in order:` },
              ...shots.map((s) => ({ type: "image_url", image_url: { url: s.url } })),
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(110_000),
    });
    if (!res.ok) throw new Error(`Gateway ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? "{}"));
    const rows = Array.isArray(parsed?.reads) ? parsed.reads : [];

    const reads = rows
      .map((r: { i?: unknown; read?: unknown; why?: unknown }) => {
        const i = Number(r?.i);
        const shot = shots[i - 1];
        const read = String(r?.read ?? "").toLowerCase();
        if (!shot || !READS.has(read)) return null;
        return { mediaId: shot.id, read, why: String(r?.why ?? "").trim().slice(0, 160) };
      })
      .filter(Boolean);

    // A picture the model skipped is "unknown", not missing: it must still
    // reach the card, or it would be screened again on every visit.
    const seen = new Set(reads.map((r: { mediaId: string }) => r.mediaId));
    for (const s of shots) if (!seen.has(s.id)) reads.push({ mediaId: s.id, read: "unknown", why: "couldn't be read" });

    return NextResponse.json({ available: true, reads, model });
  } catch (err) {
    console.error("Face check failed:", err);
    return NextResponse.json({ available: false, reads: [], error: err instanceof Error ? err.message : "The pictures could not be screened." });
  }
}
