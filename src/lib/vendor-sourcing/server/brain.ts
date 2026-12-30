import "server-only";

// ---------------------------------------------------------------------------
// The harness's turn: words in, a changed database out.
//
// The owner types a sentence; a model picks tools from src/lib/vendor-sourcing/
// agent.ts; each one really writes to their desk; the dock reports what moved.
// That is the whole difference between this and a chatbot.
//
// Three things it refuses to do:
//   * invent a supplier, a price or a review (the system note says so, and the
//     tools have no field that would let it make one up quietly),
//   * go silent when there is no key - `offlineRead` fills the database with no
//     model at all, which is the rule that every app here works with no keys,
//   * lose a write because the model wandered off - the tool loop is capped and
//     whatever was saved before the cap is still saved.
// ---------------------------------------------------------------------------

import { aiFetch } from "@/lib/ai/provider";
import { reportServer } from "@/lib/site-errors/store";
import { applyTool, offlineRead, openAiTools, systemNote, type ViewChange } from "../agent";
import { rank, summary, type SourcingDoc } from "../engine";

/** At most this many tools in one turn: enough for "save them and show me", not a runaway. */
const MAX_TOOLS = 8;
const MODEL_TIMEOUT_MS = 45_000;

export interface Turn {
  /** What to say back, in plain words. */
  said: string;
  /** Every tool that really ran, for the dock's step list. */
  steps: string[];
  /** The desk after the turn. */
  doc: SourcingDoc;
  /** True when the desk actually changed. */
  changed: boolean;
  /** Set when the turn changed what the board shows. */
  view?: ViewChange;
  /** Set when no model answered and the sentence was read on the spot instead. */
  offline?: boolean;
}

type ToolCall = { id?: string; function?: { name?: string; arguments?: string } };

