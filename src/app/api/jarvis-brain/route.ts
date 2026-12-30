import { NextResponse } from "next/server";
import { aiEndpoint, aiFetch, describeFailure, DEFAULT_MODEL } from "@/lib/ai/provider";
import { isModelId } from "@/lib/new-jarvis/chatModels";
import { plainCloudError } from "@/lib/new-jarvis/plainErrors";
import { sanitizeAssistant } from "@/lib/new-jarvis/agentTools";

// ---------------------------------------------------------------------------
// The cloud twin of the PC agent's /brain/claude.
//
// Same inputs, same outputs, different machine. That symmetry is the whole
// point: src/lib/jarvis-brain can step from the owner's Claude plan down to
// the cloud without the calling page knowing which one answered, because the
// two doors take and return the same shape.
//
// Deliberately plain. The Chat's own route (/api/new-jarvis/agent) builds
// Jarvis's instructions, trims tools, triages and reroutes refusals — it owns
// all of that and keeps it. This route builds NOTHING: the caller sends the
// system prompt and the tools it wants, and gets back one move. That is what
// makes it usable from any page without inheriting the Chat's opinions.
//
// Owner-only like every /api route (middleware). With no provider configured
// it answers 503 saying which key to add, so a page can offer the owner's own
// Claude plan instead rather than failing blind.
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 60;

interface Body {
  system?: string;
  messages?: { role?: string; content?: unknown; tool_calls?: unknown; tool_call_id?: string; name?: string }[];
  /** OpenAI-shaped tool definitions, forwarded untouched. */
  tools?: unknown[];
  /** The shared Jarvis model pick; "" or an unknown shape = the hub default. */
  model?: string;
  /** The caller owns the reply format; no tool protocol is involved. */
  raw?: boolean;
  temperature?: number;
  /** Room for the answer; a storyboard or plan needs thousands of tokens. Clamped by the route. */
  maxTokens?: number;
}

const MAX_SYSTEM = 120_000;
const MAX_MESSAGES = 60;

/**
 * Is there a cloud brain at all?
 *
 * Asked on page load by the wake (src/lib/jarvis-chat/useWake.ts) so the owner
 * learns there is no key BEFORE they type a prompt into a chat that cannot
 * answer it. Says nothing about the key itself, only that one is configured.
 */
export async function GET() {
  const endpoint = aiEndpoint();
  return NextResponse.json({ ready: Boolean(endpoint), model: DEFAULT_MODEL }, { status: endpoint ? 200 : 503 });
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "That request wasn't readable." }, { status: 400 });
  }

  const system = String(body.system ?? "").slice(0, MAX_SYSTEM);
  // Content travels as-is: a user turn may be an array of text and image parts
  // (see chatMedia.ts), and flattening it to a string is how a page's attached
  // picture silently stops being sent.
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .slice(-MAX_MESSAGES)
    .filter((m) => m && (typeof m.content === "string" ? m.content.trim() : m.content != null || m.tool_calls));
  if (!messages.length) return NextResponse.json({ error: "Nothing to answer." }, { status: 400 });

  const tools = !body.raw && Array.isArray(body.tools) ? body.tools : [];
  // Always a real id. Omitting it entirely makes the provider answer "400 No
  // models provided", which this route did on its first run: a caller with no
  // pick is asking for the hub's default, not for no model at all.
  const model = isModelId(body.model) ? body.model : DEFAULT_MODEL;

  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: typeof body.temperature === "number" ? body.temperature : 0.2,
        // A caller that writes structured JSON (a storyboard, a plan) needs room: 1600 cut
        // every Video Director storyboard off mid-array, and the board stayed empty while
        // the reply still read as words. Measured live 2026-12-18.
        max_tokens: Math.max(256, Math.min(16_000, Math.round(Number(body.maxTokens)) || 1600)),
        messages: [...(system ? [{ role: "system", content: system }] : []), ...messages],
        ...(tools.length ? { tools, tool_choice: "auto" } : {}),
      }),
      signal: AbortSignal.timeout(50_000),
    });

    if (res.status === 503) {
      return NextResponse.json(
        {
          offline: true,
          error:
            "Jarvis has no cloud brain set up yet. Add an OpenRouter key in Setup › Keys — or switch the brain to Claude (your subscription) in the model picker.",
        },
        { status: 503 },
      );
    }
    if (!res.ok) {
      const why = await describeFailure(res);
      // The provider's own words go to the log; the person gets what to do.
      console.error(`[jarvis-brain] model ${res.status}:`, why);
      return NextResponse.json({ error: plainCloudError(res.status, why) }, { status: 502 });
    }

    const data = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
    };
    const message = data.choices?.[0]?.message;
    const usedModel = String(data.model ?? "") || model;
    const calls = message?.tool_calls ?? [];

    // One move per call, like the PC brain: the caller gates and renders
    // between steps, and a batch of four would ask for four yeses to a plan
    // whose second step may turn out to be wrong.
    if (calls.length) {
      const c = calls[0];
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(c.function.arguments || "{}");
      } catch {
        // Acting on {} here would run something nobody chose.
        return NextResponse.json({
          toolCall: null,
          text: "",
          model: usedModel,
          malformed: { id: c.id, name: c.function.name, raw: String(c.function.arguments ?? "").slice(0, 500) },
        });
      }
      return NextResponse.json({
        toolCall: { id: c.id, name: c.function.name, args },
        // Only the move that is being made. Leaving the others in told the model
        // they had been done, and it then reported work nobody did.
        assistant: { ...sanitizeAssistant(message as Record<string, unknown>), tool_calls: [c] },
        // The rest of what it asked for in the same breath. A caller whose steps
        // need no yes (lib/jarvis-chat/alone.ts) does these too.
        ...(calls.length > 1 ? { also: calls.slice(1, 12).map((x) => ({ id: x.id, name: x.function.name, raw: String(x.function.arguments || "{}") })) } : {}),
        text: typeof message?.content === "string" ? message.content : "",
        model: usedModel,
      });
    }

    const text = (message?.content ?? "").trim();
    if (!text) return NextResponse.json({ error: "The model answered with nothing. Try again." }, { status: 502 });
    return NextResponse.json({ toolCall: null, text, model: usedModel });
  } catch (e) {
    const timeout = e instanceof Error && e.name === "TimeoutError";
    console.error("[jarvis-brain] model call threw:", e);
    return NextResponse.json(
      { error: timeout ? "The cloud model took too long to answer. Try again." : "Jarvis couldn't reach the cloud model. Try again in a moment." },
      { status: timeout ? 504 : 502 },
    );
  }
}
