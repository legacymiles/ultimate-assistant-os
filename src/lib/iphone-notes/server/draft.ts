import "server-only";

// ---------------------------------------------------------------------------
// The two passes that need a model: Reword and Features.
//
// Both follow the rule the rest of this app already lives by — never leave the
// owner with a dead button. With no key, a failed call or the daily cap spent,
// each falls back to the offline version in draft.ts and says so. A button that
// does nothing is worse than one that does something plain.
//
// Enhance is not here on purpose: it is the prompt-enhancer the rest of Jarvis
// already uses (/api/new-jarvis/enhance), called from the page so there is one
// enhancer and not two that drift.
// ---------------------------------------------------------------------------

import { aiEndpoint, aiFetch, describeFailure, DEFAULT_MODEL } from "@/lib/ai/provider";
import { PROJECTS } from "@/lib/catalog";
import {
  coerceFeatures,
  FEATURES_SYSTEM,
  featuresUser,
  offlineFeatures,
  offlineReword,
  REVISE_SYSTEM,
  REWORD_SYSTEM,
  reviseUser,
  rewordUser,
  type DraftFeature,
} from "../draft";

/** What a pass produced, and whether a model was behind it. */
export interface PassResult<T> {
  value: T;
  /** True when the offline version was used. */
  offline: boolean;
  /** Why it fell back, for the card to show. Empty when it didn't. */
  why: string;
}

/**
 * How long a button may wait.
 *
 * Reading a note happens in the background and can afford 40s. These two are a
 * tap, with everything else in the card disabled behind them — and measured at
 * 50s on the owner's own machine, which is a button that looks broken. The
 * offline version is instant and good, so waiting longer than this buys
 * nothing but the feeling that nothing happened.
 */
const PASS_TIMEOUT_MS = 20_000;

/**
 * Room for a pass that hands back a whole rewritten request. Both reword and
 * revise return the request in full, so a flat budget silently cut long notes:
 * the JSON came back unterminated and the pass read as "came back empty".
 * ~1 token per 2 characters, which is generous for English, over a floor.
 */
function passBudget(request: string, floor: number): number {
  return Math.min(8_000, floor + Math.ceil(request.length / 2));
}

async function askJson(system: string, user: string, maxTokens: number): Promise<{ data: unknown; why: string }> {
  if (!aiEndpoint()) return { data: null, why: "No AI key is set up, so this is the plain version." };
  try {
    const res = await aiFetch({
      method: "POST",
      body: JSON.stringify({
        model: DEFAULT_MODEL,
        temperature: 0.2,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(PASS_TIMEOUT_MS),
    });
    if (!res.ok) return { data: null, why: await describeFailure(res) };
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const said = (body.choices?.[0]?.message?.content ?? "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/, "");
    if (!said) return { data: null, why: "The model answered with nothing." };
    return { data: JSON.parse(said), why: "" };
  } catch (e) {
    const slow = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { data: null, why: slow ? "The AI took too long, so this is the plain version." : e instanceof Error ? e.message : "The call failed." };
  }
}

/** Tidy the request into clear sentences, adding nothing. */
export async function rewordRequest(
  noteTitle: string,
  noteBody: string,
  request: string,
): Promise<PassResult<string>> {
  const fallback = offlineReword(request);
  const { data, why } = await askJson(REWORD_SYSTEM, rewordUser(noteTitle, noteBody, request), passBudget(request, 1_200));
  const said = data && typeof data === "object" ? (data as { text?: unknown }).text : null;
  if (typeof said !== "string" || said.trim().length < 2) {
    return { value: fallback, offline: true, why: why || "The reword came back empty, so this is the plain tidy-up." };
  }
  return { value: said.trim(), offline: false, why: "" };
}

/**
 * Change the request to match what the owner just said about it.
 *
 * The one pass with no offline version, on purpose. Reword and Features have
 * honest plain fallbacks; "take the login bit out" does not — a keyword
 * version would either do nothing or quietly mangle the request, and both are
 * worse than saying so while the box right above is editable by hand.
 */
export async function reviseRequest(request: string, instruction: string): Promise<string> {
  if (!aiEndpoint()) {
    throw new Error("No AI key is set up, so Jarvis can't rewrite it — change the box above by hand.");
  }
  const { data, why } = await askJson(REVISE_SYSTEM, reviseUser(request, instruction), passBudget(request, 1_800));
  const said = data && typeof data === "object" ? (data as { text?: unknown }).text : null;
  if (typeof said !== "string" || said.trim().length < 2) {
    throw new Error(why || "That came back empty, so nothing was changed. Try saying it another way.");
  }
  return said.trim();
}

/**
 * Features for this request, proposed knowing the owner's other apps.
 *
 * The catalog is handed over as plain titles. It is what makes a proposal for
 * "improve my baby app" able to say "the same sign-in as Cook Connect" instead
 * of inventing an account system from nothing.
 */
export async function proposeFeatures(request: string, appTitle?: string): Promise<PassResult<DraftFeature[]>> {
  const fallback = offlineFeatures(request, appTitle);
  const others = PROJECTS.map((p) => p.title).filter((t) => t !== appTitle);
  const { data, why } = await askJson(FEATURES_SYSTEM, featuresUser(request, appTitle, others), 1_400);
  const features = coerceFeatures(data);
  if (!features.length) {
    return { value: fallback, offline: true, why: why || "No features came back, so these are the standing ones." };
  }
  return { value: features, offline: false, why: "" };
}
