import { NextResponse } from "next/server";
import { aiFetch, describeFailure, DEFAULT_MODEL } from "@/lib/ai/provider";
import { GLM_FREE, isModelId, seesPictures } from "@/lib/new-jarvis/chatModels";
import { plainCloudError } from "@/lib/new-jarvis/plainErrors";

// ---------------------------------------------------------------------------
// The Build Lab's cloud rung (Projects Timeline). The page reaches it through
// the one harness door — askBrain + cloudBrain({ url }) in useLab.ts — so the
// ladder, the brain-change note and the free backstop are the shared ones.
//
// It exists because /api/jarvis-brain caps an answer at 1,600 tokens, and a
// lab turn can be a whole rewritten Master Remake Prompt plus a complete
// clickable prototype. Raw text only: the lab reads its own JSON (parseTurn).
// ---------------------------------------------------------------------------

export const runtime = "nodejs";
export const maxDuration = 300;

interface Body {
  system?: string;
  messages?: { role?: string; content?: unknown }[];
  model?: string;
  /** The lab's reference pictures (data URLs), for models that can see. */
  images?: unknown[];
}

const MAX_SYSTEM = 600_000;
const MAX_MESSAGES = 40;
const MAX_OUTPUT = 24_000;
const MAX_IMAGES = 6;

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "That request wasn't readable." }, { status: 400 });
  }
  const system = String(body.system ?? "").slice(0, MAX_SYSTEM);
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .slice(-MAX_MESSAGES)
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role as "user" | "assistant", content: String(m.content).slice(0, 60_000) }));
  if (!messages.length) return NextResponse.json({ error: "Nothing to answer." }, { status: 400 });

  // The lab's own default is the free GLM 5.3; "" (Auto) means the hub default.
  const model = isModelId(body.model) ? body.model : body.model === "" ? DEFAULT_MODEL : GLM_FREE;

  // Reference pictures ride on the latest message, and only to a model that can see them.
  const images = (Array.isArray(body.images) ? body.images : [])
    .filter((i): i is string => typeof i === "string" && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(i) && i.length < 900_000)
    .slice(0, MAX_IMAGES);
  type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
  const sent: { role: "user" | "assistant"; content: string | Part[] }[] = messages.map((m, i) =>
    i === messages.length - 1 && m.role === "user" && images.length && seesPictures(model)
      ? { role: m.role, content: [{ type: "text", text: m.content }, ...images.map((url): Part => ({ type: "image_url", image_url: { url } }))] }
      : m,
  );

  const ask = () =>
    aiFetch({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: MAX_OUTPUT,
        messages: [...(system ? [{ role: "system", content: system }] : []), ...sent],
      }),
      signal: AbortSignal.timeout(280_000),
    });

  try {
    let res = await ask();
    // OpenRouter's free models share one pool that is often briefly busy (a
    // 429 upstream). One short wait usually clears it; a second refusal goes
    // back to the ladder, which says in one line which brain took over.
    let why = "";
    if (!res.ok && res.status !== 503 && model.endsWith(":free")) {
      why = await describeFailure(res);
      if (/\b429\b|rate.?limit|overloaded/i.test(why)) {
        await new Promise((r) => setTimeout(r, 6000));
        res = await ask();
        why = "";
      }
    }
    if (res.status === 503) {
      return NextResponse.json(
        { offline: true, error: "The lab has no cloud brain yet. Add an OpenRouter key in Jarvis › Profile › Connections, or pick your Claude plan in the model menu." },
        { status: 503 },
      );
    }
    if (!res.ok) {
      why ||= await describeFailure(res);
      console.error(`[timeline-lab] model ${res.status}:`, why);
      const busy = model.endsWith(":free") && /\b429\b|rate.?limit|overloaded/i.test(why);
      return NextResponse.json(
        { error: busy ? "OpenRouter's free pool for this model is busy right now (rate-limited upstream)" : plainCloudError(res.status, why) },
        { status: busy ? 429 : 502 },
      );
    }
    const data = (await res.json()) as { model?: string; choices?: { message?: { content?: string }; finish_reason?: string }[] };
    const choice = data.choices?.[0];
    const text = (choice?.message?.content ?? "").trim();
    if (!text) return NextResponse.json({ error: "The model answered with nothing. Try again." }, { status: 502 });
    return NextResponse.json({ toolCall: null, text, model: String(data.model ?? "") || model, cut: choice?.finish_reason === "length" });
  } catch (e) {
    const timeout = e instanceof Error && e.name === "TimeoutError";
    console.error("[timeline-lab] model call threw:", e);
    return NextResponse.json(
      { error: timeout ? "The model took too long to answer. Try a smaller step, or pick a faster model." : "The lab couldn't reach the cloud model. Try again in a moment." },
      { status: timeout ? 504 : 502 },
    );
  }
}
