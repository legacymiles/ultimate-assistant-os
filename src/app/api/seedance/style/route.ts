import { NextResponse } from "next/server";
import { aiConfigured, aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import { newStyleId, recordFromReading, recordFromWords } from "@/lib/seedance/vfx/mine";
import { readingMessages } from "@/lib/seedance/vfx/reading";
import { techniquesFromWords } from "@/lib/seedance/vfx/techniques";
import { reportServer } from "@/lib/site-errors/store";

// ---------------------------------------------------------------------------
// A new VFX editing style of the person's own: from frames of a video they
// uploaded, or from a sentence. The frames were cut on their PC, where the
// original stays; only a dozen small stills come here to be read.
//
// Nothing is stored. The answer is a record the page saves to the PC.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 120;

const MODEL = process.env.SEEDANCE_STYLE_MODEL || DEFAULT_MODEL;
const FRAME = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function parseJson(text: string): unknown {
  const m = /\{[\s\S]*\}/.exec(text);
  try {
    return m ? JSON.parse(m[0]) : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  // A body that is not JSON is treated as empty, and the empty case is answered in plain words below.
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const words = typeof body.words === "string" ? body.words.trim().slice(0, 600) : "";
  const taken = Array.isArray(body.taken) ? body.taken.filter((x): x is string => typeof x === "string").slice(0, 400) : [];
  const frames = (Array.isArray(body.frames) ? body.frames : [])
    .map((f) => ({ at: Number((f as { at?: unknown })?.at) || 0, image: String((f as { image?: unknown })?.image ?? "") }))
    .filter((f) => f.image.length < 400_000 && FRAME.test(f.image))
    .slice(0, 12);
  const p = (body.pace ?? {}) as Record<string, unknown>;
  const pace = Number(p.shotSec) > 0 ? { cuts: Number(p.cuts) || 0, cutsPerSec: Number(p.cutsPerSec) || 0, shotSec: Number(p.shotSec) } : undefined;
  const id = typeof body.id === "string" && /^my-[a-z0-9-]{1,60}$/.test(body.id) ? body.id : null;
  const at = new Date().toISOString();
  if (!words && !frames.length) return NextResponse.json({ error: "Add a video, or say what the style should look like." }, { status: 400 });

  const offline = () => {
    const named = words ? recordFromWords(words, techniquesFromWords(words), { id: id ?? "my-style", at }) : null;
    if (!named) return null;
    return { ...named, id: id ?? newStyleId(named.name, taken), ...(pace ? { pace: { cutsPerSec: pace.cutsPerSec, shotSec: pace.shotSec } } : {}) };
  };
  const stuck = () =>
    NextResponse.json({ error: frames.length ? "Nothing here could read the video just now. Say in a sentence what it does (\"fire round the dancer, glass breaking on the drop\") and the style is built from that." : "Name an effect or two, like \"fire round the dancer\" or \"glass breaking on the drop\"." }, { status: 422 });

  if (!aiConfigured()) {
    const record = offline();
    return record ? NextResponse.json({ record, read: false }) : stuck();
  }
  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(100_000),
      body: JSON.stringify({ model: MODEL, temperature: 0.4, max_tokens: 1600, reasoning: { enabled: false }, messages: readingMessages(frames.length ? { frames, pace, durationSec: Number(body.durationSec) || undefined } : null, words) }),
    });
    if (!res.ok) throw new Error(`style reader answered ${res.status}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = parseJson(data.choices?.[0]?.message?.content ?? "");
    const record = recordFromReading(raw, { id: id ?? "my-style", ...(frames.length ? { file: "original" } : {}), ...(pace ? { pace: { cutsPerSec: pace.cutsPerSec, shotSec: pace.shotSec } } : {}), ...(words ? { words } : {}), at });
    if (!record) throw new Error("the style reader's answer named no effect this studio makes");
    return NextResponse.json({ record: { ...record, id: id ?? newStyleId(record.name, taken) }, read: frames.length > 0 });
  } catch (e) {
    // The log being down must not hide the answer below, which the person is waiting for.
    await reportServer(e, "seedance-studio/style").catch(() => undefined);
    const record = offline();
    return record ? NextResponse.json({ record, read: false }) : stuck();
  }
}