function parseArgs(raw: unknown): Record<string, unknown> {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Read the sentence with no model at all. Always available, never a dead end. */
export function runOffline(doc: SourcingDoc, text: string): Turn {
  const read = offlineRead(doc, text);
  if (!read) {
    const s = summary(doc);
    return {
      doc,
      changed: false,
      offline: true,
      steps: [],
      said: doc.products.length
        ? `No AI is set up on this host, so I'm reading your words myself and only the plain ones land. ${s.verdict} Try: "save Hangzhou Luoqi Textile on Alibaba", "hoodies $8.40 moq 50 400gsm from Luoqi", "show me the cheapest", or "rate the boxy hoodie 8".`
        : `No AI is set up on this host, so I'm reading your words myself. Start with a supplier: "save Hangzhou Luoqi Textile on Alibaba", then "hoodies $8.40 moq 50 400gsm from Luoqi".`,
    };
  }
  const out = applyTool(doc, read.name, read.args);
  return {
    doc: out.doc,
    changed: !out.readOnly,
    offline: true,
    view: out.view,
    steps: [read.name],
    said: out.said,
  };
}

/**
 * One turn of the sourcing clerk.
 *
 * `history` is the conversation so far, oldest first, so "rate that one 8"
 * knows which one. Pictures ride along as image parts when the owner pasted a
 * screenshot of a listing.
 */
export async function runTurn(
  doc: SourcingDoc,
  text: string,
  history: { role: "user" | "assistant"; content: string }[] = [],
  images: string[] = [],
  model?: string,
): Promise<Turn> {
  const said = text.trim();
  if (!said) return { doc, changed: false, steps: [], said: "Say what you found and I'll put it on the board." };

  const rows = rank(doc, { lane: "value" }).slice(0, 12);
  const board = rows.length
    ? `The board right now, best value first:\n${rows
        .map(
          (r, i) =>
            `${i + 1}. ${r.product.name} [${r.product.id}] - ${r.vendor?.name ?? "?"} - lands ${(r.landed.landedCents / 100).toFixed(2)}, quality ${
              r.quality.score
            }, reliability ${r.reliability.score}, value ${r.valueScore}`,
        )
        .join("\n")}`
    : "The board is empty.";

  const messages: Record<string, unknown>[] = [
    { role: "system", content: `${systemNote(doc)}\n\n${board}` },
    ...history.slice(-12).map((h) => ({ role: h.role, content: h.content })),
    images.length
      ? {
          role: "user",
          content: [
            { type: "text", text: `${said}\n\n(A picture of the listing is attached. Read the price, MOQ, fabric and GSM off it and save what you can actually see - never guess a number that is not there.)` },
            ...images.slice(0, 4).map((url) => ({ type: "image_url", image_url: { url } })),
          ],
        }
      : { role: "user", content: said },
  ];

  const steps: string[] = [];
  let working = doc;
  let changed = false;
  let view: ViewChange | undefined;
  let answer = "";

  for (let round = 0; round < MAX_TOOLS; round++) {
    let res: Response;
    try {
      res = await aiFetch({
        method: "POST",
        signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages,
          tools: openAiTools(),
          tool_choice: "auto",
          temperature: 0.2,
          max_tokens: 900,
          // Both free readers think by default, and a capped reply with
          // reasoning on comes back empty or as truncated JSON.
          reasoning: { enabled: false },
        }),
      });
    } catch (err) {
      await reportServer(err, "vendor-sourcing/chat");
      break;
    }

    if (!res.ok) {
      await reportServer(new Error(`AI ${res.status} on the sourcing turn`), "vendor-sourcing/chat");
      break;
    }

    // A body that is not JSON means the provider answered with something else
    // (an HTML error page, a cut-off stream). That is a real failure, so it is
    // traced here and then falls through to the offline reader below, which
    // still saves what the owner typed.
    const data = (await res
      .json()
      .catch(async (err) => {
        await reportServer(err, "vendor-sourcing/chat-body");
        return null;
      })) as { choices?: { message?: { content?: string; tool_calls?: ToolCall[] } }[] } | null;
    const message = data?.choices?.[0]?.message;
    if (!message) break;

    const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    if (typeof message.content === "string" && message.content.trim()) answer = message.content.trim();
    if (!calls.length) break;

    messages.push({ role: "assistant", content: message.content ?? "", tool_calls: calls });

    for (const call of calls) {
      const name = call.function?.name ?? "";
      if (!name) continue;
      const out = applyTool(working, name, parseArgs(call.function?.arguments));
      working = out.doc;
      if (!out.readOnly) changed = true;
      if (out.view) view = { ...view, ...out.view };
      steps.push(name);
      messages.push({ role: "tool", tool_call_id: call.id ?? name, name, content: out.said });
      answer = out.said;
    }

    // The desk moved under the model, so the next round gets the new board.
    messages[0] = { role: "system", content: `${systemNote(working)}\n\n${board}` };
  }

  // No model answered and nothing was saved: read the sentence ourselves rather
  // than leaving the owner with a shrug.
  if (!steps.length && !answer) {
    const fallback = runOffline(doc, said);
    return { ...fallback, said: fallback.said };
  }

  // The model answered in prose and called nothing.
  //
  // This is the failure the owner hit: they pasted a listing, the clerk said
  // "ok", and the desk stayed empty. A promise is not a save. So when the
  // model talks instead of acting, the sentence is read here and the write is
  // done for real - and the owner is told what landed, not what was promised.
  if (!changed && !steps.length) {
    const rescue = offlineRead(doc, said);
    if (rescue) {
      const out = applyTool(working, rescue.name, rescue.args);
      if (!out.readOnly) {
        // Worth seeing in the log: a model that chats instead of calling its
        // tools is a quality problem, even though the owner got their row.
        await reportServer(
          new Error(`The sourcing model answered in prose and saved nothing; the sentence was read here instead (${rescue.name}).`),
          "vendor-sourcing/no-tool-call",
        );
        return {
          doc: out.doc,
          changed: true,
          view: { ...view, ...out.view },
          steps: [rescue.name],
          said: out.said,
        };
      }
    }
  }

  return {
    doc: working,
    changed,
    view,
    steps,
    // Never report a save that did not happen. With nothing written and
    // nothing to say, say that plainly and ask for what is missing.
    said:
      answer ||
      (changed
        ? "Saved."
        : "I did not change anything on the desk. Tell me the supplier and the price - for example \"Hangzhou Luoqi Textile on Alibaba, hoodies $8.40, moq 50, 400gsm\" - or paste the listing link."),
  };
}
