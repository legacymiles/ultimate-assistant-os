import "server-only";

// ---------------------------------------------------------------------------
// Jarvis writing a tutorial — and the same job done without him.
//
// Never throws, and never returns nothing. Every road out of here ends in a
// draft the owner can open and edit:
//
//   no key   → the offline draft, from the record and the live page's buttons
//   HTTP 402 → the same, with the real reason said out loud
//   bad JSON → the same
//
// That matters here more than usual: the hub's OpenRouter balance has been at
// zero before, and "create a tutorial" answering with an error would make the
// whole app look broken rather than keyless.
// ---------------------------------------------------------------------------

import { aiEndpoint, aiFetch, describeFailure, DEFAULT_MODEL } from "@/lib/ai/provider";
import { draftOffline, parseDraft, systemPrompt, userPrompt, type AppFacts } from "../draft";
import type { NewTutorial } from "../engine";

export interface DraftResult {
  draft: NewTutorial;
  /** True when a model wrote it. */
  byAi: boolean;
  /** Said plainly on the screen when the AI was not used, or did not work. */
  why?: string;
}

const NO_KEY =
  "No AI key is set, so these steps came from the app's own record and the buttons on its screen. Add an OpenRouter key in Connections and Jarvis will write them instead.";

export async function draftTutorial(facts: AppFacts, ask: string): Promise<DraftResult> {
  if (!aiEndpoint()) return { draft: draftOffline(facts, ask), byAi: false, why: NO_KEY };

  try {
    const res = await aiFetch({
      method: "POST",
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        temperature: 0.3,
        max_tokens: 1800,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt(facts) },
          { role: "user", content: userPrompt(facts, ask) },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      // describeFailure turns a 402 into "the balance is empty", which is the
      // sentence the owner needs rather than a status code.
      return { draft: draftOffline(facts, ask), byAi: false, why: `${await describeFailure(res)} These steps came from the app's record instead.` };
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = (data.choices?.[0]?.message?.content ?? "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/, "");
    const parsed = parseDraft(JSON.parse(text), facts, ask);
    if (!parsed) {
      return { draft: draftOffline(facts, ask), byAi: false, why: "Jarvis's answer could not be read, so these steps came from the app's record instead." };
    }
    return { draft: parsed.draft, byAi: true };
  } catch (e) {
    const why = e instanceof Error ? e.message : "The request failed.";
    return { draft: draftOffline(facts, ask), byAi: false, why: `${why} These steps came from the app's record instead.` };
  }
}
