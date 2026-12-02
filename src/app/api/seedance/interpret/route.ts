import { NextResponse } from "next/server";
import { aiConfigured, aiFetch, DEFAULT_MODEL } from "@/lib/ai/provider";
import type { Line } from "@/lib/seedance/audio/timeline";
import { cleanInterpretation, interpretPrompt, offlineInterpretation, type LyricInterpretation } from "@/lib/seedance/direction/lyrics";

// ---------------------------------------------------------------------------
// Lyric intelligence — what the song is ABOUT, before anyone plans a shot.
//
// Reads the timed lyrics and returns a theme, tone, story, motifs, metaphors,
// attitude shifts and 4–8 key moments, each with a treatment (literal /
// amplify / contrast / carry) and an idea that is never just the line's nouns.
// The director and QC both read the result.
//
// With no AI key this is not an error: it returns the offline reading (the
// hook and recurring words) with `understood: false`, and says so.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 120;

const MODEL = process.env.SEEDANCE_INTERPRET_MODEL || DEFAULT_MODEL;

interface Body {
  lines?: unknown;
  title?: unknown;
  vision?: unknown;
  approach?: unknown;
}

function linesFrom(v: unknown): Line[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 300).flatMap((x) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const startSec = Number(r.startSec);
    const endSec = Number(r.endSec);
    const text = typeof r.text === "string" ? r.text.trim().slice(0, 300) : "";
    return Number.isFinite(startSec) && text ? [{ startSec, endSec: Number.isFinite(endSec) ? endSec : startSec + 2, text }] : [];
  });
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
  const lines = linesFrom(body.lines);
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
  if (!lines.length) {
    return NextResponse.json<{ interpretation: LyricInterpretation; note: string }>({
      interpretation: offlineInterpretation(null),
      note: "No lyrics yet — transcribe the song or paste the words, and the director will read them.",
    });
  }
  if (!aiConfigured()) {
    return NextResponse.json({
      interpretation: offlineInterpretation(lines),
      note: "No AI key, so the lyrics were scanned (hook, recurring words) but not understood. Add a key in Connections for a real reading.",
    });
  }
  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.4,
        max_tokens: 1800,
        messages: [
          { role: "system", content: "You reply with JSON only — no prose, no code fence." },
          { role: "user", content: interpretPrompt(lines, { title: str(body.title, 120), vision: str(body.vision, 800), approach: str(body.approach, 600) }) },
        ],
      }),
    });
    if (!res.ok) {
      return NextResponse.json({ interpretation: offlineInterpretation(lines), note: `The model didn't answer (${res.status}); using the offline reading.` });
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const interpretation = cleanInterpretation(parseJson(data.choices?.[0]?.message?.content ?? ""), lines);
    return NextResponse.json({
      interpretation,
      ...(interpretation.understood ? {} : { note: "The model's reading didn't parse; using the offline reading." }),
    });
  } catch {
    return NextResponse.json({ interpretation: offlineInterpretation(lines), note: "The model timed out; using the offline reading." });
  }
}
