import { NextResponse } from "next/server";
import { DEFAULT_MODEL, aiFetch, aiKey } from "@/lib/ai/provider";
import { scrub } from "@/lib/capture/scrub";
import { measure, styleLine } from "@/lib/profiles/style";

// POST /api/profiles/style
//   { text: string, secs?: number, name?: string, spoken?: boolean }
//   -> { line, measured, says? }
//
// Reads a writing or speaking sample and says what it hears. Two rules:
//
//   The measurement is done here, not by the model. `line` and `measured` are
//   arithmetic over the words and are returned whether or not there is a key,
//   so a profile on a keyless hub still learns how its owner writes. The model
//   only adds `says` — prose on top of a read that already exists.
//
//   The AUDIO never arrives here. The caller sends what was said, not the
//   recording (see `sampleForAi`). A recording leaves the device only when the
//   owner has authorized cloning for that exact recording.
//
// It never writes anything. The read goes back to the page, which stores it
// through `patch_node` — an op no brain can emit.

export const runtime = "nodejs";
export const maxDuration = 60;

const INSTRUCTIONS = `You are reading a sample of how one person writes or speaks, so another assistant can later write in their voice.

Describe their voice in 2-4 short sentences. Be specific and useful to someone imitating them: sentence rhythm, the words they reach for, how they open and close, how formal they are, what they never do.

Rules:
- Describe only what is IN the sample. Never guess at their job, mood, character or circumstances.
- Say nothing about the content, the people or the facts mentioned. Only the style.
- No flattery, no judgement about whether they write well.
- Plain English. No bullet points, no headings.
Return JSON: {"says":"..."}`;

export async function POST(req: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const text = String(body.text ?? "").slice(0, 8_000).trim();
  const secs = typeof body.secs === "number" && body.secs > 0 ? body.secs : undefined;
  const name = String(body.name ?? "").slice(0, 60).trim();
  const spoken = body.spoken === true;

  if (!text) return NextResponse.json({ error: "Nothing to read." }, { status: 400 });

  // The half that is always true.
  const measured = measure(text, secs);
  const line = styleLine(measured);
  const base = { line, measured };

  if (!aiKey()) return NextResponse.json({ ...base, status: "offline" });

  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: INSTRUCTIONS },
          {
            role: "user",
            // Scrubbed for the same reason capture scrubs: a sample is real
            // writing, and real writing sometimes has a password in it.
            content: [
              spoken ? "A recording of them talking, transcribed:" : "Something they wrote:",
              name ? `The person is ${name}.` : "",
              "",
              scrub(text),
            ]
              .filter(Boolean)
              .join("\n"),
          },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) throw new Error(`AI ${res.status}`);
    const data = await res.json();
    const parsed = JSON.parse(String(data?.choices?.[0]?.message?.content ?? "{}")) as Record<string, unknown>;
    const says = String(parsed.says ?? "").trim().slice(0, 1_200);
    return NextResponse.json(says ? { ...base, says } : { ...base, status: "offline" });
  } catch {
    // A model that would not answer costs us the prose, never the read.
    return NextResponse.json({ ...base, status: "offline" });
  }
}
