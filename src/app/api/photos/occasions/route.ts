import { NextResponse } from "next/server";
import { aiEndpoint, aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import { callerIsMember } from "@/lib/recall/lists/session";

// POST /api/photos/occasions
//
// "What was this photo taken for?" — read off the picture, in the owner's own
// vocabulary, so a camera roll becomes searchable by the day rather than by
// the filename.
//
// The vocabulary is sent WITH the request and the answer is held to it. A model
// asked openly for "tags" returns `family`, `familial`, `family-gathering` and
// `gathering` across four photos of one dinner, and then nothing matches
// anything ever again. A closed list is the whole reason this is searchable.
//
// It may also answer `none`, and it is told to. Most photos in a camera roll
// are not an occasion, and a model that must name one will decide a kitchen is
// Thanksgiving. A thin, honest answer is the useful one here.
//
// Owner only. With no key: `available: false` and no proposals — the tray then
// offers the vocabulary to pick by hand rather than pretending it read them.

export const runtime = "nodejs";
export const maxDuration = 120;

const DATA_URL = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+\/=]+$/;
/** Photos per call. Each one is a whole image in the prompt. */
const MAX_PHOTOS = 6;
/** Words offered to choose from. Beyond this the list stops steering. */
const MAX_VOCAB = 60;

interface Shot {
  id: string;
  url: string;
}

function pick(list: unknown): Shot[] {
  return (Array.isArray(list) ? list : [])
    .filter((s): s is Shot => {
      const o = s as Shot | null;
      return Boolean(
        o && typeof o.id === "string" && o.id && typeof o.url === "string" && o.url.length < 2_000_000 && DATA_URL.test(o.url),
      );
    })
    .slice(0, MAX_PHOTOS);
}

function systemPrompt(words: string[], photos: number, people: string[]): string {
  return [
    "You are filing a family's own photographs so they can be found again by the day they were taken.",
    `For each of the ${photos} photo${photos === 1 ? "" : "s"}, say which occasion it shows.`,
    `Answer ONLY with words from this list: ${words.join(", ")}.`,
    people.length ? `People who may appear, for context only — do NOT name them in your answer: ${people.join(", ")}.` : "",
    'Most photographs are not an occasion. A kitchen, a car park, a screenshot, a receipt, a dog on a sofa: answer "none". ' +
      "Only name an occasion when something IN the picture says so — the decorations, the cake, the gown, the pitch, the table, the casket, the water.",
    "Two occasions are allowed when both are plainly true (a birthday at the beach). Never more than two.",
    "Be careful with the ones that hurt to get wrong. A gathering of people in dark clothes is not automatically a funeral; " +
      "a cake is not automatically a birthday; a church is not automatically a wedding. If the picture does not say, it is `none`.",
    "`why` is the thing in the picture that made you say it — five words at most, no full stop: " +
      '"turkey and full table", "cap and gown", "lit candles on cake".',
    `Respond ONLY with minified JSON: {"photos":[{"i":number,"occasions":string[],"why":string,"confidence":number}]} ` +
      `with exactly ${photos} entries, \`i\` being the photo's 1-based position, confidence 0 to 1. ` +
      'For "none", give an empty occasions array.',
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function POST(req: Request) {
  if (await callerIsMember()) return NextResponse.json({ error: "Not shared." }, { status: 403 });

  let body: { photos?: unknown; vocabulary?: unknown; people?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const photos = pick(body.photos);
  if (!photos.length) return NextResponse.json({ error: "No photos were sent." }, { status: 400 });

  const words = (Array.isArray(body.vocabulary) ? body.vocabulary : [])
    .map((v) => String(v).trim().toLowerCase())
    .filter(Boolean)
    .slice(0, MAX_VOCAB);
  if (!words.length) return NextResponse.json({ error: "No vocabulary was sent." }, { status: 400 });

  if (!aiEndpoint()?.key) return NextResponse.json({ available: false, reads: [] });

  const people = (Array.isArray(body.people) ? body.people : []).map((v) => String(v).trim()).filter(Boolean).slice(0, 12);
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
          { role: "system", content: systemPrompt(words, photos.length, people) },
          {
            role: "user",
            content: [
              { type: "text", text: `Photos to read, in order (1-${photos.length}):` },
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
    const rows = Array.isArray(parsed?.photos) ? parsed.photos : [];
    const allowed = new Set(words);

    const reads = rows
      .map((r: { i?: unknown; occasions?: unknown; why?: unknown; confidence?: unknown }) => {
        const shot = photos[Number(r?.i) - 1];
        if (!shot) return null;
        // Held to the list it was given: a word nobody can search for is worse
        // than no word, because it looks like a tag and never matches.
        const occasions = (Array.isArray(r?.occasions) ? r.occasions : [])
          .map((o: unknown) => String(o).trim().toLowerCase())
          .filter((o: string) => allowed.has(o))
          .slice(0, 2);
        const c = Number(r?.confidence);
        return {
          id: shot.id,
          occasions,
          why: String(r?.why ?? "").trim().slice(0, 80),
          confidence: Number.isFinite(c) ? Math.min(1, Math.max(0, c)) : 0.5,
        };
      })
      .filter(Boolean);

    // A photo the model skipped is reported as read-and-nothing, so the tray
    // shows it as "no occasion" rather than silently leaving it out.
    const seen = new Set(reads.map((r: { id: string }) => r.id));
    for (const p of photos) if (!seen.has(p.id)) reads.push({ id: p.id, occasions: [], why: "couldn't be read", confidence: 0 });

    return NextResponse.json({ available: true, reads, model });
  } catch (err) {
    return NextResponse.json(
      { available: true, reads: [], error: err instanceof Error ? err.message : "The look failed." },
      { status: 502 },
    );
  }
}
