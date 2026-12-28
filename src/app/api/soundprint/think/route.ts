import { NextResponse } from "next/server";
import { DEFAULT_MODEL, aiConfigured, aiFetch } from "@/lib/ai/provider";
import { PRODUCER_SYSTEM, maxTokensFor, type TurnMode } from "@/lib/soundprint/brain";
import { failure, requireOwner } from "@/lib/soundprint/server/access";
import { StoreError } from "@/lib/soundprint/server/store";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_CHARS = 420_000;
const MODES = new Set<TurnMode>(["discover", "chat", "finalize"]);

// POST /api/soundprint/think  { mode, messages, model? }  → { text, model }
//
// The CLOUD rung of Soundprint's brain ladder. The page asks through askBrain
// (src/lib/jarvis-brain): the owner's Claude plan on their PC first, then this
// route, then the free floor — so the producer has one set of instructions
// whichever brain answers. The system prompt is fixed here, never taken from
// the request.
//
// Its own route rather than /api/jarvis-brain because writing a whole
// Soundprint is a long answer: that route stops at 50 seconds and 16k tokens,
// and a twelve-section prompt written properly takes longer than that.
export async function POST(req: Request) {
  try {
    await requireOwner();
    // A body that is not JSON is answered with a plain 400 just below, not ignored.
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b) throw new StoreError(400, "Empty request.");
    const mode = MODES.has(b.mode as TurnMode) ? (b.mode as TurnMode) : "chat";
    const messages = (Array.isArray(b.messages) ? b.messages : [])
      .filter((m): m is { role: string; content: string } => !!m && typeof (m as { content?: unknown }).content === "string")
      .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
    if (!messages.length) throw new StoreError(400, "Nothing to think about.");
    if (messages.reduce((n, m) => n + m.content.length, 0) > MAX_CHARS) throw new StoreError(413, "This conversation is too long to send — save it and continue from a duplicate.");
    if (!aiConfigured()) {
      return NextResponse.json(
        { error: "Jarvis has no cloud brain set up. Add an OpenRouter key in Setup › Keys, or start the PC helper so your Claude plan can answer." },
        { status: 503 },
      );
    }

    const picked = typeof b.model === "string" && /^[a-z0-9-]+\/[a-z0-9.:_-]+$/i.test(b.model) ? b.model : "";
    const model = picked || process.env.MUSIC_MODEL || process.env.AI_MODEL || DEFAULT_MODEL;
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: mode === "chat" ? 0.7 : 0.6,
        max_tokens: maxTokensFor(mode),
        // Hidden thinking counts against max_tokens; uncapped it eats the
        // answer and the JSON ends mid-section (the produce route measured it).
        reasoning: { max_tokens: 1500 },
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: PRODUCER_SYSTEM }, ...messages],
        task: { app: "soundprint" },
      }),
      signal: AbortSignal.timeout(280_000),
    });
    if (!res.ok) {
      const why = (await res.text()).slice(0, 300);
      console.error(`[soundprint/think] ${res.status}: ${why}`);
      return NextResponse.json({ error: `The cloud model refused (${res.status}). Try again, or switch Jarvis to your Claude plan.` }, { status: 502 });
    }
    const data = (await res.json()) as { model?: string; choices?: { message?: { content?: string }; finish_reason?: string }[] };
    const text = String(data.choices?.[0]?.message?.content ?? "");
    if (!text.trim()) return NextResponse.json({ error: "The cloud model answered with nothing." }, { status: 502 });
    if (data.choices?.[0]?.finish_reason === "length") {
      return NextResponse.json({ error: "The answer ran out of room before it finished." }, { status: 502 });
    }
    return NextResponse.json({ text, model: String(data.model ?? model) });
  } catch (err) {
    return failure(err, "think");
  }
}
