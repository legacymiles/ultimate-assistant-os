import { NextResponse } from "next/server";
import { aiConfigured } from "@/lib/ai/provider";
import { REWRITE_MODEL } from "@/lib/image-studio/agents";
import { extractResult } from "@/lib/image-studio/prompt";
import { chat } from "@/lib/image-studio/server";
import { listVibes } from "@/lib/image-studio/vibe-store";
import {
  argumentTurns,
  arguingSystem,
  readSystem,
  readUser,
  stricterRetry,
  type ArgumentTurn,
} from "@/lib/image-studio/vibe-prompt";
import { toCandidate, validateVerdict } from "@/lib/image-studio/vibes";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Vision-capable and cheap. The read is one image in, a page of JSON out. */
const READ_MODEL = process.env.IMAGE_STUDIO_VIBE_MODEL || REWRITE_MODEL;

/** ~6MB of base64, which the client's downscale comes nowhere near. */
const MAX_IMAGE_CHARS = 8_000_000;

// POST /api/image-studio/vibe
// Body: { image: dataUrl, steer?: string, turns?: [{ role, text }] }
// Returns: { verdict, problems, candidates, stored } | { offline, candidates }
//          | { error, refused? }
//
// One call is either the first read of an image or one turn of the argument
// about it — the same request either way, because the model returns a complete
// verdict every time. The client holds the transcript; this route holds nothing.
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const b = (body ?? {}) as Record<string, unknown>;
  const image = typeof b.image === "string" ? b.image : "";
  if (!image.startsWith("data:image/")) {
    return NextResponse.json({ error: "Add an image first." }, { status: 400 });
  }
  if (image.length > MAX_IMAGE_CHARS) {
    return NextResponse.json({ error: "That image is too large to read. Try a smaller one." }, { status: 413 });
  }
  const steer = typeof b.steer === "string" ? b.steer.slice(0, 600) : "";
  const turns: ArgumentTurn[] = (Array.isArray(b.turns) ? b.turns : [])
    .map((t) => {
      const o = (t ?? {}) as Record<string, unknown>;
      return {
        role: o.role === "assistant" ? ("assistant" as const) : ("user" as const),
        text: typeof o.text === "string" ? o.text.slice(0, 6000) : "",
      };
    })
    .filter((t) => t.text.length > 0);

  const { vibes, stored } = await listVibes();
  const candidates = vibes.map(toCandidate);
  const candidateIds = candidates.map((c) => c.id);

  // Keyless: the client has a canvas and does the heuristic read itself, which
  // keeps the honest fallback honest — visibly a guess from pixels, not a
  // model pretending to be offline.
  if (!aiConfigured()) {
    return NextResponse.json({ offline: true, candidates, stored });
  }

  const system = [readSystem(candidates), turns.length ? arguingSystem() : ""].filter(Boolean).join("\n\n");
  const messages = [
    { role: "system" as const, content: system },
    { role: "user" as const, content: readUser(steer, image) },
    ...argumentTurns(turns),
  ];

  try {
    const first = await askOnce(messages);
    if (typeof first === "string") throw new Error(first);

    let checked = validateVerdict(first, candidateIds);

    // One stricter retry, and only for the failure this app exists to prevent:
    // a deepest rung that came back as a label.
    const labelled = typeof checked !== "string" && checked.problems.some((p) => p.field === "ladder.vibe");
    if (typeof checked === "string" || labelled) {
      const nudge = typeof checked === "string" ? checked : stricterRetry(checked.verdict.ladder.vibe);
      const second = await askOnce([...messages, { role: "user" as const, content: nudge }]);
      if (typeof second !== "string") {
        const rechecked = validateVerdict(second, candidateIds);
        if (typeof rechecked !== "string") checked = rechecked;
      }
    }

    if (typeof checked === "string") {
      return NextResponse.json({ error: checked, candidates, stored }, { status: 502 });
    }
    return NextResponse.json({ verdict: checked.verdict, problems: checked.problems, candidates, stored });
  } catch (err) {
    const message = (err as Error).message ?? "";
    console.error("[image-studio] vibe read failed:", message);
    // A refusal is a different thing from an outage and takes a different
    // route through the UI, so it is named rather than folded into a 502.
    if (/refus|safety|policy|cannot assist/i.test(message)) {
      return NextResponse.json({
        error: "The model wouldn't read that image. Describe the look yourself and it will take it from there.",
        refused: true,
        candidates,
        stored,
      });
    }
    return NextResponse.json({ error: "The model didn't answer. Try again in a moment.", candidates, stored }, { status: 502 });
  }
}

/** One call, parsed out of whatever wrapping the model put the JSON in. */
async function askOnce(messages: { role: "system" | "user" | "assistant"; content: unknown }[]): Promise<unknown | string> {
  const json = await chat(
    READ_MODEL,
    messages as never,
    { temperature: 0.4, max_tokens: 2000, response_format: { type: "json_object" } },
    55_000,
  );
  const text = extractResult(json).text;
  if (!text) return "The model returned nothing.";
  return parseLoose(text);
}

/**
 * JSON out of a model's reply.
 *
 * `response_format` is asked for, but not every model on the hub's fallback
 * chain honours it, and the ones that do not wrap the object in a fence or a
 * sentence. The widest brace span is the object.
 */
export function parseLoose(text: string): unknown | string {
  const cleaned = text.trim().replace(/^```[a-z]*\s*|\s*```$/g, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    /* fall through to the brace scan */
  }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return "The model's answer was not JSON.";
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return "The model's answer was not JSON.";
  }
}
