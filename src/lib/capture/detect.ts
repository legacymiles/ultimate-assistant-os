// ---------------------------------------------------------------------------
// Detect — a few turns of conversation become proposed facts.
//
// This runs only on turns the gate let through, and only ever on the owner's
// OWN words. Two things make it safe to leave on all the time:
//
//   1. The prompt's first job is REFUSAL. In a Claude Code session every turn
//      is about software, and a model told "find the facts" will always find
//      some — it will cheerfully file "wants a confirmation popup" as a
//      preference. So the instruction that matters most is the list of things
//      that are not facts.
//
//   2. Coercion trusts nothing. A surface that does not exist, a pack that
//      does not exist, a root that does not exist, or anything shaped like a
//      credential is dropped here rather than defended against in the UI —
//      the same stance `coerceDrafts` takes in /api/profile/extract.
//
// Credentials are the one place this route deliberately differs from file
// ingestion. Dropping a PDF of a bill is the owner handing over a document;
// a sentence in a chat is not, and a transcript is the wrong place to harvest
// a password from. There is no secret field to land in, by construction, and
// `capture.test.ts` plants one to prove it.
// ---------------------------------------------------------------------------

import { DEFAULT_MODEL, aiFetch } from "@/lib/ai/provider";
import { PACKS } from "@/lib/profile/packs";
import type { FieldKind } from "@/lib/profile/types";
import { coerceFacts, str, type DetectResult } from "./facts";

// Re-exported so every existing importer of `detect` keeps working; the pure
// half now lives in ./facts so a client can use it without the server chain.
export { coerceFacts, type DetectResult };

/** What the record already holds, so the model matches instead of duplicating. */
export interface KnownContext {
  /** Breadcrumbs that exist in the Profile tree, e.g. "Money › Subscriptions". */
  profilePaths: string[];
  /** Display names on the Profiles board, with their kind. */
  people: { displayName: string; kind: "person" | "business" }[];
  /** Folder names in Folders. */
  folders: string[];
}

/** Trimmed hard: a capture reads a few turns, never a transcript. */
const MAX_INPUT = 6_000;

const ROOTS = ["Me", "People", "Money", "Work", "Business", "Home", "Legal & Docs"];
const PACK_IDS = new Set(PACKS.map((p) => p.id));

function packMenu(): string {
  return PACKS.map((p) => `${p.id} (${p.label}) — ${p.fields.map((f) => f.label).join(", ")}`).join("\n");
}

function systemPrompt(known: KnownContext): string {
  return `You read a few turns of one person's own words and pick out DURABLE FACTS ABOUT THEIR LIFE that their personal record should hold.

Reply with JSON only:
{"facts":[{"op":"set","surface":"person","displayName":"Osh","kind":"person","account":{"label":"SimpleFIN Bridge","provider":"SimpleFIN","url":"https://beta-bridge.simplefin.org/","value":"15","currency":"USD","kind":"subscription","openedDate":"2026-12-08","renewalDate":"2027-12-08"},"label":"Price","value":"$15/yr","valueKind":"money","quote":"i paid for a subscription on beta-bridge.simplefin.org"}],"known":0}

WHAT IS NOT A FACT — return nothing for these, however confidently they are stated:
- Anything about software being built, designed, fixed, deployed or reviewed. A feature request, a bug, a file, a component, a repo, a deadline for a build.
- What the person wants you to do about the TASK IN FRONT OF YOU. "Make the hero dark", "try again", "use the other file", "do it now". A one-off instruction is not a fact, even when it is phrased forcefully.
- Opinions, reactions, jokes, and anything hypothetical ("if I subscribed", "I might buy").
- Anything you inferred rather than read. If they did not say the price, there is no price.
- Facts about public figures, companies in the abstract, or the world. Only this person's own life.
If the turns contain nothing but the above, reply {"facts":[],"known":0}. That is the correct and common answer.

WHAT IS A FACT: something true of their life that will still be true next month and that they would be annoyed to have lost — a subscription, a bill, a price they now pay, a renewal or expiry date, a purchase they own, a job, a client, a vehicle, an address, a person in their life and that person's details, an account they opened or closed.

A STANDING INSTRUCTION IS ALSO A FACT. How they want to be worked with, meant to outlast this task: "always keep it short", "never send anything without asking me", "stop offering to commit", "I prefer you explain your reasoning". These go to surface "profile" with path ["Me","How I work"] and pack "".
The test is whether it would still apply to a completely different task next week. "Always keep answers short" passes and is a fact. "Make this one shorter" does not and is nothing. If you cannot tell which it is, return nothing — a wrongly-filed instruction becomes a rule that silently changes behaviour forever, which is worse than a missed one.

"op" is "set" when something is now true, and "end" when something STOPPED being true ("I cancelled it", "I sold it", "I left that job"). For "end", put the end date in "value" if they said one, otherwise today. Never record a cancellation as a new fact.

"surface" says where it belongs — use exactly one of:
- "person" — anything belonging to a named person or business, INCLUDING the owner's own subscriptions, cards, banks and accounts. Give "displayName" and "kind". When the thing has a provider, a price or a date that recurs, fill "account": that is the only shape that can carry a renewal date. Set "account.kind" to one of subscription, bank, card, loan, utility, insurance, service.
- "profile" — a fact about the owner that is not an account: give "path" starting with one of these roots and nothing else: ${ROOTS.join(", ")}. Give "pack" from the list below, or "".
- "folder" — a real fact with no shape yet: give "path", one or two names.

Rules:
- Copy numbers, prices, names and URLs EXACTLY as written. Dates as YYYY-MM-DD. Work out a renewal date only when they state the cadence ("a year" from a date you were given); otherwise leave it out.
- "label" and "value" are the one headline detail of the fact, for the confirm popup. "valueKind" is one of: text, multiline, date, money, url, email, phone, address.
- "quote" is the person's own words that produced it, under 140 characters, copied not paraphrased.
- NEVER return a password, PIN, card number, account number, API key, security code or any other credential, in any field, even if they typed one. Leave it out entirely.
- Put "known" to the number of facts you found that the record below already holds.

ALREADY ON FILE — prefer these exact names so a fact lands on the thing it belongs to rather than a duplicate:
People and businesses: ${known.people.map((p) => `${p.displayName} (${p.kind})`).join(", ") || "none yet"}
Profile folders: ${known.profilePaths.slice(0, 60).join(" | ") || "none yet"}
Folders: ${known.folders.slice(0, 40).join(", ") || "none yet"}

Packs:
${packMenu()}`;
}


/** Ask the model. Throws; the route decides what a failure looks like. */
export async function detect(text: string, known: KnownContext): Promise<DetectResult> {
  const res = await aiFetch({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: DEFAULT_MODEL,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt(known) },
        { role: "user", content: text.slice(0, MAX_INPUT) },
      ],
    }),
    signal: AbortSignal.timeout(40_000),
  });
  if (!res.ok) throw new Error(`AI ${res.status}: ${await res.text()}`);

  const data = await res.json();
  const raw = String(data?.choices?.[0]?.message?.content ?? "{}");
  return coerceFacts(JSON.parse(raw));
}
