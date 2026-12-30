import { DEFAULT_MODEL, aiFetch } from "@/lib/ai/provider";
import { openAiTools, systemNote } from "@/lib/social-personas/agent";
import { aiReady } from "@/lib/social-personas/server/ai";
import { body, fail } from "@/lib/social-personas/server/http";
import { reportServer } from "@/lib/site-errors/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ---------------------------------------------------------------------------
// One turn of the studio's own chat — the half that needs the key.
//
// It PICKS tools and does not run them: the board lives in the owner's browser
// and runPersonaTool (the same functions the buttons call) applies them there.
// So this route touches no data at all, which is also why it needs no board in
// its body — only the short state note the browser built with boardNote().
//
// Owner-only: every /api path not listed as public in middleware is behind the
// owner gate.
//
// Never a dead end. No key, no model or a model that answers with nothing comes
// back as `offline`, and the browser reads the sentence itself (agent.ts
// offlineRead) rather than leaving the owner with a shrug.
// ---------------------------------------------------------------------------

const TIMEOUT_MS = 45_000;
/** Enough for "start the channel and plan its week"; not a runaway. */
const MAX_CALLS = 6;

type ToolCall = { function?: { name?: string; arguments?: string } };

function parseArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function POST(req: Request) {
  const b = await body(req);
  const text = String(b?.text ?? "").slice(0, 6_000).trim();
  if (!text) return fail(400, "Say what you want and I'll do it.");
  if (!aiReady()) return Response.json({ offline: true, say: "", calls: [] });

  const state = String(b?.state ?? "").slice(0, 12_000);
  const history = (Array.isArray(b?.history) ? b.history : [])
    .filter((h: unknown): h is { role: string; content: string } => !!h && typeof (h as { content?: unknown }).content === "string")
    .slice(-10)
    .map((h: { role: string; content: string }) => ({ role: h.role === "assistant" ? "assistant" : "user", content: h.content.slice(0, 2_000) }));

  try {
    const res = await aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        // aiFetch routes the call, but it does not INVENT a model: a body with
        // none comes back "400 No models provided". DEFAULT_MODEL is the hub's
        // sentinel for "the general model", which the router then sends to
        // whichever model the front page picked, and to its fallbacks.
        model: typeof b?.model === "string" && b.model ? b.model : process.env.AI_MODEL || DEFAULT_MODEL,
        messages: [{ role: "system", content: systemNote(state) }, ...history, { role: "user", content: text }],
        tools: openAiTools(),
        tool_choice: "auto",
        temperature: 0.3,
        max_tokens: 900,
        // Both free readers think by default, and a capped reply with reasoning
        // on comes back empty or as truncated JSON.
        reasoning: { enabled: false },
      }),
    });
    if (!res.ok) {
      // Said out loud, not swallowed: the browser reads the sentence itself
      // and shows this under the answer, so "nothing happened" can never be
      // the whole story.
      const why = (await res.text()).slice(0, 300);
      console.warn("[personas-studio/agent] provider refused", res.status, why);
      await reportServer(new Error(`AI ${res.status} on the content turn: ${why}`), "personas-studio/agent");
      return Response.json({ offline: true, say: "", calls: [], note: `No model answered (${res.status}).` });
    }
    const data = (await res.json().catch(async (err) => {
      await reportServer(err, "personas-studio/agent-body");
      return null;
    })) as { choices?: { message?: { content?: string; tool_calls?: ToolCall[] } }[] } | null;

    const message = data?.choices?.[0]?.message;
    const calls = (Array.isArray(message?.tool_calls) ? message!.tool_calls : [])
      .map((c) => ({ name: c.function?.name ?? "", args: parseArgs(c.function?.arguments) }))
      .filter((c) => c.name)
      .slice(0, MAX_CALLS);
    const say = typeof message?.content === "string" ? message.content.trim() : "";

    // Nothing said and nothing to run is the one answer the owner cannot use —
    // and the one that must never be silent. The provider always says why (a
    // hit token ceiling, a refusal, a model that spent the whole budget
    // reasoning), so the trace carries it and the browser reads the sentence
    // itself.
    if (!say && !calls.length) {
      const choice = data?.choices?.[0] as { finish_reason?: string; message?: { reasoning?: string } } | undefined;
      const why = [
        choice?.finish_reason && `finish_reason=${choice.finish_reason}`,
        typeof choice?.message?.reasoning === "string" && choice.message.reasoning.trim() ? "the model reasoned instead of answering" : null,
        (data as { model?: string } | null)?.model && `model=${(data as { model?: string }).model}`,
      ]
        .filter(Boolean)
        .join(", ");
      console.warn("[personas-studio/agent] empty answer", why);
      await reportServer(new Error(`The content chat's model answered with nothing${why ? ` (${why})` : ""}.`), "personas-studio/agent");
      return Response.json({ offline: true, say: "", calls: [] });
    }
    return Response.json({ say, calls });
  } catch (err) {
    await reportServer(err, "personas-studio/agent");
    return Response.json({ offline: true, say: "", calls: [] });
  }
}
