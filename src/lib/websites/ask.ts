// ---------------------------------------------------------------------------
// Ask Jarvis about the library — the words, split out from whoever says them.
//
// This file exists because the library's chat used to think on its own: it
// posted to /api/websites, which called the AI provider directly, and that was
// a second harness. One API key, one ladder rung, no step-down — so the turn
// died whenever that one rung did, with the owner's Claude plan sitting idle
// and the PC's tools one call away. The owner's rule (2026-12-06) is one
// harness for every Jarvis chat, and `npm run check:chats` enforces it.
//
// So the words live here, pure, and the chat reaches a brain through the one
// door (src/lib/jarvis-brain) — or borrows the one agent through askJarvis +
// liveChat when the page has it mounted. Two callers, one prompt, one parser.
//
// Retrieval is NOT a brain and stays on the server: the pgvector pass in
// /api/websites (stage "ask") still runs there, because the embeddings are
// there. It returns keys, never prose.
// ---------------------------------------------------------------------------

import { purposeById, purposeNote } from "@/lib/jarvis-chat/purposes";
import type { Website } from "./types";

/** One saved site, flattened to what a model needs to recognise it. */
export interface AskCandidate {
  key: string;
  title: string;
  url: string;
  category: string;
  tags: string[];
  summary: string;
  purpose: string;
  products: string[];
  /** Every place in Jarvis that holds this address — often the real clue. */
  places: string[];
}

/** A site as the question sees it. Shared so the shape cannot drift. */
export function candidateOf(s: Website): AskCandidate {
  return {
    key: s.key,
    title: s.title,
    url: s.url,
    category: s.category,
    tags: s.allTags,
    summary: s.summary || s.description,
    purpose: s.purpose,
    products: s.products,
    places: [...new Set(s.sources.map((x) => x.label))],
  };
}

/**
 * Who Jarvis is on this page.
 *
 * The lane note is the load-bearing half. Without it a chat called "Ask
 * Jarvis" starts answering "that's not what this chat is for" the moment the
 * owner asks it to go and check whether a shop still ships to Ohio — which is
 * exactly the question a library is for.
 */
export function askSystem(): string {
  return [
    purposeNote(purposeById("library")),
    "",
    "You answer questions about the owner's own saved websites, from the list given to you.",
    "They are searching from memory and will describe a site rather than name it.",
    "Pick the sites that actually answer the question, best first, and for each one say in",
    "one short sentence WHY it matches — quoting what the site offers, not restating the question.",
    "Only use sites from the list. Never invent a site, a product or a price.",
    "If none of them fit, say so plainly and suggest what to search for instead.",
    'Answer with one JSON object and nothing else: {"answer": string, "matches": [{"key": string, "why": string}]}.',
    "answer is two or three sentences of plain English, no markdown headings.",
  ].join("\n");
}

/** The question and the shelf it is asked about. */
export function askPrompt(question: string, candidates: AskCandidate[]): string {
  const list = candidates
    .slice(0, 20)
    .map((c, i) =>
      [
        `${i + 1}. key: ${c.key}`,
        `   name: ${c.title}`,
        `   url: ${c.url}`,
        c.category && `   category: ${c.category}`,
        c.tags.length && `   tags: ${c.tags.join(", ")}`,
        c.products.length && `   sells: ${c.products.join(", ")}`,
        c.purpose && `   for: ${c.purpose}`,
        c.summary && `   about: ${c.summary.slice(0, 400)}`,
        c.places.length && `   saved in: ${c.places.join("; ")}`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
  return `Question: ${question.trim()}\n\nSaved websites:\n\n${list}`;
}

export interface AskReply {
  answer: string;
  matches: { key: string; why: string }[];
}

/**
 * The model's answer, or null.
 *
 * Tolerates prose wrapped around the JSON, because a brain reached through the
 * ladder is not always the one that was asked and not all of them honour a
 * response format. A key the model invented is DROPPED rather than rendered as
 * a card that opens nothing.
 */
export function parseAnswer(raw: string, knownKeys: Iterable<string>): AskReply | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let obj: { answer?: unknown; matches?: unknown };
  try {
    obj = JSON.parse(raw.slice(start, end + 1)) as typeof obj;
  } catch {
    return null;
  }
  const answer = String(obj.answer ?? "").trim();
  if (!answer) return null;
  const known = new Set(knownKeys);
  const matches = (Array.isArray(obj.matches) ? obj.matches : [])
    .map((m) => {
      const o = (m ?? {}) as { key?: unknown; why?: unknown };
      return { key: String(o.key ?? ""), why: String(o.why ?? "").trim() };
    })
    .filter((m) => known.has(m.key))
    .slice(0, 12);
  return { answer, matches };
}

/**
 * The sites an agent's free prose is talking about.
 *
 * The borrowed agent answers in words, not JSON — it has tools, it may have
 * opened a page, and forcing it into a schema would cost the owner the part of
 * the answer they actually asked for. So the cards are matched here instead,
 * off the text, by domain and then by title. Deterministic, no second model.
 *
 * Domain first because it cannot collide: a title like "Frames" matches half a
 * library. A title is only trusted at three characters or more, and only on a
 * word boundary, so "Etsy" never matches inside "Etsybest".
 */
export function sitesMentionedIn(text: string, sites: Website[]): Website[] {
  const low = text.toLowerCase();
  const out: Website[] = [];
  const seen = new Set<string>();
  const add = (s: Website) => {
    if (seen.has(s.key)) return;
    seen.add(s.key);
    out.push(s);
  };
  for (const s of sites) {
    const d = s.domain.toLowerCase();
    if (d && low.includes(d)) add(s);
  }
  for (const s of sites) {
    if (seen.has(s.key)) continue;
    // A guessed title is the domain read back, so it proves nothing a domain
    // match did not already prove.
    if (s.titleIsGuess) continue;
    const t = s.title.trim().toLowerCase();
    if (t.length < 3) continue;
    const at = low.indexOf(t);
    if (at < 0) continue;
    const before = at === 0 ? " " : low[at - 1];
    const after = at + t.length >= low.length ? " " : low[at + t.length];
    if (/[a-z0-9]/.test(before) || /[a-z0-9]/.test(after)) continue;
    add(s);
  }
  return out.slice(0, 12);
}

/**
 * What the library asks the borrowed agent.
 *
 * The shortlist rides along because the agent cannot see the owner's library —
 * it lives in this browser. Without it the agent would web-search for picture
 * frames instead of answering which of the owner's own saved shops sold them.
 */
export function borrowPrompt(question: string, candidates: AskCandidate[]): string {
  return [
    `The owner asked this in their saved-website library: ${question.trim()}`,
    "",
    "These are the saved sites that matched on words, as context. Answer from them where",
    "they fit, name the ones you mean, and say why each matches. If the question needs the",
    "live web — is it still trading, does it still stock this, does it ship here — go and",
    "look, then say what you found. Never invent a site that is not listed.",
    "",
    askPrompt(question, candidates).split("\n\n").slice(1).join("\n\n"),
  ].join("\n");
}
