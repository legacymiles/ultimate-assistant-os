import { NextResponse } from "next/server";
import { aiConfigured } from "@/lib/ai/provider";
import { REWRITE_MODEL } from "@/lib/image-studio/agents";
import { extractResult, parseLoose } from "@/lib/image-studio/prompt";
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
import { keepRetry, kindFromError, speakFailure } from "@/lib/image-studio/vibe-failure";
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
//          | { error, kind?, refused? }  (kind: the provider's failure class; refused: HTTP 200)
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

  let answer: Answer;
  try {
    answer = await askOnce(messages);
  } catch (err) {
    const message = (err as Error)?.message ?? "";
    console.error("[image-studio] vibe read failed:", message);
    const kind = kindFromError(message);
    return NextResponse.json(
      { error: speakFailure(kind), kind, candidates, stored },
      { status: 502 },
    );
  }

  // Prose instead of JSON is the ONLY way a content refusal reaches here: the
  // provider layer classifies transport failures and never refusals, because a
  // model that declines answers 200 with a sentence. Quoting it back is the
  // honest thing — "the model didn't answer" hid the one fact the user needed.
  if (!answer.ok) {
    const said = answer.text.slice(0, 300);
    console.error("[image-studio] vibe read was not JSON:", said);
    return NextResponse.json({
      error: `The model wouldn't read that image. It said: "${said}" — describe the look yourself and it will take it from there.`,
      refused: true,
      candidates,
      stored,
    });
  }

  let checked = validateVerdict(answer.json, candidateIds);

  // One stricter retry, and only for the failure this app exists to prevent:
  // a deepest rung that came back as a label.
  const labelled = typeof checked !== "string" && checked.problems.some((p) => p.field === "ladder.vibe");
  if (typeof checked === "string" || labelled) {
    const nudge = typeof checked === "string" ? checked : stricterRetry(checked.verdict.ladder.vibe);
    // The label nudge already quotes the offending rung, so the model knows
    // what it said. A hard-failure nudge is a bare validator sentence, and
    // without its own answer in front of it the model is being corrected about
    // something it cannot see — so that one path pays for the echo.
    const retryMessages =
      typeof checked === "string"
        ? [...messages, { role: "assistant" as const, content: JSON.stringify(answer.json) }, { role: "user" as const, content: nudge }]
        : [...messages, { role: "user" as const, content: nudge }];
    try {
      const again = await askOnce(retryMessages);
      if (again.ok) {
        const rechecked = validateVerdict(again.json, candidateIds);
        if (typeof rechecked !== "string" && keepRetry(checked, rechecked)) checked = rechecked;
      }
    } catch (err) {
      // A retry that falls over must not cost the user a verdict that was only
      // imprecise, so this failure stops here instead of reaching the handler.
      console.error("[image-studio] stricter retry failed:", (err as Error)?.message);
    }
  }

  if (typeof checked === "string") {
    return NextResponse.json({ error: checked, candidates, stored }, { status: 502 });
  }
  return NextResponse.json({ verdict: checked.verdict, problems: checked.problems, candidates, stored });
}

/** What one call came back as: a parsed object, or the prose it said instead. */
type Answer = { ok: true; json: unknown } | { ok: false; text: string };

async function askOnce(messages: { role: "system" | "user" | "assistant"; content: unknown }[]): Promise<Answer> {
  const json = await chat(
    READ_MODEL,
    messages as never,
    { temperature: 0.4, max_tokens: 2000, response_format: { type: "json_object" } },
    55_000,
  );
  const text = extractResult(json).text;
  // An empty answer is an outage, not a refusal — a model that declines says so.
  if (!text) throw new Error("502: the model returned an empty answer");
  const parsed = parseLoose(text);
  return parsed === null ? { ok: false, text } : { ok: true, json: parsed };
}
