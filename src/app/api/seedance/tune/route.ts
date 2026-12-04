import { NextResponse } from "next/server";
import { aiConfigured, aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import { BUILT_IN_PRESETS } from "@/lib/seedance/presets/library";
import { cutsPerMinute } from "@/lib/seedance/create/styles";
import { interpretTune } from "@/lib/seedance/create/tune";
import type { MixSpec } from "@/lib/seedance/create/mix";
import { mixLabel, resolveMix } from "@/lib/seedance/create/mix";

// ---------------------------------------------------------------------------
// "Tell it what to change about the editing style."
//
// The confirmation page's chat. A sentence in the user's own words comes in,
// a new choice of style (one, or two and a blend) goes out, with a line saying
// what it did.
//
// tune.ts reads the sentence with rules and is pure and tested. This route
// adds a model on top for the sentences rules cannot read — "it feels like a
// perfume ad", "less music-video, more documentary" — and nothing more.
//
// Two rules it enforces whatever the model says:
//
//  - The answer may only name styles that exist here. A model cannot invent a
//    ninth director, and cannot promote one either: the approval rule lives in
//    the registry, not in a chat reply.
//  - The blend is clamped to the slider. An out-of-range number would re-cut
//    the film to something the user never saw a preview of.
//
// With no key set this returns the pure reading, so the chat always answers.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 60;

const MODEL = process.env.SEEDANCE_TUNE_MODEL || DEFAULT_MODEL;

interface Body {
  text?: unknown;
  spec?: unknown;
  bpm?: unknown;
  presetIds?: unknown;
}

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

function specFrom(v: unknown): MixSpec | null {
  const r = (v ?? {}) as Record<string, unknown>;
  if (typeof r.a !== "string" || !r.a) return null;
  return {
    a: r.a,
    b: typeof r.b === "string" && r.b ? r.b : null,
    blend: clamp01(Number(r.blend)),
  };
}

function parseJson(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = /\{[\s\S]*\}/.exec(cleaned);
    try {
      return m ? JSON.parse(m[0]) : null;
    } catch {
      return null;
    }
  }
}

export async function POST(req: Request) {
  const body = ((await req.json().catch(() => ({}))) ?? {}) as Body;
  const text = typeof body.text === "string" ? body.text.slice(0, 600).trim() : "";
  const spec = specFrom(body.spec);
  const bpm = Number.isFinite(Number(body.bpm)) && Number(body.bpm) > 20 ? Number(body.bpm) : 120;

  if (!text || !spec) {
    return NextResponse.json({ said: "Nothing to change — say what should be different about the cut.", changed: false, spec: spec ?? null }, { status: text || spec ? 200 : 400 });
  }

  // The styles the caller actually has. Unknown ids are dropped rather than
  // trusted: the browser does not get to widen the library.
  const asked = Array.isArray(body.presetIds) ? body.presetIds.filter((x): x is string => typeof x === "string") : [];
  const presets = asked.length ? BUILT_IN_PRESETS.filter((p) => asked.includes(p.id)) : BUILT_IN_PRESETS;
  const pool = presets.length ? presets : BUILT_IN_PRESETS;

  const offline = interpretTune(text, spec, pool, bpm);

  // Rules handled it, or the model is not available: either way, answer now.
  if (offline.changed || !aiConfigured()) {
    return NextResponse.json(offline);
  }

  const menu = pool
    .map((p) => `- ${p.id} · ${p.name} · ${p.tagline} · about ${cutsPerMinute(p, bpm)} cuts a minute`)
    .join("\n");
  const a = pool.find((p) => p.id === spec.a);
  const b = spec.b ? pool.find((p) => p.id === spec.b) ?? null : null;
  const now = a ? mixLabel(a, b, spec.blend) : spec.a;

  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.2,
        max_tokens: 400,
        messages: [
          {
            role: "system",
            content:
              "You adjust a music video's EDITING STYLE from a sentence. Reply with JSON only: " +
              '{"a":"<preset id>","b":"<preset id or null>","blend":<0-1>,"said":"<one or two plain sentences>"}. ' +
              "`a` and `b` must be ids from the list you are given — never invent one. `blend` is how far from a to b: 0 is all a, 1 is all b. " +
              "Use b:null for a single style. `said` tells the user what you changed and why, in plain words, with no jargon and no markdown. " +
              "If the sentence asks for something editing cannot do (the look, the song, the lyrics), keep the current choice and say in `said` that this slider only changes the cutting.",
          },
          {
            role: "user",
            content: `The styles available:\n${menu}\n\nCurrently chosen: ${now} (a=${spec.a}, b=${spec.b ?? "null"}, blend=${spec.blend}).\nThe song is about ${Math.round(bpm)} BPM.\n\nThey said: ${text}`,
          },
        ],
      }),
    });
    if (!res.ok) return NextResponse.json(offline);

    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = parseJson(data.choices?.[0]?.message?.content ?? "") as Record<string, unknown> | null;
    const got = specFrom(raw);
    const said = typeof raw?.said === "string" ? raw.said.slice(0, 400).trim() : "";

    // Every guard, every time. A reply naming a style we do not have, or a
    // blend outside the slider, is discarded in favour of the honest fallback.
    if (!got || !said) return NextResponse.json(offline);
    if (!pool.some((p) => p.id === got.a)) return NextResponse.json(offline);
    if (got.b && !pool.some((p) => p.id === got.b)) return NextResponse.json(offline);
    if (!resolveMix(got, pool)) return NextResponse.json(offline);

    const same = got.a === spec.a && got.b === spec.b && Math.abs(got.blend - spec.blend) < 0.005;
    return NextResponse.json({ spec: got, said, changed: !same });
  } catch {
    return NextResponse.json(offline);
  }
}
