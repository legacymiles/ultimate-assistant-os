import { NextResponse } from "next/server";
import { liveReply } from "@/lib/ai/liveBrain";
import { MAX_LINE, TALK_SYSTEM, cleanHistory, spokenReply, talkMessages } from "@/lib/realtime-agent/talk";

export const runtime = "nodejs";

// POST /api/realtime-agent/talk — { text, history } → { reply }
//
// What the owner said, as words; back comes what Alex says. `reply` is null
// when no cloud brain could answer, and the page then asks the owner's own
// Claude plan through the PC helper.
//
// Access: none of its own, on purpose — like every path not on a public list,
// routeAccess (lib/hubAccess.ts) makes it owner-only in the middleware.

const TIMEOUT_MS = 9_000;
const WINDOW_MS = 60_000;
const MAX_CALLS = 30;
const calls: number[] = [];

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "That couldn't be read. Try again." }, { status: 400 });
  }
  const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_LINE) : "";
  if (!text) return NextResponse.json({ error: "Nothing was heard." }, { status: 400 });

  const now = Date.now();
  while (calls.length && now - calls[0] > WINDOW_MS) calls.shift();
  if (calls.length >= MAX_CALLS) {
    return NextResponse.json({ error: "That's a lot of talking in one minute. Give it a moment." }, { status: 429 });
  }
  calls.push(now);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  req.signal.addEventListener("abort", () => ctrl.abort());
  try {
    const out = await liveReply({
      messages: [{ role: "system", content: TALK_SYSTEM }, ...talkMessages(cleanHistory(body.history), text)],
      maxTokens: 160,
      temperature: 0.7,
      signal: ctrl.signal,
    });
    return NextResponse.json({ reply: out ? spokenReply(out) || null : null });
  } catch {
    return NextResponse.json({ reply: null });
  } finally {
    clearTimeout(timer);
  }
}
