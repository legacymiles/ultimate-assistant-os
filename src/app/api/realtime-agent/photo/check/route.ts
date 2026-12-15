import { NextResponse } from "next/server";

import { aiEndpoint, aiFetch } from "@/lib/ai/provider";
import { checkPrompt, parseRead } from "@/lib/realtime-agent/photoCheck";

export const runtime = "nodejs";
export const maxDuration = 60;

// POST /api/realtime-agent/photo/check — { image: dataURL } or { url: https still }
//
// Reads a face photo before it becomes an avatar: smile, open mouth, crop,
// background, hands, how many faces, and whether the face reads as a woman or
// a man — the last only to pick the first voice, which the owner can change.
//
// The photo is NOT kept. The page sends a small copy (longest side 512 px), it
// goes to the picture model in this one request, and nothing is written to
// disk, Storage or a database — the same promise the upload route makes. For a
// ready-made face it is Anam's own hosted still, passed to the model as a URL
// and never fetched by this server.
//
// Honest with no key: `available: false` and no read, and the page says the
// smile and crop weren't checked rather than showing a pass.
//
// Access: owner-only through `routeAccess`, like every unlisted /api path.

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
/** A 512 px JPEG is well under this; anything bigger is not the small copy. */
const MAX_DATA_URL = 1_500_000;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { image?: unknown; url?: unknown };
  let image = "";
  if (typeof body.image === "string" && body.image.length <= MAX_DATA_URL && DATA_URL.test(body.image)) {
    image = body.image;
  } else if (typeof body.url === "string" && /^https:\/\/[^\s]{8,2000}$/.test(body.url)) {
    image = body.url;
  }
  if (!image) return NextResponse.json({ error: "No usable picture was sent." }, { status: 400 });

  if (!aiEndpoint()?.key) return NextResponse.json({ available: false, read: null });

  // Small and quick: one portrait, seven yes/no answers.
  const model = process.env.AI_VISION_MODEL || "google/gemini-2.5-flash-lite";
  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 200,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: checkPrompt() },
          {
            role: "user",
            content: [
              { type: "text", text: "The photo:" },
              { type: "image_url", image_url: { url: image } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) return NextResponse.json({ available: false, read: null });
    const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
    const read = parseRead(data.choices?.[0]?.message?.content ?? null);
    return NextResponse.json({ available: Boolean(read), read });
  } catch {
    return NextResponse.json({ available: false, read: null });
  }
}
